import bcrypt from "bcryptjs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { SignInService } from "@/features/authentication/services/sign-in.service";
import { prisma } from "@/shared/lib/db";
import { RateLimitRules } from "@/shared/lib/rate-limit";

// Who may sign in, and what a refused person is told (01_authentication.md).

const PASSWORD = "Passw0rd!";
const EMAIL = "kavya@acme.example.com";
const google = { provider: "GOOGLE" as const, providerAccountId: "google-1" };
let organizationId: string;

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
  await prisma.rateLimit.deleteMany();
  const org = await prisma.organization.create({
    data: { name: "acme", domain: "acme.example.com" },
  });
  organizationId = org.id;
});
afterAll(() => prisma.$disconnect());

async function makeUser(data: { isActive?: boolean } = {}) {
  return prisma.user.create({
    data: {
      organizationId,
      email: EMAIL,
      name: "Kavya",
      passwordHash: await bcrypt.hash(PASSWORD, 4),
      ...data,
    },
  });
}

const check = (password: string, email = EMAIL) =>
  SignInService.checkPassword({ email, password, ip: "10.0.0.1" });
const loggedActions = async () =>
  (await prisma.auditLog.findMany({ orderBy: { createdAt: "asc" } })).map((row) => row.action);

describe("checkPassword", () => {
  it("returns the person for the right password only", async () => {
    const user = await makeUser();
    expect(await check(PASSWORD)).toEqual({ id: user.id, email: EMAIL, name: "Kavya" });
    expect(await check("wrong-password")).toBeNull();
    expect(await check(PASSWORD, "nobody@acme.example.com")).toBeNull();
  });

  it("refuses an SSO-only account, which has no password", async () => {
    await makeUser();
    await prisma.user.update({ where: { email: EMAIL }, data: { passwordHash: null } });
    expect(await check(PASSWORD)).toBeNull();
  });

  it("refuses even the right password once the limit is used up, and logs it", async () => {
    await makeUser();
    for (let i = 0; i < RateLimitRules.authAttempt.limit; i++) await check("wrong-password");
    expect(await check(PASSWORD)).toBeNull();
    expect(await loggedActions()).toEqual(["SIGNIN_RATE_LIMITED"]);
  });
});

describe("admit", () => {
  it("lets an active person in and records when", async () => {
    const user = await makeUser();
    expect(await SignInService.admit({ email: EMAIL }, [])).toBeNull();
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.lastLoginAt).not.toBeNull();
    // A normal sign-in is not audited (BR-6).
    expect(await loggedActions()).toEqual([]);
  });

  it("tells a deactivated person so, only when the password was right (BR-7)", async () => {
    const user = await makeUser({ isActive: false });
    expect(await check("wrong-password")).toBeNull();
    expect(await check(PASSWORD)).not.toBeNull();
    expect(await SignInService.admit({ email: EMAIL }, [])).toBe("AccountDeactivated");
    expect(await loggedActions()).toEqual(["SIGNIN_REJECTED_DEACTIVATED"]);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.lastLoginAt).toBeNull();
  });

  it("refuses a deactivated person who comes through Google, without linking the account", async () => {
    await makeUser({ isActive: false });
    expect(await SignInService.admit({ email: EMAIL, sso: google }, [])).toBe(
      "AccountDeactivated",
    );
    expect(await prisma.authAccount.count()).toBe(0);
  });

  it("refuses an uninvited Google account and creates nobody (F6)", async () => {
    const outsider = { email: "stranger@gmail.com", name: "Stranger", sso: google };
    expect(await SignInService.admit(outsider, [])).toBe("NoAccount");
    expect(await prisma.user.count()).toBe(0);
    expect(await loggedActions()).toEqual(["SIGNIN_REJECTED_NO_PROVISIONING"]);
  });

  it("refuses a domain that is not on the list, even for an existing person (BR-3)", async () => {
    await makeUser();
    expect(await SignInService.admit({ email: EMAIL }, ["consint.ai"])).toBe("DomainNotAllowed");
    expect(await loggedActions()).toEqual(["SIGNIN_REJECTED_DOMAIN"]);
  });

  it("creates a member for a trusted domain, and links Google once", async () => {
    const identity = { email: "new@acme.example.com", name: "New Person", sso: google };
    expect(await SignInService.admit(identity, ["acme.example.com"])).toBeNull();
    expect(await SignInService.admit(identity, ["acme.example.com"])).toBeNull();
    const user = await prisma.user.findUniqueOrThrow({ where: { email: identity.email } });
    expect(user).toMatchObject({ name: "New Person", orgRole: "MEMBER", organizationId });
    expect(await prisma.authAccount.count({ where: { userId: user.id } })).toBe(1);
  });

  it("refuses an identity without an email", async () => {
    expect(await SignInService.admit({ email: null, sso: google }, [])).toBe("AccessDenied");
  });
});
