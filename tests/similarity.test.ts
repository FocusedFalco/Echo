import { describe, expect, it } from "vitest";
import type { DestinationSummaryDTO } from "@/lib/data/queries";
import {
  findSimilarLowerPeakAlternatives,
  getDestinationFeatures,
  rankCatalogCandidates,
} from "@/lib/similarity";
import { INDIA_CATALOG } from "@/lib/data/catalog";

function makeDest(
  id: string,
  overrides: Partial<DestinationSummaryDTO> = {}
): DestinationSummaryDTO {
  const basePeak = overrides.scoreDay5 ?? 50;
  return {
    id,
    name: id.toUpperCase(),
    state: "IN",
    category: "Beach",
    tagline: "",
    airportIata: "GOI",
    accentColor: "#0ea5e9",
    isOutdoor: true,
    lat: 15.3,
    lon: 74.1,
    scoreNow: 40,
    scoreDay5: basePeak,
    delta: 10,
    velocity24h: 0,
    velocityOverride: false,
    verdict: "yellow",
    verdictLabel: "Moderate",
    recommendation: "",
    confidence: "medium",
    computedAt: "",
    dailyCurve: Array.from({ length: 8 }, (_, dayOffset) => ({
      dayOffset,
      date: `2026-12-${String(21 + dayOffset).padStart(2, "0")}`,
      label: `D${dayOffset}`,
      score: basePeak,
      isHoliday: false,
      holidayName: null,
      rainProbability: null,
      tempC: null,
    })),
    factors: {} as DestinationSummaryDTO["factors"],
    latestDay0Price: 4000,
    latestDay5Price: 5000,
    baselineMedianPrice: 4000,
    latestDay0Hotels: 20,
    latestDay5Hotels: 20,
    baselineHotelCount: 20,
    latestDay5Seats: null,
    baselineSeats: 0,
    weatherLabel: null,
    rainProbability: null,
    tempC: null,
    dataMode: "live",
    ...overrides,
  };
}

describe("getDestinationFeatures", () => {
  it("classifies terrestrial and economic tiers accurately", () => {
    const budgetBeach = getDestinationFeatures({
      category: "Beach",
      isOutdoor: true,
      baselineMedianPrice: 2800,
      latestDay0Price: 2700,
    });
    expect(budgetBeach.terrain).toBe("Beach");
    expect(budgetBeach.environment).toBe("Outdoor");
    expect(budgetBeach.landscape).toBe("Coastal");
    expect(budgetBeach.priceTier).toBe("Budget");

    const premiumCity = getDestinationFeatures({
      category: "City",
      isOutdoor: false,
      baselineMedianPrice: 6500,
      latestDay0Price: 6800,
    });
    expect(premiumCity.priceTier).toBe("Premium");
    expect(premiumCity.environment).toBe("Mixed / Urban");
  });
});

describe("findSimilarLowerPeakAlternatives", () => {
  it("excludes destinations with equal or higher peak on the selected date", () => {
    const target = makeDest("goa", { category: "Beach", isOutdoor: true, latestDay0Price: 4000, scoreDay5: 70 });
    const higher = makeDest("manali", { category: "Beach", isOutdoor: true, latestDay0Price: 4000, scoreDay5: 85 });
    const equal = makeDest("same", { category: "Beach", isOutdoor: true, latestDay0Price: 4000, scoreDay5: 70 });
    const lower = makeDest("gokarna", { category: "Beach", isOutdoor: true, latestDay0Price: 3600, scoreDay5: 30 });

    const alts = findSimilarLowerPeakAlternatives({
      target,
      all: [target, higher, equal, lower],
      dayOffset: 5,
      benchmark: 75,
    });

    expect(alts.map((a) => a.destination.id)).toEqual(["gokarna"]);
    expect(alts[0].peakSavings).toBe(40);
    expect(alts[0].underBenchmark).toBe(true);
  });

  it("ranks same terrestrial + economic profile above unrelated lower-peak places", () => {
    const target = makeDest("goa", { category: "Beach", isOutdoor: true, latestDay0Price: 4000, scoreDay5: 80 });
    const similarBeach = makeDest("gokarna", { category: "Beach", isOutdoor: true, latestDay0Price: 3800, scoreDay5: 40 });
    const unrelatedCity = makeDest("jaipur", { category: "City", isOutdoor: false, latestDay0Price: 9000, scoreDay5: 35 });

    const alts = findSimilarLowerPeakAlternatives({
      target,
      all: [target, similarBeach, unrelatedCity],
      dayOffset: 5,
      benchmark: 75,
    });

    expect(alts[0].destination.id).toBe("gokarna");
    expect(alts[0].similarityPct).toBeGreaterThan(alts[1].similarityPct);
    expect(alts[0].terrestrialScore).toBe(100);
  });
});

describe("India 1,000-destination catalog ranking", () => {
  it("contains exactly 1,000 unique Indian destinations", () => {
    expect(INDIA_CATALOG.length).toBe(1000);
    const ids = new Set(INDIA_CATALOG.map((c) => c.id));
    expect(ids.size).toBe(1000);
    expect(INDIA_CATALOG.every((c) => c.countryCode === "IN")).toBe(true);
  });

  it("returns Top 4 similar Indian beach destinations for Goa", () => {
    const goa = makeDest("goa", {
      category: "Beach",
      isOutdoor: true,
      latestDay0Price: 3659,
      scoreDay5: 70,
    });
    const top4 = rankCatalogCandidates({
      target: goa,
      catalog: INDIA_CATALOG,
      trackedDestinations: [goa],
      dayOffset: 5,
      limit: 4,
    });

    expect(top4).toHaveLength(4);
    expect(top4.every((t) => t.catalog.id !== "goa")).toBe(true);
    expect(top4.every((t) => t.catalog.terrain === "Beach")).toBe(true);
    expect(top4[0].similarityPct).toBeGreaterThanOrEqual(80);
  });

  it("returns Top 4 similar Indian hill destinations for Shimla", () => {
    const shimla = makeDest("shimla", {
      category: "Hill",
      isOutdoor: true,
      latestDay0Price: 4673,
      scoreDay5: 43,
    });
    const top4 = rankCatalogCandidates({
      target: shimla,
      catalog: INDIA_CATALOG,
      trackedDestinations: [shimla],
      dayOffset: 5,
      limit: 4,
    });

    expect(top4).toHaveLength(4);
    expect(top4.every((t) => t.catalog.id !== "shimla")).toBe(true);
    expect(top4.every((t) => t.catalog.terrain === "Hill")).toBe(true);
  });
});
