import { and, desc, eq, ne } from "drizzle-orm";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Lightweight .env loader for standalone CLI runs (won't override existing env vars)
function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}
loadLocalEnv();
import { db } from "../src/db";
import { ensureDbSchema } from "../src/db/bootstrap";
import {
  apiUsageLog,
  crowdForecasts,
  dailySnapshots,
  destinations,
  ingestionRuns,
  venues,
} from "../src/db/schema";
import { getEnv, PILOT_DESTINATIONS } from "../src/lib/config";
import { fetchGoogleHotelsSnapshot } from "../src/lib/providers/serpapi";
import { fetchInboundFlightSeats } from "../src/lib/providers/amadeus";
import {
  fetchBestTimeLive,
  fetchBestTimeWeeklyForecast,
} from "../src/lib/providers/besttime";
import { fetchHolidayWindow } from "../src/lib/providers/nager";
import { fetchFiveDayWeather } from "../src/lib/providers/openweather";
import { computeCrowdScore, type DailySignal } from "../src/lib/scoring/engine";
import { addDays, formatISODate } from "../src/lib/utils";
import { seedDatabase } from "../src/db/seed";

interface IngestOptions {
  dryRun?: boolean;
  mode?: "mock" | "live";
  city?: string;
}

function parseCliArgs(): IngestOptions {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const modeArg = args.find((a) => a.startsWith("--mode="))?.split("=")[1];
  const cityArg = args.find((a) => a.startsWith("--city="))?.split("=")[1];
  return {
    dryRun,
    mode: modeArg === "live" || modeArg === "mock" ? modeArg : undefined,
    city: cityArg,
  };
}

export async function runIngestion(options: IngestOptions = {}) {
  await ensureDbSchema();
  const env = getEnv();
  const mode = options.mode ?? env.DATA_MODE;
  const dryRun = Boolean(options.dryRun);
  const startedAt = new Date().toISOString();
  const runId = `run-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;

  const targets = options.city
    ? PILOT_DESTINATIONS.filter((d) => d.id === options.city)
    : PILOT_DESTINATIONS;

  if (targets.length === 0) {
    throw new Error(`No pilot destination matching "${options.city}"`);
  }

  if (dryRun || mode === "mock") {
    if (!dryRun) {
      await seedDatabase();
    }
    const finishedAt = new Date().toISOString();
    const summary = {
      dryRun,
      mode,
      cities: targets.map((t) => t.id),
      serpapiCreditsUsed: 0,
      note: dryRun
        ? "Dry-run completed. Zero external API calls made."
        : "Mock mode verified existing pilot dataset.",
    };

    await db.insert(ingestionRuns).values({
      id: runId,
      mode: dryRun ? "dry-run" : "mock",
      status: "success",
      destinationsProcessed: targets.length,
      summaryJson: JSON.stringify(summary),
      startedAt,
      finishedAt,
    });

    return { runId, status: "success", summary };
  }

  const today = new Date();
  const todayStr = formatISODate(today);
  const day1Str = formatISODate(addDays(today, 1));
  const day5Str = formatISODate(addDays(today, 5));
  const day6Str = formatISODate(addDays(today, 6));
  const dateWindow = Array.from({ length: 7 }, (_, i) =>
    formatISODate(addDays(today, i))
  );

  const errors: Array<{ city: string; error: string }> = [];
  let processed = 0;
  let serpapiCredits = 0;

  // Insert parent ingestion_runs row FIRST so api_usage_log foreign keys succeed
  await db.insert(ingestionRuns).values({
    id: runId,
    mode: "live",
    status: "running",
    destinationsProcessed: 0,
    summaryJson: JSON.stringify({ mode: "live", serpapiCreditsUsed: 0 }),
    startedAt,
    finishedAt: startedAt,
  });

  for (const dest of targets) {
    try {
      const [holidays, weatherRes, day0Hotel, day5Hotel, flightRes] =
        await Promise.all([
          fetchHolidayWindow({
            countryCode: dest.countryCode,
            dates: dateWindow,
          }),
          fetchFiveDayWeather({
            lat: dest.lat,
            lon: dest.lon,
            apiKey: env.OPENWEATHER_API_KEY,
          }),
          fetchGoogleHotelsSnapshot({
            query: dest.serpapiQuery,
            checkInDate: todayStr,
            checkOutDate: day1Str,
            apiKey: env.SERPAPI_API_KEY,
          }),
          fetchGoogleHotelsSnapshot({
            query: dest.serpapiQuery,
            checkInDate: day5Str,
            checkOutDate: day6Str,
            apiKey: env.SERPAPI_API_KEY,
          }),
          fetchInboundFlightSeats({
            destinationIata: dest.airportIata,
            originIatas: dest.originIatas,
            departureDate: day5Str,
            clientId: env.AMADEUS_CLIENT_ID,
            clientSecret: env.AMADEUS_CLIENT_SECRET,
            env: env.AMADEUS_ENV,
          }),
        ]);

      serpapiCredits += day0Hotel.creditsUsed + day5Hotel.creditsUsed;

      // Log usage
      const nowIso = new Date().toISOString();
      await db.insert(apiUsageLog).values([
        {
          id: `${runId}-${dest.id}-serp0`,
          runId,
          provider: "serpapi",
          endpoint: "google_hotels (Day 0)",
          statusCode: day0Hotel.statusCode,
          creditsUsed: day0Hotel.creditsUsed,
          dataMode: "live",
          calledAt: nowIso,
        },
        {
          id: `${runId}-${dest.id}-serp5`,
          runId,
          provider: "serpapi",
          endpoint: "google_hotels (Day +5)",
          statusCode: day5Hotel.statusCode,
          creditsUsed: day5Hotel.creditsUsed,
          dataMode: "live",
          calledAt: nowIso,
        },
        {
          id: `${runId}-${dest.id}-nager`,
          runId,
          provider: "nager",
          endpoint: "LongWeekend/NextPublicHolidays",
          statusCode: 200,
          creditsUsed: 0,
          dataMode: "live",
          calledAt: nowIso,
        },
      ]);

      if (flightRes.creditsUsed > 0) {
        await db.insert(apiUsageLog).values({
          id: `${runId}-${dest.id}-amadeus`,
          runId,
          provider: "amadeus",
          endpoint: "flight-availabilities",
          statusCode: 200,
          creditsUsed: flightRes.creditsUsed,
          dataMode: "live",
          calledAt: nowIso,
        });
      }

      if (weatherRes.creditsUsed > 0) {
        await db.insert(apiUsageLog).values({
          id: `${runId}-${dest.id}-weather`,
          runId,
          provider: "openweather",
          endpoint: "data/2.5/forecast",
          statusCode: 200,
          creditsUsed: weatherRes.creditsUsed,
          dataMode: "live",
          calledAt: nowIso,
        });
      }

      // Fetch real BestTime weekly forecast (cached 30 days) + live busyness
      // IMPORTANT: Never mix seeded mock venue values (besttimeVenueId === null) into live scores
      const venueRows = await db
        .select()
        .from(venues)
        .where(eq(venues.destinationId, dest.id));

      const predictedPeakValues: number[] = [];
      const actualPeakValues: number[] = [];
      let peakLiveAttempted = false;
      const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
      const istHour = Number(
        new Intl.DateTimeFormat("en-US", {
          hour: "numeric",
          hour12: false,
          timeZone: "Asia/Kolkata",
        }).format(new Date())
      );

      for (const v of venueRows) {
        let venueId = v.besttimeVenueId;
        let predictedPeak: number | null =
          v.besttimeVenueId != null ? v.todayPeakBusyness : null;
        let peakHour: number | null =
          v.besttimeVenueId != null ? v.peakHour : null;
        let actualPeakToday: number | null =
          v.besttimeVenueId != null && v.actualPeakDate === todayStr
            ? v.actualPeakBusyness
            : null;
        const alreadyAttemptedToday = v.actualPeakDate === todayStr;

        const isStale =
          !v.besttimeVenueId ||
          Date.now() - new Date(v.forecastUpdatedAt).getTime() > THIRTY_DAYS_MS;

        // 1. Morning / stale cache: fetch 7-day curve once every 30 days (0 daily credits)
        if (isStale) {
          const wk = await fetchBestTimeWeeklyForecast({
            venueName: v.name,
            venueAddress: v.address,
            apiKeyPrivate: env.BESTTIME_API_KEY_PRIVATE,
          });
          if (wk.creditsUsed > 0) {
            await db.insert(apiUsageLog).values({
              id: `${runId}-${v.id}-bt-wk`,
              runId,
              provider: "besttime",
              endpoint: "forecasts (weekly curve)",
              statusCode: wk.todayPeakBusyness != null ? 200 : 204,
              creditsUsed: wk.creditsUsed,
              dataMode: "live",
              calledAt: nowIso,
            });
          }
          if (wk.venueId) venueId = wk.venueId;
          if (wk.todayPeakBusyness != null && wk.todayHourlyCurve) {
            predictedPeak = wk.todayPeakBusyness;
            peakHour = wk.peakHour;
            await db
              .update(venues)
              .set({
                besttimeVenueId: venueId,
                todayPeakBusyness: wk.todayPeakBusyness,
                peakHour: wk.peakHour,
                weeklyCurveJson: JSON.stringify(wk.todayHourlyCurve),
                forecastUpdatedAt: nowIso,
              })
              .where(eq(venues.id, v.id));
          }
        }

        // 2. Peak-hour capture (ONCE per venue per day, locked until tomorrow morning!)
        const targetPeakHour = peakHour ?? 18;
        const isAtOrAfterPeak = istHour >= targetPeakHour;

        if (isAtOrAfterPeak && !alreadyAttemptedToday && venueId) {
          peakLiveAttempted = true;
          const bt = await fetchBestTimeLive({
            venueName: v.name,
            venueAddress: v.address,
            venueId,
            apiKeyPrivate: env.BESTTIME_API_KEY_PRIVATE,
          });
          if (bt.creditsUsed > 0) {
            await db.insert(apiUsageLog).values({
              id: `${runId}-${v.id}-bt-peak`,
              runId,
              provider: "besttime",
              endpoint: `forecasts/live (peak @${targetPeakHour}:00)`,
              statusCode: bt.liveBusyness != null ? 200 : 204,
              creditsUsed: bt.creditsUsed,
              dataMode: "live",
              calledAt: nowIso,
            });
          }
          actualPeakToday = bt.liveBusyness ?? null;
          await db
            .update(venues)
            .set({
              besttimeVenueId: bt.venueId ?? venueId,
              liveBusyness: bt.liveBusyness ?? v.liveBusyness,
              actualPeakBusyness: actualPeakToday,
              actualPeakDate: todayStr,
              actualPeakCapturedAt: nowIso,
            })
            .where(eq(venues.id, v.id));
        } else if (alreadyAttemptedToday) {
          peakLiveAttempted = true;
        }

        if (predictedPeak != null) predictedPeakValues.push(predictedPeak);
        if (actualPeakToday != null) actualPeakValues.push(actualPeakToday);
      }

      const avg = (arr: number[]) =>
        arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

      const todayPeakBusyness = avg(predictedPeakValues);
      const actualPeakBusyness = avg(actualPeakValues);
      const liveBusyness = actualPeakBusyness;

      // Look up previous Day+5 snapshot with matching dataMode so mock seed rows never skew live velocity
      const prevRows = await db
        .select()
        .from(dailySnapshots)
        .where(
          and(
            eq(dailySnapshots.destinationId, dest.id),
            eq(dailySnapshots.horizonDays, 5),
            eq(dailySnapshots.dataMode, "live"),
            ne(dailySnapshots.snapshotDate, todayStr)
          )
        )
        .orderBy(desc(dailySnapshots.snapshotDate))
        .limit(1);

      const prevSnap = prevRows[0];
      const hoursSincePrev = prevSnap
        ? (Date.now() - new Date(prevSnap.capturedAt).getTime()) / (1000 * 60 * 60)
        : null;

      const prevForecastRows = await db
        .select()
        .from(crowdForecasts)
        .where(eq(crowdForecasts.destinationId, dest.id))
        .orderBy(desc(crowdForecasts.computedForDate))
        .limit(1);

      const histCountRows = await db
        .select({ date: dailySnapshots.snapshotDate })
        .from(dailySnapshots)
        .where(eq(dailySnapshots.destinationId, dest.id));
      const uniqueDays = new Set(histCountRows.map((r) => r.date)).size + 1;

      const dailySignals: DailySignal[] = Array.from({ length: 6 }, (_, d) => {
        const date = dateWindow[d];
        const hol = holidays[d];
        const nextHol = holidays[d + 1];
        const wx = weatherRes.days.find((w) => w.date === date);
        return {
          dayOffset: d,
          date,
          isHolidayOrLongWeekend: Boolean(hol?.isHolidayOrLongWeekend),
          isDayBeforeHoliday:
            !hol?.isHolidayOrLongWeekend && Boolean(nextHol?.isHolidayOrLongWeekend),
          holidayName: hol?.holidayName ?? null,
          rainProbability: wx?.rainProbability ?? null,
          tempC: wx?.tempC ?? null,
        };
      });

      const day0Wx = weatherRes.days[0];
      const day5Wx = weatherRes.days[weatherRes.days.length - 1];
      const day5Hol = holidays[5];

      // Store Day 0 & Day +5 snapshots
      await db
        .insert(dailySnapshots)
        .values({
          id: `${dest.id}-${todayStr}-h0`,
          destinationId: dest.id,
          snapshotDate: todayStr,
          targetDate: todayStr,
          horizonDays: 0,
          availableHotels: day0Hotel.availableHotels,
          medianHotelPrice: day0Hotel.medianPrice || dest.baselineMedianPrice,
          priceCurrency: day0Hotel.currency,
          inboundSeatsRemaining: null,
          flightsChecked: null,
          liveBusynessScore: liveBusyness,
          todayPeakBusynessScore: todayPeakBusyness,
          isLongWeekend: Boolean(holidays[0]?.isHolidayOrLongWeekend),
          holidayName: holidays[0]?.holidayName ?? null,
          rainProbability: day0Wx?.rainProbability ?? null,
          tempC: day0Wx?.tempC ?? null,
          weatherLabel: day0Wx?.label ?? null,
          dataMode: "live",
          capturedAt: nowIso,
        })
        .onConflictDoUpdate({
          target: [
            dailySnapshots.destinationId,
            dailySnapshots.snapshotDate,
            dailySnapshots.horizonDays,
          ],
          set: {
            availableHotels: day0Hotel.availableHotels,
            medianHotelPrice: day0Hotel.medianPrice || dest.baselineMedianPrice,
            liveBusynessScore: liveBusyness,
            todayPeakBusynessScore: todayPeakBusyness,
            dataMode: "live",
            capturedAt: nowIso,
          },
        });

      await db
        .insert(dailySnapshots)
        .values({
          id: `${dest.id}-${todayStr}-h5`,
          destinationId: dest.id,
          snapshotDate: todayStr,
          targetDate: day5Str,
          horizonDays: 5,
          availableHotels: day5Hotel.availableHotels,
          medianHotelPrice: day5Hotel.medianPrice || dest.baselineMedianPrice,
          priceCurrency: day5Hotel.currency,
          inboundSeatsRemaining: flightRes.seatsRemaining,
          flightsChecked: flightRes.flightsChecked,
          liveBusynessScore: null,
          todayPeakBusynessScore: null,
          isLongWeekend: Boolean(day5Hol?.isHolidayOrLongWeekend),
          holidayName: day5Hol?.holidayName ?? null,
          rainProbability: day5Wx?.rainProbability ?? null,
          tempC: day5Wx?.tempC ?? null,
          weatherLabel: day5Wx?.label ?? null,
          dataMode: "live",
          capturedAt: nowIso,
        })
        .onConflictDoUpdate({
          target: [
            dailySnapshots.destinationId,
            dailySnapshots.snapshotDate,
            dailySnapshots.horizonDays,
          ],
          set: {
            availableHotels: day5Hotel.availableHotels,
            medianHotelPrice: day5Hotel.medianPrice || dest.baselineMedianPrice,
            inboundSeatsRemaining: flightRes.seatsRemaining,
            flightsChecked: flightRes.flightsChecked,
            dataMode: "live",
            capturedAt: nowIso,
          },
        });

      const destDbRow = await db
        .select()
        .from(destinations)
        .where(eq(destinations.id, dest.id))
        .limit(1);

      const forecast = computeCrowdScore({
        baselineHotelCount:
          destDbRow[0]?.baselineHotelCount ?? dest.baselineHotelCount,
        baselineMedianPrice:
          destDbRow[0]?.baselineMedianPrice ?? dest.baselineMedianPrice,
        baselineSeats: destDbRow[0]?.baselineSeats ?? dest.baselineSeats,
        isOutdoor: dest.isOutdoor,
        day0AvailableHotels: day0Hotel.availableHotels,
        day0MedianPrice: day0Hotel.medianPrice || dest.baselineMedianPrice,
        liveBusyness,
        todayPeakBusyness,
        actualPeakBusyness,
        peakLiveAttempted,
        day5AvailableHotels: day5Hotel.availableHotels,
        day5MedianPrice: day5Hotel.medianPrice || dest.baselineMedianPrice,
        day5SeatsRemaining: flightRes.seatsRemaining,
        prevDay5AvailableHotels: prevSnap?.availableHotels ?? null,
        hoursSincePrevSnapshot: hoursSincePrev,
        prevVelocity24h: prevForecastRows[0]?.velocity24h ?? null,
        dailySignals,
        historicalSnapshotDays: uniqueDays,
      });

      await db
        .insert(crowdForecasts)
        .values({
          id: `${dest.id}-${todayStr}`,
          destinationId: dest.id,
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
        })
        .onConflictDoUpdate({
          target: [crowdForecasts.destinationId, crowdForecasts.computedForDate],
          set: {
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
          },
        });

      processed += 1;
    } catch (err) {
      errors.push({
        city: dest.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const finishedAt = new Date().toISOString();
  const status =
    errors.length === 0 ? "success" : processed > 0 ? "partial" : "failed";
  const summary = {
    mode: "live",
    serpapiCreditsUsed: serpapiCredits,
    errors,
  };

  await db
    .update(ingestionRuns)
    .set({
      status,
      destinationsProcessed: processed,
      summaryJson: JSON.stringify(summary),
      finishedAt,
    })
    .where(eq(ingestionRuns.id, runId));

  return { runId, status, processed, summary };
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].endsWith("ingest.ts");

if (isDirectRun) {
  runIngestion(parseCliArgs())
    .then((res) => {
      console.log("Ingestion finished:", JSON.stringify(res, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("Ingestion failed:", err);
      process.exit(1);
    });
}
