import { NextResponse } from "next/server";
import { getAllDestinationSummaries } from "@/lib/data/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const destinations = await getAllDestinationSummaries();
    return NextResponse.json({ destinations });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Database error" },
      { status: 500 }
    );
  }
}
