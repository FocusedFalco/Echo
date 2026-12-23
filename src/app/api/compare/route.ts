import { NextResponse } from "next/server";
import { getAllDestinationSummaries } from "@/lib/data/queries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const idsParam = searchParams.get("ids") ?? "";
    const requestedIds = idsParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const all = await getAllDestinationSummaries();
    const items =
      requestedIds.length > 0
        ? all.filter((d) => requestedIds.includes(d.id))
        : all.slice(0, 3);

    return NextResponse.json({ destinations: items });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Database error" },
      { status: 500 }
    );
  }
}
