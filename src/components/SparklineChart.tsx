"use client";

import { ResponsiveContainer, AreaChart, Area } from "recharts";
import type { CurvePoint, Verdict } from "@/lib/scoring/engine";
import { getVerdictTheme } from "@/lib/utils";

export function SparklineChart({
  data,
  verdict,
  id,
}: {
  data: CurvePoint[];
  verdict: Verdict;
  id: string;
}) {
  const theme = getVerdictTheme(verdict);
  const gradId = `spark-${id}`;

  return (
    <div className="h-12 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 2, left: 2, bottom: 2 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={theme.hex} stopOpacity={0.28} />
              <stop offset="95%" stopColor={theme.hex} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="score"
            stroke={theme.hex}
            strokeWidth={2}
            fill={`url(#${gradId})`}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
