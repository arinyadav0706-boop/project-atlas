import { PrismaClient } from "@prisma/client";

// The mutation limiter (120 writes a minute per user, ADR-0028) counts in fixed
// clock minutes. Nearly every spec writes as the same demo lead, back to back,
// so whether a full run crosses 120 in one minute depends on where the minute
// boundaries happen to fall: it failed two runs with a 429 (backlog E2E-2).
//
// Same rule as the sign-in fix in session.ts: change the harness, not the
// limiter. Each test starts with an empty mutation budget, as a person's first
// write of the day would. The login bucket is left alone, and the limiter has
// its own integration test (rate-limit.integration.test.ts).
//
// The suite's only direct database access, so it refuses anything that isn't a
// local database.

let client: PrismaClient | null = null;

export async function resetMutationBudget(): Promise<void> {
  const url = process.env.DATABASE_URL ?? "";
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) return;
  client ??= new PrismaClient();
  await client.$executeRawUnsafe(
    `DELETE FROM "rate_limits" WHERE "key" LIKE 'mutation:%'`,
  );
}
