import { getSystemStatus } from "@/lib/data/queries";
import { StatusClient } from "@/components/StatusClient";

export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const status = await getSystemStatus();
  return <StatusClient initialStatus={status} />;
}
