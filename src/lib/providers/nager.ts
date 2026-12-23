import { z } from "zod";
import fallbackHolidays from "@/data/holidays_fallback.json";

const LongWeekendSchema = z.array(
  z.object({
    startDate: z.string(),
    endDate: z.string(),
    dayCount: z.number(),
    needBridgeDay: z.boolean().optional(),
  })
);

const PublicHolidaySchema = z.array(
  z.object({
    date: z.string(),
    localName: z.string(),
    name: z.string(),
  })
);

export interface HolidayDayInfo {
  date: string;
  isHolidayOrLongWeekend: boolean;
  holidayName: string | null;
}

export async function fetchHolidayWindow(params: {
  countryCode: string;
  dates: string[]; // YYYY-MM-DD array
}): Promise<HolidayDayInfo[]> {
  const year = params.dates[0]?.slice(0, 4) ?? String(new Date().getFullYear());
  const byDate = new Map<string, { isHoliday: boolean; name: string | null }>();

  // Load local fallback first (guarantees regional coverage for India)
  const localList =
    (fallbackHolidays as Record<string, Array<{ date: string; name: string; longWeekend: boolean }>>)[
      params.countryCode
    ] ?? [];
  for (const h of localList) {
    byDate.set(h.date, { isHoliday: h.longWeekend, name: h.name });
  }

  try {
    const [lwRes, holRes] = await Promise.all([
      fetch(`https://date.nager.at/api/v3/LongWeekend/${year}/${params.countryCode}`, {
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      }),
      fetch(`https://date.nager.at/api/v3/NextPublicHolidays/${params.countryCode}`, {
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      }),
    ]);

    if (lwRes.ok) {
      const parsedLw = LongWeekendSchema.safeParse(await lwRes.json());
      if (parsedLw.success) {
        for (const d of params.dates) {
          for (const lw of parsedLw.data) {
            if (d >= lw.startDate && d <= lw.endDate) {
              const existing = byDate.get(d);
              byDate.set(d, {
                isHoliday: true,
                name: existing?.name ?? `Long Weekend (${lw.dayCount} days)`,
              });
            }
          }
        }
      }
    }

    if (holRes.ok) {
      const parsedHol = PublicHolidaySchema.safeParse(await holRes.json());
      if (parsedHol.success) {
        for (const h of parsedHol.data) {
          byDate.set(h.date, { isHoliday: true, name: h.name });
        }
      }
    }
  } catch {
    // Gracefully fall back to bundled regional holiday calendar
  }

  return params.dates.map((date) => {
    const hit = byDate.get(date);
    return {
      date,
      isHolidayOrLongWeekend: Boolean(hit?.isHoliday),
      holidayName: hit?.name ?? null,
    };
  });
}
