import type { ScoreBreakdown } from "@/lib/scoring/engine";
import { cn } from "@/lib/utils";

function MeterRow({
  label,
  value,
  max = 100,
  hint,
  barColor,
  signed = false,
}: {
  label: string;
  value: number;
  max?: number;
  hint?: string;
  barColor: string;
  signed?: boolean;
}) {
  const widthPct = Math.min(100, (Math.abs(value) / max) * 100);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <div>
          <span className="font-semibold text-slate-800">{label}</span>
          {hint ? (
            <span className="ml-1.5 text-slate-400">{hint}</span>
          ) : null}
        </div>
        <span className="font-bold tabular-nums text-slate-900 shrink-0">
          {signed && value > 0 ? "+" : ""}
          {value.toFixed(1)}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={cn("h-full rounded-full transition-all", barColor)}
          style={{ width: `${widthPct}%` }}
        />
      </div>
    </div>
  );
}

export function FactorBreakdown({
  factors,
  scoreNow,
  scoreDay5,
}: {
  factors: ScoreBreakdown;
  scoreNow: number;
  scoreDay5: number;
}) {
  const modeLabel =
    factors.scoreNowMode === "actual-peak"
      ? "Actual Peak (locked) • 60% Peak + 40% Hotel"
      : factors.scoreNowMode === "predicted-peak"
      ? "Predicted Peak • 60% Forecast + 40% Hotel"
      : factors.scoreNowMode === "forecast-fallback"
      ? "Forecast (live N/A) • 60% Forecast + 40% Hotel"
      : "Fallback • 100% Tonight Hotel";

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Score_now 2-term Today's Peak breakdown */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Today&apos;s Peak Index Breakdown
            </h3>
            <p className="text-xs text-slate-500">{modeLabel}</p>
          </div>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-sm font-bold tabular-nums text-slate-900">
            {scoreNow.toFixed(1)}
          </span>
        </div>

        <div className="space-y-3">
          {factors.effectiveTodayPeak != null ? (
            <MeterRow
              label={
                factors.scoreNowMode === "actual-peak"
                  ? "Actual Peak Busyness (Locked)"
                  : "Predicted Peak Busyness (day_max)"
              }
              hint="(× 0.60)"
              value={factors.effectiveTodayPeak}
              barColor={
                factors.scoreNowMode === "actual-peak"
                  ? "bg-slate-900"
                  : "bg-indigo-500"
              }
            />
          ) : null}
          <MeterRow
            label="Tonight's Hotel Pressure"
            hint={factors.effectiveTodayPeak != null ? "(× 0.40)" : "(× 1.00)"}
            value={factors.day0HotelPressure}
            barColor="bg-amber-500"
          />
          {factors.peakDelta != null ? (
            <p className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 text-[11px] font-medium text-slate-700">
              Calibration vs. typical weekday:{" "}
              <span
                className={cn(
                  "font-bold tabular-nums",
                  factors.peakDelta > 0 ? "text-rose-600" : "text-emerald-600"
                )}
              >
                {factors.peakDelta > 0 ? "+" : ""}
                {factors.peakDelta}
              </span>{" "}
              (actual {factors.actualPeakBusyness}% vs predicted{" "}
              {factors.todayPeakBusyness}%).
            </p>
          ) : null}
          <p className="text-[11px] text-slate-500 pt-1">
            Tonight hotels: {factors.day0InventoryDepletion}% depletion +{" "}
            {factors.day0PriceSurge}% price surge (blended 50/50).
          </p>
        </div>
      </div>

      {/* Score_day5 breakdown */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              5-Day Projection Breakdown
            </h3>
            <p className="text-xs text-slate-500">
              {factors.day5FlightScarcity != null
                ? "80% Hotel + 20% Flights + Modifiers"
                : "Hotel Pressure + Velocity + Modifiers"}
            </p>
          </div>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-sm font-bold tabular-nums text-slate-900">
            {scoreDay5.toFixed(1)}
          </span>
        </div>

        <div className="space-y-3">
          <MeterRow
            label="Day +5 Hotel Pressure"
            hint={`(${factors.day5InventoryDepletion}% depl. / ${factors.day5PriceSurge}% price)`}
            value={factors.day5HotelPressure}
            barColor="bg-orange-500"
          />
          {factors.day5FlightScarcity != null ? (
            <MeterRow
              label="Inbound Flight Scarcity"
              hint="(× 0.20)"
              value={factors.day5FlightScarcity}
              barColor="bg-sky-500"
            />
          ) : null}
          <MeterRow
            label="Velocity Boost (24h)"
            hint={`${Math.round(factors.velocity24h * 100)}%/day`}
            value={factors.velocityBoost}
            max={35}
            barColor={factors.velocityBoost >= 0 ? "bg-rose-500" : "bg-emerald-500"}
            signed
          />
          <MeterRow
            label="Holiday / Long-Weekend Bonus"
            hint={factors.holidayLabel ?? "None"}
            value={factors.holidayBonus}
            max={20}
            barColor="bg-rose-600"
            signed
          />
          <MeterRow
            label="Weather Modifier"
            hint={factors.weatherLabel ?? "Neutral"}
            value={factors.weatherMod}
            max={15}
            barColor={factors.weatherMod >= 0 ? "bg-emerald-500" : "bg-sky-600"}
            signed
          />
        </div>

        {factors.velocityOverride ? (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 border border-rose-200/80">
            Red surge override active: booking depletion exceeded 15%/day.
          </p>
        ) : null}
      </div>
    </div>
  );
}
