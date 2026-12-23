import { z } from "zod";
import { canConsumeQuota } from "../quota";

const SerpApiHotelResponseSchema = z.object({
  properties: z
    .array(
      z.object({
        name: z.string().optional(),
        rate_per_night: z
          .object({
            extracted_lowest: z.number().optional(),
          })
          .optional(),
        total_rate: z
          .object({
            extracted_lowest: z.number().optional(),
          })
          .optional(),
      })
    )
    .optional(),
  error: z.string().optional(),
});

export interface HotelSnapshotResult {
  availableHotels: number;
  medianPrice: number;
  currency: string;
  source: "live" | "mock-fallback";
  statusCode: number;
  creditsUsed: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export async function fetchGoogleHotelsSnapshot(params: {
  query: string;
  checkInDate: string; // YYYY-MM-DD
  checkOutDate: string; // YYYY-MM-DD
  apiKey?: string;
}): Promise<HotelSnapshotResult> {
  if (!params.apiKey) {
    throw new Error("SERPAPI_API_KEY is missing");
  }

  const quota = await canConsumeQuota("serpapi", 1);
  if (!quota.allowed) {
    throw new Error(`Quota guard blocked SerpApi call: ${quota.reason}`);
  }

  const url = new URL("https://serpapi.com/search.json");
  url.searchParams.set("engine", "google_hotels");
  url.searchParams.set("q", params.query);
  url.searchParams.set("check_in_date", params.checkInDate);
  url.searchParams.set("check_out_date", params.checkOutDate);
  url.searchParams.set("adults", "2");
  url.searchParams.set("currency", "INR");
  url.searchParams.set("api_key", params.apiKey);

  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`SerpApi HTTP ${res.status}`);
  }

  const raw = await res.json();
  const parsed = SerpApiHotelResponseSchema.parse(raw);
  if (parsed.error) {
    throw new Error(`SerpApi error: ${parsed.error}`);
  }

  const properties = parsed.properties ?? [];
  const nightlyPrices = properties
    .map(
      (p) =>
        p.rate_per_night?.extracted_lowest ??
        p.total_rate?.extracted_lowest ??
        null
    )
    .filter((n): n is number => n != null && Number.isFinite(n) && n > 0);

  return {
    availableHotels: properties.length,
    medianPrice: Math.round(median(nightlyPrices)),
    currency: "INR",
    source: "live",
    statusCode: res.status,
    creditsUsed: 1,
  };
}
