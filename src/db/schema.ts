import { sqliteTable, text, integer, real, uniqueIndex, primaryKey } from "drizzle-orm/sqlite-core";

export const destinations = sqliteTable("destinations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  state: text("state").notNull(),
  countryCode: text("country_code").notNull().default("IN"),
  category: text("category").notNull(), // "Beach" | "Hill" | "Heritage" | "Nature"
  tagline: text("tagline").notNull(),
  airportIata: text("airport_iata").notNull(),
  originIatasJson: text("origin_iatas_json").notNull(), // JSON array string
  baselineHotelCount: integer("baseline_hotel_count").notNull(),
  baselineMedianPrice: real("baseline_median_price").notNull(),
  baselineSeats: integer("baseline_seats").notNull(),
  isOutdoor: integer("is_outdoor", { mode: "boolean" }).notNull().default(true),
  lat: real("lat").notNull(),
  lon: real("lon").notNull(),
  accentColor: text("accent_color").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
});

export const venues = sqliteTable("venues", {
  id: text("id").primaryKey(),
  destinationId: text("destination_id")
    .notNull()
    .references(() => destinations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  venueType: text("venue_type").notNull(), // "Beach" | "Market" | "Landmark" | "Nature"
  address: text("address").notNull(),
  besttimeVenueId: text("besttime_venue_id"),
  liveBusyness: real("live_busyness"),
  todayPeakBusyness: real("today_peak_busyness"),
  peakHour: integer("peak_hour"), // 0..23 predicted peak hour from weekly curve
  actualPeakBusyness: real("actual_peak_busyness"), // locked once captured at/after peakHour
  actualPeakDate: text("actual_peak_date"), // YYYY-MM-DD when peak attempt ran
  actualPeakCapturedAt: text("actual_peak_captured_at"), // ISO timestamp
  weeklyCurveJson: text("weekly_curve_json").notNull(), // 24-hour array for today
  forecastUpdatedAt: text("forecast_updated_at").notNull(),
});

export const dailySnapshots = sqliteTable(
  "daily_snapshots",
  {
    id: text("id").primaryKey(),
    destinationId: text("destination_id")
      .notNull()
      .references(() => destinations.id, { onDelete: "cascade" }),
    snapshotDate: text("snapshot_date").notNull(), // YYYY-MM-DD when captured
    targetDate: text("target_date").notNull(), // YYYY-MM-DD forecast date
    horizonDays: integer("horizon_days").notNull(), // 0 for tonight, 5 for Day+5
    availableHotels: integer("available_hotels").notNull(),
    medianHotelPrice: real("median_hotel_price").notNull(),
    priceCurrency: text("price_currency").notNull().default("INR"),
    inboundSeatsRemaining: integer("inbound_seats_remaining"),
    flightsChecked: integer("flights_checked"),
    liveBusynessScore: real("live_busyness_score"),
    todayPeakBusynessScore: real("today_peak_busyness_score"),
    isLongWeekend: integer("is_long_weekend", { mode: "boolean" })
      .notNull()
      .default(false),
    holidayName: text("holiday_name"),
    rainProbability: real("rain_probability"),
    tempC: real("temp_c"),
    weatherLabel: text("weather_label"),
    dataMode: text("data_mode").notNull().default("mock"), // "mock" | "live"
    capturedAt: text("captured_at").notNull(),
  },
  (table) => [
    uniqueIndex("snapshot_dest_date_horizon_idx").on(
      table.destinationId,
      table.snapshotDate,
      table.horizonDays
    ),
  ]
);

export const crowdForecasts = sqliteTable(
  "crowd_forecasts",
  {
    id: text("id").primaryKey(),
    destinationId: text("destination_id")
      .notNull()
      .references(() => destinations.id, { onDelete: "cascade" }),
    computedForDate: text("computed_for_date").notNull(),
    scoreNow: real("score_now").notNull(),
    scoreDay5: real("score_day_5").notNull(),
    velocity24h: real("velocity_24h").notNull(),
    velocityApplied: integer("velocity_applied", { mode: "boolean" })
      .notNull()
      .default(false),
    velocityOverride: integer("velocity_override", { mode: "boolean" })
      .notNull()
      .default(false),
    dailyCurveJson: text("daily_curve_json").notNull(),
    factorsJson: text("factors_json").notNull(),
    verdict: text("verdict").notNull(), // "green" | "yellow" | "red"
    verdictLabel: text("verdict_label").notNull(),
    recommendation: text("recommendation").notNull(),
    confidence: text("confidence").notNull(), // "low" | "medium" | "high"
    computedAt: text("computed_at").notNull(),
  },
  (table) => [
    uniqueIndex("forecast_dest_date_idx").on(
      table.destinationId,
      table.computedForDate
    ),
  ]
);

export const ingestionRuns = sqliteTable("ingestion_runs", {
  id: text("id").primaryKey(),
  mode: text("mode").notNull(), // "mock" | "live" | "dry-run"
  status: text("status").notNull(), // "success" | "partial" | "failed"
  destinationsProcessed: integer("destinations_processed").notNull().default(0),
  summaryJson: text("summary_json").notNull(),
  startedAt: text("started_at").notNull(),
  finishedAt: text("finished_at").notNull(),
});

export const apiUsageLog = sqliteTable("api_usage_log", {
  id: text("id").primaryKey(),
  runId: text("run_id").references(() => ingestionRuns.id, {
    onDelete: "set null",
  }),
  provider: text("provider").notNull(), // "serpapi" | "amadeus" | "besttime" | "nager" | "openweather"
  endpoint: text("endpoint").notNull(),
  statusCode: integer("status_code").notNull(),
  creditsUsed: integer("credits_used").notNull().default(1),
  dataMode: text("data_mode").notNull().default("mock"), // "mock" | "live"
  calledAt: text("called_at").notNull(),
});

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"), // null for OAuth-only users
  image: text("image"),
  provider: text("provider").notNull().default("credentials"), // "credentials" | "google"
  gender: text("gender").notNull().default("Not set"),
  homeCity: text("home_city").notNull().default("Bengaluru"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const userDestinations = sqliteTable(
  "user_destinations",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    destinationId: text("destination_id")
      .notNull()
      .references(() => destinations.id, { onDelete: "cascade" }),
    addedAt: text("added_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.destinationId] })]
);
