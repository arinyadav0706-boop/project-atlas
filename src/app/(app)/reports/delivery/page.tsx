// Delivery reads live issue state — never serve it stale.
export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { loadPageData } from "@/shared/lib/load-page-data";
import { DeliveryService } from "@/features/reports/services/delivery.service";
import { parseDeliveryQueryLeniently } from "@/features/reports/validation/delivery.schemas";
import { DeliveryView } from "@/features/reports/components/delivery/delivery-view";

// Delivery (11_reports BR-10, ADR-0092): every member, every active project.
// The filters live in the URL so a view can be shared and Back restores it.
export default async function DeliveryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const params = await searchParams;
  const q = new URLSearchParams();
  for (const key of ["weeks", "projectId", "teamId"]) {
    const value = params[key];
    if (typeof value === "string") q.set(key, value);
  }
  const data = await loadPageData(() => DeliveryService.get(actor, parseDeliveryQueryLeniently(q)));
  return <DeliveryView data={data} />;
}
