import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Verdict } from "./scoring/engine";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function formatShortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function getVerdictTheme(verdict: Verdict | string) {
  switch (verdict) {
    case "red":
      return {
        label: "Heavy Surge",
        shortLabel: "Avoid / Delay",
        text: "text-rose-700 dark:text-rose-300",
        bg: "bg-rose-50 dark:bg-rose-950/50",
        border: "border-rose-200 dark:border-rose-800/70",
        solid: "bg-rose-500",
        hex: "#f43f5e",
        ringTrack: "#fecdd3",
      };
    case "yellow":
      return {
        label: "Moderate / Rising",
        shortLabel: "Book Soon",
        text: "text-amber-700 dark:text-amber-300",
        bg: "bg-amber-50 dark:bg-amber-950/50",
        border: "border-amber-200 dark:border-amber-800/70",
        solid: "bg-amber-500",
        hex: "#f59e0b",
        ringTrack: "#fde68a",
      };
    default:
      return {
        label: "Low Crowd",
        shortLabel: "Go Now",
        text: "text-emerald-700 dark:text-emerald-300",
        bg: "bg-emerald-50 dark:bg-emerald-950/50",
        border: "border-emerald-200 dark:border-emerald-800/70",
        solid: "bg-emerald-500",
        hex: "#10b981",
        ringTrack: "#a7f3d0",
      };
  }
}

export function getScoreColor(score: number): string {
  if (score >= 75) return "#f43f5e";
  if (score >= 50) return "#f59e0b";
  return "#10b981";
}
