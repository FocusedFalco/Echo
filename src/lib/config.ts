import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().default("file:./data/crowdpulse.db"),
  DATA_MODE: z.enum(["mock", "live"]).default("mock"),
  SERPAPI_MONTHLY_BUDGET: z.coerce.number().int().positive().default(220),
  BESTTIME_MONTHLY_BUDGET: z.coerce.number().int().positive().default(100),
  AMADEUS_MONTHLY_BUDGET: z.coerce.number().int().positive().default(500),
  OPENWEATHER_DAILY_BUDGET: z.coerce.number().int().positive().default(200),
  CRON_SECRET: z.string().default("local-dev-secret"),
  SERPAPI_API_KEY: z.string().optional(),
  AMADEUS_CLIENT_ID: z.string().optional(),
  AMADEUS_CLIENT_SECRET: z.string().optional(),
  AMADEUS_ENV: z.enum(["test", "production"]).default("test"),
  BESTTIME_API_KEY_PRIVATE: z.string().optional(),
  BESTTIME_API_KEY_PUBLIC: z.string().optional(),
  OPENWEATHER_API_KEY: z.string().optional(),
  PREDICTHQ_ACCESS_TOKEN: z.string().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

export function getEnv(): AppEnv {
  return envSchema.parse(process.env);
}

export interface PilotDestinationConfig {
  id: string;
  name: string;
  state: string;
  countryCode: string;
  category: "Beach" | "Hill" | "Heritage" | "Nature";
  tagline: string;
  serpapiQuery: string;
  airportIata: string;
  originIatas: string[];
  baselineHotelCount: number;
  baselineMedianPrice: number;
  baselineSeats: number;
  isOutdoor: boolean;
  lat: number;
  lon: number;
  accentColor: string;
  venues: Array<{
    id: string;
    name: string;
    venueType: "Beach" | "Market" | "Landmark" | "Nature";
    address: string;
  }>;
}

export const PILOT_DESTINATIONS: PilotDestinationConfig[] = [
  {
    id: "goa",
    name: "Goa",
    state: "Goa",
    countryCode: "IN",
    category: "Beach",
    tagline: "Coastal nightlife, beaches & winter peak surge",
    serpapiQuery: "Hotels in North Goa, India",
    airportIata: "GOI",
    originIatas: ["BOM", "DEL", "BLR"],
    baselineHotelCount: 20,
    baselineMedianPrice: 4200,
    baselineSeats: 54,
    isOutdoor: true,
    lat: 15.2993,
    lon: 74.124,
    accentColor: "#f97316",
    venues: [
      {
        id: "goa-mall-de-goa",
        name: "Mall De Goa",
        venueType: "Market",
        address: "Porvorim, Goa, India",
      },
      {
        id: "goa-caculo-mall",
        name: "Caculo Mall",
        venueType: "Market",
        address: "Panaji, Goa, India",
      },
    ],
  },
  {
    id: "jaipur",
    name: "Jaipur",
    state: "Rajasthan",
    countryCode: "IN",
    category: "Heritage",
    tagline: "Royal forts, pink city bazaars & cultural tours",
    serpapiQuery: "Hotels in Jaipur, India",
    airportIata: "JAI",
    originIatas: ["DEL", "BOM"],
    baselineHotelCount: 20,
    baselineMedianPrice: 3600,
    baselineSeats: 42,
    isOutdoor: false,
    lat: 26.9124,
    lon: 75.7873,
    accentColor: "#e11d48",
    venues: [
      {
        id: "jaipur-besttime-anchor",
        name: "World Trade Park",
        venueType: "Market",
        address: "Malviya Nagar, Jaipur, Rajasthan, India",
      },
    ],
  },
  {
    id: "manali",
    name: "Manali",
    state: "Himachal Pradesh",
    countryCode: "IN",
    category: "Hill",
    tagline: "Snowy valleys, mountain passes & weekend road-trippers",
    serpapiQuery: "Hotels in Manali, India",
    airportIata: "KUU",
    originIatas: ["DEL"],
    baselineHotelCount: 20,
    baselineMedianPrice: 3400,
    baselineSeats: 18,
    isOutdoor: true,
    lat: 32.2432,
    lon: 77.1892,
    accentColor: "#0ea5e9",
    venues: [
      {
        id: "manali-besttime-anchor",
        name: "Hadimba Devi Temple",
        venueType: "Landmark",
        address: "Manali, Himachal Pradesh, India",
      },
    ],
  },
  {
    id: "coorg",
    name: "Coorg",
    state: "Karnataka",
    countryCode: "IN",
    category: "Nature",
    tagline: "Misty coffee estates, waterfalls & calm escapes",
    serpapiQuery: "Hotels in Coorg Madikeri, India",
    airportIata: "MYQ",
    originIatas: ["BLR", "MAA"],
    baselineHotelCount: 20,
    baselineMedianPrice: 3900,
    baselineSeats: 24,
    isOutdoor: true,
    lat: 12.3375,
    lon: 75.8069,
    accentColor: "#10b981",
    venues: [
      {
        id: "coorg-besttime-anchor",
        name: "Raja's Seat",
        venueType: "Nature",
        address: "Madikeri, Coorg, Karnataka, India",
      },
    ],
  },
  {
    id: "gokarna",
    name: "Gokarna",
    state: "Karnataka",
    countryCode: "IN",
    category: "Beach",
    tagline: "Laid-back coves, cliff trails & quieter Goa alternative",
    serpapiQuery: "Hotels in Gokarna, India",
    airportIata: "GOI",
    originIatas: ["BLR", "BOM"],
    baselineHotelCount: 20,
    baselineMedianPrice: 2800,
    baselineSeats: 36,
    isOutdoor: true,
    lat: 14.5479,
    lon: 74.3188,
    accentColor: "#14b8a6",
    venues: [
      {
        id: "gokarna-besttime-anchor",
        name: "Mahabaleshwar Temple",
        venueType: "Landmark",
        address: "Gokarna, Karnataka, India",
      },
    ],
  },
];

export const QUOTA_LIMITS = {
  serpapi: { monthlyCap: 250, label: "SerpApi (Google Hotels)" },
  besttime: { monthlyCap: 150, label: "BestTime.app (Foot Traffic)" },
  amadeus: { monthlyCap: 1000, label: "Amadeus Test API (Flights)" },
  openweather: { dailyCap: 1000, label: "OpenWeatherMap (5-Day Weather)" },
  nager: { monthlyCap: null, label: "Nager.Date (Public Holidays)" },
} as const;
