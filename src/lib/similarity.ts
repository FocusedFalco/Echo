import type { DestinationSummaryDTO } from "@/lib/data/queries";
import type { CurvePoint } from "@/lib/scoring/engine";

/** Fixed CrowdPulse "Don't Go Above" threshold (decided by the app, not end users). */
export const CROWD_BENCHMARK = 75;

export type PriceTier = "Budget" | "Mid-Range" | "Premium";

export interface CatalogDestination {
  id: string;
  name: string;
  state: string;
  countryCode: string;
  region: string;
  lat: number;
  lon: number;
  elevationM: number;
  elevationBand: "Lowland" | "Foothills" | "Mountain" | "Alpine";
  isCoastal: boolean;
  terrain: "Beach" | "Hill" | "Heritage" | "Nature" | "City";
  landscape: string;
  environment: "Outdoor" | "Mixed / Urban";
  climateZone: "Tropical" | "Subtropical" | "Temperate" | "Arid" | "Alpine";
  priceTier: PriceTier;
  estimatedMedianPrice: number;
  priceBandLabel: string;
  besttimePrimary?: { name: string; address: string };
  besttimeCandidates?: Array<{ name: string; address: string }>;
}

export interface RankedCatalogAlternative {
  catalog: CatalogDestination;
  similarityPct: number;
  terrestrialScore: number;
  economicScore: number;
  sharedFeatures: string[];
  // Populated when this destination exists in SQLite
  cached: boolean;
  dataMode: "live" | "mock" | null;
  peakOnDate: number | null;
  dailyCurve: CurvePoint[] | null;
  underBenchmark: boolean | null;
}

export interface DestinationFeatures {
  // Terrestrial (physical & geographic)
  terrain: "Beach" | "Hill" | "Heritage" | "Nature" | "City";
  environment: "Outdoor" | "Mixed / Urban";
  landscape: string;
  // Economic (budget & market tier)
  priceTier: PriceTier;
  priceTierRank: 1 | 2 | 3;
  referencePrice: number;
  priceBandLabel: string;
}

export interface SimilarAlternative {
  destination: DestinationSummaryDTO;
  peakOnDate: number;
  peakSavings: number;
  similarityPct: number; // 0..100 blended 50% terrestrial + 50% economic
  terrestrialScore: number; // 0..100
  economicScore: number; // 0..100
  sharedFeatures: string[];
  features: DestinationFeatures;
  underBenchmark: boolean;
}

const LANDSCAPE_BY_CATEGORY: Record<string, string> = {
  Beach: "Coastal",
  Hill: "Mountain / Valley",
  Heritage: "Historic / Cultural",
  Nature: "Forest / Highlands",
  City: "Urban",
};

const TERRAIN_AFFINITY: Record<string, Record<string, number>> = {
  Beach: { Beach: 1, Nature: 0.45, Hill: 0.2, City: 0.15, Heritage: 0.1 },
  Hill: { Hill: 1, Nature: 0.75, Beach: 0.2, Heritage: 0.2, City: 0.1 },
  Nature: { Nature: 1, Hill: 0.75, Beach: 0.45, Heritage: 0.2, City: 0.1 },
  Heritage: { Heritage: 1, City: 0.65, Hill: 0.25, Nature: 0.2, Beach: 0.1 },
  City: { City: 1, Heritage: 0.65, Beach: 0.2, Hill: 0.15, Nature: 0.1 },
};

export function getDestinationFeatures(
  dest: Pick<
    DestinationSummaryDTO,
    "category" | "isOutdoor" | "baselineMedianPrice" | "latestDay0Price"
  >
): DestinationFeatures {
  const terrain = (
    ["Beach", "Hill", "Heritage", "Nature", "City"].includes(dest.category)
      ? dest.category
      : "City"
  ) as DestinationFeatures["terrain"];

  const referencePrice =
    dest.latestDay0Price > 0 ? dest.latestDay0Price : dest.baselineMedianPrice;

  let priceTier: PriceTier;
  let priceTierRank: 1 | 2 | 3;
  let priceBandLabel: string;

  if (referencePrice < 3500) {
    priceTier = "Budget";
    priceTierRank = 1;
    priceBandLabel = "Under ₹3.5k/nt";
  } else if (referencePrice <= 5500) {
    priceTier = "Mid-Range";
    priceTierRank = 2;
    priceBandLabel = "₹3.5k–₹5.5k/nt";
  } else {
    priceTier = "Premium";
    priceTierRank = 3;
    priceBandLabel = "₹5.5k+/nt";
  }

  return {
    terrain,
    environment: dest.isOutdoor ? "Outdoor" : "Mixed / Urban",
    landscape: LANDSCAPE_BY_CATEGORY[terrain] ?? "Scenic",
    priceTier,
    priceTierRank,
    referencePrice,
    priceBandLabel,
  };
}

export function getPeakForDay(
  dest: DestinationSummaryDTO,
  dayOffset: number
): number {
  const point = dest.dailyCurve.find((c) => c.dayOffset === dayOffset);
  if (point) return point.score;
  const fallback = dest.dailyCurve[dest.dailyCurve.length - 1];
  return fallback ? fallback.score : dest.scoreDay5;
}

export function findSimilarLowerPeakAlternatives(params: {
  target: DestinationSummaryDTO;
  all: DestinationSummaryDTO[];
  dayOffset: number; // 1..7
  benchmark: number;
  limit?: number;
}): SimilarAlternative[] {
  const { target, all, dayOffset, benchmark, limit = 6 } = params;
  const targetPeak = getPeakForDay(target, dayOffset);
  const targetFeatures = getDestinationFeatures(target);

  return all
    .filter((candidate) => candidate.id !== target.id)
    .map((candidate) => {
      const candidatePeak = getPeakForDay(candidate, dayOffset);
      if (candidatePeak >= targetPeak) return null;

      const candFeatures = getDestinationFeatures(candidate);

      // Terrestrial similarity (70% terrain affinity + 30% outdoor/mixed match)
      const terrainMatch =
        TERRAIN_AFFINITY[targetFeatures.terrain]?.[candFeatures.terrain] ?? 0.15;
      const envMatch = targetFeatures.environment === candFeatures.environment ? 1 : 0;
      const terrestrialScore = Math.round((terrainMatch * 0.7 + envMatch * 0.3) * 100);

      // Economic similarity (65% price ratio closeness + 35% tier match)
      const maxP = Math.max(targetFeatures.referencePrice, candFeatures.referencePrice, 1);
      const minP = Math.max(1, Math.min(targetFeatures.referencePrice, candFeatures.referencePrice));
      const priceRatio = minP / maxP;
      const tierDiff = Math.abs(targetFeatures.priceTierRank - candFeatures.priceTierRank);
      const tierMatch = tierDiff === 0 ? 1 : tierDiff === 1 ? 0.55 : 0.1;
      const economicScore = Math.round((priceRatio * 0.65 + tierMatch * 0.35) * 100);

      // Blended 50% terrestrial + 50% economic
      const similarityPct = Math.round(terrestrialScore * 0.5 + economicScore * 0.5);

      const sharedFeatures: string[] = [];
      if (candFeatures.terrain === targetFeatures.terrain) {
        sharedFeatures.push(candFeatures.terrain);
        sharedFeatures.push(candFeatures.landscape);
      } else if (terrainMatch >= 0.45) {
        sharedFeatures.push(`${candFeatures.terrain} terrain`);
      }
      if (candFeatures.environment === targetFeatures.environment) {
        sharedFeatures.push(candFeatures.environment);
      }
      if (candFeatures.priceTier === targetFeatures.priceTier) {
        sharedFeatures.push(candFeatures.priceTier);
      } else if (tierDiff === 1) {
        sharedFeatures.push(candFeatures.priceTier);
      }
      if (priceRatio >= 0.75) {
        sharedFeatures.push("Similar price");
      }

      return {
        destination: candidate,
        peakOnDate: Math.round(candidatePeak * 10) / 10,
        peakSavings: Math.round((targetPeak - candidatePeak) * 10) / 10,
        similarityPct,
        terrestrialScore,
        economicScore,
        sharedFeatures,
        features: candFeatures,
        underBenchmark: candidatePeak < benchmark,
      } satisfies SimilarAlternative;
    })
    .filter((item): item is SimilarAlternative => item !== null)
    .sort((a, b) => {
      if (a.underBenchmark !== b.underBenchmark) return a.underBenchmark ? -1 : 1;
      if (b.similarityPct !== a.similarityPct) return b.similarityPct - a.similarityPct;
      return a.peakOnDate - b.peakOnDate;
    })
    .slice(0, limit);
}

const ELEV_RANK: Record<string, number> = {
  Lowland: 1,
  Foothills: 2,
  Mountain: 3,
  Alpine: 4,
};

const TIER_RANK: Record<string, number> = {
  Budget: 1,
  "Mid-Range": 2,
  Premium: 3,
};

/**
 * Ranks all 1,000 India catalog destinations against a target destination
 * using 50% terrestrial + 50% economic similarity, returning the Top N (default 4).
 */
export function rankCatalogCandidates(params: {
  target: DestinationSummaryDTO;
  catalog: CatalogDestination[];
  trackedDestinations: DestinationSummaryDTO[];
  dayOffset: number;
  benchmark?: number;
  limit?: number;
}): RankedCatalogAlternative[] {
  const {
    target,
    catalog,
    trackedDestinations,
    dayOffset,
    benchmark = CROWD_BENCHMARK,
    limit = 4,
  } = params;

  const trackedById = new Map(trackedDestinations.map((d) => [d.id, d]));
  const targetCatalog = catalog.find((c) => c.id === target.id);
  const targetFeatures = getDestinationFeatures(target);

  const targetTerrain = targetCatalog?.terrain ?? targetFeatures.terrain;
  const targetEnv = targetCatalog?.environment ?? targetFeatures.environment;
  const targetElevBand =
    targetCatalog?.elevationBand ??
    (targetTerrain === "Hill" ? "Mountain" : "Lowland");
  const targetClimate =
    targetCatalog?.climateZone ??
    (targetTerrain === "Beach"
      ? "Tropical"
      : targetTerrain === "Hill"
      ? "Temperate"
      : "Subtropical");
  const targetCoastal = targetCatalog?.isCoastal ?? targetTerrain === "Beach";
  const targetPrice =
    target.latestDay0Price > 0
      ? target.latestDay0Price
      : targetCatalog?.estimatedMedianPrice ?? target.baselineMedianPrice;
  const targetTierRank =
    TIER_RANK[targetFeatures.priceTier] ?? 2;

  return catalog
    .filter((cand) => cand.id !== target.id)
    .map((cand) => {
      const tracked = trackedById.get(cand.id);
      const candPrice =
        tracked && tracked.latestDay0Price > 0
          ? tracked.latestDay0Price
          : cand.estimatedMedianPrice;
      const candTier =
        candPrice < 3500
          ? "Budget"
          : candPrice <= 5500
          ? "Mid-Range"
          : "Premium";
      const candTierRank = TIER_RANK[candTier] ?? 1;

      // 1. Terrestrial score (0..100)
      const terrainMatch = TERRAIN_AFFINITY[targetTerrain]?.[cand.terrain] ?? 0.15;
      const elevDiff = Math.abs(
        (ELEV_RANK[targetElevBand] ?? 1) - (ELEV_RANK[cand.elevationBand] ?? 1)
      );
      const elevMatch = elevDiff === 0 ? 1 : elevDiff === 1 ? 0.6 : elevDiff === 2 ? 0.25 : 0;
      const climateMatch = targetClimate === cand.climateZone ? 1 : 0.25;
      const coastalMatch = targetCoastal === cand.isCoastal ? 1 : 0;
      const envMatch = targetEnv === cand.environment ? 1 : 0;
      const terrestrialScore = Math.round(
        (terrainMatch * 0.4 +
          elevMatch * 0.2 +
          climateMatch * 0.2 +
          coastalMatch * 0.1 +
          envMatch * 0.1) *
          100
      );

      // 2. Economic score (0..100)
      const maxP = Math.max(targetPrice, candPrice, 1);
      const minP = Math.max(1, Math.min(targetPrice, candPrice));
      const priceRatio = minP / maxP;
      const tierDiff = Math.abs(targetTierRank - candTierRank);
      const tierMatch = tierDiff === 0 ? 1 : tierDiff === 1 ? 0.55 : 0.1;
      const economicScore = Math.round((priceRatio * 0.65 + tierMatch * 0.35) * 100);

      const similarityPct = Math.round(
        terrestrialScore * 0.5 + economicScore * 0.5
      );

      const sharedFeatures: string[] = [];
      sharedFeatures.push(cand.terrain);
      if (cand.isCoastal && targetCoastal) sharedFeatures.push("Coastal");
      if (cand.elevationBand === targetElevBand && cand.elevationBand !== "Lowland") {
        sharedFeatures.push(cand.elevationBand);
      }
      if (cand.climateZone === targetClimate) sharedFeatures.push(cand.climateZone);
      if (cand.environment === targetEnv) sharedFeatures.push(cand.environment);
      sharedFeatures.push(candTier);

      const peakOnDate = tracked ? getPeakForDay(tracked, dayOffset) : null;
      return {
        catalog: {
          ...cand,
          priceTier: candTier as PriceTier,
          estimatedMedianPrice: candPrice,
        },
        similarityPct,
        terrestrialScore,
        economicScore,
        sharedFeatures: sharedFeatures.slice(0, 5),
        cached: Boolean(tracked),
        dataMode: tracked ? (tracked.dataMode === "live" ? "live" : "mock") : null,
        peakOnDate: peakOnDate != null ? Math.round(peakOnDate * 10) / 10 : null,
        dailyCurve: tracked ? tracked.dailyCurve : null,
        underBenchmark: peakOnDate != null ? peakOnDate < benchmark : null,
      } satisfies RankedCatalogAlternative;
    })
    .sort((a, b) => {
      if (b.similarityPct !== a.similarityPct) return b.similarityPct - a.similarityPct;
      if (a.cached !== b.cached) return a.cached ? -1 : 1;
      return a.catalog.name.localeCompare(b.catalog.name);
    })
    .slice(0, limit);
}
