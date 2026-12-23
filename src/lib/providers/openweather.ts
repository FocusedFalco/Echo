import { z } from "zod";
import { canConsumeQuota } from "../quota";

const WeatherForecastSchema = z.object({
  list: z
    .array(
      z.object({
        dt_txt: z.string(),
        pop: z.number().optional(),
        main: z.object({ temp: z.number() }),
        weather: z.array(z.object({ main: z.string() })).optional(),
      })
    )
    .optional(),
});

export interface WeatherDayResult {
  date: string;
  rainProbability: number;
  tempC: number;
  label: string;
}

export async function fetchFiveDayWeather(params: {
  lat: number;
  lon: number;
  apiKey?: string;
}): Promise<{ days: WeatherDayResult[]; creditsUsed: number }> {
  if (!params.apiKey) {
    return { days: [], creditsUsed: 0 };
  }

  const quota = await canConsumeQuota("openweather", 1);
  if (!quota.allowed) {
    return { days: [], creditsUsed: 0 };
  }

  const url = new URL("https://api.openweathermap.org/data/2.5/forecast");
  url.searchParams.set("lat", String(params.lat));
  url.searchParams.set("lon", String(params.lon));
  url.searchParams.set("units", "metric");
  url.searchParams.set("appid", params.apiKey);

  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });

  if (!res.ok) {
    return { days: [], creditsUsed: 1 };
  }

  const parsed = WeatherForecastSchema.safeParse(await res.json());
  if (!parsed.success || !parsed.data.list) {
    return { days: [], creditsUsed: 1 };
  }

  const grouped = new Map<
    string,
    { maxPop: number; temps: number[]; labels: string[] }
  >();

  for (const item of parsed.data.list) {
    const date = item.dt_txt.slice(0, 10);
    const entry = grouped.get(date) ?? { maxPop: 0, temps: [], labels: [] };
    entry.maxPop = Math.max(entry.maxPop, (item.pop ?? 0) * 100);
    entry.temps.push(item.main.temp);
    if (item.weather?.[0]?.main) entry.labels.push(item.weather[0].main);
    grouped.set(date, entry);
  }

  const days: WeatherDayResult[] = Array.from(grouped.entries())
    .slice(0, 6)
    .map(([date, info]) => ({
      date,
      rainProbability: Math.round(info.maxPop),
      tempC: Math.round(
        info.temps.reduce((sum, t) => sum + t, 0) / Math.max(info.temps.length, 1)
      ),
      label: info.labels[Math.floor(info.labels.length / 2)] ?? "Clear",
    }));

  return { days, creditsUsed: 1 };
}
