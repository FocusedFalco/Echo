import { z } from "zod";
import { canConsumeQuota } from "../quota";

const BestTimeLiveSchema = z.object({
  status: z.string().optional(),
  message: z.string().optional(),
  analysis: z
    .object({
      venue_live_busyness: z.number().optional(),
      venue_forecasted_busyness: z.number().optional(),
      venue_live_busyness_available: z.boolean().optional(),
    })
    .optional(),
  venue_info: z
    .object({
      venue_id: z.string().optional(),
    })
    .optional(),
});

const BestTimeForecastSchema = z.object({
  status: z.string().optional(),
  message: z.string().optional(),
  venue_info: z
    .object({
      venue_id: z.string().optional(),
      venue_name: z.string().optional(),
      venue_address: z.string().optional(),
    })
    .optional(),
  analysis: z
    .array(
      z.object({
        day_info: z
          .object({
            day_int: z.number().optional(), // 0=Monday .. 6=Sunday
            day_max: z.number().optional(),
          })
          .optional(),
        day_raw: z.array(z.number()).optional(), // 24 hourly ints (6am..5am)
      })
    )
    .optional(),
});

export interface BestTimeResult {
  liveBusyness: number | null;
  forecastedNow: number | null;
  venueId: string | null;
  creditsUsed: number;
  message?: string;
}

export interface BestTimeWeeklyResult {
  venueId: string | null;
  todayPeakBusyness: number | null;
  peakHour: number | null; // 0..23 index in midnight-aligned curve
  todayHourlyCurve: number[] | null; // aligned 0..23 (12am..11pm)
  creditsUsed: number;
  message?: string;
}

export function findPeakHour(hourlyCurve: number[]): number | null {
  if (!hourlyCurve || hourlyCurve.length === 0) return null;
  let maxVal = -Infinity;
  let maxIdx = 0;
  for (let i = 0; i < hourlyCurve.length; i++) {
    if (hourlyCurve[i] > maxVal) {
      maxVal = hourlyCurve[i];
      maxIdx = i;
    }
  }
  return maxVal > 0 ? maxIdx : null;
}

/**
 * BestTime returns day_raw starting at 06:00 AM (index 0 = 6am ... index 17 = 11pm ... index 18 = 12am ... index 23 = 5am).
 * Rotate it so index 0 = 12am .. index 23 = 11pm to match our VenueHourlyChart.
 */
function rotateDayRawToMidnight(dayRaw: number[]): number[] {
  if (dayRaw.length !== 24) return dayRaw;
  return [...dayRaw.slice(18), ...dayRaw.slice(0, 18)].map((v) =>
    Math.max(0, Math.min(100, Math.round(v)))
  );
}

/** Convert JS Date.getDay() (0=Sun..6=Sat) to BestTime day_int (0=Mon..6=Sun) */
function getBestTimeDayInt(date = new Date()): number {
  return (date.getDay() + 6) % 7;
}

export async function fetchBestTimeWeeklyForecast(params: {
  venueName: string;
  venueAddress: string;
  apiKeyPrivate?: string;
}): Promise<BestTimeWeeklyResult> {
  if (!params.apiKeyPrivate) {
    return {
      venueId: null,
      todayPeakBusyness: null,
      peakHour: null,
      todayHourlyCurve: null,
      creditsUsed: 0,
      message: "BESTTIME_API_KEY_PRIVATE missing",
    };
  }

  const quota = await canConsumeQuota("besttime", 1);
  if (!quota.allowed) {
    return {
      venueId: null,
      todayPeakBusyness: null,
      peakHour: null,
      todayHourlyCurve: null,
      creditsUsed: 0,
      message: quota.reason,
    };
  }

  const url = new URL("https://besttime.app/api/v1/forecasts");
  url.searchParams.set("api_key_private", params.apiKeyPrivate);
  url.searchParams.set("venue_name", params.venueName);
  url.searchParams.set("venue_address", params.venueAddress);

  const res = await fetch(url.toString(), {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });

  if (!res.ok) {
    return {
      venueId: null,
      todayPeakBusyness: null,
      peakHour: null,
      todayHourlyCurve: null,
      creditsUsed: 1,
      message: `HTTP ${res.status}`,
    };
  }

  const raw = await res.json();
  const parsed = BestTimeForecastSchema.safeParse(raw);
  if (!parsed.success || parsed.data.status !== "OK" || !parsed.data.analysis) {
    return {
      venueId: parsed.success ? parsed.data.venue_info?.venue_id ?? null : null,
      todayPeakBusyness: null,
      peakHour: null,
      todayHourlyCurve: null,
      creditsUsed: 1,
      message: parsed.success ? parsed.data.message ?? parsed.data.status : "Parse error",
    };
  }

  const todayInt = getBestTimeDayInt();
  const todayBlock =
    parsed.data.analysis.find((a) => a.day_info?.day_int === todayInt) ??
    parsed.data.analysis[0];

  const hourlyCurve =
    todayBlock?.day_raw && todayBlock.day_raw.length === 24
      ? rotateDayRawToMidnight(todayBlock.day_raw)
      : null;

  const computedPeak =
    todayBlock?.day_info?.day_max ??
    (hourlyCurve ? Math.max(...hourlyCurve) : null);

  return {
    venueId: parsed.data.venue_info?.venue_id ?? null,
    todayPeakBusyness: computedPeak != null ? Math.max(0, Math.min(100, computedPeak)) : null,
    peakHour: hourlyCurve ? findPeakHour(hourlyCurve) : null,
    todayHourlyCurve: hourlyCurve,
    creditsUsed: 1,
  };
}

export async function fetchBestTimeLive(params: {
  venueName: string;
  venueAddress: string;
  venueId?: string | null;
  apiKeyPrivate?: string;
}): Promise<BestTimeResult> {
  if (!params.apiKeyPrivate) {
    return { liveBusyness: null, forecastedNow: null, venueId: null, creditsUsed: 0 };
  }

  const quota = await canConsumeQuota("besttime", 1);
  if (!quota.allowed) {
    return {
      liveBusyness: null,
      forecastedNow: null,
      venueId: null,
      creditsUsed: 0,
      message: quota.reason,
    };
  }

  const url = new URL("https://besttime.app/api/v1/forecasts/live");
  url.searchParams.set("api_key_private", params.apiKeyPrivate);
  if (params.venueId) {
    url.searchParams.set("venue_id", params.venueId);
  } else {
    url.searchParams.set("venue_name", params.venueName);
    url.searchParams.set("venue_address", params.venueAddress);
  }

  const res = await fetch(url.toString(), {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });

  if (!res.ok) {
    return {
      liveBusyness: null,
      forecastedNow: null,
      venueId: params.venueId ?? null,
      creditsUsed: 1,
      message: `HTTP ${res.status}`,
    };
  }

  const raw = await res.json();
  const parsed = BestTimeLiveSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      liveBusyness: null,
      forecastedNow: null,
      venueId: params.venueId ?? null,
      creditsUsed: 1,
      message: "Parse error",
    };
  }

  return {
    liveBusyness: parsed.data.analysis?.venue_live_busyness_available
      ? parsed.data.analysis?.venue_live_busyness ?? null
      : null,
    forecastedNow: parsed.data.analysis?.venue_forecasted_busyness ?? null,
    venueId: parsed.data.venue_info?.venue_id ?? params.venueId ?? null,
    creditsUsed: 1,
    message: parsed.data.message,
  };
}
