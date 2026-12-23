import { describe, expect, it } from "vitest";
import {
  computeCrowdScore,
  computeFlightScarcity,
  computeHotelPressure,
  type DailySignal,
} from "@/lib/scoring/engine";

function makeSignals(overrides: Partial<DailySignal>[] = []): DailySignal[] {
  return Array.from({ length: 6 }, (_, dayOffset) => {
    const base: DailySignal = {
      dayOffset,
      date: `2026-12-${String(21 + dayOffset).padStart(2, "0")}`,
      isHolidayOrLongWeekend: false,
      isDayBeforeHoliday: false,
      holidayName: null,
      rainProbability: 20,
      tempC: 26,
    };
    return { ...base, ...(overrides[dayOffset] ?? {}) };
  });
}

describe("computeHotelPressure", () => {
  it("blends 50% depletion and 50% price surge clamped to 0..100", () => {
    const res = computeHotelPressure(14, 4600, 20, 4000);
    expect(res.inventoryDepletion).toBe(30);
    expect(res.priceSurge).toBe(15);
    expect(res.hotelPressure).toBe(22.5);
  });

  it("clamps oversupply and discounts to 0", () => {
    const res = computeHotelPressure(25, 3200, 20, 4000);
    expect(res.inventoryDepletion).toBe(0);
    expect(res.priceSurge).toBe(0);
    expect(res.hotelPressure).toBe(0);
  });

  it("protects against SerpApi pagination cap via price surge", () => {
    const res = computeHotelPressure(20, 6400, 20, 4000);
    expect(res.inventoryDepletion).toBe(0);
    expect(res.priceSurge).toBe(60);
    expect(res.hotelPressure).toBe(30);
  });
});

describe("computeFlightScarcity", () => {
  it("returns null when seats or baseline are missing", () => {
    expect(computeFlightScarcity(null, 50)).toBeNull();
    expect(computeFlightScarcity(20, 0)).toBeNull();
  });

  it("calculates scarcity against rolling baseline", () => {
    expect(computeFlightScarcity(15, 50)).toBe(70);
  });
});

describe("computeCrowdScore — 2-term Today's Peak & edge patches", () => {
  it("uses predicted peak before peakHour (morning: 0.60 * PredictedPeak + 0.40 * Hotel)", () => {
    const res = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4000,
      isOutdoor: true,
      day0AvailableHotels: 14,
      day0MedianPrice: 4600,
      todayPeakBusyness: 78,
      actualPeakBusyness: null,
      day5AvailableHotels: 14,
      day5MedianPrice: 4200,
      dailySignals: makeSignals(),
      historicalSnapshotDays: 10,
    });

    expect(res.factors.scoreNowMode).toBe("predicted-peak");
    expect(res.factors.effectiveTodayPeak).toBe(78);
    expect(res.factors.peakDelta).toBeNull();
    expect(res.scoreNow).toBe(55.8);
    // 25 hotels + 20 peak + 10 holiday + 20 history(10d) + 5 weather = 80 (high)
    expect(res.factors.confidenceScore).toBe(80);
    expect(res.confidence).toBe("high");
  });

  it("locks onto actual peak after peakHour and computes peakDelta calibration", () => {
    const res = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4000,
      isOutdoor: true,
      day0AvailableHotels: 14,
      day0MedianPrice: 4600,
      todayPeakBusyness: 70,
      actualPeakBusyness: 88,
      peakLiveAttempted: true,
      day5AvailableHotels: 14,
      day5MedianPrice: 4200,
      dailySignals: makeSignals(),
      historicalSnapshotDays: 10,
    });

    expect(res.factors.scoreNowMode).toBe("actual-peak");
    expect(res.factors.effectiveTodayPeak).toBe(88);
    expect(res.factors.peakDelta).toBe(18);
    expect(res.scoreNow).toBe(61.8);
  });

  it("falls back to forecast-fallback when peak-hour live call returns unavailable", () => {
    const res = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4000,
      isOutdoor: true,
      day0AvailableHotels: 10,
      day0MedianPrice: 6000,
      todayPeakBusyness: 70,
      actualPeakBusyness: null,
      peakLiveAttempted: true,
      day5AvailableHotels: 10,
      day5MedianPrice: 6000,
      dailySignals: makeSignals(),
      historicalSnapshotDays: 8,
    });

    expect(res.factors.scoreNowMode).toBe("forecast-fallback");
    expect(res.scoreNow).toBe(62);
  });

  it("falls back cleanly to hotel-only when BestTime is completely missing", () => {
    const hotelOnly = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4000,
      isOutdoor: true,
      day0AvailableHotels: 10,
      day0MedianPrice: 6000,
      todayPeakBusyness: null,
      actualPeakBusyness: null,
      day5AvailableHotels: 10,
      day5MedianPrice: 6000,
      dailySignals: makeSignals(),
      historicalSnapshotDays: 8,
    });
    // 25 hotels + 10 holiday + 20 history(8d) + 5 weather = 60 (medium)
    expect(hotelOnly.factors.scoreNowMode).toBe("hotel-fallback");
    expect(hotelOnly.scoreNow).toBe(50);
    expect(hotelOnly.factors.confidenceScore).toBe(60);
    expect(hotelOnly.confidence).toBe("medium");
  });

  it("computes Option 1 Signal-Coverage Confidence accurately for Day 1 Goa vs Shimla", () => {
    const noWeather = makeSignals().map((s) => ({ ...s, rainProbability: null }));

    const goaDay1 = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4200,
      isOutdoor: true,
      day0AvailableHotels: 20,
      day0MedianPrice: 3659,
      todayPeakBusyness: 78,
      actualPeakBusyness: null,
      day5AvailableHotels: 20,
      day5MedianPrice: 8847,
      dailySignals: noWeather,
      historicalSnapshotDays: 1,
    });
    // 25 hotels + 20 BestTime peak + 10 holiday = 55 -> medium
    expect(goaDay1.factors.confidenceScore).toBe(55);
    expect(goaDay1.confidence).toBe("medium");

    const shimlaDay1 = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4673,
      isOutdoor: false,
      day0AvailableHotels: 20,
      day0MedianPrice: 4673,
      todayPeakBusyness: null,
      actualPeakBusyness: null,
      day5AvailableHotels: 20,
      day5MedianPrice: 6794,
      dailySignals: noWeather,
      historicalSnapshotDays: 1,
    });
    // 25 hotels + 10 holiday = 35 -> low
    expect(shimlaDay1.factors.confidenceScore).toBe(35);
    expect(shimlaDay1.confidence).toBe("low");
  });

  it("clamps Score_day5 to 100 and triggers Red verdict on holiday surge", () => {
    const signals = makeSignals([
      {},
      {},
      {},
      { isDayBeforeHoliday: true },
      { isHolidayOrLongWeekend: true, holidayName: "Christmas Long Weekend" },
      {
        isHolidayOrLongWeekend: true,
        holidayName: "Christmas Long Weekend",
        rainProbability: 5,
        tempC: 27,
      },
    ]);

    const res = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4000,
      isOutdoor: true,
      day0AvailableHotels: 14,
      day0MedianPrice: 4600,
      todayPeakBusyness: 65,
      day5AvailableHotels: 9,
      day5MedianPrice: 6200,
      prevDay5AvailableHotels: 11,
      hoursSincePrevSnapshot: 24,
      dailySignals: signals,
      historicalSnapshotDays: 14,
    });

    expect(res.scoreDay5).toBe(100);
    expect(res.verdict).toBe("red");
    expect(res.velocityOverride).toBe(true);
    expect(res.dailyCurve[0].score).toBe(res.scoreNow);
    expect(res.dailyCurve[5].score).toBe(res.scoreDay5);
  });

  it("PATCH 1: ignores velocity division when Δhours < 6", () => {
    const res = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4000,
      isOutdoor: true,
      day0AvailableHotels: 16,
      day0MedianPrice: 4200,
      todayPeakBusyness: 50,
      day5AvailableHotels: 15,
      day5MedianPrice: 4200,
      prevDay5AvailableHotels: 16,
      hoursSincePrevSnapshot: 0.25,
      prevVelocity24h: 0.02,
      dailySignals: makeSignals(),
      historicalSnapshotDays: 7,
    });

    expect(res.velocity24h).toBe(0.02);
    expect(res.velocityOverride).toBe(false);
  });

  it("PATCH 2: prevents velocity Red override on tiny counts (prev < 3)", () => {
    const res = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4000,
      isOutdoor: false,
      day0AvailableHotels: 16,
      day0MedianPrice: 4000,
      todayPeakBusyness: 40,
      day5AvailableHotels: 1,
      day5MedianPrice: 4000,
      prevDay5AvailableHotels: 2,
      hoursSincePrevSnapshot: 24,
      dailySignals: makeSignals(),
      historicalSnapshotDays: 5,
    });

    expect(res.velocityOverride).toBe(false);
    // 25 hotels + 20 peak + 10 holiday + 10 history(5d) + 5 weather = 70 -> medium
    expect(res.factors.confidenceScore).toBe(70);
    expect(res.confidence).toBe("medium");
  });

  it("applies weather rain penalty only for outdoor destinations", () => {
    const rainySignals = makeSignals([
      {},
      {},
      {},
      {},
      {},
      { rainProbability: 85, tempC: 24 },
    ]);

    const outdoor = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4000,
      isOutdoor: true,
      day0AvailableHotels: 12,
      day0MedianPrice: 4800,
      todayPeakBusyness: 55,
      day5AvailableHotels: 12,
      day5MedianPrice: 4800,
      dailySignals: rainySignals,
      historicalSnapshotDays: 7,
    });

    const heritage = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4000,
      isOutdoor: false,
      day0AvailableHotels: 12,
      day0MedianPrice: 4800,
      todayPeakBusyness: 55,
      day5AvailableHotels: 12,
      day5MedianPrice: 4800,
      dailySignals: rainySignals,
      historicalSnapshotDays: 7,
    });

    expect(outdoor.factors.weatherMod).toBe(-15);
    expect(heritage.factors.weatherMod).toBe(0);
    expect(outdoor.scoreDay5).toBeLessThan(heritage.scoreDay5);
  });

  it("blends 80% hotel pressure + 20% flight scarcity when Amadeus data exists", () => {
    const res = computeCrowdScore({
      baselineHotelCount: 20,
      baselineMedianPrice: 4000,
      baselineSeats: 50,
      isOutdoor: false,
      day0AvailableHotels: 10,
      day0MedianPrice: 4000,
      todayPeakBusyness: 50,
      day5AvailableHotels: 10,
      day5MedianPrice: 4000,
      day5SeatsRemaining: 10,
      dailySignals: makeSignals(),
      historicalSnapshotDays: 7,
    });

    expect(res.factors.day5FlightScarcity).toBe(80);
    expect(res.factors.baseDemand5).toBe(36);
  });
});
