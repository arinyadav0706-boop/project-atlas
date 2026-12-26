import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/admin/services/audit-log.service", () => ({
  AuditLogService: { record: vi.fn(), existsSince: vi.fn() },
}));

import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { ManagementViewAudit } from "./management-view-audit.service";

const audit = vi.mocked(AuditLogService);
const manager: Actor = { userId: "mgr", orgRole: "MEMBER", organizationId: "org" };

beforeEach(() => {
  vi.resetAllMocks();
  audit.existsSince.mockResolvedValue(false);
});

describe("management reads are audited (ADR-0096 §4)", () => {
  it("writes who opened whose work, and where", async () => {
    await ManagementViewAudit.record(manager, "a1", "TIMESHEET", { timesheetId: "ts1" });
    expect(audit.record).toHaveBeenCalledWith({
      organizationId: "org",
      actorId: "mgr",
      action: "MANAGEMENT_VIEW",
      entityType: "User",
      entityId: "a1",
      afterData: { timesheetId: "ts1", surface: "TIMESHEET" },
    });
  });

  it("writes once per viewer, person, surface and UTC day", async () => {
    await ManagementViewAudit.record(manager, "a1", "WORKLOAD", {}, new Date("2026-12-27T23:59:00+05:30"));
    expect(audit.existsSince).toHaveBeenCalledWith({
      organizationId: "org",
      actorId: "mgr",
      action: "MANAGEMENT_VIEW",
      entityType: "User",
      entityId: "a1",
      since: new Date("2026-12-27T00:00:00Z"),
      afterKey: { path: "surface", equals: "WORKLOAD" },
    });
    audit.existsSince.mockResolvedValue(true);
    await ManagementViewAudit.record(manager, "a1", "WORKLOAD");
    expect(audit.record).toHaveBeenCalledTimes(1);
  });

  it("opening your own work writes nothing", async () => {
    await ManagementViewAudit.record(manager, "mgr", "ISSUES");
    expect(audit.existsSince).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});
