import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { ensureDbSchema } from "@/db/bootstrap";
import { users } from "@/db/schema";

const GENDER_OPTIONS = [
  "Not set",
  "Male",
  "Female",
  "Non-binary",
  "Prefer not to say",
] as const;

const patchSchema = z.object({
  gender: z.enum(GENDER_OPTIONS),
});

export async function PATCH(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid gender value." },
        { status: 400 }
      );
    }

    await ensureDbSchema();
    const email = session.user.email.toLowerCase();
    await db
      .update(users)
      .set({
        gender: parsed.data.gender,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.email, email));

    return NextResponse.json({ gender: parsed.data.gender });
  } catch (err) {
    console.error("[profile PATCH] error:", err);
    return NextResponse.json(
      { error: "Failed to save profile update." },
      { status: 500 }
    );
  }
}
