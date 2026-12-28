import { describe, expect, it } from "vitest";
import { escapeLike, insensitiveContains, insensitiveEquals } from "@/shared/lib/insensitive-equals";

describe("insensitiveEquals", () => {
  it("escapes ILIKE wildcards and the escape character", () => {
    expect(insensitiveEquals("a_b%c\\d@x.com")).toEqual({
      equals: "a\\_b\\%c\\\\d@x.com",
      mode: "insensitive",
    });
  });

  it("leaves ordinary text alone", () => {
    expect(insensitiveEquals("Kavya.Iyer@verus.example").equals).toBe("Kavya.Iyer@verus.example");
  });
});

describe("insensitiveContains (SEC-7)", () => {
  it("escapes the same characters for a substring search", () => {
    expect(insensitiveContains("100%_\\")).toEqual({ contains: "100\\%\\_\\\\", mode: "insensitive" });
    expect(escapeLike("plain text")).toBe("plain text");
  });
});
