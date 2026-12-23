"use client";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceArea,
} from "recharts";
import type { CurvePoint } from "@/lib/scoring/engine";
import { formatShortDate } from "@/lib/utils";

export function TrajectoryChart({
  data,
  benchmark,
  selectedDayOffset,
}: {
  data: CurvePoint[];
  benchmark: number;
  selectedDayOffset: number;
}) {
  const selectedPoint = data.find((d) => d.dayOffset === selectedDayOffset);
  const score = selectedPoint?.score ?? 0;
  const strokeHex =
    score >= benchmark ? "#ef4444" : score >= 50 ? "#f59e0b" : "#10b981";

  return (
    <div className="h-60 sm:h-68 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 16, right: 12, left: -20, bottom: 4 }}
        >
          <defs>
            <linearGradient id="darkCrowdGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={strokeHex} stopOpacity={0.35} />
              <stop offset="95%" stopColor={strokeHex} stopOpacity={0.02} />
            </linearGradient>
          </defs>

          <ReferenceArea y1={0} y2={benchmark} fill="#10b981" fillOpacity={0.04} />
          <ReferenceArea y1={benchmark} y2={100} fill="#ef4444" fillOpacity={0.08} />

          <CartesianGrid strokeDasharray="3 3" stroke="#3b4252" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "#94a3b8", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tick={{ fill: "#94a3b8", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine
            y={benchmark}
            stroke="#ef4444"
            strokeDasharray="6 4"
            strokeWidth={2}
            label={{
              value: `Don't Go Above ${benchmark}`,
              position: "insideBottomLeft",
              fill: "#fca5a5",
              fontSize: 11,
              fontWeight: 700,
              offset: 6,
            }}
          />

          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as CurvePoint;
              const color =
                p.score >= benchmark
                  ? "#ef4444"
                  : p.score >= 50
                  ? "#f59e0b"
                  : "#10b981";
              return (
                <div className="rounded-xl border border-[#404656] bg-[#2a2f3a] px-3 py-2 shadow-xl text-xs text-slate-100">
                  <p className="font-bold">
                    {p.label} • {formatShortDate(p.date)}
                  </p>
                  <p className="mt-1 tabular-nums text-slate-300">
                    Peak:{" "}
                    <span className="font-bold" style={{ color }}>
                      {Math.round(p.score)}
                    </span>{" "}
                    / 100
                  </p>
                </div>
              );
            }}
          />

          <Area
            type="monotone"
            dataKey="score"
            stroke={strokeHex}
            strokeWidth={3}
            fill="url(#darkCrowdGrad)"
            isAnimationActive={false}
            dot={(props) => {
              const { cx, cy, payload } = props as {
                cx: number;
                cy: number;
                payload: CurvePoint;
              };
              if (cx == null || cy == null) return <g key={payload.date} />;
              const isSelected = payload.dayOffset === selectedDayOffset;
              const dotColor =
                payload.score >= benchmark
                  ? "#ef4444"
                  : payload.score >= 50
                  ? "#f59e0b"
                  : "#10b981";
              return (
                <circle
                  key={payload.date}
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 7 : 4}
                  fill={isSelected ? dotColor : "#2a2f3a"}
                  stroke={isSelected ? "#ffffff" : dotColor}
                  strokeWidth={isSelected ? 3 : 2}
                />
              );
            }}
            activeDot={{ r: 7, strokeWidth: 2, stroke: "#fff" }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
