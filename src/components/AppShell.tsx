"use client";

import Link from "next/link";
import { Activity, Compass } from "lucide-react";

export function AppShell({
  children,
}: {
  children: React.ReactNode;
  dataMode?: "mock" | "live";
}) {
  return (
    <div className="min-h-screen flex flex-col">
      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 sm:h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm transition-transform group-hover:scale-105">
              <Activity className="h-4.5 w-4.5" strokeWidth={2.3} />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900">
              CrowdPulse
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200"
          >
            <Compass className="h-3.5 w-3.5" />
            Explore
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-12 sm:px-6 md:pt-8">
        {children}
      </main>
    </div>
  );
}
