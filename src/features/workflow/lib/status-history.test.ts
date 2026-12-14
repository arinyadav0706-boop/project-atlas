import { describe, expect, it } from "vitest";
import { statusCategoryOf } from "./status-history";

describe("statusCategoryOf", () => {
  it("reads the category from rows written since custom statuses", () => {
    expect(statusCategoryOf({ status: "Shipped", category: "DONE" })).toBe("DONE");
  });

  it("reads rows written before custom statuses, where status was the category", () => {
    expect(statusCategoryOf({ status: "IN_PROGRESS" })).toBe("IN_PROGRESS");
  });

  it("trusts the category over a name that looks like another category", () => {
    expect(statusCategoryOf({ status: "DONE", category: "IN_REVIEW" })).toBe("IN_REVIEW");
  });

  it.each([[null], [undefined], ["DONE"], [{}], [{ status: "Done" }], [{ status: 3 }]])(
    "returns null for %j rather than guessing",
    (snapshot) => {
      expect(statusCategoryOf(snapshot)).toBeNull();
    },
  );
});
