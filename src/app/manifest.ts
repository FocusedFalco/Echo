import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CrowdPulse — 5-Day Crowd Forecast",
    short_name: "CrowdPulse",
    description:
      "5-day travel destination crowd forecasting powered by supply depletion and live busyness proxies.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f7f9",
    theme_color: "#0f172a",
  };
}
