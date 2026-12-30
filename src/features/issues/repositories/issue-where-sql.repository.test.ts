import { describe, expect, it } from "vitest";
import { issueFilterWhere } from "@/features/issues/repositories/issue-filter.repository";
import { issueWhereSql } from "@/features/issues/repositories/issue-where-sql.repository";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";

// PERF-36: the translation of `issueFilterWhere`'s output to SQL. Whether the
// SQL selects the same rows is the oracle integration test's job
// (issue-capped-count.integration.test.ts); this pins what is translated and,
// as important, what is refused.

// The Prisma where type, without importing Prisma outside a repository.
type Where = Parameters<typeof issueWhereSql>[0];

const scope = { projectIds: ["p1", "p2"] };
const sqlOf = (filter: IssueFilter, s: Parameters<typeof issueFilterWhere>[0] = scope) =>
  issueWhereSql(issueFilterWhere(s, { today: "2026-12-16", timeZone: "Asia/Kolkata", ...filter }));

// Every filter key, with a sample and whether its where can be translated.
// Typed over `keyof IssueFilter`, so a new filter fails to compile here until
// someone decides which side it's on (and the oracle test then checks it).
const SAMPLES: Record<keyof IssueFilter, { filter: IssueFilter; sql: boolean }> = {
  projectIds: { filter: { projectIds: ["p9"] }, sql: true },
  scope: { filter: { scope: "all" }, sql: true },
  status: { filter: { status: "IN_REVIEW" }, sql: true },
  openOnly: { filter: { openOnly: true }, sql: true },
  hasEstimate: { filter: { hasEstimate: false }, sql: true },
  sprintId: { filter: { sprintId: "s1" }, sql: true },
  epicId: { filter: { epicId: "e1" }, sql: true },
  noEpic: { filter: { noEpic: true }, sql: true },
  assigneeId: { filter: { assigneeId: "u1" }, sql: true },
  unassigned: { filter: { unassigned: true }, sql: true },
  reporterId: { filter: { reporterId: "u1" }, sql: true },
  due: { filter: { due: "OVERDUE" }, sql: true },
  dueFrom: { filter: { dueFrom: "2026-12-01" }, sql: true },
  dueTo: { filter: { dueTo: "2026-12-31" }, sql: true },
  today: { filter: { today: "2026-12-17" }, sql: true },
  timeZone: { filter: { timeZone: "UTC" }, sql: true },
  startFrom: { filter: { startFrom: "2026-12-01" }, sql: true },
  startTo: { filter: { startTo: "2026-12-31" }, sql: true },
  completedFrom: { filter: { completedFrom: "2026-12-01" }, sql: true },
  completedTo: { filter: { completedTo: "2026-12-31" }, sql: true },
  type: { filter: { type: "BUG" }, sql: true },
  subtask: { filter: { subtask: "exclude" }, sql: true },
  parentId: { filter: { parentId: "i1" }, sql: true },
  priority: { filter: { priority: "HIGH" }, sql: true },
  search: { filter: { search: "login" }, sql: true },
  // Relation filters: the Prisma count keeps them.
  teamId: { filter: { teamId: "t1" }, sql: false },
  noTeam: { filter: { noTeam: true }, sql: false },
  mentionedUserId: { filter: { mentionedUserId: "u1" }, sql: false },
  blocked: { filter: { blocked: true }, sql: false },
  labelIds: { filter: { labelIds: ["l1"] }, sql: false },
  componentIds: { filter: { componentIds: ["c1"] }, sql: false },
  customFields: { filter: { customFields: [{ fieldId: "f1", op: "eq", value: "x" }] }, sql: false },
};

describe("issueWhereSql — what it translates", () => {
  it.each(Object.entries(SAMPLES))("%s", (_key, { filter, sql }) => {
    // customFields only reach the where once the service resolved their types.
    const where = filter.customFields
      ? issueFilterWhere(scope, filter, [{ fieldId: "f1", op: "eq", value: "x", type: "TEXT" }])
      : issueFilterWhere(scope, filter);
    expect(issueWhereSql(where) !== null).toBe(sql);
  });

  it("refuses a relation filter even beside translatable ones", () => {
    expect(sqlOf({ search: "login", status: "TODO", labelIds: ["l1"] })).toBeNull();
  });
});

describe("issueWhereSql — the SQL", () => {
  it("keeps the scope's id list and the soft-delete rule", () => {
    const sql = sqlOf({})!;
    expect(sql.sql).toContain(`"issues"."projectId" IN (?,?)`);
    expect(sql.sql).toContain(`"issues"."deletedAt" IS NULL`);
    expect(sql.values).toEqual(["p1", "p2"]);
  });

  it("reads every active project of the org through a semi-join on projects (FILT-22)", () => {
    const sql = sqlOf({}, { activeProjectsOf: "org1" })!;
    expect(sql.sql).toContain(`EXISTS (SELECT 1 FROM "projects" AS "p" WHERE "p"."id" = "issues"."projectId"`);
    expect(sql.sql).toContain(`"p"."organizationId" = ?`);
    expect(sql.sql).toContain(`"p"."status" = CAST(?::text AS "ProjectStatus")`);
    expect(sql.sql).toContain(`"p"."deletedAt" IS NULL`);
    expect(sql.values).toEqual(["org1", "ACTIVE"]);
  });

  it("searches the title with the builder's escaped pattern (SEC-7)", () => {
    const sql = sqlOf({ search: "50%_off" })!;
    expect(sql.sql).toContain(`"issues"."title" ILIKE ?`);
    expect(sql.values).toContain("%50\\%\\_off%");
  });

  it("matches a key suffix for a number, case-sensitively, as Prisma's endsWith does", () => {
    const sql = sqlOf({ search: "12" })!;
    expect(sql.sql).toContain(`("issues"."title" ILIKE ? OR "issues"."key" LIKE ?)`);
    expect(sql.values).toEqual(expect.arrayContaining(["%12%", "%-12"]));
  });

  it("casts enums as Prisma does, so the column's index still applies", () => {
    expect(sqlOf({ openOnly: true })!.sql).toContain(`"issues"."status" <> CAST(?::text AS "StatusCategory")`);
    expect(sqlOf({ priority: "HIGH" })!.sql).toContain(`"issues"."priority" = CAST(?::text AS "IssuePriority")`);
    expect(sqlOf({ subtask: "only" })!.sql).toContain(`"issues"."type" = CAST(?::text AS "IssueType")`);
  });

  it("compares dates on the columns' UTC clock (RP-26)", () => {
    const sql = sqlOf({ due: "OVERDUE" })!;
    expect(sql.sql).toContain(`"issues"."dueDate" < (?::timestamptz AT TIME ZONE 'UTC')`);
    expect(sql.values.some((v) => v instanceof Date)).toBe(true);
  });

  it("spells null tests and an empty scope", () => {
    expect(sqlOf({ unassigned: true })!.sql).toContain(`"issues"."assigneeId" IS NULL`);
    expect(sqlOf({ hasEstimate: true })!.sql).toContain(`"issues"."estimateMinutes" IS NOT NULL`);
    expect(sqlOf({}, { projectIds: [] })!.sql).toContain("FALSE");
  });
});

describe("issueWhereSql — refuses what it doesn't know", () => {
  const refused: [string, Where][] = [
    ["an unknown column", { storyPoints: 3 }],
    ["an unknown operator", { title: { search: "x" } } as unknown as Where],
    ["`not` with a value on a nullable column (Prisma keeps NULLs there)", { assigneeId: { not: "u1" } }],
    ["a nested `not`", { status: { not: { in: ["DONE"] } } }],
    ["NOT", { NOT: { status: "DONE" } }],
    ["a to-one relation other than project", { assignee: { isActive: true } }],
    ["a project column it doesn't map", { project: { name: "x" } }],
    ["null on a required column", { title: null as unknown as string }],
    ["a value of the wrong type", { estimateMinutes: "3" as unknown as number }],
    ["mode on a non-pattern operator", { title: { in: ["a"], mode: "insensitive" } }],
  ];
  it.each(refused)("%s", (_label, where) => {
    expect(issueWhereSql(where)).toBeNull();
  });

  it("translates case-insensitive equality as Prisma does: ILIKE", () => {
    expect(issueWhereSql({ key: { equals: "P1-1", mode: "insensitive" } })!.sql).toBe(`"issues"."key" ILIKE ?`);
  });

  it("reads an empty OR as matching nothing and an empty AND as everything, like Prisma", () => {
    expect(issueWhereSql({ OR: [] })!.sql).toBe("FALSE");
    expect(issueWhereSql({ AND: [] })!.sql).toBe("TRUE");
  });
});
