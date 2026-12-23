import { client } from "./index";

let bootstrapped = false;

export async function ensureDbSchema() {
  if (bootstrapped) return;

  await client.batch(
    [
      `CREATE TABLE IF NOT EXISTS destinations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        state TEXT NOT NULL,
        country_code TEXT NOT NULL DEFAULT 'IN',
        category TEXT NOT NULL,
        tagline TEXT NOT NULL,
        airport_iata TEXT NOT NULL,
        origin_iatas_json TEXT NOT NULL,
        baseline_hotel_count INTEGER NOT NULL,
        baseline_median_price REAL NOT NULL,
        baseline_seats INTEGER NOT NULL,
        is_outdoor INTEGER NOT NULL DEFAULT 1,
        lat REAL NOT NULL,
        lon REAL NOT NULL,
        accent_color TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1
      )`,
      `CREATE TABLE IF NOT EXISTS venues (
        id TEXT PRIMARY KEY,
        destination_id TEXT NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        venue_type TEXT NOT NULL,
        address TEXT NOT NULL,
        besttime_venue_id TEXT,
        live_busyness REAL,
        today_peak_busyness REAL,
        peak_hour INTEGER,
        actual_peak_busyness REAL,
        actual_peak_date TEXT,
        actual_peak_captured_at TEXT,
        weekly_curve_json TEXT NOT NULL,
        forecast_updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS daily_snapshots (
        id TEXT PRIMARY KEY,
        destination_id TEXT NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
        snapshot_date TEXT NOT NULL,
        target_date TEXT NOT NULL,
        horizon_days INTEGER NOT NULL,
        available_hotels INTEGER NOT NULL,
        median_hotel_price REAL NOT NULL,
        price_currency TEXT NOT NULL DEFAULT 'INR',
        inbound_seats_remaining INTEGER,
        flights_checked INTEGER,
        live_busyness_score REAL,
        today_peak_busyness_score REAL,
        is_long_weekend INTEGER NOT NULL DEFAULT 0,
        holiday_name TEXT,
        rain_probability REAL,
        temp_c REAL,
        weather_label TEXT,
        data_mode TEXT NOT NULL DEFAULT 'mock',
        captured_at TEXT NOT NULL
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS snapshot_dest_date_horizon_idx
        ON daily_snapshots(destination_id, snapshot_date, horizon_days)`,
      `CREATE TABLE IF NOT EXISTS crowd_forecasts (
        id TEXT PRIMARY KEY,
        destination_id TEXT NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
        computed_for_date TEXT NOT NULL,
        score_now REAL NOT NULL,
        score_day_5 REAL NOT NULL,
        velocity_24h REAL NOT NULL,
        velocity_applied INTEGER NOT NULL DEFAULT 0,
        velocity_override INTEGER NOT NULL DEFAULT 0,
        daily_curve_json TEXT NOT NULL,
        factors_json TEXT NOT NULL,
        verdict TEXT NOT NULL,
        verdict_label TEXT NOT NULL,
        recommendation TEXT NOT NULL,
        confidence TEXT NOT NULL,
        computed_at TEXT NOT NULL
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS forecast_dest_date_idx
        ON crowd_forecasts(destination_id, computed_for_date)`,
      `CREATE TABLE IF NOT EXISTS ingestion_runs (
        id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        status TEXT NOT NULL,
        destinations_processed INTEGER NOT NULL DEFAULT 0,
        summary_json TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS api_usage_log (
        id TEXT PRIMARY KEY,
        run_id TEXT REFERENCES ingestion_runs(id) ON DELETE SET NULL,
        provider TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        credits_used INTEGER NOT NULL DEFAULT 1,
        data_mode TEXT NOT NULL DEFAULT 'mock',
        called_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT,
        image TEXT,
        provider TEXT NOT NULL DEFAULT 'credentials',
        gender TEXT NOT NULL DEFAULT 'Not set',
        home_city TEXT NOT NULL DEFAULT 'Bengaluru',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS user_destinations (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        destination_id TEXT NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
        added_at TEXT NOT NULL,
        PRIMARY KEY (user_id, destination_id)
      )`,
    ],
    "write"
  );

  // Safe additive migrations for existing SQLite databases
  const venueMigrations = [
    `ALTER TABLE venues ADD COLUMN peak_hour INTEGER`,
    `ALTER TABLE venues ADD COLUMN actual_peak_busyness REAL`,
    `ALTER TABLE venues ADD COLUMN actual_peak_date TEXT`,
    `ALTER TABLE venues ADD COLUMN actual_peak_captured_at TEXT`,
    `ALTER TABLE users ADD COLUMN gender TEXT NOT NULL DEFAULT 'Not set'`,
  ];
  for (const stmt of venueMigrations) {
    try {
      await client.execute(stmt);
    } catch {
      // Column already exists
    }
  }

  bootstrapped = true;
}
