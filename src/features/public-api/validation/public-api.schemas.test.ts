import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  createTokenSchema,
  createWebhookSchema,
  updateWebhookSchema,
} from "@/features/public-api/validation/public-api.schemas";

const issues = (r: z.ZodSafeParseResult<unknown>) =>
  r.success ? [] : r.error.issues.map((i) => ({ code: i.code, path: i.path, message: i.message }));

// UPG-7: `.url()` → `.check(z.url())`, `.strict()` → `z.strictObject`,
// `message:` → `error:`. Messages, paths and order are pinned here.
describe("public API schemas", () => {
  it("trims a webhook URL before checking it", () => {
    const r = createWebhookSchema.safeParse({ url: "  https://hooks.example.com/x ", events: ["issue.created"] });
    expect(r.success && r.data.url).toBe("https://hooks.example.com/x");
  });

  it("keeps the URL message and reports field issues before unknown keys", () => {
    expect(issues(createWebhookSchema.safeParse({ url: "nope", events: [], extra: 1 }))).toEqual([
      { code: "invalid_format", path: ["url"], message: "That is not a valid URL." },
      { code: "too_small", path: ["events"], message: "Choose at least one event." },
      { code: "unrecognized_keys", path: [], message: 'Unrecognized key: "extra"' },
    ]);
  });

  it("uses zod's default URL message on update, and refuses an empty change", () => {
    expect(issues(updateWebhookSchema.safeParse({ url: "nope" }))).toEqual([
      { code: "invalid_format", path: ["url"], message: "Invalid URL" },
    ]);
    expect(issues(updateWebhookSchema.safeParse({}))).toEqual([
      { code: "custom", path: [], message: "Nothing to update." },
    ]);
    // An unknown key does not abort, so the empty-change refine still runs.
    expect(issues(updateWebhookSchema.safeParse({ secret: "x" }))).toEqual([
      { code: "unrecognized_keys", path: [], message: 'Unrecognized key: "secret"' },
      { code: "custom", path: [], message: "Nothing to update." },
    ]);
  });

  it("refuses unknown keys on a token", () => {
    expect(issues(createTokenSchema.safeParse({ name: "CI", scopes: ["issues:read"], admin: true }))).toEqual([
      { code: "unrecognized_keys", path: [], message: 'Unrecognized key: "admin"' },
    ]);
  });
});
