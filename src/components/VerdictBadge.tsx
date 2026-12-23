import { cn, getVerdictTheme } from "@/lib/utils";
import type { Verdict } from "@/lib/scoring/engine";

export function VerdictBadge({
  verdict,
  size = "sm",
  showShort = false,
}: {
  verdict: Verdict;
  size?: "sm" | "md";
  showShort?: boolean;
}) {
  const theme = getVerdictTheme(verdict);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap",
        theme.bg,
        theme.border,
        theme.text,
        size === "sm" ? "px-2.5 py-0.5 text-xs" : "px-3 py-1 text-sm"
      )}
    >
      <span className={cn("h-2 w-2 rounded-full", theme.solid)} />
      {showShort ? theme.shortLabel : theme.label}
    </span>
  );
}
