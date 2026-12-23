import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { ensureDbSchema } from "@/db/bootstrap";
import {
  apiUsageLog,
  crowdForecasts,
  dailySnapshots,
  destinations,
  ingestionRuns,
  venues,
} from "@/db/schema";
import { getEnv } from "@/lib/config";
import { canConsumeQuota } from "@/lib/quota";
import { fetchGoogleHotelsSnapshot } from "@/lib/providers/serpapi";
import { fetchBestTimeLive, fetchBestTimeWeeklyForecast } from "@/lib/providers/besttime";
import { INDIA_CATALOG } from "@/lib/data/catalog";
import { fetchHolidayWindow } from "@/lib/providers/nager";
import { computeCrowdScore, type DailySignal } from "@/lib/scoring/engine";
import { addDays, formatISODate } from "@/lib/utils";
import { getDestinationDetail, linkDestinationToUser } from "@/lib/data/queries";

export const dynamic = "force-dynamic";

const DiscoverSchema = z.object({
  query: z.string().trim().min(2, "Enter at least 2 characters").max(60),
  category: z
    .enum(["Beach", "Hill", "Heritage", "Nature", "City"])
    .optional(),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .length(2)
    .default("IN"),
});

const ACCENT_PALETTE = [
  "#6366f1",
  "#0ea5e9",
  "#f97316",
  "#14b8a6",
  "#e11d48",
  "#8b5cf6",
  "#10b981",
];

function slugifyCity(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function titleCase(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

async function geocodePlace(
  query: string,
  countryCode: string
): Promise<{ lat: number; lon: number; countryCode?: string; state?: string } | null> {
  // Primary: Open-Meteo Geocoding (free, keyless, fast, Vercel-friendly)
  const fetchOpenMeteo = async (withCountry: boolean) => {
    const params = new URLSearchParams({
      name: query,
      count: "5",
      format: "json",
    });
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: Array<{
        latitude: number;
        longitude: number;
        country_code?: string;
        admin1?: string;
      }>;
    };
    const results = data.results ?? [];
    if (results.length === 0) return null;
    const hit = withCountry
      ? results.find(
          (r) => r.country_code?.toUpperCase() === countryCode.toUpperCase()
        )
      : results[0];
    if (!hit || !Number.isFinite(hit.latitude) || !Number.isFinite(hit.longitude)) {
      return null;
    }
    return {
      lat: hit.latitude,
      lon: hit.longitude,
      countryCode: hit.country_code?.toUpperCase(),
      state: hit.admin1,
    };
  };

  try {
    const scopedMeteo = await fetchOpenMeteo(true);
    if (scopedMeteo) return scopedMeteo;
    const globalMeteo = await fetchOpenMeteo(false);
    if (globalMeteo) return globalMeteo;
  } catch {
    // Fall through to Nominatim
  }

  // Fallback: OpenStreetMap Nominatim
  try {
    const params = new URLSearchParams({
      q: query,
      format: "json",
      limit: "1",
      addressdetails: "1",
    });
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        headers: { "User-Agent": "EchoCrowdMap/1.0" },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      lat: string;
      lon: string;
      address?: { country_code?: string; state?: string };
    }>;
    const hit = rows[0];
    if (!hit) return null;
    const lat = Number(hit.lat);
    const lon = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return {
      lat,
      lon,
      countryCode: hit.address?.country_code?.toUpperCase(),
      state: hit.address?.state,
    };
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    await ensureDbSchema();
    const body = await request.json();
    const parsed = DiscoverSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid city input" },
        { status: 400 }
      );
    }

    const { countryCode } = parsed.data;
    const cityName = titleCase(parsed.data.query);
    const id = slugifyCity(cityName);
    const catalogMatch = INDIA_CATALOG.find(
      (c) =>
        c.id === id || c.name.toLowerCase() === cityName.toLowerCase()
    );
    const category = parsed.data.category ?? catalogMatch?.terrain ?? "City";

    if (!id) {
      return NextResponse.json(
        { error: "Please enter a valid city name" },
        { status: 400 }
      );
    }

    // If city already exists, return immediately (0 credits!)
    const existing = await db
      .select()
      .from(destinations)
      .where(eq(destinations.id, id))
      .limit(1);

    if (existing.length > 0) {
      if (session.user.id) {
        await linkDestinationToUser(session.user.id, id);
      }
      const detail = await getDestinationDetail(id);
      return NextResponse.json({
        alreadyExists: true,
        id,
        destination: detail,
        creditsUsed: 0,
      });
    }

    const env = getEnv();
    if (!env.SERPAPI_API_KEY) {
      return NextResponse.json(
        {
          error:
            "SERPAPI_API_KEY is not configured in .env. Add it to fetch new cities live.",
        },
        { status: 400 }
      );
    }

    // Guard free-tier quota (2 SerpApi credits for Day 0 + Day +5)
    const quota = await canConsumeQuota("serpapi", 2);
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

    const searchQuery = `Hotels in ${cityName}`;
    const [holidays, day0Hotel, day5Hotel] = await Promise.all([
      fetchHolidayWindow({ countryCode, dates: dateWindow }),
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

    if (day0Hotel.availableHotels === 0 && day5Hotel.availableHotels === 0) {
      return NextResponse.json(
        { error: `No hotels found for "${cityName}". Try adding state or country.` },
        { status: 404 }
      );
    }

    // Smart initial baseline: use Day 0 price & count so any city worldwide scales accurately
    const baselineMedianPrice =
      day0Hotel.medianPrice > 0
        ? day0Hotel.medianPrice
        : day5Hotel.medianPrice > 0
        ? day5Hotel.medianPrice
        : 3500;
    const baselineHotelCount = Math.max(
      day0Hotel.availableHotels,
      day5Hotel.availableHotels,
      10
    );

    const accentColor =
      ACCENT_PALETTE[
        Array.from(id).reduce((sum, ch) => sum + ch.charCodeAt(0), 0) %
          ACCENT_PALETTE.length
      ];
    const isOutdoor = category !== "Heritage" && category !== "City";
    const nowIso = new Date().toISOString();
    const runId = `discover-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;

    // Record parent run FIRST (FK safety)
    await db.insert(ingestionRuns).values({
      id: runId,
      mode: "live",
      status: "success",
      destinationsProcessed: 1,
      summaryJson: JSON.stringify({
        action: "discover-city",
        city: cityName,
        id,
        serpapiCreditsUsed: 2,
      }),
      startedAt: nowIso,
      finishedAt: nowIso,
    });

    await db.insert(apiUsageLog).values([
      {
        id: `${runId}-serp0`,
        runId,
        provider: "serpapi",
        endpoint: `google_hotels (${cityName} Day 0)`,
        statusCode: day0Hotel.statusCode,
        creditsUsed: day0Hotel.creditsUsed,
        dataMode: "live",
        calledAt: nowIso,
      },
      {
        id: `${runId}-serp5`,
        runId,
        provider: "serpapi",
        endpoint: `google_hotels (${cityName} Day +5)`,
        statusCode: day5Hotel.statusCode,
        creditsUsed: day5Hotel.creditsUsed,
        dataMode: "live",
        calledAt: nowIso,
      },
      {
        id: `${runId}-nager`,
        runId,
        provider: "nager",
        endpoint: `LongWeekend/NextPublicHolidays (${countryCode})`,
        statusCode: 200,
        creditsUsed: 0,
        dataMode: "live",
        calledAt: nowIso,
      },
    ]);

    const geocoded = catalogMatch
      ? {
          lat: catalogMatch.lat,
          lon: catalogMatch.lon,
          countryCode: catalogMatch.countryCode,
          state: catalogMatch.state,
        }
      : await geocodePlace(cityName, countryCode);
    const resolvedLat = geocoded?.lat ?? 0;
    const resolvedLon = geocoded?.lon ?? 0;
    const resolvedCountry = geocoded?.countryCode ?? countryCode;
    const resolvedState = geocoded?.state ?? resolvedCountry;

    await db.insert(destinations).values({
      id,
      name: cityName,
      state: resolvedState,
      countryCode: resolvedCountry,
      category,
      tagline: `Live discovered destination • baseline set from today's market`,
      airportIata: "—",
      originIatasJson: "[]",
      baselineHotelCount,
      baselineMedianPrice,
      baselineSeats: 0,
      isOutdoor,
      lat: resolvedLat,
      lon: resolvedLon,
      accentColor,
      isActive: true,
    });

    await db.insert(dailySnapshots).values([
      {
        id: `${id}-${todayStr}-h0`,
        destinationId: id,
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
        id: `${id}-${todayStr}-h5`,
        destinationId: id,
        snapshotDate: todayStr,
        targetDate: day5Str,
        horizonDays: 5,
        availableHotels: day5Hotel.availableHotels,
        medianHotelPrice:
          day5Hotel.medianPrice > 0 ? day5Hotel.medianPrice : baselineMedianPrice,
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
    ]);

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

    // Also fetch a real BestTime anchor venue curve so Current Peak is populated immediately
    let btPeak: number | null = null;
    let btLive: number | null = null;
    let btPeakHour: number | null = null;
    let btVenueId: string | null = null;
    let btVenueName: string | null = null;
    let btCurve: number[] | null = null;

    if (env.BESTTIME_API_KEY_PRIVATE) {
      const catalogMatch = INDIA_CATALOG.find((c) => c.id === id);
      const candidates: Array<{ name: string; address: string }> =
        catalogMatch?.besttimeCandidates && catalogMatch.besttimeCandidates.length > 0
          ? catalogMatch.besttimeCandidates
          : category === "Hill" || category === "Nature"
          ? [
              { name: `Botanical Garden`, address: `${cityName}, ${countryCode}` },
              { name: `${cityName} Lake`, address: `${cityName}, ${countryCode}` },
              { name: `Mall Road`, address: `${cityName}, ${countryCode}` },
              { name: `${cityName} Market`, address: `${cityName}, ${countryCode}` },
              { name: `${cityName} Bus Stand`, address: `${cityName}, ${countryCode}` },
              { name: `${cityName} Railway Station`, address: `${cityName}, ${countryCode}` },
            ]
          : category === "Beach"
          ? [
              { name: `${cityName} Beach`, address: `${cityName}, ${countryCode}` },
              { name: `City Centre Mall`, address: `${cityName}, ${countryCode}` },
              { name: `${cityName} Mall`, address: `${cityName}, ${countryCode}` },
              { name: `${cityName} Market`, address: `${cityName}, ${countryCode}` },
            ]
          : [
              { name: `City Centre Mall`, address: `${cityName}, ${countryCode}` },
              { name: `${cityName} Mall`, address: `${cityName}, ${countryCode}` },
              { name: `${cityName} Railway Station`, address: `${cityName}, ${countryCode}` },
              { name: `${cityName} Bus Stand`, address: `${cityName}, ${countryCode}` },
            ];
      for (const c of candidates) {
        const wk = await fetchBestTimeWeeklyForecast({
          venueName: c.name,
          venueAddress: c.address,
          apiKeyPrivate: env.BESTTIME_API_KEY_PRIVATE,
        });
        if (wk.todayPeakBusyness != null && wk.todayHourlyCurve) {
          btPeak = wk.todayPeakBusyness;
          btPeakHour = wk.peakHour;
          btVenueId = wk.venueId;
          btVenueName = c.name;
          btCurve = wk.todayHourlyCurve;
          const liveRes = await fetchBestTimeLive({
            venueName: c.name,
            venueAddress: c.address,
            venueId: wk.venueId,
            apiKeyPrivate: env.BESTTIME_API_KEY_PRIVATE,
          });
          btLive = liveRes.liveBusyness;
          break;
        }
      }
    }

    if (btVenueId && btVenueName && btCurve) {
      await db.insert(venues).values({
        id: `${id}-anchor-venue`,
        destinationId: id,
        name: btVenueName,
        venueType: "Market",
        address: `${cityName}, ${countryCode}`,
        besttimeVenueId: btVenueId,
        liveBusyness: btLive,
        todayPeakBusyness: btPeak,
        peakHour: btPeakHour,
        actualPeakBusyness: btLive,
        actualPeakDate: btLive != null ? todayStr : null,
        actualPeakCapturedAt: btLive != null ? nowIso : null,
        weeklyCurveJson: JSON.stringify(btCurve),
        forecastUpdatedAt: nowIso,
      });
    }

    const forecast = computeCrowdScore({
      baselineHotelCount,
      baselineMedianPrice,
      baselineSeats: null,
      isOutdoor,
      day0AvailableHotels: day0Hotel.availableHotels,
      day0MedianPrice: baselineMedianPrice,
      todayPeakBusyness: btPeak,
      actualPeakBusyness: btLive,
      peakLiveAttempted: btLive != null,
      day5AvailableHotels: day5Hotel.availableHotels,
      day5MedianPrice:
        day5Hotel.medianPrice > 0 ? day5Hotel.medianPrice : baselineMedianPrice,
      day5SeatsRemaining: null,
      prevDay5AvailableHotels: null,
      hoursSincePrevSnapshot: null,
      dailySignals,
      historicalSnapshotDays: 1,
    });

    await db.insert(crowdForecasts).values({
      id: `${id}-${todayStr}`,
      destinationId: id,
      computedForDate: todayStr,
      scoreNow: forecast.scoreNow,
      scoreDay5: forecast.scoreDay5,
      velocity24h: forecast.velocity24h,
      velocityApplied: forecast.velocityApplied,
      velocityOverride: forecast.velocityOverride,
      dailyCurveJson: JSON.stringify(forecast.dailyCurve),
      factorsJson: JSON.stringify(forecast.factors),
      verdict: forecast.verdict,
      verdictLabel: forecast.verdictLabel,
      recommendation: forecast.recommendation,
      confidence: forecast.confidence,
      computedAt: nowIso,
    });

    if (session.user.id) {
      await linkDestinationToUser(session.user.id, id);
    }

    const detail = await getDestinationDetail(id);
    return NextResponse.json({
      alreadyExists: false,
      id,
      destination: detail,
      creditsUsed: 2,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch city" },
      { status: 500 }
    );
  }
}
