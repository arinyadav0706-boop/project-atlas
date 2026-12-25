// Admin is a live control plane — never serve a stale catalogue.
export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";
import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { TimesheetAdminHeader } from "@/features/timesheets/components/admin/timesheet-admin-header";
import { ActivitiesAdmin } from "@/features/timesheets/components/admin/activities-admin";

export default async function AdminTimesheetActivitiesPage() {
  const actor = await getActor();
  if (!actor || !hasCapability(actor, AdminCapability.MANAGE_TIMESHEETS)) notFound();

  return (
    <div className="flex flex-col gap-5">
      <TimesheetAdminHeader active="activities" />
      <ActivitiesAdmin initial={await TimesheetAdminService.activities(actor)} />
    </div>
  );
}
