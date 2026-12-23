"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/auth-utils";

export interface SidebarUser {
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

export function LiveClockHeader() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const timeStr = (now ?? new Date()).toLocaleTimeString("en-GB", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Kolkata",
  });

  const dateStr = (now ?? new Date()).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });

  return (
    <div className="px-5 py-5 border-b border-[#404656] flex flex-col gap-1">
      <div className="flex items-center">
        <span
          suppressHydrationWarning
          className="text-2xl font-bold text-slate-100 tabular-nums tracking-tight"
        >
          {timeStr}
        </span>
      </div>
      <div className="flex items-center gap-2.5 text-xs">
        <span suppressHydrationWarning className="text-slate-400 tabular-nums">
          {dateStr}
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          India
        </span>
      </div>
    </div>
  );
}

export function UserAvatar({
  src,
  name,
  className,
  fallbackClassName,
}: {
  src?: string | null;
  name?: string | null;
  className?: string;
  fallbackClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  const initials = getInitials(name);

  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={name ?? "User"}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn("shrink-0 rounded-full object-cover", className)}
      />
    );
  }

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-bold",
        fallbackClassName
      )}
    >
      {initials}
    </span>
  );
}

export function ProfileSidebarLink({
  active = false,
  user,
}: {
  active?: boolean;
  user?: SidebarUser | null;
}) {
  const displayName = user?.name?.trim() || "Traveler";

  return (
    <div className="px-4 py-2.5 border-t border-[#404656] mt-auto">
      <Link
        href="/profile"
        className={cn(
          "flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 bg-[#333946] border transition-colors group",
          active
            ? "border-[#ff6b35]"
            : "border-[#ff6b35]/55 hover:border-[#ff6b35]"
        )}
      >
        <div className="flex items-center gap-3 min-w-0">
          <UserAvatar
            src={user?.image}
            name={displayName}
            className="h-9 w-9 border border-[#ff6b35]/60"
            fallbackClassName="h-9 w-9 bg-[#ff6b35] text-xs text-white"
          />
          <div className="min-w-0">
            <span className="block truncate text-sm font-bold text-slate-100 group-hover:text-white">
              {displayName}
            </span>
            <span className="block truncate text-xs text-slate-400">
              Traveler Profile
            </span>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-[#ff6b35] transition-colors" />
      </Link>
    </div>
  );
}
