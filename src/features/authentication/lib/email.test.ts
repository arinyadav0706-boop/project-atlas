import { describe, expect, it } from "vitest";
import { normalizeEmail, resolveEmailMatches } from "@/features/authentication/lib/email";

describe("normalizeEmail (BR-1a)", () => {
  it("trims and lower-cases", () => {
    expect(normalizeEmail("  Kavya.Iyer@Acme.COM ")).toBe("kavya.iyer@acme.com");
  });
});

describe("resolveEmailMatches (BR-1a)", () => {
  const a = { id: "a", isActive: true };
  const b = { id: "b", isActive: true };
  const off = { id: "c", isActive: false };

  it("finds nobody", () => {
    expect(resolveEmailMatches([])).toEqual({ kind: "none" });
  });
  it("takes a single match, active or not", () => {
    expect(resolveEmailMatches([a])).toEqual({ kind: "one", user: a });
    expect(resolveEmailMatches([off])).toEqual({ kind: "one", user: off });
  });
  it("prefers the one active account over a deactivated twin", () => {
    expect(resolveEmailMatches([off, a])).toEqual({ kind: "one", user: a });
  });
  it("refuses two active twins", () => {
    expect(resolveEmailMatches([a, b])).toEqual({ kind: "ambiguous", ids: ["a", "b"] });
  });
  it("refuses deactivated twins with no active one", () => {
    expect(resolveEmailMatches([off, { id: "d", isActive: false }])).toEqual({
      kind: "ambiguous",
      ids: ["c", "d"],
    });
  });
});
