import { describe, expect, it } from "vitest";
import { insensitiveEquals } from "@/shared/lib/insensitive-equals";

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
