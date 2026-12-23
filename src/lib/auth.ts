import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { z } from "zod";
import { db } from "@/db";
import { ensureDbSchema } from "@/db/bootstrap";
import { users } from "@/db/schema";
import { isGoogleOAuthConfigured } from "@/lib/auth-utils";

const credentialsSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(6),
});

const providers = [
  ...(isGoogleOAuthConfigured()
    ? [
        Google({
          clientId: process.env.AUTH_GOOGLE_ID!,
          clientSecret: process.env.AUTH_GOOGLE_SECRET!,
        }),
      ]
    : []),
  Credentials({
    name: "Email & Password",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(rawCredentials) {
      const parsed = credentialsSchema.safeParse(rawCredentials);
      if (!parsed.success) return null;

      await ensureDbSchema();
      const email = parsed.data.email.toLowerCase();
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (!user || !user.passwordHash) return null;
      const isValid = await bcrypt.compare(
        parsed.data.password,
        user.passwordHash
      );
      if (!isValid) return null;

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
      };
    },
  }),
];

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers,
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google" && user.email) {
        await ensureDbSchema();
        const email = user.email.toLowerCase();
        const now = new Date().toISOString();
        const [existing] = await db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        if (!existing) {
          const newId = crypto.randomUUID();
          await db.insert(users).values({
            id: newId,
            name: user.name?.trim() || email.split("@")[0],
            email,
            passwordHash: null,
            image: user.image ?? null,
            provider: "google",
            homeCity: "Bengaluru",
            createdAt: now,
            updatedAt: now,
          });
          user.id = newId;
        } else {
          user.id = existing.id;
          await db
            .update(users)
            .set({
              name: user.name?.trim() || existing.name,
              image: user.image ?? existing.image,
              updatedAt: now,
            })
            .where(eq(users.id, existing.id));
        }
      }
      return true;
    },
    async jwt({ token, user, account }) {
      if (user) {
        token.id = user.id ?? token.sub;
        token.name = user.name;
        token.email = user.email;
        token.picture = user.image;
      }
      if (account?.provider) {
        token.provider = account.provider;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = String(token.id ?? token.sub ?? "");
        if (token.provider) {
          (session.user as { provider?: string }).provider = String(
            token.provider
          );
        }
      }
      return session;
    },
  },
});
