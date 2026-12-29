import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  inviteUserSchema,
  updateUserAdminSchema,
} from "@/features/user-management/validation/user-management.schemas";

const issues = (r: z.ZodSafeParseResult<unknown>) =>
  r.success ? [] : r.error.issues.map((i) => ({ code: i.code, path: i.path, message: i.message }));

const invite = (email: unknown) => inviteUserSchema.safeParse({ email, name: "Ada" });

// UPG-7: `.email()` became `.check(z.email())`. These pin what the deprecated
// method did, so the swap is provably a no-op on the wire.
describe("inviteUserSchema email (14 BR-2, GL-14)", () => {
  it("trims and lower-cases before the format check", () => {
    const r = invite("  Ada.Lovelace@Example.COM ");
    expect(r.success && r.data.email).toBe("ada.lovelace@example.com");
  });

  it.each(["o'neil@example.com", "a+tag@sub.example.org", "first.last@example.io"])(
    "accepts %s",
    (email) => expect(invite(email).success).toBe(true),
  );

  it.each(["not-an-email", "", "   ", "a@b", "a@b.c", "a..b@example.com", "ünï@example.com", "a b@example.com"])(
    "refuses %j with zod's default message",
    (email) => {
      expect(issues(invite(email))).toEqual([
        { code: "invalid_format", path: ["email"], message: "Invalid email address" },
      ]);
    },
  );

  it("reports a non-string as a type error, not a format error", () => {
    expect(issues(invite(42))).toEqual([
      { code: "invalid_type", path: ["email"], message: "Invalid input: expected string, received number" },
    ]);
  });

  it("still caps the length at 255 after the format check", () => {
    expect(issues(invite(`${"a".repeat(250)}@example.com`))).toEqual([
      { code: "too_big", path: ["email"], message: "Too big: expected string to have <=255 characters" },
    ]);
  });
});

describe("updateUserAdminSchema", () => {
  it("keeps its at-least-one message", () => {
    expect(issues(updateUserAdminSchema.safeParse({}))).toEqual([
      { code: "custom", path: [], message: "Provide orgRole and/or isActive." },
    ]);
  });
});
