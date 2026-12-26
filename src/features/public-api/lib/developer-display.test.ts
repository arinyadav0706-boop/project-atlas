import { describe, expect, it } from "vitest";
import {
  ago,
  clock,
  developerCounts,
  isExpired,
  fullDate,
  scopeTone,
  stamp,
} from "@/features/public-api/lib/developer-display";
import type {
  ApiTokenDto,
  DeveloperSettingsDto,
  WebhookDto,
} from "@/features/public-api/types/public-api.types";

const now = new Date(2026, 10, 17, 10, 30); // Tue Nov 17 2026, 10:30 local
const minus = (ms: number) => new Date(now.getTime() - ms).toISOString();
const MIN = 60_000;

describe("ago", () => {
  it("writes Stitch 26's short forms", () => {
    expect(ago(minus(20_000), now)).toBe("just now");
    expect(ago(minus(12 * MIN), now)).toBe("12m ago");
    expect(ago(minus(2 * 60 * MIN), now)).toBe("2h ago");
    expect(ago(minus(9 * 24 * 60 * MIN), now)).toBe("9d ago");
  });

  it("falls back to the date after a month, with the year only when it differs", () => {
    expect(ago(new Date(2026, 9, 2, 9).toISOString(), now)).toBe("Oct 2");
    expect(ago(new Date(2025, 9, 2, 9).toISOString(), now)).toBe("Oct 2 2025");
  });

  it("never goes negative for a clock slightly ahead", () => {
    expect(ago(new Date(now.getTime() + 5_000).toISOString(), now)).toBe("just now");
  });
});

describe("dates and times", () => {
  it("writes an expiry with its year", () => {
    expect(fullDate(new Date(2027, 1, 15, 12).toISOString())).toBe("Feb 15 2027");
  });

  it("writes a clock time with two digits", () => {
    expect(clock(new Date(2026, 10, 17, 7, 5).toISOString())).toBe("07:05");
  });

  it("names today and yesterday, and dates anything older", () => {
    expect(stamp(new Date(2026, 10, 17, 7, 31).toISOString(), now)).toBe("Today 07:31");
    expect(stamp(new Date(2026, 10, 16, 18, 2).toISOString(), now)).toBe("Yesterday 18:02");
    expect(stamp(new Date(2026, 10, 12, 9, 15).toISOString(), now)).toBe("Nov 12 09:15");
  });
});

describe("developerCounts", () => {
  const token = (revokedAt: string | null): ApiTokenDto => ({
    id: Math.random().toString(36),
    name: "t",
    hint: "abcd",
    scopes: ["issues:read"],
    lastUsedAt: null,
    expiresAt: null,
    revokedAt,
    createdAt: now.toISOString(),
    owner: { id: "u", name: "U" },
  });
  const hook = (active: boolean, disabledReason: string | null): WebhookDto => ({
    id: Math.random().toString(36),
    url: "https://example.com",
    events: ["issue.created"],
    active,
    consecutiveFailures: 0,
    disabledReason,
    createdAt: now.toISOString(),
  });

  it("counts unrevoked tokens, all webhooks, and only auto-disabled ones as needing attention", () => {
    const data: DeveloperSettingsDto = {
      tokens: [token(null), token(null), token(null), token(now.toISOString())],
      webhooks: [hook(true, null), hook(false, null), hook(false, "Disabled automatically…")],
      canManageWebhooks: true,
    };
    expect(developerCounts(data, now)).toEqual({ activeTokens: 3, webhooks: 3, needsAttention: 1 });
  });

  it("does not count a token past its expiry as active (S-17)", () => {
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs).toISOString();
    const data: DeveloperSettingsDto = {
      tokens: [
        { ...token(null), expiresAt: at(-1000) },
        { ...token(null), expiresAt: at(0) },
        { ...token(null), expiresAt: at(60_000) },
        token(null),
      ],
      webhooks: [],
      canManageWebhooks: false,
    };
    expect(developerCounts(data, now).activeTokens).toBe(2);
  });
});

describe("isExpired", () => {
  it("is false with no expiry or no clock yet, true at and after the instant", () => {
    expect(isExpired({ expiresAt: null }, now)).toBe(false);
    expect(isExpired({ expiresAt: now.toISOString() }, null)).toBe(false);
    expect(isExpired({ expiresAt: now.toISOString() }, now)).toBe(true);
    expect(isExpired({ expiresAt: new Date(now.getTime() + 1).toISOString() }, now)).toBe(false);
  });
});

describe("scopeTone", () => {
  it("tints reads, writes and webhook management apart", () => {
    expect(scopeTone("projects:read")).toBe("read");
    expect(scopeTone("issues:read")).toBe("read");
    expect(scopeTone("issues:write")).toBe("write");
    expect(scopeTone("comments:write")).toBe("write");
    expect(scopeTone("webhooks:manage")).toBe("manage");
  });
});
