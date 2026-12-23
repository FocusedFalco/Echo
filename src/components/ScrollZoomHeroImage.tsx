"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight } from "lucide-react";

export function ScrollZoomHero({
  src,
  alt,
}: {
  src: string;
  alt: string;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const headlineRef = useRef<HTMLDivElement>(null);
  const ctaRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const img = imgRef.current;
    const shade = shadeRef.current;
    const brand = brandRef.current;
    const headline = headlineRef.current;
    const cta = ctaRef.current;
    const hint = hintRef.current;
    if (!section || !img || !shade || !brand || !headline || !cta) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (prefersReduced) {
      gsap.set(brand, { opacity: 0 });
      gsap.set([headline, cta], { opacity: 1, y: 0 });
      gsap.set(shade, { opacity: 0.6 });
      if (hint) gsap.set(hint, { opacity: 0 });
      return;
    }

    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "+=150%",
          pin: true,
          scrub: 0.6,
          anticipatePin: 1,
        },
      });

      // Photo zooms smoothly across the entire scroll
      tl.fromTo(
        img,
        { scale: 1 },
        { scale: 1.32, ease: "none", duration: 1 },
        0
      );

      // Subtle dark overlay fades in for crisp text contrast
      tl.fromTo(
        shade,
        { opacity: 0.16 },
        { opacity: 0.72, ease: "none", duration: 0.75 },
        0.1
      );

      // Center "ECHO" wordmark fades & drifts out as user scrolls
      tl.to(
        brand,
        {
          opacity: 0,
          scale: 1.18,
          y: -40,
          ease: "power2.in",
          duration: 0.28,
        },
        0.02
      );

      // Scroll cue disappears right away
      if (hint) {
        tl.to(hint, { opacity: 0, y: -12, ease: "power1.out", duration: 0.16 }, 0);
      }

      // Headline emerges cleanly into center
      tl.fromTo(
        headline,
        { opacity: 0, y: 68 },
        { opacity: 1, y: 0, ease: "power2.out", duration: 0.42 },
        0.28
      );

      // Copy + CTA emerge right after
      tl.fromTo(
        cta,
        { opacity: 0, y: 36 },
        { opacity: 1, y: 0, ease: "power2.out", duration: 0.34 },
        0.55
      );
    }, section);

    return () => ctx.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      className="relative h-screen w-full overflow-hidden bg-[#0e0e0e]"
    >
      {/* Full-bleed background photo */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        className="absolute inset-0 h-full w-full object-cover will-change-transform"
      />

      {/* Darkening scrim driven by scroll */}
      <div
        ref={shadeRef}
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#0e0e0e] via-[#0e0e0e]/75 to-[#0e0e0e]/35 opacity-[0.16]"
      />

      {/* Opening Center Brand Title — disappears on scroll */}
      <div
        ref={brandRef}
        className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none will-change-transform"
      >
        <span className="font-display text-[26vw] sm:text-[20vw] lg:text-[220px] leading-none uppercase tracking-[0.04em] text-white drop-shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
          Echo
        </span>
      </div>

      {/* Bottom subtle scroll cue */}
      <span
        ref={hintRef}
        aria-hidden="true"
        className="absolute bottom-8 left-1/2 -translate-x-1/2 z-10 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/80"
      >
        Scroll ↓
      </span>

      {/* Emerging Headline + Copy + Single CTA */}
      <div className="relative z-10 h-full w-full flex flex-col items-center justify-center px-5 sm:px-8 text-center">
        <div ref={headlineRef} className="opacity-0 will-change-transform">
          <h1 className="font-display text-[15vw] sm:text-[12vw] lg:text-[138px] leading-[0.88] uppercase tracking-[-0.01em] text-white drop-shadow-2xl">
            Know the crowd
            <br />
            <span className="text-[#ff4d12]">before you go.</span>
          </h1>
        </div>

        <div
          ref={ctaRef}
          className="mt-8 space-y-6 max-w-xl opacity-0 will-change-transform"
        >
          <p className="text-lg sm:text-xl font-medium text-neutral-100 leading-snug">
            See today&apos;s peak crowd score and the next 7 days across India.
            If a place hits <span className="text-[#ff4d12] font-bold">75</span>
            , pick a quieter match.
          </p>

          <div>
            <Link
              href="/signup"
              className="inline-flex items-center gap-2.5 rounded-full bg-[#ff4d12] hover:bg-[#ff622d] px-8 py-3.5 text-sm font-bold text-white shadow-[0_0_40px_rgba(255,77,18,0.4)] transition"
            >
              Create free account
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
