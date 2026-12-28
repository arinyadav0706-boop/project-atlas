import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { RateLimitRepository } from "@/shared/lib/rate-limit.repository";
import { TimesheetRepository } from "@/features/timesheets/repositories/timesheet.repository";
import {
  ProjectDirectoryRepository,
  type ProjectPosition,
} from "@/features/projects/repositories/project-directory.repository";
import { inEachSessionZone } from "./helpers/session-zone";

// Integration — real Postgres. RP-26: raw SQL that compares a Date or `now()`
// with a `timestamp` (UTC wall clock) column, or writes one into it, gives
// the same answer whatever the session's time zone. Each case runs under
// Asia/Kolkata, UTC and America/New_York; the ±1 h and 2 h margins are smaller
// than either offset, so a shift in either direction fails.

const HOUR = 60 * 60 * 1000;

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations", "rate_limits" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("rate limits", () => {
  it("stores the window's end as the instant given", async () => {
    await inEachSessionZone(async (zone) => {
      const expiresAt = new Date(Date.now() + HOUR);
      await RateLimitRepository.hit(`k:${zone}`, expiresAt);
      const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key: `k:${zone}` } });
      expect(row.expiresAt.toISOString()).toBe(expiresAt.toISOString());
    });
  });

  it("purges the windows that have ended and keeps the open ones", async () => {
    await inEachSessionZone(async () => {
      await prisma.$executeRawUnsafe('TRUNCATE "rate_limits"');
      const now = Date.now();
      // Written by the ORM (zone-free) and by the raw upsert: both must agree.
      await prisma.rateLimit.createMany({
        data: [
          { key: "orm-ended", count: 1, expiresAt: new Date(now - HOUR) },
          { key: "orm-open", count: 1, expiresAt: new Date(now + HOUR) },
        ],
      });
      await RateLimitRepository.hit("raw-ended", new Date(now - HOUR));
      await RateLimitRepository.hit("raw-open", new Date(now + HOUR));
      await RateLimitRepository.purgeExpired();
      const left = await prisma.rateLimit.findMany({ select: { key: true }, orderBy: { key: "asc" } });
      expect(left.map((r) => r.key)).toEqual(["orm-open", "raw-open"]);
    });
  });
});

describe("timesheet recall", () => {
  it("stamps the skipped slots with the moment of the recall", async () => {
    await inEachSessionZone(async (zone) => {
      const tag = zone.replace(/\W/g, "").toLowerCase();
      const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
      const policy = await prisma.timesheetPolicy.create({
        data: {
          organizationId: org.id,
          effectiveFrom: new Date("2000-01-03T00:00:00.000Z"),
          timezone: "UTC",
          approverRelations: ["REPORTING"],
        },
      });
      const owner = await prisma.user.create({ data: { organizationId: org.id, email: `ana-${tag}@x.com`, name: "ana" } });
      const mgr = await prisma.user.create({ data: { organizationId: org.id, email: `mgr-${tag}@x.com`, name: "mgr" } });
      const sheet = await prisma.timesheet.create({
        data: {
          organizationId: org.id,
          userId: owner.id,
          periodStart: new Date("2026-12-07T00:00:00.000Z"),
          periodEnd: new Date("2026-12-13T00:00:00.000Z"),
          policyId: policy.id,
          status: "SUBMITTED",
          round: 1,
          submittedAt: new Date(),
        },
      });
      await prisma.timesheetApproval.create({
        data: { timesheetId: sheet.id, round: 1, relation: "REPORTING", approverId: mgr.id },
      });

      const before = Date.now();
      const skipped = await TimesheetRepository.recall({
        timesheetId: sheet.id,
        expectedVersion: 0,
        round: 1,
        actorId: owner.id,
      });
      const after = Date.now();

      expect(skipped).toEqual([{ approverId: mgr.id, fallbackFrom: null }]);
      const slot = await prisma.timesheetApproval.findFirstOrThrow({ where: { timesheetId: sheet.id } });
      expect(slot.status).toBe("SKIPPED");
      expect(slot.decidedAt!.getTime()).toBeGreaterThanOrEqual(before);
      expect(slot.decidedAt!.getTime()).toBeLessThanOrEqual(after);
    });
  });
});

describe("project directory paging", () => {
  it("walks every project once, in order, from each page's last position", async () => {
    const org = await prisma.organization.create({ data: { name: "dir", domain: "dir.example.com" } });
    const me = await prisma.user.create({ data: { organizationId: org.id, email: "me-dir@x.com", name: "me" } });
    const mk = (key: string, createdAt: string) =>
      prisma.project.create({ data: { organizationId: org.id, key, name: key, createdAt: new Date(createdAt) } });
    // Two opened 2 h apart, two never opened and created 2 h apart: every
    // cursor column is compared with a Date from the page before.
    const a = await mk("PA", "2026-11-01T12:00:00.000Z");
    const b = await mk("PB", "2026-11-01T12:00:00.000Z");
    await mk("PC", "2026-12-01T12:00:00.000Z");
    await mk("PD", "2026-12-01T10:00:00.000Z");
    await prisma.recentItem.createMany({
      data: [
        { userId: me.id, entityType: "PROJECT", entityId: a.id, interactionType: "VIEWED", lastInteractedAt: new Date("2026-12-10T12:00:00.000Z") },
        { userId: me.id, entityType: "PROJECT", entityId: b.id, interactionType: "VIEWED", lastInteractedAt: new Date("2026-12-10T10:00:00.000Z") },
      ],
    });
    const filter = { organizationId: org.id, userId: me.id, status: "ACTIVE" as const, q: "", starredOnly: false };

    await inEachSessionZone(async () => {
      const seen: string[] = [];
      let after: ProjectPosition | null = null;
      for (let i = 0; i < 6; i++) {
        const rows = await ProjectDirectoryRepository.page(filter, { after, take: 1 });
        if (rows.length === 0) break;
        const first = rows[0]!;
        seen.push(first.key);
        after = { starred: first.starred, openedAt: first.openedAt, createdAt: first.createdAt, id: first.id };
        if (rows.length === 1) break;
      }
      expect(seen).toEqual(["PA", "PB", "PC", "PD"]);
    });
  });
});
