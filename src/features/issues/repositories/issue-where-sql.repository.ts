import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
import { utc } from "@/shared/lib/sql-time.repository";

// The `where` that `issueFilterWhere` builds, spelled as SQL, for the one read
// Prisma can't express cheaply: a capped count (PERF-36, ADR-0104). Prisma
// compiles `count({ take })` with `ORDER BY id` inside the LIMITed subquery, so
// under a dense title search Postgres walks the primary key and filters every
// row it passes instead of reading the matches off the trigram index.
//
// This is NOT a second filter builder. It reads the Prisma where that
// `issueFilterWhere` produced and translates Prisma's own operators, so what a
// filter means is still decided in one place. It knows only the columns and
// operators that builder uses on `issues` (and the scope's `project`
// relation); for anything else — a relation filter, a custom field, an
// operator it hasn't been taught — it returns null and the caller keeps the
// Prisma query. Gaps cost speed, never correctness.

type ColumnType = "text" | "int" | "date" | "StatusCategory" | "IssuePriority" | "IssueType" | "ProjectStatus";

interface Column {
  sql: Prisma.Sql;
  type: ColumnType;
  nullable: boolean;
}

const issueColumn = (name: string, type: ColumnType, nullable: boolean): Column => ({
  sql: Prisma.raw(`"issues"."${name}"`),
  type,
  nullable,
});

const ISSUE_COLUMNS: Record<string, Column> = {
  id: issueColumn("id", "text", false),
  projectId: issueColumn("projectId", "text", false),
  key: issueColumn("key", "text", false),
  title: issueColumn("title", "text", false),
  type: issueColumn("type", "IssueType", false),
  status: issueColumn("status", "StatusCategory", false),
  priority: issueColumn("priority", "IssuePriority", false),
  assigneeId: issueColumn("assigneeId", "text", true),
  reporterId: issueColumn("reporterId", "text", false),
  sprintId: issueColumn("sprintId", "text", true),
  epicId: issueColumn("epicId", "text", true),
  parentId: issueColumn("parentId", "text", true),
  estimateMinutes: issueColumn("estimateMinutes", "int", true),
  dueDate: issueColumn("dueDate", "date", true),
  startDate: issueColumn("startDate", "date", true),
  resolvedAt: issueColumn("resolvedAt", "date", true),
  deletedAt: issueColumn("deletedAt", "date", true),
};

const projectColumn = (name: string, type: ColumnType, nullable: boolean): Column => ({
  sql: Prisma.raw(`"p"."${name}"`),
  type,
  nullable,
});

const PROJECT_COLUMNS: Record<string, Column> = {
  id: projectColumn("id", "text", false),
  organizationId: projectColumn("organizationId", "text", false),
  status: projectColumn("status", "ProjectStatus", false),
  deletedAt: projectColumn("deletedAt", "date", true),
};

const OPERATORS = new Set(["equals", "not", "in", "lt", "lte", "gt", "gte", "contains", "startsWith", "endsWith", "mode"]);

const PATTERN_OPERATORS = new Set(["contains", "startsWith", "endsWith"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

/** A value as the column compares it: enums cast as Prisma casts them, dates on the UTC clock (RP-26). */
function literal(column: Column, value: unknown): Prisma.Sql | null {
  switch (column.type) {
    case "text":
      return typeof value === "string" ? Prisma.sql`${value}` : null;
    case "int":
      return typeof value === "number" && Number.isInteger(value) ? Prisma.sql`${value}` : null;
    case "date":
      return value instanceof Date ? utc(value) : null;
    default:
      return typeof value === "string" ? Prisma.sql`CAST(${value}::text AS ${Prisma.raw(`"${column.type}"`)})` : null;
  }
}

function and(parts: Prisma.Sql[]): Prisma.Sql {
  if (parts.length === 0) return Prisma.sql`TRUE`;
  // Every part is atomic or already bracketed, so one needs no brackets.
  return parts.length === 1 ? parts[0]! : Prisma.sql`(${Prisma.join(parts, " AND ")})`;
}

/** One column's condition: a bare value, null, or Prisma's filter object. */
function columnCondition(column: Column, condition: unknown): Prisma.Sql | null {
  // Prisma refuses null on a required column; leave that refusal to it.
  if (condition === null) return column.nullable ? Prisma.sql`${column.sql} IS NULL` : null;
  if (!isPlainObject(condition)) {
    const value = literal(column, condition);
    return value && Prisma.sql`${column.sql} = ${value}`;
  }
  if (Object.keys(condition).some((op) => !OPERATORS.has(op))) return null;
  const insensitive = condition.mode === "insensitive";
  if (condition.mode !== undefined && !insensitive) return null;
  // Prisma applies `mode` to the pattern operators only here: text columns.
  if (insensitive && column.type !== "text") return null;
  const parts: Prisma.Sql[] = [];
  for (const [op, operand] of Object.entries(condition)) {
    if (op === "mode" || operand === undefined) continue;
    const part = operatorCondition(column, op, operand, insensitive);
    if (!part) return null;
    parts.push(part);
  }
  return and(parts);
}

function operatorCondition(column: Column, op: string, operand: unknown, insensitive: boolean): Prisma.Sql | null {
  if (insensitive && op === "equals") {
    // Prisma's case-insensitive equality is an ILIKE with the value as the
    // pattern (`insensitiveEquals` escapes it).
    return typeof operand === "string" ? Prisma.sql`${column.sql} ILIKE ${operand}` : null;
  }
  if (insensitive && !PATTERN_OPERATORS.has(op)) return null;
  switch (op) {
    case "equals":
      return isPlainObject(operand) ? null : columnCondition(column, operand);
    case "not": {
      if (operand === null) return Prisma.sql`${column.sql} IS NOT NULL`;
      // On a nullable column Prisma's `not` also keeps the NULL rows; the
      // builder never asks that, so it isn't translated.
      if (column.nullable || isPlainObject(operand)) return null;
      const value = literal(column, operand);
      return value && Prisma.sql`${column.sql} <> ${value}`;
    }
    case "in": {
      if (!Array.isArray(operand)) return null;
      if (operand.length === 0) return Prisma.sql`FALSE`;
      const values = operand.map((v) => literal(column, v));
      if (values.some((v) => v === null)) return null;
      return Prisma.sql`${column.sql} IN (${Prisma.join(values as Prisma.Sql[])})`;
    }
    case "lt":
    case "lte":
    case "gt":
    case "gte": {
      const value = literal(column, operand);
      const sign = { lt: "<", lte: "<=", gt: ">", gte: ">=" }[op];
      return value && Prisma.sql`${column.sql} ${Prisma.raw(sign)} ${value}`;
    }
    case "contains":
    case "startsWith":
    case "endsWith": {
      if (column.type !== "text" || typeof operand !== "string") return null;
      // Prisma passes the value into the pattern as-is (escaping is the
      // caller's: `insensitiveContains`, SEC-7), so this does the same.
      const pattern = op === "contains" ? `%${operand}%` : op === "startsWith" ? `${operand}%` : `%${operand}`;
      return insensitive ? Prisma.sql`${column.sql} ILIKE ${pattern}` : Prisma.sql`${column.sql} LIKE ${pattern}`;
    }
    default:
      return null;
  }
}

function conditions(
  where: Record<string, unknown>,
  columns: Record<string, Column>,
  relations: Record<string, (where: unknown) => Prisma.Sql | null>,
): Prisma.Sql | null {
  const parts: Prisma.Sql[] = [];
  for (const [field, condition] of Object.entries(where)) {
    if (condition === undefined) continue;
    let part: Prisma.Sql | null;
    if (field === "AND") {
      const list = Array.isArray(condition) ? condition : [condition];
      const each = list.map((w) => (isPlainObject(w) ? conditions(w, columns, relations) : null));
      part = each.some((p) => p === null) ? null : and(each as Prisma.Sql[]);
    } else if (field === "OR") {
      if (!Array.isArray(condition)) return null;
      const each = condition.map((w) => (isPlainObject(w) ? conditions(w, columns, relations) : null));
      // Prisma reads an empty OR as matching nothing.
      part = each.some((p) => p === null)
        ? null
        : each.length === 0
          ? Prisma.sql`FALSE`
          : Prisma.sql`(${Prisma.join(each as Prisma.Sql[], " OR ")})`;
    } else if (field in relations) {
      part = relations[field]!(condition);
    } else if (field in columns) {
      part = columnCondition(columns[field]!, condition);
    } else {
      return null;
    }
    if (!part) return null;
    parts.push(part);
  }
  return and(parts);
}

/** The scope's relation term (`projectScopeWhere`), as a semi-join on `projects`. */
function projectRelation(where: unknown): Prisma.Sql | null {
  if (!isPlainObject(where)) return null;
  const inner = conditions(where, PROJECT_COLUMNS, {});
  return inner && Prisma.sql`EXISTS (SELECT 1 FROM "projects" AS "p" WHERE "p"."id" = "issues"."projectId" AND ${inner})`;
}

/**
 * The SQL for a where built by `issueFilterWhere`, over a `FROM "issues"`, or
 * null when it holds anything this translation doesn't know.
 */
export function issueWhereSql(where: Prisma.IssueWhereInput): Prisma.Sql | null {
  return conditions(where as Record<string, unknown>, ISSUE_COLUMNS, { project: projectRelation });
}

/**
 * How many issues match `where`, stopping at `limit` — Prisma's
 * `count({ where, take: limit })`, without the `ORDER BY id` Prisma puts in
 * the subquery. That order made Postgres walk the primary key and filter every
 * row it passed (88k rows for 10,001 matches under a dense title search)
 * instead of reading the matches off the trigram index and stopping at the
 * limit (PERF-36). A count needs no order. Falls back to Prisma's own count
 * when the where can't be translated.
 */
export async function countIssuesUpTo(where: Prisma.IssueWhereInput, limit: number): Promise<number> {
  const sql = issueWhereSql(where);
  if (!sql) return prisma.issue.count({ where, take: limit });
  const [row] = await prisma.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS "n" FROM (SELECT 1 FROM "issues" WHERE ${sql} LIMIT ${limit}) AS "capped"`;
  return row?.n ?? 0;
}
