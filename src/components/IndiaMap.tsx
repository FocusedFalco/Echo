"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import L from "leaflet";
import type { DestinationSummaryDTO } from "@/lib/data/queries";
import { CROWD_BENCHMARK, getPeakForDay } from "@/lib/similarity";

function getDotStatus(peak: number): {
  color: string;
  coreHot: string;
  glowMid: string;
  glowOuter: string;
} {
  if (peak >= CROWD_BENCHMARK) {
    return {
      color: "rgba(220, 95, 95, 0.85)",
      coreHot: "rgba(248, 178, 178, 0.9)",
      glowMid: "rgba(220, 95, 95, 0.34)",
      glowOuter: "rgba(220, 95, 95, 0.1)",
    };
  }
  if (peak >= 50) {
    return {
      color: "rgba(218, 165, 68, 0.85)",
      coreHot: "rgba(245, 214, 150, 0.9)",
      glowMid: "rgba(218, 165, 68, 0.32)",
      glowOuter: "rgba(218, 165, 68, 0.1)",
    };
  }
  return {
    color: "rgba(62, 168, 130, 0.85)",
    coreHot: "rgba(155, 222, 198, 0.9)",
    glowMid: "rgba(62, 168, 130, 0.3)",
    glowOuter: "rgba(62, 168, 130, 0.09)",
  };
}

export default function IndiaMap({
  destinations,
  selectedDay,
  selectedDateLabel,
  activeCityId,
  onSelectCity,
}: {
  destinations: DestinationSummaryDTO[];
  selectedDay: number;
  selectedDateLabel: string;
  activeCityId: string | null;
  onSelectCity: (id: string) => void;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());

  // Initialize real dark CartoDB Dark Matter Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const isMobile = window.innerWidth < 640;
    const map = L.map(containerRef.current, {
      center: [22.4, 79.8],
      zoom: isMobile ? 4 : 5,
      minZoom: 4,
      maxZoom: 12,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
      className: "cp-dark-tiles",
    }).addTo(map);

    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  // Re-render pulsing green/yellow/red dot markers when data or selected date changes
  useEffect(() => {
    const layer = layerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    layer.clearLayers();
    markersRef.current.clear();

    for (const dest of destinations) {
      const peak = getPeakForDay(dest, selectedDay);
      const status = getDotStatus(peak);
      const isActive = dest.id === activeCityId;
      const heatSize = isActive ? 54 : 44;
      const coreSize = isActive ? 7 : 6;

      const icon = L.divIcon({
        className: "",
        iconSize: [heatSize, heatSize],
        iconAnchor: [heatSize / 2, heatSize / 2],
        html: `
          <div class="cp-marker-wrap ${isActive ? "cp-marker-active" : ""}" style="width:${heatSize}px;height:${heatSize}px;">
            <span class="cp-heat-bloom" style="background:radial-gradient(circle, ${status.glowMid} 0%, ${status.glowOuter} 48%, rgba(0,0,0,0) 72%);"></span>
            <span class="cp-heat-core" style="width:${coreSize}px;height:${coreSize}px;background:${status.coreHot};box-shadow:0 0 8px 1px ${status.color}, 0 0 16px 2px ${status.glowMid};"></span>
          </div>
        `,
      });

      const marker = L.marker([dest.lat, dest.lon], { icon }).addTo(layer);

      const point = dest.dailyCurve.find((c) => c.dayOffset === selectedDay);
      const dateText = point
        ? `${point.label} ${new Date(`${point.date}T00:00:00`).getDate()}`
        : selectedDateLabel;
      const numColor =
        peak >= CROWD_BENCHMARK
          ? "#f87171"
          : peak >= 50
          ? "#fbbf24"
          : "#34d399";

      const popupEl = document.createElement("div");
      popupEl.style.padding = "11px 13px";
      popupEl.innerHTML = `
        <div style="font-size:14px;font-weight:700;color:#f8fafc;margin-bottom:8px;letter-spacing:-0.01em;">${dest.name}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;background:#262a33;border-radius:9px;padding:7px 10px;margin-bottom:8px;">
          <div>
            <div style="font-size:10px;font-weight:500;color:#9ca3af;margin-bottom:1px;">Now</div>
            <div style="font-size:16px;font-weight:700;color:#f8fafc;font-variant-numeric:tabular-nums;line-height:1.1;">${Math.round(dest.scoreNow)}</div>
          </div>
          <span style="color:#9ca3af;font-size:14px;font-weight:500;">→</span>
          <div style="text-align:right;">
            <div style="font-size:10px;font-weight:500;color:#9ca3af;margin-bottom:1px;">${dateText}</div>
            <div style="font-size:16px;font-weight:700;color:${numColor};font-variant-numeric:tabular-nums;line-height:1.1;">${Math.round(peak)}</div>
          </div>
        </div>
        <button data-nav-city="${dest.id}" style="background:none;border:none;padding:0;color:#efa082;font-size:11px;font-weight:600;cursor:pointer;text-align:left;">
          View 7-day forecast
        </button>
      `;

      const navBtn = popupEl.querySelector(`[data-nav-city="${dest.id}"]`);
      navBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        router.push(`/destinations/${dest.id}`);
      });

      const isCompact = window.innerWidth < 768;
      marker.bindPopup(popupEl, {
        className: isCompact
          ? "cp-leaflet-popup"
          : "cp-leaflet-popup cp-leaflet-popup-right",
        offset: isCompact ? [0, -14] : [116, 68],
        closeButton: false,
        autoPan: true,
        autoPanPadding: [24, 24],
      });

      marker.on("click", () => {
        onSelectCity(dest.id);
      });

      markersRef.current.set(dest.id, marker);
    }
  }, [destinations, selectedDay, selectedDateLabel, activeCityId, onSelectCity, router]);

  // Gently open popup on desktop when a city is highlighted from sidebar hover/focus
  useEffect(() => {
    if (!activeCityId || !mapRef.current) return;
    if (window.innerWidth < 1024) return;
    const marker = markersRef.current.get(activeCityId);
    if (!marker) return;
    marker.openPopup();
  }, [activeCityId]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full min-h-[100dvh] lg:min-h-screen z-0"
    />
  );
}
