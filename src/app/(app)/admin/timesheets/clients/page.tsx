export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";
import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { clientsQuerySchema } from "@/features/timesheets/validation/timesheet-admin.schemas";
import { TimesheetAdminHeader } from "@/features/timesheets/components/admin/timesheet-admin-header";
import { ClientsAdmin } from "@/features/timesheets/components/admin/clients-admin";

export default async function AdminTimesheetClientsPage() {
  const actor = await getActor();
  if (!actor || !hasCapability(actor, AdminCapability.MANAGE_TIMESHEETS)) notFound();

  return (
    <div className="flex flex-col gap-5">
      <TimesheetAdminHeader active="clients" />
      <ClientsAdmin initial={await TimesheetAdminService.clients(actor, clientsQuerySchema.parse({}))} />
    </div>
  );
}
