import NextAuth from "next-auth";
import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import Credentials from "next-auth/providers/credentials";
import { env, getAllowedEmailDomains } from "@/shared/lib/env";
import { clientIp } from "@/shared/lib/rate-limit";
import { UserRepository } from "@/features/authentication/repositories/user.repository";
import { SignInService } from "@/features/authentication/services/sign-in.service";
import { signInErrorPath } from "@/features/authentication/types/sign-in-errors";
import { credentialsSchema } from "@/features/authentication/validation/credentials.schema";

// ADR-0003 (SSO-first, password fallback) + ADR-0005 (deferred, config-
// driven domain restriction). See docs/02_Modules/01_authentication.md.

export const authConfig: NextAuthConfig = {
  // F2 (ADR-0029): the per-request recheck in getActor is the primary revocation
  // control; maxAge bounds a *stolen* token's lifetime (was the 30-day default),
  // and updateAge slides the window so active users aren't logged out mid-day.
  session: { strategy: "jwt", maxAge: 60 * 60 * 12, updateAge: 60 * 60 },
  // Required for any deployment fronted by a reverse proxy / load balancer
  // (Docker on Azure, per ADR-0004) where the request host isn't Vercel's
  // auto-detected one. Without this, Auth.js rejects the request as an
  // UntrustedHost — see the fail-safe check in src/app/page.tsx and
  // src/app/(app)/layout.tsx for what happens if auth() ever errors here.
  trustHost: true,
  providers: [
    Google({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    }),
    MicrosoftEntraID({
      clientId: env.AZURE_AD_CLIENT_ID,
      clientSecret: env.AZURE_AD_CLIENT_SECRET,
      issuer: env.AZURE_AD_TENANT_ID
        ? `https://login.microsoftonline.com/${env.AZURE_AD_TENANT_ID}/v2.0`
        : undefined,
    }),
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(rawCredentials, request) {
        const parsed = credentialsSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;

        return SignInService.checkPassword({
          ...parsed.data,
          ip: request?.headers ? clientIp(request.headers) : "unknown",
        });
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      const refusal = await SignInService.admit(
        {
          email: user.email,
          name: user.name,
          image: user.image,
          sso:
            account && account.provider !== "credentials"
              ? {
                  provider: account.provider === "google" ? "GOOGLE" : "MICROSOFT_ENTRA",
                  providerAccountId: account.providerAccountId,
                }
              : undefined,
        },
        getAllowedEmailDomains(),
        user,
      );
      // Returning `false` would send the person to Auth.js's own error page,
      // with no reason on it (BR-7).
      return refusal ? signInErrorPath(refusal) : true;
    },

    async jwt({ token, user, trigger }) {
      if (user?.email) {
        const dbUser = await SignInService.findAccount(user.email, user);
        if (dbUser) {
          token.userId = dbUser.id;
          token.orgRole = dbUser.orgRole;
          token.organizationId = dbUser.organizationId;
          token.name = dbUser.name;
          token.picture = dbUser.avatarUrl ?? null;
        }
      }
      // A profile save (name/avatar) triggers a client session update; re-read
      // those identity claims so the top bar refreshes without a re-login
      // (ADR-0027). Only name/avatar are re-read — role/tenant never change here.
      if (trigger === "update" && token.userId) {
        const fresh = await UserRepository.findSessionIdentity(token.userId as string);
        if (fresh) {
          token.name = fresh.name;
          token.picture = fresh.avatarUrl ?? null;
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.userId as string;
        session.user.orgRole = token.orgRole as string;
        session.user.organizationId = token.organizationId as string;
        if (token.name) session.user.name = token.name;
        session.user.image = (token.picture as string | null) ?? null;
      }
      return session;
    },
  },
  pages: {
    signIn: "/sign-in",
    error: "/sign-in",
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
