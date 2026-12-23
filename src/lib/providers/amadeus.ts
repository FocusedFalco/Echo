import { z } from "zod";
import { canConsumeQuota } from "../quota";

const TokenSchema = z.object({
  access_token: z.string(),
  expires_in: z.number().optional(),
});

const FlightAvailabilitySchema = z.object({
  data: z
    .array(
      z.object({
        segments: z
          .array(
            z.object({
              availabilityClasses: z
                .array(
                  z.object({
                    numberOfBookableSeats: z.number().optional(),
                  })
                )
                .optional(),
            })
          )
          .optional(),
      })
    )
    .optional(),
});

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(params: {
  clientId: string;
  clientSecret: string;
  env: "test" | "production";
}): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }

  const base =
    params.env === "production"
      ? "https://api.amadeus.com"
      : "https://test.api.amadeus.com";

  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: params.clientId,
    client_secret: params.clientSecret,
  });

  const res = await fetch(`${base}/v1/security/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Amadeus auth HTTP ${res.status}`);
  }

  const parsed = TokenSchema.parse(await res.json());
  cachedToken = {
    value: parsed.access_token,
    expiresAt: Date.now() + (parsed.expires_in ?? 1700) * 1000,
  };
  return parsed.access_token;
}

export interface FlightSeatsResult {
  seatsRemaining: number | null;
  flightsChecked: number;
  creditsUsed: number;
}

export async function fetchInboundFlightSeats(params: {
  destinationIata: string;
  originIatas: string[];
  departureDate: string; // YYYY-MM-DD
  clientId?: string;
  clientSecret?: string;
  env: "test" | "production";
}): Promise<FlightSeatsResult> {
  if (!params.clientId || !params.clientSecret) {
    return { seatsRemaining: null, flightsChecked: 0, creditsUsed: 0 };
  }

  const quota = await canConsumeQuota("amadeus", params.originIatas.length);
  if (!quota.allowed) {
    return { seatsRemaining: null, flightsChecked: 0, creditsUsed: 0 };
  }

  const token = await getAccessToken({
    clientId: params.clientId,
    clientSecret: params.clientSecret,
    env: params.env,
  });

  const base =
    params.env === "production"
      ? "https://api.amadeus.com"
      : "https://test.api.amadeus.com";

  let totalSeats = 0;
  let flightsChecked = 0;
  let creditsUsed = 0;

  for (const origin of params.originIatas) {
    const res = await fetch(
      `${base}/v1/shopping/availability/flight-availabilities`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          originDestinations: [
            {
              id: "1",
              originLocationCode: origin,
              destinationLocationCode: params.destinationIata,
              departureDateTime: { date: params.departureDate },
            },
          ],
          travelers: [{ id: "1", travelerType: "ADULT" }],
          sources: ["GDS"],
        }),
        signal: AbortSignal.timeout(10000),
        cache: "no-store",
      }
    );

    creditsUsed += 1;
    if (!res.ok) continue;

    const parsed = FlightAvailabilitySchema.safeParse(await res.json());
    if (!parsed.success || !parsed.data.data) continue;

    // Sample up to 3 flights per origin hub to match baselineSeats
    for (const offer of parsed.data.data.slice(0, 3)) {
      flightsChecked += 1;
      const firstSeg = offer.segments?.[0];
      const maxClassSeats = (firstSeg?.availabilityClasses ?? []).reduce(
        (max, cls) => Math.max(max, cls.numberOfBookableSeats ?? 0),
        0
      );
      // Note: GDS caps per-class reported seats at 9 (meaning 9+)
      totalSeats += maxClassSeats;
    }
  }

  return {
    seatsRemaining: flightsChecked > 0 ? totalSeats : null,
    flightsChecked,
    creditsUsed,
  };
}
