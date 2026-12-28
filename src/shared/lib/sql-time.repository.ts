import { Prisma } from "@prisma/client";

// Every DateTime column is `timestamp` (no zone) holding the UTC wall clock.
// In raw SQL, Prisma sends a Date as `timestamptz`, and `now()` is one too;
// Postgres turns either into a `timestamp` (to compare or to store) with the
// SESSION's zone, so on a server whose default is Asia/Kolkata a raw
// comparison moved by 5½ hours and a raw write stored the shifted clock
// (RP-26, ADR-0095). Only the ORM's own queries are immune. Shared by the
// repositories that write raw SQL, hence the *.repository.ts name (Prisma is
// imported nowhere else).

/** A Date as the columns store it. The range stays on the column's index. */
export function utc(at: Date): Prisma.Sql {
  return Prisma.sql`(${at}::timestamptz AT TIME ZONE 'UTC')`;
}

/** The transaction's `now()` as the columns store it. */
export const NOW_UTC = Prisma.sql`(now() AT TIME ZONE 'UTC')`;
