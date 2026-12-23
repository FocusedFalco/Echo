"use client";

import { useState } from "react";
import { CheckCircle2, Clock, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import type { QuotaSummaryItem } from "@/lib/quota";
import { cn } from "@/lib/utils";

interface StatusProps {
  dataMode: "mock" | "live";
  keysConfigured: Record<string, boolean>;
  quotas: QuotaSummaryItem[];
  runs: Array<{
    id: string;
    mode: string;
    status: string;
    destinationsProcessed: number;
    summary: Record<string, unknown>;
    startedAt: string;
    finishedAt: string;
  }>;
  destinations: Array<{
    id: string;
    name: string;
    category: string;
    snapshotCount: number;
  }>;
}

export function StatusClient({ initialStatus }: { initialStatus: StatusProps }) {
  const [status, setStatus] = useState(initialStatus);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleDryRun = async () => {
    setRunning(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/ingest?dryRun=true", {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Dry-run failed");

      const refreshed = await fetch("/api/status");
      if (refreshed.ok) {
        setStatus(await refreshed.json());
      }
      setFeedback("Dry-run completed cleanly. Zero external API credits used.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to run dry-run");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            API Quota &amp; System Status
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitors free-tier API budgets and scheduled 36-hour ingestion runs.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDryRun}
          disabled={running}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60 self-start sm:self-auto"
        >
          <RefreshCw className={cn("h-4 w-4", running && "animate-spin")} />
          {running ? "Running..." : "Test Dry-Run"}
        </button>
      </div>

      {feedback ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {feedback}
        </div>
      ) : null}

      {/* Quota Meters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {status.quotas.map((q) => {
          const configured = Boolean(status.keysConfigured[q.provider]);
          return (
            <div
              key={q.provider}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">{q.label}</p>
                  <p className="text-xs text-slate-500 capitalize">
                    {q.period === "unlimited"
                      ? "Free & open-source"
                      : `Guard budget per ${q.period}`}
                  </p>
                </div>
                {configured ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" />
                    Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                    <XCircle className="h-3 w-3" />
                    Key unset
                  </span>
                )}
              </div>

              {q.budget != null ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-semibold text-slate-700">
                      {q.used} / {q.budget}
                    </span>
                    <span className="text-slate-400">
                      cap {q.providerCap}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        q.pctUsed >= 85
                          ? "bg-rose-500"
                          : q.pctUsed >= 60
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                      )}
                      style={{ width: `${Math.max(q.pctUsed, q.used > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs font-medium text-emerald-700">
                  No API key required • regional fallback active
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Snapshot Coverage & Recent Runs */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-slate-600" />
            Pilot Coverage (DB Snapshots)
          </h2>
          <div className="mt-4 divide-y divide-slate-100">
            {status.destinations.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <div>
                  <span className="font-semibold text-slate-900">{d.name}</span>
                  <span className="ml-2 text-xs text-slate-400">{d.category}</span>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
                  {d.snapshotCount} snapshots
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock className="h-4 w-4 text-slate-600" />
            Recent Ingestion Runs
          </h2>
          <div className="mt-4 space-y-2.5">
            {status.runs.map((run) => (
              <div
                key={run.id}
                className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold uppercase tracking-wide text-slate-700">
                    {run.mode}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-semibold",
                      run.status === "success"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-amber-100 text-amber-700"
                    )}
                  >
                    {run.status}
                  </span>
                </div>
                <p className="mt-1 text-slate-500">
                  {run.destinationsProcessed} destinations •{" "}
                  {new Date(run.startedAt).toLocaleString("en-IN", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Formula Reference Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-slate-900 p-5 text-slate-100 shadow-2xs">
        <h2 className="text-sm font-bold text-white">
          Active Scoring Formulas (Patched Prototype Spec)
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 text-xs font-mono text-slate-300 md:grid-cols-2">
          <div className="rounded-xl bg-white/5 p-3">
            <p className="text-slate-400 mb-1">Today&apos;s Peak Index (Score_now)</p>
            <p>clamp(0.60*EffectivePeak + 0.40*Hotel(0), 0, 100)</p>
          </div>
          <div className="rounded-xl bg-white/5 p-3">
            <p className="text-slate-400 mb-1">5-Day Projection (Score_day5)</p>
            <p>clamp(Base5 + VelocityBoost + Holiday + Weather, 0, 100)</p>
          </div>
          <div className="rounded-xl bg-white/5 p-3">
            <p className="text-slate-400 mb-1">Peak Lock Schedule</p>
            <p>Pre-peak: cached day_max • At peak_hour: 1 live call (locked)</p>
          </div>
          <div className="rounded-xl bg-white/5 p-3">
            <p className="text-slate-400 mb-1">Safety Guards</p>
            <p>Velocity requires Δh ≥ 6h; Red override requires prev ≥ 3</p>
          </div>
        </div>
      </div>
    </div>
  );
}
