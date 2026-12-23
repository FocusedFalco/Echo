"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { List, Loader2, Plus, Search, X } from "lucide-react";
import type { DestinationSummaryDTO } from "@/lib/data/queries";
import { CROWD_BENCHMARK, getPeakForDay } from "@/lib/similarity";
import { cn, formatShortDate } from "@/lib/utils";
import {
  LiveClockHeader,
  ProfileSidebarLink,
  UserAvatar,
  type SidebarUser,
} from "./MapSidebar";

const IndiaMap = dynamic(() => import("./IndiaMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[420px] lg:min-h-screen w-full items-center justify-center bg-[#1e222a] text-sm text-slate-400">
      Loading dark India map…
    </div>
  ),
});

const DISCOVER_COUNTRIES = [
  { code: "IN", label: "India (IN)" },
  { code: "TH", label: "Thailand (TH)" },
  { code: "ID", label: "Indonesia (ID)" },
  { code: "AE", label: "UAE (AE)" },
  { code: "SG", label: "Singapore (SG)" },
  { code: "JP", label: "Japan (JP)" },
  { code: "GB", label: "UK (GB)" },
  { code: "US", label: "USA (US)" },
];

function getDotClass(peak: number): string {
  if (peak >= CROWD_BENCHMARK) return "bg-red-500 shadow-[0_0_8px_#ef4444]";
  if (peak >= 50) return "bg-amber-400 shadow-[0_0_8px_#f59e0b]";
  return "bg-emerald-500 shadow-[0_0_8px_#10b981]";
}

export function OverviewClient({
  destinations,
  currentUser,
}: {
  destinations: DestinationSummaryDTO[];
  serpapiRemaining?: number | null;
  currentUser?: SidebarUser | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selectedDay, setSelectedDay] = useState(5);
  const [activeCityId, setActiveCityId] = useState<string | null>(
    destinations[0]?.id ?? null
  );

  // Add City Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [newCityName, setNewCityName] = useState("");
  const [newCityCountry, setNewCityCountry] = useState("IN");
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  const [listError, setListError] = useState<string | null>(null);

  const visibleDestinations = useMemo(
    () => destinations.filter((d) => !removedIds.has(d.id)),
    [destinations, removedIds]
  );

  const handleUntrack = async (destId: string, destName: string) => {
    setListError(null);
    // Optimistically hide the city for instant perceived latency
    setRemovedIds((prev) => new Set(prev).add(destId));
    try {
      const res = await fetch(`/api/destinations/${destId}/untrack`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error ?? `Failed to remove ${destName}.`);
      }
      router.refresh();
    } catch (err) {
      // Roll back optimistic removal if server request fails
      setRemovedIds((prev) => {
        const next = new Set(prev);
        next.delete(destId);
        return next;
      });
      setListError(
        err instanceof Error ? err.message : `Could not remove ${destName}.`
      );
    }
  };

  const futureDays = useMemo(() => {
    const first = destinations[0];
    if (!first) return [];
    return first.dailyCurve.filter((d) => d.dayOffset >= 1 && d.dayOffset <= 7);
  }, [destinations]);

  const selectedDateLabel = useMemo(() => {
    const hit = futureDays.find((d) => d.dayOffset === selectedDay);
    return hit ? formatShortDate(hit.date) : `Day +${selectedDay}`;
  }, [futureDays, selectedDay]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visibleDestinations
      .filter((d) => {
        if (!q) return true;
        return (
          d.name.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          getPeakForDay(b, selectedDay) - getPeakForDay(a, selectedDay)
      );
  }, [visibleDestinations, query, selectedDay]);

  const openAddModal = (prefill = "") => {
    setNewCityName(prefill);
    setDiscoverError(null);
    setModalOpen(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newCityName.trim().length < 2) {
      setDiscoverError("Enter at least 2 characters for the city name.");
      return;
    }
    setDiscovering(true);
    setDiscoverError(null);
    try {
      const res = await fetch("/api/destinations/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: newCityName.trim(),
          countryCode: newCityCountry,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to add city.");
      setModalOpen(false);
      router.push(`/destinations/${json.id}`);
      router.refresh();
    } catch (err) {
      setDiscoverError(
        err instanceof Error ? err.message : "Failed to add city."
      );
    } finally {
      setDiscovering(false);
    }
  };

  return (
    <div className="relative h-[100dvh] lg:h-auto lg:min-h-screen flex flex-col lg:flex-row bg-[#1e222a] overflow-hidden lg:overflow-visible">
      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* Sidebar: slide-over drawer on mobile, fixed 320px left rail on desktop */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-[86vw] max-w-[320px] lg:w-[320px] lg:z-30 shrink-0 bg-[#2a2f3a] border-r border-[#404656] flex flex-col transition-transform duration-200 ease-out",
          drawerOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        <div className="relative">
          <LiveClockHeader />
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawerOpen(false)}
            className="lg:hidden absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-[#333946] hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tracked Places KPI */}
        <div className="px-5 py-4 border-b border-[#404656]">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
            <span className="h-2 w-2 rounded-full bg-[#ff6b35]" />
            Tracked Places
          </div>
          <p className="mt-1 text-4xl font-extrabold text-slate-100 tabular-nums leading-none">
            {visibleDestinations.length}
          </p>
        </div>

        {/* 7-Day Date Selector Strip */}
        <div className="px-5 py-3.5 border-b border-[#404656] space-y-2">
          <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
            Select Date (Next 7 Days)
          </span>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {futureDays.map((day) => {
              const active = day.dayOffset === selectedDay;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDay(day.dayOffset)}
                  className={cn(
                    "shrink-0 rounded-md border px-2.5 py-1.5 text-center transition min-w-[54px]",
                    active
                      ? "border-[#ff6b35] bg-[#ff6b35] text-white"
                      : "border-[#404656] bg-[#242832] text-slate-300 hover:bg-[#333946]"
                  )}
                >
                  <span className="block text-[10px] font-bold">{day.label}</span>
                  <span className="block text-[9px] opacity-80">
                    {formatShortDate(day.date)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search + Add City */}
        <div className="px-5 py-3.5 border-b border-[#404656] flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search city..."
              className="h-9 w-full rounded-md border border-[#404656] bg-[#242832] pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#ff6b35] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => openAddModal(query.trim())}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md bg-[#ff6b35] px-2.5 text-xs font-bold text-white transition hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>

        {/* Cities List — clicking a city expands into /destinations/[id] */}
        <div className="px-5 py-3.5 flex-1 overflow-y-auto space-y-2">
          <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
            Cities • {selectedDateLabel}
          </span>
          {listError && (
            <p
              role="alert"
              className="rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-200"
            >
              {listError}
            </p>
          )}
          {visibleDestinations.length === 0 && !query.trim() ? (
            <div className="rounded-lg border border-dashed border-[#404656] bg-[#242832] p-4 text-center space-y-2.5">
              <p className="text-xs text-slate-400">
                No tracked cities yet. Add a city to start tracking its peak
                crowd score.
              </p>
              <button
                type="button"
                onClick={() => openAddModal("")}
                className="rounded-md bg-[#ff6b35] px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-90 cursor-pointer"
              >
                + Add City
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#404656] bg-[#242832] p-3 text-center space-y-2">
              <p className="text-xs text-slate-400">
                &ldquo;{query.trim()}&rdquo; not on your map yet.
              </p>
              <button
                type="button"
                onClick={() => openAddModal(query.trim())}
                className="rounded-md bg-[#ff6b35] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 cursor-pointer"
              >
                + Add &ldquo;{query.trim()}&rdquo;
              </button>
            </div>
          ) : (
            <ul className="space-y-1">
              {filtered.map((dest) => {
                const peak = getPeakForDay(dest, selectedDay);
                const isSelected = dest.id === activeCityId;
                return (
                  <li key={dest.id} className="group relative flex items-center">
                    <Link
                      href={`/destinations/${dest.id}`}
                      onMouseEnter={() => setActiveCityId(dest.id)}
                      className={cn(
                        "flex-1 flex items-center justify-between rounded-md px-3 py-2 text-sm transition-colors",
                        isSelected
                          ? "bg-[#333946] text-white"
                          : "text-slate-300 hover:bg-[#333946] hover:text-white"
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={cn(
                            "h-2.5 w-2.5 shrink-0 rounded-full",
                            getDotClass(peak)
                          )}
                        />
                        <span className="truncate font-medium">{dest.name}</span>
                      </span>
                      <span className="text-xs font-bold tabular-nums text-slate-200 group-hover:mr-5 transition-all">
                        {Math.round(peak)}
                      </span>
                    </Link>
                    <button
                      type="button"
                      title={`Remove ${dest.name}`}
                      aria-label={`Remove ${dest.name}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void handleUntrack(dest.id, dest.name);
                      }}
                      className="opacity-0 group-hover:opacity-100 absolute right-2 p-0.5 text-slate-400 hover:text-red-400 transition-opacity cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <ProfileSidebarLink user={currentUser} />
      </aside>

      {/* Full-Screen Dark India Map */}
      <main className="relative flex-1 h-[100dvh] w-full lg:h-screen lg:ml-[320px] bg-[#1e222a] cp-content-enter">
        <IndiaMap
          destinations={filtered.length > 0 ? filtered : visibleDestinations}
          selectedDay={selectedDay}
          selectedDateLabel={selectedDateLabel}
          activeCityId={activeCityId}
          onSelectCity={setActiveCityId}
        />

        {/* Mobile Floating Top Bar: Minimized drawer toggle + profile avatar */}
        <div className="lg:hidden pointer-events-none fixed top-3 inset-x-3 z-20 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-[#404656] bg-[#2a2f3a]/95 backdrop-blur-md px-3.5 py-2 text-xs font-bold text-slate-100 shadow-lg active:scale-95 transition cursor-pointer"
          >
            <List className="h-4 w-4 text-[#ff6b35]" />
            <span>Cities ({visibleDestinations.length})</span>
            <span className="text-slate-400 font-medium">• {selectedDateLabel}</span>
          </button>

          <Link
            href="/profile"
            aria-label="Open profile"
            className="pointer-events-auto rounded-full shadow-lg border border-[#ff6b35]/60 bg-[#2a2f3a]/95 p-0.5"
          >
            <UserAvatar
              src={currentUser?.image}
              name={currentUser?.name}
              className="h-8 w-8"
              fallbackClassName="h-8 w-8 bg-[#ff6b35] text-xs text-white"
            />
          </Link>
        </div>

        {/* Mobile Bottom-Right Floating + Add City Button */}
        <button
          type="button"
          aria-label="Add a city"
          onClick={() => openAddModal("")}
          className="lg:hidden fixed right-5 bottom-6 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-[#ff6b35] hover:bg-[#ff7d4d] text-white shadow-[0_8px_28px_rgba(255,107,53,0.45)] active:scale-95 transition cursor-pointer"
        >
          <Plus className="h-7 w-7 stroke-[2.5]" />
        </button>
      </main>

      {/* Dark Add City Modal */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-[2px] p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !discovering) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-[#404656] bg-[#2a2f3a] p-5 sm:p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-100">
                  Add a New Place
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Pin a destination onto your India crowd map.
                </p>
              </div>
              <button
                type="button"
                disabled={discovering}
                onClick={() => setModalOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-[#333946] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Destination Name
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newCityName}
                  onChange={(e) => setNewCityName(e.target.value)}
                  placeholder="e.g. Udaipur, Ooty, Rishikesh, Darjeeling"
                  className="h-11 w-full rounded-md border border-[#404656] bg-[#242832] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#ff6b35] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Country
                </label>
                <select
                  value={newCityCountry}
                  onChange={(e) => setNewCityCountry(e.target.value)}
                  className="h-11 w-full rounded-md border border-[#404656] bg-[#242832] px-3 text-sm text-slate-100 focus:border-[#ff6b35] focus:outline-none"
                >
                  {DISCOVER_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              {discoverError ? (
                <div className="rounded-md border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300">
                  {discoverError}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={discovering}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#ff6b35] text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-60"
              >
                {discovering ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Adding destination…
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    Add &amp; View Forecast
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
