"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Legend,
} from "recharts";
import type { DestinationSummaryDTO } from "@/lib/data/queries";
import { cn, formatINR } from "@/lib/utils";
import { VerdictBadge } from "./VerdictBadge";

export function CompareClient({
  destinations,
}: {
  destinations: DestinationSummaryDTO[];
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    destinations.slice(0, 3).map((d) => d.id)
  );

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const selected = useMemo(
    () => destinations.filter((d) => selectedIds.includes(d.id)),
    [destinations, selectedIds]
  );

  const chartData = useMemo(() => {
    const first = selected[0];
    if (!first) return [];
    return first.dailyCurve.map((pt, idx) => {
      const row: Record<string, string | number> = {
        label: pt.label,
      };
      for (const dest of selected) {
        row[dest.id] = dest.dailyCurve[idx]?.score ?? 0;
      }
      return row;
    });
  }, [selected]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Compare Destinations
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Select up to 4 destinations to compare 5-day crowd curves side by side.
        </p>
      </div>

      {/* Selector Chips */}
      <div className="flex flex-wrap gap-2">
        {destinations.map((dest) => {
          const active = selectedIds.includes(dest.id);
          return (
            <button
              key={dest.id}
              type="button"
              onClick={() => toggleId(dest.id)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-all",
                active
                  ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              )}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: dest.accentColor }}
              />
              {dest.name}
            </button>
          );
        })}
      </div>

      {/* Overlaid Trajectory Chart */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 shadow-2xs">
        <h2 className="text-sm font-bold text-slate-900 mb-4">
          5-Day Crowd Index Overlay
        </h2>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 12, left: -20, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "#64748b", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                tick={{ fill: "#64748b", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <ReferenceLine y={75} stroke="#f43f5e" strokeDasharray="4 4" strokeOpacity={0.5} />
              <ReferenceLine y={50} stroke="#f59e0b" strokeDasharray="4 4" strokeOpacity={0.45} />
              <Tooltip
                contentStyle={{
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                  fontSize: "12px",
                }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              {selected.map((dest) => (
                <Line
                  key={dest.id}
                  type="monotone"
                  dataKey={dest.id}
                  name={dest.name}
                  stroke={dest.accentColor}
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Responsive Side-by-Side Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
        <table className="min-w-[600px] w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="px-4 py-3">Destination</th>
              <th className="px-4 py-3">Verdict</th>
              <th className="px-4 py-3">Now</th>
              <th className="px-4 py-3">Day +5</th>
              <th className="px-4 py-3">Velocity</th>
              <th className="px-4 py-3">Day +5 Rate</th>
              <th className="px-4 py-3">Weather</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {selected.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50/70 transition-colors">
                <td className="px-4 py-3.5">
                  <Link
                    href={`/destinations/${d.id}`}
                    className="font-bold text-slate-900 hover:underline flex items-center gap-2"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: d.accentColor }}
                    />
                    {d.name}
                  </Link>
                  <p className="text-xs text-slate-500">{d.category}</p>
                </td>
                <td className="px-4 py-3.5">
                  <VerdictBadge verdict={d.verdict} showShort />
                </td>
                <td className="px-4 py-3.5 font-semibold tabular-nums">
                  {Math.round(d.scoreNow)}
                </td>
                <td className="px-4 py-3.5 font-bold tabular-nums text-slate-900">
                  {Math.round(d.scoreDay5)}
                </td>
                <td
                  className={cn(
                    "px-4 py-3.5 font-semibold tabular-nums",
                    d.velocity24h > 0.15
                      ? "text-rose-600"
                      : d.velocity24h > 0
                      ? "text-amber-600"
                      : "text-emerald-600"
                  )}
                >
                  {d.velocity24h > 0 ? "+" : ""}
                  {Math.round(d.velocity24h * 100)}%/d
                </td>
                <td className="px-4 py-3.5 tabular-nums font-medium text-slate-800">
                  {formatINR(d.latestDay5Price)}
                </td>
                <td className="px-4 py-3.5 text-xs text-slate-600">
                  {d.tempC != null ? `${Math.round(d.tempC)}°C` : "—"} •{" "}
                  {d.rainProbability != null
                    ? `${Math.round(d.rainProbability)}% rain`
                    : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
