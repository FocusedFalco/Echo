import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

const rawUrl = process.env.DATABASE_URL ?? "file:./data/crowdpulse.db";
const authToken = process.env.DATABASE_AUTH_TOKEN?.trim() || undefined;

function ensureSqliteDir(url: string) {
  if (!url.startsWith("file:")) return;
  const filePath = url.replace(/^file:/, "");
  const absPath = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(process.cwd(), filePath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
}

ensureSqliteDir(rawUrl);

const globalForDb = globalThis as unknown as {
  __crowdpulseClient?: ReturnType<typeof createClient>;
};

export const client =
  globalForDb.__crowdpulseClient ??
  createClient({
    url: rawUrl,
    ...(authToken ? { authToken } : {}),
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__crowdpulseClient = client;
}

export const db = drizzle(client, { schema });
export type DB = typeof db;
