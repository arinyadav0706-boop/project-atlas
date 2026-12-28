import { expect } from "vitest";
import { prisma } from "@/shared/lib/db";

// The zones RP-26 was found in: this dev machine's default, production's, and
// one behind UTC so a shift in either direction shows.
export const SESSION_ZONES = ["Asia/Kolkata", "UTC", "America/New_York"] as const;

/**
 * Runs `body` once per zone on sessions that really are in that zone. The
 * zone is the database's default, not a `SET` on one connection: Prisma pools
 * connections and `$transaction` may take another, so only a fresh pool after
 * `ALTER DATABASE` is sure to be in it. Integration files run one at a time
 * (vitest.integration.config.ts), so no other test sees the change.
 */
export async function inEachSessionZone(body: (zone: string) => Promise<void>): Promise<void> {
  const db = (await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`)[0]!.db;
  try {
    for (const zone of SESSION_ZONES) {
      await prisma.$executeRawUnsafe(`ALTER DATABASE "${db}" SET timezone TO '${zone}'`);
      await prisma.$disconnect();
      const session = await prisma.$queryRaw<{ tz: string }[]>`SELECT current_setting('TimeZone') AS tz`;
      expect(session[0]?.tz).toBe(zone);
      await body(zone);
    }
  } finally {
    await prisma.$executeRawUnsafe(`ALTER DATABASE "${db}" RESET timezone`);
    await prisma.$disconnect();
  }
}
