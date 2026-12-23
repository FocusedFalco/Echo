import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { ensureDbSchema } from "@/db/bootstrap";
import {
  apiUsageLog,
  crowdForecasts,
  dailySnapshots,
  destinations,
  ingestionRuns,
} from "@/db/schema";
import { getEnv } from "@/lib/config";
import { canConsumeQuota } from "@/lib/quota";
import { getAllDestinationSummaries } from "@/lib/data/queries";
import { INDIA_CATALOG } from "@/lib/data/catalog";
import { fetchGoogleHotelsSnapshot } from "@/lib/providers/serpapi";
import { fetchHolidayWindow } from "@/lib/providers/nager";
import { computeCrowdScore, type DailySignal } from "@/lib/scoring/engine";
import {
  CROWD_BENCHMARK,
  rankCatalogCandidates,
} from "@/lib/similarity";
import { addDays, formatISODate } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ACCENT_PALETTE = [
  "#6366f1",
  "#0ea5e9",
  "#f97316",
  "#14b8a6",
  "#e11d48",
  "#8b5cf6",
  "#10b981",
];

/** GET: 0-credit preview of Top 4 Indian catalog matches + any cached peaks */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const dayOffset = Math.max(
      1,
      Math.min(7, Number(searchParams.get("dayOffset") ?? 5) || 5)
    );

    const all = await getAllDestinationSummaries();
    const target = all.find((d) => d.id === id);
    if (!target) {
      return NextResponse.json({ error: "Destination not found" }, { status: 404 });
    }

    const top4 = rankCatalogCandidates({
      target,
      catalog: INDIA_CATALOG,
      trackedDestinations: all,
      dayOffset,
      benchmark: CROWD_BENCHMARK,
      limit: 4,
    });

    const uncachedCount = top4.filter((a) => !a.cached || a.dataMode !== "live").length;
    return NextResponse.json({
      catalogSize: INDIA_CATALOG.length,
      uncachedCount,
      estimatedCredits: uncachedCount * 2,
      alternatives: top4,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  }
}

/** POST: Pulls live SerpApi data for whichever of the Top 4 catalog matches aren't cached live yet */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    await ensureDbSchema();
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const dayOffset = Math.max(
      1,
      Math.min(7, Number(searchParams.get("dayOffset") ?? 5) || 5)
    );

    const all = await getAllDestinationSummaries();
    const target = all.find((d) => d.id === id);
    if (!target) {
      return NextResponse.json({ error: "Destination not found" }, { status: 404 });
    }

    const env = getEnv();
    if (!env.SERPAPI_API_KEY) {
      return NextResponse.json(
        { error: "SERPAPI_API_KEY is not configured in .env" },
        { status: 400 }
      );
    }

    const top4 = rankCatalogCandidates({
      target,
      catalog: INDIA_CATALOG,
      trackedDestinations: all,
      dayOffset,
      benchmark: CROWD_BENCHMARK,
      limit: 4,
    });

    const toFetch = top4.filter((a) => !a.cached || a.dataMode !== "live");
    if (toFetch.length === 0) {
      return NextResponse.json({
        catalogSize: INDIA_CATALOG.length,
        fetchedCount: 0,
        creditsUsed: 0,
        alternatives: top4,
      });
    }

    const creditsNeeded = toFetch.length * 2;
    const quota = await canConsumeQuota("serpapi", creditsNeeded);
    if (!quota.allowed) {
      return NextResponse.json(
        { error: quota.reason ?? "SerpApi monthly budget reached." },
        { status: 429 }
      );
    }

    const today = new Date();
    const todayStr = formatISODate(today);
    const day1Str = formatISODate(addDays(today, 1));
    const day5Str = formatISODate(addDays(today, 5));
    const day6Str = formatISODate(addDays(today, 6));
    const dateWindow = Array.from({ length: 7 }, (_, i) =>
      formatISODate(addDays(today, i))
    );

    const holidays = await fetchHolidayWindow({
      countryCode: "IN",
      dates: dateWindow,
    });
    const nowIso = new Date().toISOString();
    const runId = `alts-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;

    // Insert parent run FIRST (FK safety)
    await db.insert(ingestionRuns).values({
      id: runId,
      mode: "live",
      status: "running",
      destinationsProcessed: 0,
      summaryJson: JSON.stringify({
        action: "fetch-top4-alternatives",
        targetId: id,
        cities: toFetch.map((t) => t.catalog.name),
      }),
      startedAt: nowIso,
      finishedAt: nowIso,
    });

    let fetchedCount = 0;
    let creditsUsed = 0;
    const errors: Array<{ city: string; error: string }> = [];

    for (const item of toFetch) {
      const cand = item.catalog;
      try {
        const searchQuery = `Hotels in ${cand.name}, ${cand.state}, India`;
        const [day0Hotel, day5Hotel] = await Promise.all([
          fetchGoogleHotelsSnapshot({
            query: searchQuery,
            checkInDate: todayStr,
            checkOutDate: day1Str,
            apiKey: env.SERPAPI_API_KEY,
          }),
          fetchGoogleHotelsSnapshot({
            query: searchQuery,
            checkInDate: day5Str,
            checkOutDate: day6Str,
            apiKey: env.SERPAPI_API_KEY,
          }),
        ]);

        creditsUsed += day0Hotel.creditsUsed + day5Hotel.creditsUsed;

        await db.insert(apiUsageLog).values([
          {
            id: `${runId}-${cand.id}-s0`,
            runId,
            provider: "serpapi",
            endpoint: `google_hotels (${cand.name} Day 0)`,
            statusCode: day0Hotel.statusCode,
            creditsUsed: day0Hotel.creditsUsed,
            dataMode: "live",
            calledAt: nowIso,
          },
          {
            id: `${runId}-${cand.id}-s5`,
            runId,
            provider: "serpapi",
            endpoint: `google_hotels (${cand.name} Day +5)`,
            statusCode: day5Hotel.statusCode,
            creditsUsed: day5Hotel.creditsUsed,
            dataMode: "live",
            calledAt: nowIso,
          },
        ]);

        if (day0Hotel.availableHotels === 0 && day5Hotel.availableHotels === 0) {
          errors.push({ city: cand.name, error: "No hotels returned" });
          continue;
        }

        const baselineMedianPrice =
          day0Hotel.medianPrice > 0
            ? day0Hotel.medianPrice
            : day5Hotel.medianPrice > 0
            ? day5Hotel.medianPrice
            : cand.estimatedMedianPrice;
        const baselineHotelCount = Math.max(
          day0Hotel.availableHotels,
          day5Hotel.availableHotels,
          10
        );
        const isOutdoor = cand.environment === "Outdoor";
        const accentColor =
          ACCENT_PALETTE[
            Array.from(cand.id).reduce((s, ch) => s + ch.charCodeAt(0), 0) %
              ACCENT_PALETTE.length
          ];

        await db
          .insert(destinations)
          .values({
            id: cand.id,
            name: cand.name,
            state: cand.state,
            countryCode: "IN",
            category: cand.terrain,
            tagline: `${cand.landscape} • ${cand.climateZone}`,
            airportIata: "—",
            originIatasJson: "[]",
            baselineHotelCount,
            baselineMedianPrice,
            baselineSeats: 0,
            isOutdoor,
            lat: cand.lat,
            lon: cand.lon,
            accentColor,
            isActive: true,
          })
          .onConflictDoUpdate({
            target: destinations.id,
            set: {
              baselineMedianPrice,
              baselineHotelCount,
            },
          });

        await db
          .insert(dailySnapshots)
          .values([
            {
              id: `${cand.id}-${todayStr}-h0`,
              destinationId: cand.id,
              snapshotDate: todayStr,
              targetDate: todayStr,
              horizonDays: 0,
              availableHotels: day0Hotel.availableHotels,
              medianHotelPrice: baselineMedianPrice,
              priceCurrency: day0Hotel.currency,
              inboundSeatsRemaining: null,
              flightsChecked: null,
              liveBusynessScore: null,
              todayPeakBusynessScore: null,
              isLongWeekend: Boolean(holidays[0]?.isHolidayOrLongWeekend),
              holidayName: holidays[0]?.holidayName ?? null,
              rainProbability: null,
              tempC: null,
              weatherLabel: null,
              dataMode: "live",
              capturedAt: nowIso,
            },
            {
              id: `${cand.id}-${todayStr}-h5`,
              destinationId: cand.id,
              snapshotDate: todayStr,
              targetDate: day5Str,
              horizonDays: 5,
              availableHotels: day5Hotel.availableHotels,
              medianHotelPrice:
                day5Hotel.medianPrice > 0
                  ? day5Hotel.medianPrice
                  : baselineMedianPrice,
              priceCurrency: day5Hotel.currency,
              inboundSeatsRemaining: null,
              flightsChecked: null,
              liveBusynessScore: null,
              todayPeakBusynessScore: null,
              isLongWeekend: Boolean(holidays[5]?.isHolidayOrLongWeekend),
              holidayName: holidays[5]?.holidayName ?? null,
              rainProbability: null,
              tempC: null,
              weatherLabel: null,
              dataMode: "live",
              capturedAt: nowIso,
            },
          ])
          .onConflictDoUpdate({
            target: [
              dailySnapshots.destinationId,
              dailySnapshots.snapshotDate,
              dailySnapshots.horizonDays,
            ],
            set: {
              dataMode: "live",
              rainProbability: null,
              tempC: null,
              weatherLabel: null,
              capturedAt: nowIso,
            },
          });

        const dailySignals: DailySignal[] = Array.from({ length: 6 }, (_, d) => ({
          dayOffset: d,
          date: dateWindow[d],
          isHolidayOrLongWeekend: Boolean(holidays[d]?.isHolidayOrLongWeekend),
          isDayBeforeHoliday:
            !holidays[d]?.isHolidayOrLongWeekend &&
            Boolean(holidays[d + 1]?.isHolidayOrLongWeekend),
          holidayName: holidays[d]?.holidayName ?? null,
          rainProbability: null,
          tempC: null,
        }));

        const fc = computeCrowdScore({
          baselineHotelCount,
          baselineMedianPrice,
          baselineSeats: null,
          isOutdoor,
          day0AvailableHotels: day0Hotel.availableHotels,
          day0MedianPrice: baselineMedianPrice,
          todayPeakBusyness: null,
          actualPeakBusyness: null,
          peakLiveAttempted: false,
          day5AvailableHotels: day5Hotel.availableHotels,
          day5MedianPrice:
            day5Hotel.medianPrice > 0
              ? day5Hotel.medianPrice
              : baselineMedianPrice,
          day5SeatsRemaining: null,
          prevDay5AvailableHotels: null,
          hoursSincePrevSnapshot: null,
          dailySignals,
          historicalSnapshotDays: 1,
        });

        await db
          .insert(crowdForecasts)
          .values({
            id: `${cand.id}-${todayStr}`,
            destinationId: cand.id,
            computedForDate: todayStr,
            scoreNow: fc.scoreNow,
            scoreDay5: fc.scoreDay5,
            velocity24h: fc.velocity24h,
            velocityApplied: fc.velocityApplied,
            velocityOverride: fc.velocityOverride,
            dailyCurveJson: JSON.stringify(fc.dailyCurve),
            factorsJson: JSON.stringify(fc.factors),
            verdict: fc.verdict,
            verdictLabel: fc.verdictLabel,
            recommendation: fc.recommendation,
            confidence: fc.confidence,
            computedAt: nowIso,
          })
          .onConflictDoUpdate({
            target: [crowdForecasts.destinationId, crowdForecasts.computedForDate],
            set: {
              scoreNow: fc.scoreNow,
              scoreDay5: fc.scoreDay5,
              dailyCurveJson: JSON.stringify(fc.dailyCurve),
              factorsJson: JSON.stringify(fc.factors),
              verdict: fc.verdict,
              verdictLabel: fc.verdictLabel,
              recommendation: fc.recommendation,
              confidence: fc.confidence,
              computedAt: nowIso,
            },
          });

        fetchedCount += 1;
      } catch (err) {
        errors.push({
          city: cand.name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    await db
      .update(ingestionRuns)
      .set({
        status: errors.length === 0 ? "success" : fetchedCount > 0 ? "partial" : "failed",
        destinationsProcessed: fetchedCount,
        summaryJson: JSON.stringify({
          action: "fetch-top4-alternatives",
          targetId: id,
          creditsUsed,
          errors,
        }),
        finishedAt: new Date().toISOString(),
      })
      .where(eq(ingestionRuns.id, runId));

    const updatedAll = await getAllDestinationSummaries();
    const updatedTarget = updatedAll.find((d) => d.id === id) ?? target;
    const updatedTop4 = rankCatalogCandidates({
      target: updatedTarget,
      catalog: INDIA_CATALOG,
      trackedDestinations: updatedAll,
      dayOffset,
      benchmark: CROWD_BENCHMARK,
      limit: 4,
    });

    return NextResponse.json({
      catalogSize: INDIA_CATALOG.length,
      fetchedCount,
      creditsUsed,
      errors,
      alternatives: updatedTop4,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch alternatives" },
      { status: 500 }
    );
  }
}
