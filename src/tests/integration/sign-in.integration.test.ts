import bcrypt from "bcryptjs";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserRepository } from "@/features/authentication/repositories/user.repository";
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

// BR-1a (GL-14): letter case in an email never makes a different person.
describe("email case (BR-1a)", () => {
  it("signs in with a mixed-case email typed by hand", async () => {
    const user = await makeUser();
    expect(await check(PASSWORD, "  Kavya@ACME.example.com ")).toMatchObject({ id: user.id });
    expect(await SignInService.admit({ email: "Kavya@Acme.Example.com" }, [])).toBeNull();
  });

  it("matches a mixed-case stored SSO account from a lower-case address", async () => {
    const stored = await prisma.user.create({
      data: { organizationId, email: "Ravi.Kumar@acme.example.com", name: "Ravi" },
    });
    expect(
      await SignInService.admit({ email: "ravi.kumar@acme.example.com", sso: google }, ["acme.example.com"]),
    ).toBeNull();
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.authAccount.count({ where: { userId: stored.id } })).toBe(1);
    expect((await SignInService.findAccount("RAVI.KUMAR@acme.example.com"))?.id).toBe(stored.id);
  });

  it("refuses two active accounts that differ only by case, and logs it", async () => {
    await makeUser();
    await prisma.user.create({
      data: {
        organizationId,
        email: "KAVYA@acme.example.com",
        name: "Kavya twin",
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
    });
    expect(await check(PASSWORD)).toBeNull();
    expect(await SignInService.admit({ email: EMAIL, sso: google }, [])).toBe("AccessDenied");
    expect(await prisma.authAccount.count()).toBe(0);
    expect(await loggedActions()).toEqual(["SIGNIN_REJECTED_AMBIGUOUS_EMAIL"]);
  });

  it("uses the active account when its twin is deactivated", async () => {
    const active = await makeUser();
    await prisma.user.create({
      data: { organizationId, email: "KAVYA@acme.example.com", name: "Old", isActive: false },
    });
    expect(await check(PASSWORD, "kavya@ACME.example.com")).toMatchObject({ id: active.id });
  });

  it("still finds the active account behind three older deactivated twins", async () => {
    for (const email of ["KAVYA@acme.example.com", "Kavya@acme.example.com", "kAvya@acme.example.com"]) {
      await prisma.user.create({ data: { organizationId, email, name: "Old", isActive: false } });
    }
    const active = await makeUser();
    expect(await check(PASSWORD)).toMatchObject({ id: active.id });
  });

  it("stores a newly provisioned SSO account in lower case", async () => {
    const identity = { email: "New.Person@Acme.Example.com", name: "New", sso: google };
    expect(await SignInService.admit(identity, ["acme.example.com"])).toBeNull();
    const user = await prisma.user.findFirstOrThrow();
    expect(user.email).toBe("new.person@acme.example.com");
  });

  it("treats _ and % in an email literally, never as wildcards", async () => {
    const kavya = await makeUser();
    // Unescaped, ILIKE would let `k_vya` and `%` both match kavya@….
    expect(await check(PASSWORD, "k_vya@acme.example.com")).toBeNull();
    expect(await check(PASSWORD, "%@acme.example.com")).toBeNull();
    expect(await SignInService.findAccount("k_vya@acme.example.com")).toBeNull();
    expect(await SignInService.findAccount("kav%")).toBeNull();
    // An SSO identity that differs by a wildcard character is a new person,
    // not kavya's account.
    expect(
      await SignInService.admit({ email: "k_vya@acme.example.com", name: "Other", sso: google }, ["acme.example.com"]),
    ).toBeNull();
    expect(await prisma.authAccount.count({ where: { userId: kavya.id } })).toBe(0);
    expect(await prisma.user.count()).toBe(2);
  });

  it("checks the domain allow-list without regard to case", async () => {
    await makeUser();
    expect(await SignInService.admit({ email: "kavya@ACME.EXAMPLE.COM" }, ["acme.example.com"])).toBeNull();
  });
});

// PERF-4: Auth.js passes one `user` object through authorize → signIn → jwt;
// the account is looked up once per sign-in, not once per step.
describe("one email lookup per sign-in (PERF-4)", () => {
  afterEach(() => vi.restoreAllMocks());
  const spyLookups = () => vi.spyOn(UserRepository, "findManyByEmailInsensitive");

  it("password sign-in: checkPassword, admit and the token read share one lookup", async () => {
    const user = await makeUser();
    const lookups = spyLookups();
    const carrier = await check(PASSWORD);
    expect(carrier).not.toBeNull();
    expect(await SignInService.admit({ email: carrier!.email }, [], carrier!)).toBeNull();
    expect((await SignInService.findAccount(carrier!.email, carrier!))?.id).toBe(user.id);
    expect(lookups).toHaveBeenCalledTimes(1);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.lastLoginAt).not.toBeNull();
  });

  it("SSO sign-in: admit and the token read share one lookup, also for a new account", async () => {
    const lookups = spyLookups();
    const carrier = { email: "new@acme.example.com", name: "New Person" };
    expect(
      await SignInService.admit({ ...carrier, sso: google }, ["acme.example.com"], carrier),
    ).toBeNull();
    const created = await prisma.user.findUniqueOrThrow({ where: { email: carrier.email } });
    expect((await SignInService.findAccount(carrier.email, carrier))?.id).toBe(created.id);
    expect(lookups).toHaveBeenCalledTimes(1);
  });

  it("still refuses a deactivated person whose password was right (BR-7)", async () => {
    await makeUser({ isActive: false });
    const carrier = await check(PASSWORD);
    expect(await SignInService.admit({ email: EMAIL }, [], carrier!)).toBe("AccountDeactivated");
    expect(await loggedActions()).toEqual(["SIGNIN_REJECTED_DEACTIVATED"]);
  });

  it("still checks the domain list before anything else (BR-3)", async () => {
    await makeUser();
    const carrier = await check(PASSWORD);
    expect(await SignInService.admit({ email: EMAIL }, ["consint.ai"], carrier!)).toBe(
      "DomainNotAllowed",
    );
  });

  it("never reuses a remembered account for a different address", async () => {
    await makeUser();
    const carrier = await check(PASSWORD);
    const lookups = spyLookups();
    expect(await SignInService.findAccount("someone.else@acme.example.com", carrier!)).toBeNull();
    expect(lookups).toHaveBeenCalledTimes(1);
  });

  it("a refused sign-in leaves nothing for the token step to reuse", async () => {
    const carrier = { email: "stranger@gmail.com", name: "Stranger" };
    expect(await SignInService.admit({ ...carrier, sso: google }, [], carrier)).toBe("NoAccount");
    const lookups = spyLookups();
    expect(await SignInService.findAccount(carrier.email, carrier)).toBeNull();
    expect(lookups).toHaveBeenCalledTimes(1);
  });
});
