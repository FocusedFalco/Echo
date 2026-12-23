import { auth } from "@/lib/auth";
import {
  getAllDestinationSummaries,
  getUserDestinationSummaries,
} from "@/lib/data/queries";
import { getAllQuotaSummaries } from "@/lib/quota";
import { OverviewClient } from "@/components/OverviewClient";
import { LandingPage } from "@/components/LandingPage";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await auth();

  if (!session?.user) {
    // Pass real live top cities from Turso so the landing page shows zero fake stats
    const allDestinations = await getAllDestinationSummaries();
    const livePreview = allDestinations.slice(0, 4).map((d) => ({
      name: d.name,
      state: d.state,
      now: Math.round(d.scoreNow),
      future: Math.round(d.scoreDay5),
    }));
    return <LandingPage cities={livePreview} />;
  }

  const [destinations, quotas] = await Promise.all([
    getUserDestinationSummaries(session.user.id ?? ""),
    getAllQuotaSummaries(),
  ]);
  const serpapiQuota = quotas.find((q) => q.provider === "serpapi");
  return (
    <OverviewClient
      destinations={destinations}
      serpapiRemaining={serpapiQuota?.remaining ?? null}
      currentUser={session.user}
    />
  );
}
