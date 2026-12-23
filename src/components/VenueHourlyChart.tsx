"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  Tooltip,
  Cell,
} from "recharts";

export function VenueHourlyChart({
  hourlyCurve,
  accentColor,
}: {
  hourlyCurve: number[];
  accentColor: string;
}) {
  const currentHour = new Date().getHours();
  const data = hourlyCurve.map((value, hour) => ({
    hour,
    label:
      hour === 0
        ? "12a"
        : hour === 12
        ? "12p"
        : hour < 12
        ? `${hour}a`
        : `${hour - 12}p`,
    value,
    isNow: hour === currentHour,
  }));

  return (
    <div className="h-28 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <XAxis
            dataKey="label"
            interval={5}
            tick={{ fill: "#94a3b8", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(148,163,184,0.12)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as {
                label: string;
                value: number;
                isNow: boolean;
              };
              return (
                <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] shadow-md">
                  <span className="font-bold text-slate-900">{d.label}</span>
                  {d.isNow ? (
                    <span className="ml-1 text-emerald-600 font-semibold">(now)</span>
                  ) : null}
                  <span className="ml-2 tabular-nums text-slate-600">
                    {d.value}%
                  </span>
                </div>
              );
            }}
          />
          <Bar dataKey="value" radius={[3, 3, 0, 0]} isAnimationActive={false}>
            {data.map((entry) => (
              <Cell
                key={entry.hour}
                fill={entry.isNow ? "#0f172a" : accentColor}
                fillOpacity={entry.isNow ? 1 : 0.45}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
