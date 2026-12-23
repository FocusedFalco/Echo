import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { unlinkDestinationFromUser } from "@/lib/data/queries";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await context.params;
    await unlinkDestinationFromUser(session.user.id, id);
    return NextResponse.json({ removed: true, id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to untrack city" },
      { status: 500 }
    );
  }
}
