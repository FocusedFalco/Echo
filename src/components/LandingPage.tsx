import Link from "next/link";
import { ScrollZoomHero } from "./ScrollZoomHeroImage";

export interface LandingCity {
  name: string;
  state: string;
  now: number;
  future: number;
}

export function LandingPage({ cities = [] }: { cities?: LandingCity[] }) {
  return (
    <div className="min-h-screen bg-[#0e0e0e] text-[#f4f4f0] flex flex-col overflow-x-hidden selection:bg-[#ff4d12] selection:text-black">
      {/* Floating Minimal Top Menu */}
      <header className="fixed top-0 inset-x-0 z-40 h-16 px-5 sm:px-8 flex items-center justify-between bg-gradient-to-b from-[#0e0e0e]/60 to-transparent">
        <Link
          href="/"
          className="font-display text-lg tracking-[0.06em] uppercase text-white/90 hover:text-[#ff4d12] transition"
        >
          Echo
        </Link>

        <nav className="flex items-center gap-6 text-sm font-semibold">
          <Link
            href="/login"
            className="text-neutral-200 hover:text-white transition"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="text-[#ff4d12] hover:text-white transition"
          >
            Sign up
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        {/* Full-screen pinned GSAP ScrollTrigger zoom + emerging text */}
        <ScrollZoomHero
          src="/hero-india.jpg"
          alt="Himalayan mountain valley in India at dusk"
        />

        {/* Live Data Table (Zero matching cards, zero fake stats) */}
        {cities.length > 0 && (
          <section className="mx-auto max-w-6xl px-5 sm:px-8 py-20 sm:py-28">
            <div className="border-t-2 border-[#ff4d12] pt-6">
              <div className="flex items-baseline justify-between pb-4">
                <h2 className="font-display text-3xl sm:text-4xl uppercase tracking-wide text-white">
                  Right now in India
                </h2>
                <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400 tabular-nums">
                  Now → Day +X
                </span>
              </div>

              <div className="divide-y divide-neutral-800 border-y border-neutral-800">
                {cities.map((city) => {
                  const isHigh = city.future >= 75;
                  return (
                    <div
                      key={city.name}
                      className="py-5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="font-display text-2xl sm:text-3xl uppercase tracking-wide text-white leading-none">
                          {city.name}
                        </p>
                      </div>

                      <div className="flex items-center gap-6 shrink-0">
                        <div className="hidden sm:block relative w-40 h-2 rounded-full bg-neutral-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isHigh
                                ? "bg-[#ff4d12]"
                                : city.future >= 50
                                ? "bg-amber-400"
                                : "bg-emerald-500"
                            }`}
                            style={{ width: `${Math.min(100, city.future)}%` }}
                          />
                          <div
                            aria-hidden="true"
                            className="absolute top-0 bottom-0 w-px bg-white/80"
                            style={{ left: "75%" }}
                          />
                        </div>

                        <div className="flex items-center gap-2.5 tabular-nums">
                          <span className="font-display text-3xl sm:text-4xl leading-none text-neutral-400 min-w-[2.4ch] text-right">
                            {city.now}
                          </span>
                          <span className="text-neutral-600 text-lg leading-none">
                            →
                          </span>
                          <span
                            className={`font-display text-3xl sm:text-4xl leading-none min-w-[3ch] text-right ${
                              isHigh ? "text-[#ff4d12]" : "text-white"
                            }`}
                          >
                            {city.future}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Footer with creator name */}
      <footer className="border-t border-neutral-900 mx-auto w-full max-w-6xl px-5 sm:px-8 py-6 flex items-center justify-between text-xs text-neutral-500">
        <span>Echo by Rakshit Raj</span>
        <span>India</span>
      </footer>
    </div>
  );
}
