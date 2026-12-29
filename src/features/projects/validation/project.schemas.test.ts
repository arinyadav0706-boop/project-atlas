import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { addProjectMemberSchema } from "@/features/projects/validation/project.schemas";

const issues = (r: z.ZodSafeParseResult<unknown>) =>
  r.success ? [] : r.error.issues.map((i) => ({ code: i.code, path: i.path, message: i.message }));

// UPG-7: `z.string().email(msg)` became `z.string().check(z.email(msg))`.
describe("addProjectMemberSchema", () => {
  it("accepts an address as typed (no trimming here)", () => {
    expect(addProjectMemberSchema.parse({ email: "Ada@Example.com", role: "MEMBER" }).email).toBe(
      "Ada@Example.com",
    );
    expect(addProjectMemberSchema.safeParse({ email: " ada@example.com", role: "MEMBER" }).success).toBe(
      false,
    );
  });

  it("puts the custom message on a bad address only", () => {
    expect(issues(addProjectMemberSchema.safeParse({ email: "nope", role: "MEMBER" }))).toEqual([
      { code: "invalid_format", path: ["email"], message: "Enter a valid email of an existing user" },
    ]);
    expect(issues(addProjectMemberSchema.safeParse({ email: 7, role: "MEMBER" }))).toEqual([
      { code: "invalid_type", path: ["email"], message: "Invalid input: expected string, received number" },
    ]);
  });
});
