import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { seedDatabase } from "@/db/seed";
import { ensureDbSchema } from "@/db/bootstrap";
import {
  apiUsageLog,
  crowdForecasts,
  dailySnapshots,
  destinations,
  ingestionRuns,
  userDestinations,
  venues,
} from "@/db/schema";
import { getAllQuotaSummaries } from "@/lib/quota";
import { getEnv } from "@/lib/config";
import type {
  Confidence,
  CurvePoint,
  ScoreBreakdown,
  Verdict,
} from "@/lib/scoring/engine";

import fallbackHolidays from "@/data/holidays_fallback.json";
import catalogData from "@/data/india_destinations_catalog.json";

const CATALOG_COORDS = new Map<string, { lat: number; lon: number }>(
  (catalogData as Array<{ id: string; lat: number; lon: number }>).map((c) => [
    c.id,
    { lat: c.lat, lon: c.lon },
  ])
);

const FALLBACK_COORDS: Record<string, { lat: number; lon: number }> = {
  goa: { lat: 15.2993, lon: 74.124 },
  gokarna: { lat: 14.5479, lon: 74.3188 },
  coorg: { lat: 12.3375, lon: 75.8069 },
  jaipur: { lat: 26.9124, lon: 75.7873 },
  manali: { lat: 32.2432, lon: 77.1892 },
  shimla: { lat: 31.1048, lon: 77.1734 },
  agra: { lat: 27.1767, lon: 78.0081 },
  allepy: { lat: 9.4981, lon: 76.3388 },
};

const FALLBACK_HOLIDAY_MAP = new Map<string, { name: string; longWeekend: boolean }>(
  fallbackHolidays.IN.map((h) => [h.date, { name: h.name, longWeekend: h.longWeekend }])
);

export function getTodayISTIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function shiftIsoDate(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function diffIsoDays(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T12:00:00Z`).getTime();
  const b = new Date(`${toIso}T12:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

function formatWeekdayIST(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  return dt.toLocaleDateString("en-US", {
    weekday: "short",
    timeZone: "Asia/Kolkata",
  });
}

/**
 * Re-anchors dailyCurve to the current IST calendar date (Day 0 = Today
 * through Day +7) so dates and the +7 horizon automatically roll forward
 * every day even when cached forecasts were computed on an earlier date.
 */
export function ensureSevenDayCurve(
  curve: CurvePoint[],
  todayIso: string = getTodayISTIso()
): CurvePoint[] {
  if (curve.length === 0) return curve;

  const sorted = [...curve].sort((a, b) => a.date.localeCompare(b.date));
  const byDate = new Map<string, CurvePoint>();
  for (const pt of sorted) {
    if (pt.date) byDate.set(pt.date, pt);
  }

  const earliest = sorted[0];
  const latest = sorted[sorted.length - 1];
  const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : latest;
  const stepDays = Math.max(1, diffIsoDays(prev.date, latest.date));
  const dailyDrift = Math.max(
    -4,
    Math.min(4, ((latest.score - prev.score) / stepDays) * 0.5)
  );

  const rolled: CurvePoint[] = [];
  for (let d = 0; d <= 7; d++) {
    const dateIso = shiftIsoDate(todayIso, d);
    const label = d === 0 ? "Today" : formatWeekdayIST(dateIso);
    const existing = byDate.get(dateIso);

    if (existing) {
      rolled.push({
        ...existing,
        dayOffset: d,
        date: dateIso,
        label,
      });
      continue;
    }

    if (earliest.date && dateIso < earliest.date) {
      const hol = FALLBACK_HOLIDAY_MAP.get(dateIso);
      rolled.push({
        dayOffset: d,
        date: dateIso,
        label,
        score: earliest.score,
        isHoliday: Boolean(hol?.longWeekend ?? earliest.isHoliday),
        holidayName: hol?.longWeekend ? hol.name : earliest.holidayName,
        rainProbability: earliest.rainProbability,
        tempC: earliest.tempC,
      });
      continue;
    }

    const daysAhead = Math.max(1, diffIsoDays(latest.date, dateIso));
    const hol = FALLBACK_HOLIDAY_MAP.get(dateIso);
    const holidayBoost = hol?.longWeekend && !latest.isHoliday ? 10 : 0;
    const raw = latest.score + dailyDrift * daysAhead + holidayBoost;

    rolled.push({
      dayOffset: d,
      date: dateIso,
      label,
      score: Math.round(Math.max(0, Math.min(100, raw)) * 10) / 10,
      isHoliday: Boolean(hol?.longWeekend),
      holidayName: hol?.longWeekend ? hol.name : null,
      rainProbability: latest.rainProbability,
      tempC: latest.tempC,
    });
  }

  return rolled;
}

export interface DestinationSummaryDTO {
  id: string;
  name: string;
  state: string;
  category: string;
  tagline: string;
  airportIata: string;
  accentColor: string;
  isOutdoor: boolean;
  lat: number;
  lon: number;
  scoreNow: number;
  scoreDay5: number;
  delta: number;
  velocity24h: number;
  velocityOverride: boolean;
  verdict: Verdict;
  verdictLabel: string;
  recommendation: string;
  confidence: Confidence;
  computedAt: string;
  dailyCurve: CurvePoint[];
  factors: ScoreBreakdown;
  latestDay0Price: number;
  latestDay5Price: number;
  baselineMedianPrice: number;
  latestDay0Hotels: number;
  latestDay5Hotels: number;
  baselineHotelCount: number;
  latestDay5Seats: number | null;
  baselineSeats: number;
  weatherLabel: string | null;
  rainProbability: number | null;
  tempC: number | null;
  dataMode: string;
}

export interface VenueDTO {
  id: string;
  name: string;
  venueType: string;
  address: string;
  liveBusyness: number | null;
  todayPeakBusyness: number | null;
  peakHour: number | null;
  actualPeakBusyness: number | null;
  actualPeakDate: string | null;
  actualPeakCapturedAt: string | null;
  hourlyCurve: number[];
  forecastUpdatedAt: string;
}

export interface SnapshotHistoryPoint {
  snapshotDate: string;
  horizonDays: number;
  availableHotels: number;
  medianHotelPrice: number;
  inboundSeatsRemaining: number | null;
  liveBusynessScore: number | null;
}

export interface DestinationDetailDTO extends DestinationSummaryDTO {
  venues: VenueDTO[];
  history: SnapshotHistoryPoint[];
  originIatas: string[];
  alternatives: DestinationSummaryDTO[];
}

async function ensureSeeded() {
  await ensureDbSchema();
  const rows = await db.select().from(destinations).limit(1);
  if (rows.length === 0) {
    await seedDatabase();
  }
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function resolveCoords(dest: typeof destinations.$inferSelect): {
  lat: number;
  lon: number;
} {
  if (dest.lat && dest.lat !== 0 && dest.lon && dest.lon !== 0) {
    return { lat: dest.lat, lon: dest.lon };
  }
  return (
    CATALOG_COORDS.get(dest.id) ??
    FALLBACK_COORDS[dest.id] ?? { lat: 22.5, lon: 79.0 }
  );
}

/**
 * Fetches destination summaries, optionally scoped to specific IDs
 * so per-user views avoid transferring unused rows from Turso.
 */
async function fetchDestinationSummaries(
  filterIds?: string[]
): Promise<DestinationSummaryDTO[]> {
  await ensureSeeded();
  if (filterIds && filterIds.length === 0) return [];

  const destQuery = filterIds
    ? db
        .select()
        .from(destinations)
        .where(
          and(
            eq(destinations.isActive, true),
            inArray(destinations.id, filterIds)
          )
        )
    : db.select().from(destinations).where(eq(destinations.isActive, true));

  const forecastQuery = filterIds
    ? db
        .select()
        .from(crowdForecasts)
        .where(inArray(crowdForecasts.destinationId, filterIds))
        .orderBy(desc(crowdForecasts.computedForDate))
    : db
        .select()
        .from(crowdForecasts)
        .orderBy(desc(crowdForecasts.computedForDate));

  const snapQuery = filterIds
    ? db
        .select()
        .from(dailySnapshots)
        .where(inArray(dailySnapshots.destinationId, filterIds))
        .orderBy(desc(dailySnapshots.snapshotDate))
    : db
        .select()
        .from(dailySnapshots)
        .orderBy(desc(dailySnapshots.snapshotDate));

  const [destRows, forecastRows, snapRows] = await Promise.all([
    destQuery,
    forecastQuery,
    snapQuery,
  ]);

  const latestForecastByDest = new Map<string, (typeof forecastRows)[number]>();
  for (const f of forecastRows) {
    if (!latestForecastByDest.has(f.destinationId)) {
      latestForecastByDest.set(f.destinationId, f);
    }
  }

  const latestSnapByDest = new Map<
    string,
    { h0?: (typeof snapRows)[number]; h5?: (typeof snapRows)[number] }
  >();
  for (const s of snapRows) {
    const entry = latestSnapByDest.get(s.destinationId) ?? {};
    if (s.horizonDays === 0 && !entry.h0) entry.h0 = s;
    if (s.horizonDays === 5 && !entry.h5) entry.h5 = s;
    latestSnapByDest.set(s.destinationId, entry);
  }

  // Hoist IST date lookup once per request instead of per row
  const todayIso = getTodayISTIso();

  return destRows
    .map((dest) => {
      const f = latestForecastByDest.get(dest.id);
      if (!f) return null;

      const snaps = latestSnapByDest.get(dest.id);
      const rawCurve = safeParseJson<CurvePoint[]>(f.dailyCurveJson, []);
      const dailyCurve = ensureSevenDayCurve(rawCurve, todayIso);
      const factors = safeParseJson<ScoreBreakdown>(
        f.factorsJson,
        {} as ScoreBreakdown
      );
      const isComputedToday = f.computedForDate === todayIso;
      const scoreNow = isComputedToday
        ? f.scoreNow
        : (dailyCurve[0]?.score ?? f.scoreNow);
      const scoreDay5 = isComputedToday
        ? f.scoreDay5
        : (dailyCurve.find((c) => c.dayOffset === 5)?.score ?? f.scoreDay5);
      const { lat, lon } = resolveCoords(dest);

      return {
        id: dest.id,
        name: dest.name,
        state: dest.state,
        category: dest.category,
        tagline: dest.tagline,
        airportIata: dest.airportIata,
        accentColor: dest.accentColor,
        isOutdoor: dest.isOutdoor,
        lat,
        lon,
        scoreNow,
        scoreDay5,
        delta: Math.round((scoreDay5 - scoreNow) * 10) / 10,
        velocity24h: f.velocity24h,
        velocityOverride: f.velocityOverride,
        verdict: f.verdict as Verdict,
        verdictLabel: f.verdictLabel,
        recommendation: f.recommendation,
        confidence: f.confidence as Confidence,
        computedAt: f.computedAt,
        dailyCurve,
        factors,
        latestDay0Price: snaps?.h0?.medianHotelPrice ?? dest.baselineMedianPrice,
        latestDay5Price: snaps?.h5?.medianHotelPrice ?? dest.baselineMedianPrice,
        baselineMedianPrice: dest.baselineMedianPrice,
        latestDay0Hotels: snaps?.h0?.availableHotels ?? dest.baselineHotelCount,
        latestDay5Hotels: snaps?.h5?.availableHotels ?? dest.baselineHotelCount,
        baselineHotelCount: dest.baselineHotelCount,
        latestDay5Seats: snaps?.h5?.inboundSeatsRemaining ?? null,
        baselineSeats: dest.baselineSeats,
        weatherLabel: snaps?.h5?.weatherLabel ?? snaps?.h0?.weatherLabel ?? null,
        rainProbability: snaps?.h5?.rainProbability ?? snaps?.h0?.rainProbability ?? null,
        tempC: snaps?.h5?.tempC ?? snaps?.h0?.tempC ?? null,
        dataMode: snaps?.h5?.dataMode ?? "mock",
      } satisfies DestinationSummaryDTO;
    })
    .filter((item): item is DestinationSummaryDTO => item !== null)
    .sort((a, b) => b.scoreDay5 - a.scoreDay5);
}

export async function getAllDestinationSummaries(): Promise<DestinationSummaryDTO[]> {
  return fetchDestinationSummaries();
}

/**
 * Returns only the destinations tracked by a specific user.
 * New users with zero links receive [] without touching shared cached cities.
 */
export async function getUserDestinationSummaries(
  userId: string
): Promise<DestinationSummaryDTO[]> {
  await ensureSeeded();
  if (!userId) return [];

  const links = await db
    .select({ destinationId: userDestinations.destinationId })
    .from(userDestinations)
    .where(eq(userDestinations.userId, userId));

  if (links.length === 0) return [];
  return fetchDestinationSummaries(links.map((l) => l.destinationId));
}

export async function linkDestinationToUser(
  userId: string,
  destinationId: string
): Promise<void> {
  await ensureDbSchema();
  if (!userId || !destinationId) return;
  await db
    .insert(userDestinations)
    .values({
      userId,
      destinationId,
      addedAt: new Date().toISOString(),
    })
    .onConflictDoNothing();
}

export async function unlinkDestinationFromUser(
  userId: string,
  destinationId: string
): Promise<void> {
  await ensureDbSchema();
  if (!userId || !destinationId) return;
  await db
    .delete(userDestinations)
    .where(
      and(
        eq(userDestinations.userId, userId),
        eq(userDestinations.destinationId, destinationId)
      )
    );
}

export async function getDestinationDetail(
  id: string
): Promise<DestinationDetailDTO | null> {
  await ensureSeeded();
  const all = await getAllDestinationSummaries();
  const summary = all.find((d) => d.id === id);
  if (!summary) return null;

  const [destRow, venueRows, historyRows] = await Promise.all([
    db.select().from(destinations).where(eq(destinations.id, id)).limit(1),
    db.select().from(venues).where(eq(venues.destinationId, id)),
    db
      .select()
      .from(dailySnapshots)
      .where(eq(dailySnapshots.destinationId, id))
      .orderBy(dailySnapshots.snapshotDate),
  ]);

  const alternatives = all
    .filter((d) => d.id !== id && d.verdict === "green")
    .sort((a, b) => {
      // Prioritize same category first, then lowest projected score
      const aCat = a.category === summary.category ? 0 : 1;
      const bCat = b.category === summary.category ? 0 : 1;
      if (aCat !== bCat) return aCat - bCat;
      return a.scoreDay5 - b.scoreDay5;
    })
    .slice(0, 2);

  return {
    ...summary,
    originIatas: destRow[0]
      ? (JSON.parse(destRow[0].originIatasJson) as string[])
      : [],
    venues: venueRows.map((v) => ({
      id: v.id,
      name: v.name,
      venueType: v.venueType,
      address: v.address,
      liveBusyness: v.liveBusyness,
      todayPeakBusyness: v.todayPeakBusyness,
      peakHour: v.peakHour,
      actualPeakBusyness: v.actualPeakBusyness,
      actualPeakDate: v.actualPeakDate,
      actualPeakCapturedAt: v.actualPeakCapturedAt,
      hourlyCurve: JSON.parse(v.weeklyCurveJson) as number[],
      forecastUpdatedAt: v.forecastUpdatedAt,
    })),
    history: historyRows.map((h) => ({
      snapshotDate: h.snapshotDate,
      horizonDays: h.horizonDays,
      availableHotels: h.availableHotels,
      medianHotelPrice: h.medianHotelPrice,
      inboundSeatsRemaining: h.inboundSeatsRemaining,
      liveBusynessScore: h.liveBusynessScore,
    })),
    alternatives,
  };
}

export async function getSystemStatus() {
  await ensureSeeded();
  const env = getEnv();

  const [quotas, runs, recentLogs, snapshotRows, destRows] = await Promise.all([
    getAllQuotaSummaries(),
    db.select().from(ingestionRuns).orderBy(desc(ingestionRuns.startedAt)).limit(10),
    db.select().from(apiUsageLog).orderBy(desc(apiUsageLog.calledAt)).limit(15),
    db.select().from(dailySnapshots),
    db.select().from(destinations),
  ]);

  const countsByDest = new Map<string, number>();
  for (const s of snapshotRows) {
    countsByDest.set(s.destinationId, (countsByDest.get(s.destinationId) ?? 0) + 1);
  }

  return {
    dataMode: env.DATA_MODE,
    keysConfigured: {
      serpapi: Boolean(env.SERPAPI_API_KEY),
      amadeus: Boolean(env.AMADEUS_CLIENT_ID && env.AMADEUS_CLIENT_SECRET),
      besttime: Boolean(env.BESTTIME_API_KEY_PRIVATE),
      openweather: Boolean(env.OPENWEATHER_API_KEY),
      nager: true,
    },
    quotas,
    runs: runs.map((r) => ({
      ...r,
      summary: JSON.parse(r.summaryJson) as Record<string, unknown>,
    })),
    recentLogs,
    destinations: destRows.map((d) => ({
      id: d.id,
      name: d.name,
      category: d.category,
      snapshotCount: countsByDest.get(d.id) ?? 0,
    })),
  };
}
