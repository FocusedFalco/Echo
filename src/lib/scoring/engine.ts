export type Verdict = "green" | "yellow" | "red";
export type Confidence = "low" | "medium" | "high";

export interface DailySignal {
  dayOffset: number; // 0..5
  date: string; // YYYY-MM-DD
  isHolidayOrLongWeekend: boolean;
  isDayBeforeHoliday?: boolean;
  holidayName?: string | null;
  rainProbability?: number | null; // 0..100
  tempC?: number | null;
}

export interface CrowdScoreInput {
  // Baseline references (destination-specific)
  baselineHotelCount: number;
  baselineMedianPrice: number;
  baselineSeats?: number | null; // rolling query baseline (never real plane capacity)
  isOutdoor: boolean;

  // Day 0 (tonight / today's peak) signals
  day0AvailableHotels: number;
  day0MedianPrice: number;
  liveBusyness?: number | null; // optional legacy / raw reading (kept for reference only)
  todayPeakBusyness: number | null; // BestTime predicted day_max (0..100)
  actualPeakBusyness?: number | null; // Locked peak-hour live reading once captured
  peakLiveAttempted?: boolean; // true if peak-hour live call ran today

  // Day +5 signals
  day5AvailableHotels: number;
  day5MedianPrice: number;
  day5SeatsRemaining?: number | null; // optional Amadeus sampled seats

  // Previous snapshot for velocity (horizon shift / rolling Day+5)
  prevDay5AvailableHotels?: number | null;
  hoursSincePrevSnapshot?: number | null;
  prevVelocity24h?: number | null;

  // 6-day calendar & weather signals (index 0..5)
  dailySignals: DailySignal[];
  holidayChecked?: boolean; // defaults to true (Nager.Date + fallback)
  weatherChecked?: boolean; // true when OpenWeatherMap data exists
  hotelsLive?: boolean; // defaults to true

  // Historical snapshot count for confidence scoring
  historicalSnapshotDays: number;
}

export interface ScoreBreakdown {
  scoreNowMode: "actual-peak" | "predicted-peak" | "forecast-fallback" | "hotel-fallback";
  liveBusyness: number | null;
  todayPeakBusyness: number | null; // BestTime predicted day_max
  actualPeakBusyness: number | null; // Locked peak-hour live reading
  effectiveTodayPeak: number | null; // Value actually used in Score_now
  peakDelta: number | null; // actualPeak - predictedPeak (calibration signal)
  day0InventoryDepletion: number;
  day0PriceSurge: number;
  day0HotelPressure: number;
  day5InventoryDepletion: number;
  day5PriceSurge: number;
  day5HotelPressure: number;
  day5FlightScarcity: number | null;
  baseDemand5: number;
  velocity24h: number;
  velocityRaw: number;
  velocityApplied: boolean;
  velocityBoost: number;
  velocityOverride: boolean;
  holidayBonus: number;
  holidayLabel: string | null;
  weatherMod: number;
  weatherLabel: string | null;
  confidenceScore: number; // internal 0..100 signal-coverage score
}

export interface CurvePoint {
  dayOffset: number;
  date: string;
  label: string;
  score: number;
  isHoliday: boolean;
  holidayName: string | null;
  rainProbability: number | null;
  tempC: number | null;
}

export interface CrowdScoreResult {
  scoreNow: number;
  scoreDay5: number;
  delta: number;
  velocity24h: number;
  velocityApplied: boolean;
  velocityOverride: boolean;
  verdict: Verdict;
  verdictLabel: string;
  recommendation: string;
  confidence: Confidence;
  factors: ScoreBreakdown;
  dailyCurve: CurvePoint[];
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function computeHotelPressure(
  availableHotels: number,
  medianPrice: number,
  baselineHotelCount: number,
  baselineMedianPrice: number
): {
  inventoryDepletion: number;
  priceSurge: number;
  hotelPressure: number;
} {
  const inventoryDepletion =
    baselineHotelCount > 0
      ? clamp((1 - availableHotels / baselineHotelCount) * 100, 0, 100)
      : 0;

  const priceSurge =
    baselineMedianPrice > 0
      ? clamp((medianPrice / baselineMedianPrice - 1) * 100, 0, 100)
      : 0;

  const hotelPressure = 0.5 * inventoryDepletion + 0.5 * priceSurge;

  return {
    inventoryDepletion: round1(inventoryDepletion),
    priceSurge: round1(priceSurge),
    hotelPressure: round1(hotelPressure),
  };
}

export function computeFlightScarcity(
  seatsRemaining: number | null | undefined,
  baselineSeats: number | null | undefined
): number | null {
  if (
    seatsRemaining == null ||
    baselineSeats == null ||
    !Number.isFinite(seatsRemaining) ||
    baselineSeats <= 0
  ) {
    return null;
  }
  return round1(clamp((1 - seatsRemaining / baselineSeats) * 100, 0, 100));
}

export function computeWeatherModifier(
  isOutdoor: boolean,
  rainProbability: number | null | undefined,
  tempC: number | null | undefined
): { mod: number; label: string | null } {
  if (!isOutdoor || rainProbability == null || !Number.isFinite(rainProbability)) {
    return { mod: 0, label: null };
  }

  if (rainProbability > 70) {
    return { mod: -15, label: "Heavy rain suppresses outdoor crowds" };
  }
  if (rainProbability >= 40) {
    return { mod: -5, label: "Moderate rain risk" };
  }
  const mildTemp = tempC == null || (tempC >= 16 && tempC <= 32);
  if (rainProbability < 15 && mildTemp) {
    return { mod: 5, label: "Ideal clear weather boosts travel" };
  }
  return { mod: 0, label: null };
}

function getDayHolidayBonus(signal: DailySignal | undefined): number {
  if (!signal) return 0;
  if (signal.isHolidayOrLongWeekend) return 20;
  if (signal.isDayBeforeHoliday) return 10;
  return 0;
}

function formatShortDay(dateStr: string, dayOffset: number): string {
  if (dayOffset === 0) return "Today";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return `Day +${dayOffset}`;
  return d.toLocaleDateString("en-US", { weekday: "short" });
}

export function computeCrowdScore(input: CrowdScoreInput): CrowdScoreResult {
  const day0Hotel = computeHotelPressure(
    input.day0AvailableHotels,
    input.day0MedianPrice,
    input.baselineHotelCount,
    input.baselineMedianPrice
  );

  const day5Hotel = computeHotelPressure(
    input.day5AvailableHotels,
    input.day5MedianPrice,
    input.baselineHotelCount,
    input.baselineMedianPrice
  );

  const day5FlightScarcity = computeFlightScarcity(
    input.day5SeatsRemaining,
    input.baselineSeats
  );

  // 1. Score_now — Clean 2-term Today's Peak Crowd Index:
  //    0.60 * EffectiveTodayPeak + 0.40 * HotelPressure(0)
  //    Before peakHour: uses predicted day_max (0 live credits).
  //    At/after peakHour (locked until next morning): uses actual peak-hour reading if available.
  let scoreNowMode: ScoreBreakdown["scoreNowMode"];
  let rawScoreNow: number;
  let effectiveTodayPeak: number | null = null;
  const hasActualPeak =
    input.actualPeakBusyness != null && Number.isFinite(input.actualPeakBusyness);
  const hasPredictedPeak =
    input.todayPeakBusyness != null && Number.isFinite(input.todayPeakBusyness);
  const hasLive = input.liveBusyness != null && Number.isFinite(input.liveBusyness);

  if (hasActualPeak) {
    scoreNowMode = "actual-peak";
    effectiveTodayPeak = round1(clamp(input.actualPeakBusyness!, 0, 100));
    rawScoreNow = 0.6 * effectiveTodayPeak + 0.4 * day0Hotel.hotelPressure;
  } else if (hasPredictedPeak) {
    scoreNowMode = input.peakLiveAttempted ? "forecast-fallback" : "predicted-peak";
    effectiveTodayPeak = round1(clamp(input.todayPeakBusyness!, 0, 100));
    rawScoreNow = 0.6 * effectiveTodayPeak + 0.4 * day0Hotel.hotelPressure;
  } else {
    scoreNowMode = "hotel-fallback";
    rawScoreNow = day0Hotel.hotelPressure;
  }

  const peakDelta =
    hasActualPeak && hasPredictedPeak
      ? round1(clamp(input.actualPeakBusyness!, 0, 100) - clamp(input.todayPeakBusyness!, 0, 100))
      : null;

  const scoreNow = round1(clamp(rawScoreNow, 0, 100));

  // 2. Booking Velocity (guarded against Δhours < 6 spike bug & small counts)
  let velocityRaw = 0;
  let velocity24h = 0;
  let velocityApplied = false;
  const prevAvail = input.prevDay5AvailableHotels;
  const deltaHours = input.hoursSincePrevSnapshot;

  if (
    prevAvail != null &&
    prevAvail > 0 &&
    deltaHours != null &&
    deltaHours >= 6
  ) {
    velocityRaw = (prevAvail - input.day5AvailableHotels) / Math.max(prevAvail, 1);
    velocity24h = velocityRaw * (24 / deltaHours);
    velocityApplied = true;
  } else if (
    prevAvail != null &&
    deltaHours != null &&
    deltaHours < 6 &&
    input.prevVelocity24h != null
  ) {
    // Reuse previous velocity rather than dividing by tiny Δhours
    velocity24h = input.prevVelocity24h;
    velocityApplied = true;
  }

  const velocityBoost = round1(clamp(velocity24h * 100 * 1.5, -15, 35));

  // Guard Red override against tiny counts (prevAvail >= 3)
  const velocityOverride =
    velocityApplied &&
    prevAvail != null &&
    prevAvail >= 3 &&
    velocity24h > 0.15;

  // 3. Holiday & Weather modifiers
  const sortedSignals = [...input.dailySignals].sort(
    (a, b) => a.dayOffset - b.dayOffset
  );
  const holidaySignalInWindow = sortedSignals.find(
    (s) => s.isHolidayOrLongWeekend
  );
  const holidayBonus = holidaySignalInWindow ? 20 : 0;
  const holidayLabel = holidaySignalInWindow?.holidayName ?? null;

  const day5Signal = sortedSignals.find((s) => s.dayOffset === 5);
  const day5Weather = computeWeatherModifier(
    input.isOutdoor,
    day5Signal?.rainProbability,
    day5Signal?.tempC
  );

  // 4. BaseDemand_5 & Score_day5
  const baseDemand5 =
    day5FlightScarcity != null
      ? round1(0.8 * day5Hotel.hotelPressure + 0.2 * day5FlightScarcity)
      : day5Hotel.hotelPressure;

  const scoreDay5 = round1(
    clamp(baseDemand5 + velocityBoost + holidayBonus + day5Weather.mod, 0, 100)
  );

  // 5. Verdict & actionable copy
  let verdict: Verdict;
  let verdictLabel: string;
  let recommendation: string;

  if (scoreDay5 >= 75 || velocityOverride) {
    verdict = "red";
    verdictLabel = "Heavy Surge";
    recommendation = velocityOverride && scoreDay5 < 75
      ? "Bookings are accelerating rapidly (>15%/day). Consider delaying or choosing a quieter alternative."
      : "Consider delaying or choosing a quieter alternative. High occupancy and steep price surges are projected in 5 days.";
  } else if (scoreDay5 >= 50) {
    verdict = "yellow";
    verdictLabel = "Moderate / Rising";
    recommendation =
      "Book soon if you plan to go. Demand is climbing steadily and popular spots will feel busy.";
  } else {
    verdict = "green";
    verdictLabel = "Low Crowd";
    recommendation =
      "Great time to travel. Plenty of stay inventory, stable rates, and relaxed local foot traffic.";
  }

  // 6. Option 1: Signal-Coverage Confidence Score (0..100, stored internally)
  const hasHotels = input.hotelsLive !== false;
  const hasHolidayCheck = input.holidayChecked !== false;
  const hasWeatherData =
    input.weatherChecked ??
    sortedSignals.some((s) => s.rainProbability != null && Number.isFinite(s.rainProbability));
  const hasFlightData = day5FlightScarcity != null;

  let confidenceScore = 0;
  if (hasHotels) confidenceScore += 25;
  if (hasPredictedPeak) confidenceScore += 20;
  if (hasActualPeak) confidenceScore += 10;
  if (hasHolidayCheck) confidenceScore += 10;
  if (input.historicalSnapshotDays >= 7) {
    confidenceScore += 20;
  } else if (input.historicalSnapshotDays >= 2) {
    confidenceScore += 10;
  }
  if (hasFlightData) confidenceScore += 10;
  if (hasWeatherData) confidenceScore += 5;

  confidenceScore = clamp(confidenceScore, 0, 100);

  let confidence: Confidence;
  if (confidenceScore < 45) {
    confidence = "low";
  } else if (confidenceScore < 75) {
    confidence = "medium";
  } else {
    confidence = "high";
  }

  // 7. 6-point daily curve locked at Curve(0) = scoreNow and Curve(5) = scoreDay5
  const dailyCurve: CurvePoint[] = [];
  for (let d = 0; d <= 5; d++) {
    const sig = sortedSignals.find((s) => s.dayOffset === d);
    const date = sig?.date ?? "";
    let pointScore: number;

    if (d === 0) {
      pointScore = scoreNow;
    } else if (d === 5) {
      pointScore = scoreDay5;
    } else {
      const baseTrend =
        scoreNow + (d / 5) * (baseDemand5 + velocityBoost - scoreNow);
      const dayHoliday = getDayHolidayBonus(sig);
      const dayWeather = computeWeatherModifier(
        input.isOutdoor,
        sig?.rainProbability,
        sig?.tempC
      ).mod;
      pointScore = round1(clamp(baseTrend + dayHoliday + dayWeather, 0, 100));
    }

    dailyCurve.push({
      dayOffset: d,
      date,
      label: formatShortDay(date, d),
      score: pointScore,
      isHoliday: Boolean(sig?.isHolidayOrLongWeekend),
      holidayName: sig?.holidayName ?? null,
      rainProbability: sig?.rainProbability ?? null,
      tempC: sig?.tempC ?? null,
    });
  }

  return {
    scoreNow,
    scoreDay5,
    delta: round1(scoreDay5 - scoreNow),
    velocity24h: round1(velocity24h * 100) / 100,
    velocityApplied,
    velocityOverride,
    verdict,
    verdictLabel,
    recommendation,
    confidence,
    factors: {
      scoreNowMode,
      liveBusyness: hasLive ? round1(clamp(input.liveBusyness!, 0, 100)) : null,
      todayPeakBusyness: hasPredictedPeak
        ? round1(clamp(input.todayPeakBusyness!, 0, 100))
        : null,
      actualPeakBusyness: hasActualPeak
        ? round1(clamp(input.actualPeakBusyness!, 0, 100))
        : null,
      effectiveTodayPeak,
      peakDelta,
      day0InventoryDepletion: day0Hotel.inventoryDepletion,
      day0PriceSurge: day0Hotel.priceSurge,
      day0HotelPressure: day0Hotel.hotelPressure,
      day5InventoryDepletion: day5Hotel.inventoryDepletion,
      day5PriceSurge: day5Hotel.priceSurge,
      day5HotelPressure: day5Hotel.hotelPressure,
      day5FlightScarcity,
      baseDemand5,
      velocity24h: round1(velocity24h * 100) / 100,
      velocityRaw: round1(velocityRaw * 100) / 100,
      velocityApplied,
      velocityBoost,
      velocityOverride,
      holidayBonus,
      holidayLabel,
      weatherMod: day5Weather.mod,
      weatherLabel: day5Weather.label,
      confidenceScore,
    },
    dailyCurve,
  };
}
