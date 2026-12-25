import bcrypt from "bcryptjs";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { UserRepository } from "@/features/authentication/repositories/user.repository";
import { resolveEmailMatches } from "@/features/authentication/lib/email";
import { canAutoProvisionSsoUser } from "@/features/authentication/services/provisioning";
import type { SignInError } from "@/features/authentication/types/sign-in-errors";
import { checkRateLimit, RateLimitRules } from "@/shared/lib/rate-limit";

// Who may sign in (01_authentication.md BR-1 to BR-7). The Auth.js callbacks in
// api/auth-config.ts call this and do nothing else, so the rules can be tested
// without starting Auth.js.

export interface SignInIdentity {
  email: string | null | undefined;
  name?: string | null;
  image?: string | null;
  /** Absent for a password sign-in. */
  sso?: { provider: "GOOGLE" | "MICROSOFT_ENTRA"; providerAccountId: string };
}

function emailDomain(email: string): string {
  return email.split("@")[1]?.toLowerCase() ?? "";
}

async function logRefusal(action: string, email: string): Promise<void> {
  const org = await UserRepository.findDefaultOrganization();
  if (!org) return;
  await AuditLogService.record({
    organizationId: org.id,
    actorId: null,
    action,
    entityType: "User",
    entityId: email,
  });
}

type UserRow = Awaited<ReturnType<typeof UserRepository.findManyByEmailInsensitive>>[number];

// BR-1a: one account per address whatever its case; twins are refused, and the
// ids go to the server log so an admin can merge or deactivate one.
async function findAccount(email: string): Promise<{ user: UserRow | null; ambiguous: boolean }> {
  const resolution = resolveEmailMatches(await UserRepository.findManyByEmailInsensitive(email));
  if (resolution.kind === "one") return { user: resolution.user, ambiguous: false };
  if (resolution.kind === "ambiguous") {
    console.warn(
      `[auth] sign-in refused: accounts ${resolution.ids.join(", ")} share one email apart from letter case (BR-1a)`,
    );
    return { user: null, ambiguous: true };
  }
  return { user: null, ambiguous: false };
}

export const SignInService = {
  /** The single account for this email, ignoring case (BR-1a), or null. */
  async findAccount(email: string): Promise<UserRow | null> {
    return (await findAccount(email)).user;
  },

  /** The person this email and password belong to, or null. */
  async checkPassword(input: {
    email: string;
    password: string;
    ip: string;
  }): Promise<{ id: string; email: string; name: string } | null> {
    // Rate-limit brute force / password spraying by IP+email BEFORE any DB
    // lookup or bcrypt compare (ADR-0028). Exceeding the bucket fails like
    // any invalid credential — no signal that the account exists.
    const { allowed } = await checkRateLimit(
      "auth",
      `${input.ip}:${input.email.toLowerCase()}`,
      RateLimitRules.authAttempt,
    );
    if (!allowed) {
      await logRefusal("SIGNIN_RATE_LIMITED", input.email);
      return null;
    }

    // Twins that differ by case get the same answer as a wrong password.
    const { user } = await findAccount(input.email);
    if (!user?.passwordHash) return null;
    if (!(await bcrypt.compare(input.password, user.passwordHash))) return null;

    // A deactivated person gets this far on purpose: `admit` refuses them next,
    // with a message only somebody who knows the password ever sees (BR-7).
    return { id: user.id, email: user.email, name: user.name };
  },

  /** Called once the identity is proven. Null lets the person in. */
  async admit(
    identity: SignInIdentity,
    allowedDomains: string[],
  ): Promise<SignInError | null> {
    const { email, sso } = identity;
    if (!email) return "AccessDenied";

    if (allowedDomains.length > 0 && !allowedDomains.includes(emailDomain(email))) {
      await logRefusal("SIGNIN_REJECTED_DOMAIN", email);
      return "DomainNotAllowed";
    }

    const found = await findAccount(email);
    if (found.ambiguous) {
      await logRefusal("SIGNIN_REJECTED_AMBIGUOUS_EMAIL", email);
      return "AccessDenied";
    }
    let user = found.user;

    if (!user && sso) {
      // F6: auto-provision a NEW SSO identity only when its domain is
      // explicitly trusted. With no allowlist set, SSO is invite-only —
      // fail closed rather than silently admit any Google/MS account.
      if (!canAutoProvisionSsoUser(email, allowedDomains)) {
        await logRefusal("SIGNIN_REJECTED_NO_PROVISIONING", email);
        return "NoAccount";
      }
      const org = await UserRepository.findDefaultOrganization();
      if (!org) return "Default";
      user = await UserRepository.createFromProvider({
        organizationId: org.id,
        email,
        name: identity.name ?? email,
        avatarUrl: identity.image,
      });
    }

    if (!user) return "AccessDenied";

    if (!user.isActive) {
      await logRefusal("SIGNIN_REJECTED_DEACTIVATED", email);
      return "AccountDeactivated";
    }

    if (sso) {
      const linked = await UserRepository.findAuthAccount(sso.provider, sso.providerAccountId);
      if (!linked) {
        await UserRepository.linkAuthAccount(user.id, sso.provider, sso.providerAccountId);
      }
    }

    await UserRepository.updateLastLogin(user.id);
    return null;
  },
};
