import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiUsageLog } from "@/db/schema";
import { getEnv, QUOTA_LIMITS } from "./config";

export type ApiProvider = keyof typeof QUOTA_LIMITS;

export interface QuotaSummaryItem {
  provider: ApiProvider;
  label: string;
  period: "month" | "day" | "unlimited";
  used: number;
  budget: number | null;
  providerCap: number | null;
  remaining: number | null;
  pctUsed: number;
}

export async function getProviderUsageCount(
  provider: ApiProvider,
  period: "month" | "day",
  liveOnly = true
): Promise<number> {
  const now = new Date();
  const since =
    period === "day"
      ? `${now.toISOString().slice(0, 10)}T00:00:00.000Z`
      : `${now.toISOString().slice(0, 7)}-01T00:00:00.000Z`;

  const conditions = [
    eq(apiUsageLog.provider, provider),
    gte(apiUsageLog.calledAt, since),
  ];
  if (liveOnly) {
    conditions.push(eq(apiUsageLog.dataMode, "live"));
  }

  const rows = await db
    .select({
      total: sql<number>`coalesce(sum(${apiUsageLog.creditsUsed}), 0)`,
    })
    .from(apiUsageLog)
    .where(and(...conditions));

  return Number(rows[0]?.total ?? 0);
}

export async function canConsumeQuota(
  provider: ApiProvider,
  creditsNeeded = 1
): Promise<{ allowed: boolean; used: number; budget: number | null; reason?: string }> {
  const env = getEnv();
  if (provider === "nager") {
    return { allowed: true, used: 0, budget: null };
  }

  const period = provider === "openweather" ? "day" : "month";
  const budget =
    provider === "serpapi"
      ? env.SERPAPI_MONTHLY_BUDGET
      : provider === "besttime"
      ? env.BESTTIME_MONTHLY_BUDGET
      : provider === "amadeus"
      ? env.AMADEUS_MONTHLY_BUDGET
      : env.OPENWEATHER_DAILY_BUDGET;

  const used = await getProviderUsageCount(provider, period, true);
  if (used + creditsNeeded > budget) {
    return {
      allowed: false,
      used,
      budget,
      reason: `${provider} budget reached (${used}/${budget} per ${period})`,
    };
  }
  return { allowed: true, used, budget };
}

export async function getAllQuotaSummaries(): Promise<QuotaSummaryItem[]> {
  const env = getEnv();
  const providers: ApiProvider[] = [
    "serpapi",
    "besttime",
    "amadeus",
    "openweather",
    "nager",
  ];

  const items: QuotaSummaryItem[] = [];
  for (const provider of providers) {
    if (provider === "nager") {
      const used = await getProviderUsageCount("nager", "month", false);
      items.push({
        provider,
        label: QUOTA_LIMITS.nager.label,
        period: "unlimited",
        used,
        budget: null,
        providerCap: null,
        remaining: null,
        pctUsed: 0,
      });
      continue;
    }

    const period = provider === "openweather" ? "day" : "month";
    const budget =
      provider === "serpapi"
        ? env.SERPAPI_MONTHLY_BUDGET
        : provider === "besttime"
        ? env.BESTTIME_MONTHLY_BUDGET
        : provider === "amadeus"
        ? env.AMADEUS_MONTHLY_BUDGET
        : env.OPENWEATHER_DAILY_BUDGET;

    const providerCap =
      provider === "openweather"
        ? QUOTA_LIMITS.openweather.dailyCap
        : QUOTA_LIMITS[provider].monthlyCap;

    const used = await getProviderUsageCount(provider, period, true);
    const remaining = Math.max(0, budget - used);
    items.push({
      provider,
      label: QUOTA_LIMITS[provider].label,
      period,
      used,
      budget,
      providerCap,
      remaining,
      pctUsed: budget > 0 ? Math.min(100, Math.round((used / budget) * 100)) : 0,
    });
  }

  return items;
}
