import catalogData from "@/data/india_destinations_catalog.json";
import type { CatalogDestination } from "@/lib/similarity";

export const INDIA_CATALOG: CatalogDestination[] =
  catalogData as CatalogDestination[];
