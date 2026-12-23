import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
  getAllDestinationSummaries,
  getUserDestinationSummaries,
} from "@/lib/data/queries";
import { INDIA_CATALOG } from "@/lib/data/catalog";
import { CROWD_BENCHMARK, rankCatalogCandidates } from "@/lib/similarity";
import { DestinationFocusClient } from "@/components/DestinationFocusClient";

export const dynamic = "force-dynamic";

export default async function DestinationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const { id } = await params;
  const [all, userDestinations] = await Promise.all([
    getAllDestinationSummaries(),
    getUserDestinationSummaries(session.user.id ?? ""),
  ]);
  const target = all.find((d) => d.id === id);
  if (!target) notFound();

  const initialTop4 = rankCatalogCandidates({
    target,
    catalog: INDIA_CATALOG,
    trackedDestinations: all,
    dayOffset: 5,
    benchmark: CROWD_BENCHMARK,
    limit: 4,
  });

  return (
    <DestinationFocusClient
      target={target}
      allDestinations={userDestinations}
      catalogSize={INDIA_CATALOG.length}
      initialTop4={initialTop4}
      currentUser={session.user}
    />
  );
}
