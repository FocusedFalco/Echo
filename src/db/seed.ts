import { eq } from "drizzle-orm";
import { db } from "./index";
import { ensureDbSchema } from "./bootstrap";
import {
  apiUsageLog,
  crowdForecasts,
  dailySnapshots,
  destinations,
  ingestionRuns,
  venues,
} from "./schema";
import { PILOT_DESTINATIONS } from "@/lib/config";
import {
  computeCrowdScore,
  type DailySignal,
} from "@/lib/scoring/engine";
import { addDays, formatISODate } from "@/lib/utils";
import fallbackHolidays from "@/data/holidays_fallback.json";

interface CityProfile {
  day0Hotels: number;
  day0Price: number;
  day5HotelsToday: number;
  day5HotelsYesterday: number;
  day5Price: number;
  day5Seats: number;
  liveBusyness: number;
  todayPeak: number;
  rainProb: number;
  tempC: number;
  weatherLabel: string;
  curveShape: "beach" | "market" | "heritage" | "nature";
  holidayBoostOnWindow: boolean;
}

const PROFILES: Record<string, CityProfile> = {
  goa: {
    day0Hotels: 13,
    day0Price: 5100,
    day5HotelsToday: 7,
    day5HotelsYesterday: 9,
    day5Price: 7300,
    day5Seats: 14,
    liveBusyness: 52,
    todayPeak: 78,
    rainProb: 5,
    tempC: 29,
    weatherLabel: "Sunny & Clear",
    curveShape: "beach",
    holidayBoostOnWindow: true,
  },
  manali: {
    day0Hotels: 11,
    day0Price: 4300,
    day5HotelsToday: 8,
    day5HotelsYesterday: 10,
    day5Price: 5600,
    day5Seats: 6,
    liveBusyness: 48,
    todayPeak: 72,
    rainProb: 12,
    tempC: 6,
    weatherLabel: "Crisp & Clear",
    curveShape: "market",
    holidayBoostOnWindow: true,
  },
  jaipur: {
    day0Hotels: 14,
    day0Price: 3900,
    day5HotelsToday: 11,
    day5HotelsYesterday: 12,
    day5Price: 4650,
    day5Seats: 24,
    liveBusyness: 44,
    todayPeak: 66,
    rainProb: 5,
    tempC: 22,
    weatherLabel: "Pleasant & Sunny",
    curveShape: "heritage",
    holidayBoostOnWindow: true,
  },
  coorg: {
    day0Hotels: 17,
    day0Price: 3850,
    day5HotelsToday: 15,
    day5HotelsYesterday: 16,
    day5Price: 4200,
    day5Seats: 18,
    liveBusyness: 28,
    todayPeak: 46,
    rainProb: 45,
    tempC: 20,
    weatherLabel: "Misty Showers",
    curveShape: "nature",
    holidayBoostOnWindow: false,
  },
  gokarna: {
    day0Hotels: 18,
    day0Price: 2700,
    day5HotelsToday: 16,
    day5HotelsYesterday: 16,
    day5Price: 3050,
    day5Seats: 28,
    liveBusyness: 24,
    todayPeak: 42,
    rainProb: 10,
    tempC: 28,
    weatherLabel: "Breezy & Clear",
    curveShape: "beach",
    holidayBoostOnWindow: false,
  },
};

function buildHourlyCurve(peak: number, shape: CityProfile["curveShape"]): number[] {
  const templates: Record<CityProfile["curveShape"], number[]> = {
    beach: [10, 6, 4, 4, 5, 10, 22, 34, 44, 52, 60, 66, 70, 68, 72, 82, 95, 100, 92, 80, 68, 52, 34, 18],
    market: [6, 4, 3, 3, 4, 8, 16, 28, 42, 58, 72, 80, 76, 70, 74, 82, 92, 100, 96, 86, 66, 42, 22, 10],
    heritage: [2, 2, 2, 2, 2, 5, 12, 26, 52, 78, 92, 100, 90, 78, 84, 94, 86, 62, 36, 22, 14, 8, 4, 2],
    nature: [2, 2, 2, 2, 4, 12, 30, 52, 70, 86, 95, 100, 90, 82, 86, 92, 78, 50, 26, 12, 6, 4, 2, 2],
  };
  return templates[shape].map((v) => Math.round((v / 100) * peak));
}

function getHolidayMap(): Map<string, { name: string; longWeekend: boolean }> {
  const map = new Map<string, { name: string; longWeekend: boolean }>();
  for (const h of fallbackHolidays.IN) {
    map.set(h.date, { name: h.name, longWeekend: h.longWeekend });
  }
  return map;
}

export async function seedDatabase(options: { force?: boolean } = {}) {
  await ensureDbSchema();

  if (!options.force) {
    const existing = await db.select().from(destinations).limit(1);
    if (existing.length > 0) {
      return { seeded: false, reason: "already-populated" };
    }
  }

  const today = new Date();
  today.setHours(9, 0, 0, 0);
  const holidayMap = getHolidayMap();
  const nowIso = new Date().toISOString();

  // Upsert destinations & venues
  for (const dest of PILOT_DESTINATIONS) {
    const profile = PROFILES[dest.id];
    await db
      .insert(destinations)
      .values({
        id: dest.id,
        name: dest.name,
        state: dest.state,
        countryCode: dest.countryCode,
        category: dest.category,
        tagline: dest.tagline,
        airportIata: dest.airportIata,
        originIatasJson: JSON.stringify(dest.originIatas),
        baselineHotelCount: dest.baselineHotelCount,
        baselineMedianPrice: dest.baselineMedianPrice,
        baselineSeats: dest.baselineSeats,
        isOutdoor: dest.isOutdoor,
        lat: dest.lat,
        lon: dest.lon,
        accentColor: dest.accentColor,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: destinations.id,
        set: {
          name: dest.name,
          state: dest.state,
          category: dest.category,
          tagline: dest.tagline,
          airportIata: dest.airportIata,
          originIatasJson: JSON.stringify(dest.originIatas),
          baselineHotelCount: dest.baselineHotelCount,
          baselineMedianPrice: dest.baselineMedianPrice,
          baselineSeats: dest.baselineSeats,
          isOutdoor: dest.isOutdoor,
          accentColor: dest.accentColor,
        },
      });

    for (let i = 0; i < dest.venues.length; i++) {
      const v = dest.venues[i];
      const offset = i === 0 ? 4 : -8;
      const venueLive = Math.max(8, Math.min(98, profile.liveBusyness + offset));
      const venuePeak = Math.max(18, Math.min(100, profile.todayPeak + offset));
      await db
        .insert(venues)
        .values({
          id: v.id,
          destinationId: dest.id,
          name: v.name,
          venueType: v.venueType,
          address: v.address,
          besttimeVenueId: null,
          liveBusyness: venueLive,
          todayPeakBusyness: venuePeak,
          weeklyCurveJson: JSON.stringify(
            buildHourlyCurve(venuePeak, profile.curveShape)
          ),
          forecastUpdatedAt: nowIso,
        })
        .onConflictDoUpdate({
          target: venues.id,
          set: {
            liveBusyness: venueLive,
            todayPeakBusyness: venuePeak,
            weeklyCurveJson: JSON.stringify(
              buildHourlyCurve(venuePeak, profile.curveShape)
            ),
            forecastUpdatedAt: nowIso,
          },
        });
    }
  }

  // Seed 14 days of snapshots (daysAgo = 13 .. 0)
  for (const dest of PILOT_DESTINATIONS) {
    const profile = PROFILES[dest.id];
    for (let daysAgo = 13; daysAgo >= 0; daysAgo--) {
      const snapDateObj = addDays(today, -daysAgo);
      const snapDate = formatISODate(snapDateObj);
      const target5Date = formatISODate(addDays(snapDateObj, 5));
      const capturedAt = new Date(
        snapDateObj.getTime() + 9 * 60 * 60 * 1000
      ).toISOString();

      // Smooth ramp across the 14 days leading up to today
      const progress = (13 - daysAgo) / 13;
      const wave = Math.sin(daysAgo * 0.9) * 0.8;

      const day0Hotels =
        daysAgo === 0
          ? profile.day0Hotels
          : Math.max(
              4,
              Math.min(
                dest.baselineHotelCount,
                Math.round(
                  dest.baselineHotelCount -
                    (dest.baselineHotelCount - profile.day0Hotels) * (0.45 + 0.55 * progress) +
                    wave
                )
              )
            );
      const day0Price =
        daysAgo === 0
          ? profile.day0Price
          : Math.round(
              dest.baselineMedianPrice +
                (profile.day0Price - dest.baselineMedianPrice) * (0.4 + 0.6 * progress)
            );

      const day5Hotels =
        daysAgo === 0
          ? profile.day5HotelsToday
          : daysAgo === 1
          ? profile.day5HotelsYesterday
          : Math.max(
              4,
              Math.min(
                dest.baselineHotelCount,
                Math.round(
                  dest.baselineHotelCount -
                    (dest.baselineHotelCount - profile.day5HotelsYesterday) *
                      (0.35 + 0.65 * progress) +
                    wave
                )
              )
            );
      const day5Price =
        daysAgo === 0
          ? profile.day5Price
          : Math.round(
              dest.baselineMedianPrice +
                (profile.day5Price - dest.baselineMedianPrice) * (0.35 + 0.65 * progress)
            );

      const day5Seats =
        daysAgo === 0
          ? profile.day5Seats
          : Math.max(
              4,
              Math.min(
                dest.baselineSeats,
                Math.round(
                  dest.baselineSeats -
                    (dest.baselineSeats - profile.day5Seats) * (0.3 + 0.7 * progress)
                )
              )
            );

      const hol5 = holidayMap.get(target5Date);
      const isHol5 = Boolean(hol5?.longWeekend) && profile.holidayBoostOnWindow;

      await db
        .insert(dailySnapshots)
        .values({
          id: `${dest.id}-${snapDate}-h0`,
          destinationId: dest.id,
          snapshotDate: snapDate,
          targetDate: snapDate,
          horizonDays: 0,
          availableHotels: day0Hotels,
          medianHotelPrice: day0Price,
          priceCurrency: "INR",
          inboundSeatsRemaining: Math.min(dest.baselineSeats, day5Seats + 8),
          flightsChecked: dest.originIatas.length * 3,
          liveBusynessScore:
            daysAgo === 0
              ? profile.liveBusyness
              : Math.max(12, Math.round(profile.liveBusyness * (0.65 + 0.35 * progress) + wave * 3)),
          todayPeakBusynessScore:
            daysAgo === 0
              ? profile.todayPeak
              : Math.max(20, Math.round(profile.todayPeak * (0.7 + 0.3 * progress) + wave * 3)),
          isLongWeekend: false,
          holidayName: null,
          rainProbability: profile.rainProb,
          tempC: profile.tempC,
          weatherLabel: profile.weatherLabel,
          dataMode: "mock",
          capturedAt,
        })
        .onConflictDoUpdate({
          target: [
            dailySnapshots.destinationId,
            dailySnapshots.snapshotDate,
            dailySnapshots.horizonDays,
          ],
          set: {
            availableHotels: day0Hotels,
            medianHotelPrice: day0Price,
            liveBusynessScore:
              daysAgo === 0
                ? profile.liveBusyness
                : Math.max(12, Math.round(profile.liveBusyness * (0.65 + 0.35 * progress) + wave * 3)),
            todayPeakBusynessScore:
              daysAgo === 0
                ? profile.todayPeak
                : Math.max(20, Math.round(profile.todayPeak * (0.7 + 0.3 * progress) + wave * 3)),
            capturedAt,
          },
        });

      await db
        .insert(dailySnapshots)
        .values({
          id: `${dest.id}-${snapDate}-h5`,
          destinationId: dest.id,
          snapshotDate: snapDate,
          targetDate: target5Date,
          horizonDays: 5,
          availableHotels: day5Hotels,
          medianHotelPrice: day5Price,
          priceCurrency: "INR",
          inboundSeatsRemaining: day5Seats,
          flightsChecked: dest.originIatas.length * 3,
          liveBusynessScore: null,
          todayPeakBusynessScore: null,
          isLongWeekend: isHol5,
          holidayName: isHol5 ? hol5?.name ?? null : null,
          rainProbability: profile.rainProb,
          tempC: profile.tempC,
          weatherLabel: profile.weatherLabel,
          dataMode: "mock",
          capturedAt,
        })
        .onConflictDoUpdate({
          target: [
            dailySnapshots.destinationId,
            dailySnapshots.snapshotDate,
            dailySnapshots.horizonDays,
          ],
          set: {
            availableHotels: day5Hotels,
            medianHotelPrice: day5Price,
            inboundSeatsRemaining: day5Seats,
            isLongWeekend: isHol5,
            holidayName: isHol5 ? hol5?.name ?? null : null,
            capturedAt,
          },
        });
    }

    // Compute latest forecast for today
    const todayStr = formatISODate(today);
    const dailySignals: DailySignal[] = Array.from({ length: 6 }, (_, d) => {
      const dateStr = formatISODate(addDays(today, d));
      const nextDateStr = formatISODate(addDays(today, d + 1));
      const hol = holidayMap.get(dateStr);
      const nextHol = holidayMap.get(nextDateStr);
      const isHoliday =
        profile.holidayBoostOnWindow && Boolean(hol?.longWeekend);
      const isDayBefore =
        profile.holidayBoostOnWindow && !isHoliday && Boolean(nextHol?.longWeekend);

      return {
        dayOffset: d,
        date: dateStr,
        isHolidayOrLongWeekend: isHoliday,
        isDayBeforeHoliday: isDayBefore,
        holidayName: isHoliday ? hol?.name ?? null : null,
        rainProbability:
          d === 5 ? profile.rainProb : Math.max(0, profile.rainProb + (d % 2 === 0 ? -2 : 4)),
        tempC: profile.tempC,
      };
    });

    const forecast = computeCrowdScore({
      baselineHotelCount: dest.baselineHotelCount,
      baselineMedianPrice: dest.baselineMedianPrice,
      baselineSeats: dest.baselineSeats,
      isOutdoor: dest.isOutdoor,
      day0AvailableHotels: profile.day0Hotels,
      day0MedianPrice: profile.day0Price,
      liveBusyness: profile.liveBusyness,
      todayPeakBusyness: profile.todayPeak,
      day5AvailableHotels: profile.day5HotelsToday,
      day5MedianPrice: profile.day5Price,
      day5SeatsRemaining: profile.day5Seats,
      prevDay5AvailableHotels: profile.day5HotelsYesterday,
      hoursSincePrevSnapshot: 24,
      dailySignals,
      historicalSnapshotDays: 14,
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
  }

  // Record a seed ingestion run so /status looks informative immediately
  const seedRunId = "seed-initial-run";
  await db
    .insert(ingestionRuns)
    .values({
      id: seedRunId,
      mode: "mock",
      status: "success",
      destinationsProcessed: PILOT_DESTINATIONS.length,
      summaryJson: JSON.stringify({
        note: "Seeded 14-day pilot dataset for Goa, Jaipur, Manali, Coorg & Gokarna (zero live API credits used).",
        serpapiCreditsUsed: 0,
      }),
      startedAt: nowIso,
      finishedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: ingestionRuns.id,
      set: { finishedAt: nowIso },
    });

  // Remove stale seed mock logs before adding fresh one
  await db.delete(apiUsageLog).where(eq(apiUsageLog.runId, seedRunId));
  await db.insert(apiUsageLog).values({
    id: `${seedRunId}-nager`,
    runId: seedRunId,
    provider: "nager",
    endpoint: "/api/v3/LongWeekend/2026/IN (fallback)",
    statusCode: 200,
    creditsUsed: 0,
    dataMode: "mock",
    calledAt: nowIso,
  });

  return { seeded: true, destinations: PILOT_DESTINATIONS.length };
}

// Allow running via `npm run db:seed`
const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].endsWith("seed.ts");

if (isDirectRun) {
  seedDatabase({ force: true })
    .then((res) => {
      console.log("Seed complete:", res);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
