import { NextResponse } from "next/server";
import { getEnv } from "@/lib/config";
import { runIngestion } from "../../../../../scripts/ingest";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const dryRun = searchParams.get("dryRun") !== "false"; // safe default: dry-run
  const city = searchParams.get("city") ?? undefined;
  const env = getEnv();

  // Require a configured CRON_SECRET for all ingestion calls
  if (!env.CRON_SECRET) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured" },
      { status: 503 }
    );
  }
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runIngestion({ dryRun, city });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Ingestion failed" },
      { status: 500 }
    );
  }
}
