import { getAllDestinationSummaries } from "@/lib/data/queries";
import { CompareClient } from "@/components/CompareClient";

export const dynamic = "force-dynamic";

export default async function ComparePage() {
  const destinations = await getAllDestinationSummaries();
  return <CompareClient destinations={destinations} />;
}
