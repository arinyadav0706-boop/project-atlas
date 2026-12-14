import { describe, expect, it } from "vitest";
import { initialsOf, stableColour } from "./stable-colour";

describe("stableColour", () => {
  it("gives the same text the same colour every time", () => {
    expect(stableColour("PL")).toBe(stableColour("PL"));
  });

  it("spreads different keys over all six colours", () => {
    const keys = Array.from({ length: 60 }, (_, i) => `PROJECT${i}`);
    expect(new Set(keys.map(stableColour)).size).toBe(6);
  });

  it("copes with an empty string", () => {
    expect(stableColour("")).toMatch(/^bg-solid-/);
  });
});

describe("initialsOf", () => {
  it.each([
    ["Kavya Iyer", "KI"],
    ["Maria del Carmen Ruiz", "MR"],
    ["Cher", "C"],
    ["Kavya Iyer (Contractor)", "KI"],
    ["(unnamed)", "?"],
    ["  spaced   out  ", "SO"],
    ["élodie martin", "ÉM"],
    ["", "?"],
  ])("%j → %s", (name, expected) => {
    expect(initialsOf(name)).toBe(expected);
  });
});
