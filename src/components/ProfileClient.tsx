"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";
import { cn } from "@/lib/utils";

interface NotificationSetting {
  id: string;
  title: string;
  desc: string;
  enabled: boolean;
}

const INITIAL_NOTIFICATIONS: NotificationSetting[] = [
  {
    id: "spike",
    title: "7-Day Peak Spike Alerts",
    desc: "Notify when a tracked city is projected to cross into high-crowd territory",
    enabled: true,
  },
  {
    id: "similar",
    title: "Quiet Alternative Suggestions",
    desc: "Recommend calmer Indian destinations with matching terrain and stay budget",
    enabled: true,
  },
  {
    id: "digest",
    title: "Weekly India Crowd Digest",
    desc: "Summary of next-week crowd trends every Monday morning",
    enabled: false,
  },
];

export function ProfileNotifications() {
  const [items, setItems] = useState(INITIAL_NOTIFICATIONS);

  const toggle = (id: string) => {
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, enabled: !n.enabled } : n))
    );
  };

  return (
    <section className="rounded-xl border border-[#404656] bg-[#2a2f3a] p-6 space-y-2">
      <h2 className="text-base font-bold text-slate-100 pb-2">
        Alert Notifications
      </h2>
      <div className="divide-y divide-[#404656]">
        {items.map((n) => (
          <div
            key={n.id}
            className="py-4 flex items-center justify-between gap-4"
          >
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-semibold text-slate-100">{n.title}</p>
              <p className="text-xs text-slate-400">{n.desc}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={n.enabled}
              aria-label={n.title}
              onClick={() => toggle(n.id)}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer",
                n.enabled ? "bg-[#ff6b35]" : "bg-[#333946]"
              )}
            >
              <span
                className={cn(
                  "inline-block h-5 w-5 rounded-full bg-slate-100 shadow transition-transform",
                  n.enabled ? "translate-x-5.5" : "translate-x-0.5"
                )}
              />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

export function GenderField({ initialGender }: { initialGender: string }) {
  const [gender, setGender] = useState(initialGender || "Not set");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const handleChange = async (next: string) => {
    setGender(next);
    setStatus("saving");
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gender: next }),
      });
      if (!res.ok) throw new Error("Failed");
      setStatus("saved");
      setTimeout(() => setStatus("idle"), 1800);
    } catch {
      setStatus("error");
    }
  };

  return (
    <div className="rounded-lg border border-[#404656] bg-[#242832] px-4 py-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Gender
        </span>
        {status === "saving" && (
          <span className="text-[10px] text-slate-400">Saving…</span>
        )}
        {status === "saved" && (
          <span className="text-[10px] font-semibold text-emerald-400">Saved</span>
        )}
        {status === "error" && (
          <span className="text-[10px] font-semibold text-red-400">Error</span>
        )}
      </div>
      <select
        aria-label="Gender"
        value={gender}
        onChange={(e) => handleChange(e.target.value)}
        className="mt-1 w-full bg-transparent text-sm font-semibold text-slate-100 focus:outline-none cursor-pointer"
      >
        <option value="Not set" className="bg-[#242832] text-slate-300">
          Not set
        </option>
        <option value="Male" className="bg-[#242832] text-slate-100">
          Male
        </option>
        <option value="Female" className="bg-[#242832] text-slate-100">
          Female
        </option>
        <option value="Non-binary" className="bg-[#242832] text-slate-100">
          Non-binary
        </option>
        <option value="Prefer not to say" className="bg-[#242832] text-slate-100">
          Prefer not to say
        </option>
      </select>
    </div>
  );
}

export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: "/" })}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
    >
      <LogOut className="h-3.5 w-3.5" />
      Sign Out
    </button>
  );
}
