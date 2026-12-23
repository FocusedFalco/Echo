import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getUserDestinationSummaries } from "@/lib/data/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const destinations = await getUserDestinationSummaries(session.user.id);
    return NextResponse.json({ destinations });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Database error" },
      { status: 500 }
    );
  }
}
