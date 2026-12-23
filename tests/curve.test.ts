import { describe, expect, it } from "vitest";
import { ensureSevenDayCurve } from "@/lib/data/queries";
import type { CurvePoint } from "@/lib/scoring/engine";

function makeStoredCurve(startIso: string, scores: number[]): CurvePoint[] {
  const base = new Date(`${startIso}T12:00:00Z`).getTime();
  return scores.map((score, idx) => {
    const dt = new Date(base + idx * 86_400_000);
    const date = dt.toISOString().slice(0, 10);
    return {
      dayOffset: idx,
      date,
      label: idx === 0 ? "Today" : dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "Asia/Kolkata" }),
      score,
      isHoliday: false,
      holidayName: null,
      rainProbability: 10,
      tempC: 24,
    };
  });
}

describe("ensureSevenDayCurve dynamic IST date rolling", () => {
  it("rolls a stale 2026-12-21 curve forward to 2026-12-22 through 2026-12-29", () => {
    const staleCurve = makeStoredCurve("2026-12-21", [49, 52, 55, 58, 62, 65, 68, 70]);
    const rolled = ensureSevenDayCurve(staleCurve, "2026-12-22");

    expect(rolled).toHaveLength(8);
    expect(rolled[0]).toMatchObject({ dayOffset: 0, date: "2026-12-22", label: "Today", score: 52 });
    expect(rolled[5]).toMatchObject({ dayOffset: 5, date: "2026-12-27", label: "Sun", score: 68 });
    expect(rolled[6]).toMatchObject({ dayOffset: 6, date: "2026-12-28", label: "Mon", score: 70 });
    expect(rolled[7].dayOffset).toBe(7);
    expect(rolled[7].date).toBe("2026-12-29");
    expect(rolled[7].label).toBe("Tue");
    expect(rolled[7].score).toBeGreaterThanOrEqual(0);
    expect(rolled[7].score).toBeLessThanOrEqual(100);
  });

  it("handles curves completely older than today without dropping days", () => {
    const oldCurve = makeStoredCurve("2026-12-10", [30, 32, 34, 36, 38, 40]);
    const rolled = ensureSevenDayCurve(oldCurve, "2026-12-22");

    expect(rolled).toHaveLength(8);
    expect(rolled[0].date).toBe("2026-12-22");
    expect(rolled[0].label).toBe("Today");
    expect(rolled[7].date).toBe("2026-12-29");
    for (const pt of rolled) {
      expect(pt.score).toBeGreaterThanOrEqual(0);
      expect(pt.score).toBeLessThanOrEqual(100);
    }
  });
});
