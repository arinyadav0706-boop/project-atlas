export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";
import { TimesheetPolicyService } from "@/features/timesheets/services/timesheet-policy.service";
import { policyHistoryQuerySchema } from "@/features/timesheets/validation/timesheet-admin.schemas";
import { TimesheetAdminHeader } from "@/features/timesheets/components/admin/timesheet-admin-header";
import { PolicyAdmin } from "@/features/timesheets/components/admin/policy-admin";

// ?view=history opens the history table (Stitch 30g).
export default async function AdminTimesheetPolicyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  if (!actor || !hasCapability(actor, AdminCapability.MANAGE_TIMESHEETS)) notFound();
  const { view } = await searchParams;
  const history = view === "history";

  const [policy, page] = await Promise.all([
    TimesheetPolicyService.view(actor),
    history ? TimesheetPolicyService.history(actor, policyHistoryQuerySchema.parse({})) : null,
  ]);
  return (
    <div className="flex flex-col gap-5">
      <TimesheetAdminHeader active="policy" />
      <PolicyAdmin key={history ? "history" : "policy"} initial={policy} history={page} />
    </div>
  );
}
