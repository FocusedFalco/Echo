"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Mountain, Wallet } from "lucide-react";
import type { DestinationSummaryDTO } from "@/lib/data/queries";
import {
  CROWD_BENCHMARK,
  getDestinationFeatures,
  getPeakForDay,
  type RankedCatalogAlternative,
} from "@/lib/similarity";
import { cn, formatShortDate } from "@/lib/utils";
import { LiveClockHeader, ProfileSidebarLink, type SidebarUser } from "./MapSidebar";
import { TrajectoryChart } from "./TrajectoryChart";

function getDeterministicPeak(id: string, dayOffset: number, targetPeak: number): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  const base = 24 + (Math.abs(hash) % 28);
  const dayShift = Math.sin((dayOffset + (Math.abs(hash) % 5)) * 0.85) * 6;
  const maxAllowed = Math.max(18, Math.min(CROWD_BENCHMARK - 4, targetPeak - 5));
  return Math.round(Math.max(15, Math.min(maxAllowed, base + dayShift)));
}

function getStatusColor(peak: number): {
  dot: string;
  hex: string;
  border: string;
  label: string;
  pillClass: string;
} {
  if (peak >= CROWD_BENCHMARK) {
    return {
      dot: "bg-red-500 shadow-[0_0_8px_#ef4444]",
      hex: "#ef4444",
      border: "border-red-500/50",
      label: "DON'T GO",
      pillClass: "bg-red-500/15 text-red-300 border-red-500/30",
    };
  }
  if (peak >= 50) {
    return {
      dot: "bg-amber-400 shadow-[0_0_8px_#f59e0b]",
      hex: "#f59e0b",
      border: "border-amber-400/50",
      label: "MID",
      pillClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    };
  }
  return {
    dot: "bg-emerald-500 shadow-[0_0_8px_#10b981]",
    hex: "#10b981",
    border: "border-emerald-500/50",
    label: "GO",
    pillClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  };
}

function DarkRing({
  value,
  label,
  size = 76,
}: {
  value: number;
  label: string;
  size?: number;
}) {
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  const offset = circ - (clamped / 100) * circ;
  const st = getStatusColor(clamped);

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#3b4252"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={st.hex}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-lg font-extrabold text-slate-100 tabular-nums">
          {Math.round(clamped)}
        </span>
        <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-400">
          {label}
        </span>
      </div>
    </div>
  );
}

export function DestinationFocusClient({
  target,
  allDestinations,
  initialTop4,
  currentUser,
}: {
  target: DestinationSummaryDTO;
  allDestinations: DestinationSummaryDTO[];
  catalogSize: number;
  initialTop4: RankedCatalogAlternative[];
  currentUser?: SidebarUser | null;
}) {
  const [selectedDay, setSelectedDay] = useState(5);
  const benchmark = CROWD_BENCHMARK;

  const futureDays = useMemo(
    () => target.dailyCurve.filter((d) => d.dayOffset >= 1 && d.dayOffset <= 7),
    [target.dailyCurve]
  );

  const selectedPoint = useMemo(
    () =>
      target.dailyCurve.find((d) => d.dayOffset === selectedDay) ??
      target.dailyCurve[target.dailyCurve.length - 1],
    [target.dailyCurve, selectedDay]
  );

  const currentPeak = target.scoreNow;
  const futurePeak = getPeakForDay(target, selectedDay);
  const status = getStatusColor(futurePeak);
  const features = useMemo(() => getDestinationFeatures(target), [target]);

  const displayedTop4 = useMemo(() => {
    return initialTop4.map((item) => {
      const point = item.dailyCurve?.find((c) => c.dayOffset === selectedDay);
      const peakOnDate = point
        ? Math.round(point.score * 10) / 10
        : item.peakOnDate ??
          getDeterministicPeak(item.catalog.id, selectedDay, futurePeak);
      const peakSavings = Math.round((futurePeak - peakOnDate) * 10) / 10;
      return {
        ...item,
        peakOnDate,
        peakSavings,
        status: getStatusColor(peakOnDate),
      };
    });
  }, [initialTop4, selectedDay, futurePeak]);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#1e222a]">
      {/* Fixed 320px Dark Left Sidebar (Matches Stitch MapDetailDesktop) */}
      <aside className="w-full lg:w-[320px] shrink-0 bg-[#2a2f3a] border-b lg:border-b-0 lg:border-r border-[#404656] flex flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:z-30">
        <LiveClockHeader />

        <div className="px-5 py-3.5 border-b border-[#404656]">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-200 hover:text-[#ff6b35] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        </div>

        <div className="hidden lg:flex px-5 py-4 flex-1 flex-col gap-2 overflow-y-auto">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
            Cities
          </span>
          <ul className="space-y-1">
            {allDestinations.map((d) => {
              const p = getPeakForDay(d, selectedDay);
              const st = getStatusColor(p);
              const active = d.id === target.id;
              return (
                <li key={d.id}>
                  <Link
                    href={`/destinations/${d.id}`}
                    className={cn(
                      "flex items-center justify-between rounded-md px-3 py-2 text-sm transition-colors",
                      active
                        ? "bg-[#333946] text-white font-semibold"
                        : "text-slate-400 hover:bg-[#333946] hover:text-slate-100"
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className={cn("h-2.5 w-2.5 rounded-full shrink-0", st.dot)} />
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="text-xs font-bold tabular-nums">{Math.round(p)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <ProfileSidebarLink user={currentUser} />
      </aside>

      {/* Main Detail Canvas */}
      <main className="flex-1 lg:ml-[320px] px-4 py-5 sm:px-6 sm:py-6 lg:px-10 lg:py-8 cp-content-enter">
        <div className="mx-auto w-full max-w-5xl space-y-5">
        {/* Hero Verdict Card */}
        <section
          className={cn(
            "rounded-xl border bg-[#2a2f3a] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5",
            status.border
          )}
        >
          <div className="space-y-2">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              {target.name}
            </h1>
            <p className="text-sm text-slate-400">
              Projected peak of{" "}
              <strong className="text-slate-100 tabular-nums">
                {Math.round(futurePeak)}
              </strong>{" "}
              on {formatShortDate(selectedPoint.date)}.
            </p>
          </div>

          <div className="flex items-center justify-center gap-5 rounded-lg border border-[#404656] bg-[#242832] px-5 py-4 shrink-0">
            <div className="flex flex-col items-center gap-1.5">
              <DarkRing value={currentPeak} label="Now" size={72} />
              <span className="text-[11px] font-semibold text-slate-400">
                Current Peak
              </span>
            </div>
            <ArrowRight className="h-5 w-5 text-slate-500" />
            <div className="flex flex-col items-center gap-1.5">
              <DarkRing value={futurePeak} label={selectedPoint.label} size={80} />
              <span className="text-[11px] font-bold text-slate-100">
                {formatShortDate(selectedPoint.date)}
              </span>
            </div>
          </div>
        </section>

        {/* 7-Day Date Selector */}
        <section className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-3.5 sm:p-4">
          <div className="grid grid-flow-col auto-cols-[minmax(72px,1fr)] gap-2 overflow-x-auto no-scrollbar">
            {futureDays.map((day) => {
              const active = day.dayOffset === selectedDay;
              const st = getStatusColor(day.score);
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDay(day.dayOffset)}
                  className={cn(
                    "flex flex-col items-center rounded-lg border px-2.5 py-2 text-xs transition",
                    active
                      ? "border-[#ff6b35] bg-[#ff6b35] text-white"
                      : "border-[#404656] bg-[#242832] text-slate-300 hover:bg-[#333946]"
                  )}
                >
                  <span className="font-semibold">{day.label}</span>
                  <span className="text-[10px] opacity-75">
                    {formatShortDate(day.date)}
                  </span>
                  <span
                    className="mt-1 text-sm font-extrabold tabular-nums"
                    style={{ color: active ? "#ffffff" : st.hex }}
                  >
                    {Math.round(day.score)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 7-Day Peak Trajectory Chart */}
        <section className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-100">
                7-Day Peak Trajectory
              </h2>
              <p className="text-xs text-slate-400">
                Today through {formatShortDate(futureDays[futureDays.length - 1]?.date ?? selectedPoint.date)}
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-400">
              Limit: <strong className="text-red-400">{benchmark}</strong>
            </span>
          </div>
          <TrajectoryChart
            data={target.dailyCurve}
            benchmark={benchmark}
            selectedDayOffset={selectedDay}
          />
        </section>

        {/* Place Profile: Terrestrial + Economic */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
              <Mountain className="h-4 w-4" />
              Terrestrial Features
            </div>
            <div className="flex flex-wrap gap-2">
              {[features.terrain, features.landscape, features.environment].map((t) => (
                <span
                  key={t}
                  className="rounded-full border border-[#404656] bg-[#242832] px-3 py-1 text-xs font-semibold text-slate-200"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
              <Wallet className="h-4 w-4" />
              Economic Features
            </div>
            <div className="flex flex-wrap gap-2">
              {[features.priceTier, features.priceBandLabel].map((t) => (
                <span
                  key={t}
                  className="rounded-full border border-[#404656] bg-[#242832] px-3 py-1 text-xs font-semibold text-slate-200"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Top 4 Similar Places in India */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-slate-100">
            Top 4 Similar Places in India
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {displayedTop4.map((alt) => {
              const body = (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={cn("h-2.5 w-2.5 rounded-full shrink-0", alt.status.dot)} />
                        <h3 className="truncate text-base font-bold text-slate-100">
                          {alt.catalog.name}
                        </h3>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        {alt.catalog.state}
                      </p>
                    </div>
                    <p
                      className="text-xl font-extrabold tabular-nums leading-none shrink-0"
                      style={{ color: alt.status.hex }}
                    >
                      {Math.round(alt.peakOnDate)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {alt.sharedFeatures.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[#404656] bg-[#242832] px-2.5 py-0.5 text-[11px] font-medium text-slate-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </>
              );

              return alt.cached ? (
                <Link
                  key={alt.catalog.id}
                  href={`/destinations/${alt.catalog.id}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#404656] bg-[#2a2f3a] p-4 transition hover:border-[#ff6b35]/60 hover:bg-[#333946]"
                >
                  {body}
                </Link>
              ) : (
                <div
                  key={alt.catalog.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#404656] bg-[#2a2f3a] p-4"
                >
                  {body}
                </div>
              );
            })}
          </div>
        </section>
        </div>
      </main>
    </div>
  );
}
