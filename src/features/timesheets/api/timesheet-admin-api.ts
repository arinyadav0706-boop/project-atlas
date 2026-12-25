// Client calls for Admin → Timesheets (39_timesheet_admin.md §4, openapi tag
// `timesheet-admin`). A 409 on a name keeps the archived item it collided
// with, so the screen can offer Restore (39 BR-8).

import type {
  AdminActivitiesDto,
  AdminClientDto,
  AdminClientPageDto,
  ClientOptionDto,
  PolicyHistoryPageDto,
  TimesheetPolicyViewDto,
} from "@/features/timesheets/types/timesheet-admin.types";
import type {
  ActivityInput,
  ActivityPatch,
  CategoryPatch,
  ClientInput,
  ClientPatch,
  PolicyChangeInput,
} from "@/features/timesheets/validation/timesheet-admin.schemas";

export interface ArchivedClash {
  kind: "activity" | "category" | "client";
  id: string;
  name: string;
}

export class TimesheetAdminApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly archived: ArchivedClash | null,
  ) {
    super(message);
    this.name = "TimesheetAdminApiError";
  }
}

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      message?: string;
      archived?: ArchivedClash;
    } | null;
    throw new TimesheetAdminApiError(
      payload?.message ?? "Something went wrong. Please try again.",
      response.status,
      payload?.archived ?? null,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function query(params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

const A = "/admin/timesheets";

export const timesheetAdminApi = {
  activities: () => call<AdminActivitiesDto>(`${A}/activities`),
  createActivity: (input: Partial<ActivityInput>) => call<{ id: string }>(`${A}/activities`, "POST", input),
  updateActivity: (id: string, patch: ActivityPatch) =>
    call<{ id: string }>(`${A}/activities/${id}`, "PATCH", patch),
  createCategory: (name: string) => call<{ id: string }>(`${A}/activity-categories`, "POST", { name }),
  updateCategory: (id: string, patch: CategoryPatch) =>
    call<{ id: string }>(`${A}/activity-categories/${id}`, "PATCH", patch),

  clients: (params: { status: "active" | "archived"; q?: string; cursor?: string }) =>
    call<AdminClientPageDto>(`${A}/clients${query(params)}`),
  createClient: (input: ClientInput) => call<AdminClientDto>(`${A}/clients`, "POST", input),
  updateClient: (id: string, patch: ClientPatch) => call<AdminClientDto>(`${A}/clients/${id}`, "PATCH", patch),

  policy: () => call<TimesheetPolicyViewDto>(`${A}/policy`),
  schedulePolicy: (input: PolicyChangeInput) => call<TimesheetPolicyViewDto>(`${A}/policy/scheduled`, "PUT", input),
  cancelPolicy: () => call<TimesheetPolicyViewDto>(`${A}/policy/scheduled`, "DELETE"),
  policyHistory: (cursor?: string) => call<PolicyHistoryPageDto>(`${A}/policy/history${query({ cursor })}`),

  /** Any member: the row and project pickers (39 BR-16). */
  clientOptions: (q: string) =>
    call<{ items: ClientOptionDto[] }>(`/timesheets/pickers/clients${query({ q })}`).then((r) => r.items),
};
