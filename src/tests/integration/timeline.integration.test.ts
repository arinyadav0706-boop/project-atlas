import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { TimelineService } from "@/features/timeline/services/timeline.service";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Tier 4 — the Timeline read against a REAL Postgres (ADR-0070): epic ids for
// grouping, true totals, and start-only issues landing in the tray. The where
// clauses are the point, so a mocked repository would prove nothing.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

let rankSeq = 0;
const nextRank = () => `r${(rankSeq++).toString().padStart(5, "0")}`;

async function seed() {
  const org = await prisma.organization.create({
    data: { name: "tl", domain: "tl.example.com" },
  });
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: "lead-tl@x.com", name: "lead", orgRole: "MEMBER" },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: "TL", name: "Timeline" },
  });
  await prisma.projectMember.create({
    data: { projectId: project.id, userId: lead.id, role: "LEAD" },
  });

  const issue = async (opts: {
    key: string;
    type?: "EPIC" | "TASK";
    epicId?: string;
    startDate?: string;
    dueDate?: string;
  }) =>
    prisma.issue.create({
      data: {
        projectId: project.id,
        key: opts.key,
        type: opts.type ?? "TASK",
        title: opts.key,
        status: "TODO",
        statusId: await statusFor(project.id, "TODO"),
        priority: "MEDIUM",
        reporterId: lead.id,
        rank: nextRank(),
        epicId: opts.epicId ?? null,
        startDate: opts.startDate ? new Date(`${opts.startDate}T00:00:00Z`) : null,
        dueDate: opts.dueDate ? new Date(`${opts.dueDate}T00:00:00Z`) : null,
      },
    });

  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  return { project, issue, actor, lead };
}

describe("Timeline read (ADR-0070)", () => {
  it("carries each row's epic so the page can group children under it (BR-16)", async () => {
    const s = await seed();
    const epic = await s.issue({ key: "TL-1", type: "EPIC", dueDate: "2026-08-30" });
    await s.issue({ key: "TL-2", epicId: epic.id, dueDate: "2026-08-10" });
    await s.issue({ key: "TL-3", dueDate: "2026-08-12" });

    const res = await TimelineService.get(s.actor, s.project.id, {});
    const byKey = new Map(res.rows.map((r) => [r.key, r.epicId]));
    expect(byKey.get("TL-1")).toBeNull();
    expect(byKey.get("TL-2")).toBe(epic.id);
    expect(byKey.get("TL-3")).toBeNull();
  });

  it("puts a start-only issue in the tray with its start kept (BR-18)", async () => {
    const s = await seed();
    await s.issue({ key: "TL-1", startDate: "2026-08-03" });
    await s.issue({ key: "TL-2" });
    await s.issue({ key: "TL-3", dueDate: "2026-08-12" });

    const res = await TimelineService.get(s.actor, s.project.id, {});
    expect(res.rows.map((r) => r.key)).toEqual(["TL-3"]);
    const tray = new Map(res.unscheduled.map((r) => [r.key, r.startDate]));
    expect(tray.get("TL-1")).toBe("2026-08-03");
    expect(tray.get("TL-2")).toBeNull();
    expect(res.unscheduledTotal).toBe(2);
  });

  it("returns true totals under the filter, counting rolled-up epics as drawn, not unscheduled (BR-17)", async () => {
    const s = await seed();
    const epic = await s.issue({ key: "TL-1", type: "EPIC" });
    await s.issue({ key: "TL-2", epicId: epic.id, dueDate: "2026-08-10" });
    await s.issue({ key: "TL-3", dueDate: "2026-08-11" });
    await s.issue({ key: "TL-4" });

    const all = await TimelineService.get(s.actor, s.project.id, {});
    // TL-2 and TL-3 are dated; TL-1 is drawn from its child.
    expect(all.rows).toHaveLength(3);
    expect(all.scheduledTotal).toBe(3);
    // TL-1 is drawn from its child, so the tray does not offer it too.
    expect(all.unscheduledTotal).toBe(1);
    expect(all.unscheduled.map((r) => r.key)).toEqual(["TL-4"]);

    const tasks = await TimelineService.get(s.actor, s.project.id, { type: "TASK" });
    expect(tasks.scheduledTotal).toBe(2);
    expect(tasks.unscheduledTotal).toBe(1);
  });

  it("keeps the 200 due soonest when it truncates, whatever their start (P-17)", async () => {
    const s = await seed();
    const statusId = await statusFor(s.project.id, "TODO");
    // 200 issues that start early but are due late in the year…
    await prisma.issue.createMany({
      data: Array.from({ length: 200 }, (_, i) => ({
        projectId: s.project.id,
        key: `TL-${i + 10}`,
        type: "TASK" as const,
        title: `late ${i}`,
        status: "TODO" as const,
        statusId,
        priority: "MEDIUM" as const,
        reporterId: s.lead.id,
        rank: nextRank(),
        startDate: new Date("2026-08-01T00:00:00Z"),
        dueDate: new Date(`2026-12-${String((i % 28) + 1).padStart(2, "0")}T00:00:00Z`),
      })),
    });
    // …and one that starts last but is due before all of them.
    await s.issue({ key: "TL-1", startDate: "2026-08-20", dueDate: "2026-08-21" });

    const res = await TimelineService.get(s.actor, s.project.id, {});
    expect(res.truncated).toBe(true);
    expect(res.rows).toHaveLength(200);
    expect(res.rows.map((r) => r.key)).toContain("TL-1");
    // Still drawn in start order: the late starter is last.
    expect(res.rows.at(-1)!.key).toBe("TL-1");
  });
});
