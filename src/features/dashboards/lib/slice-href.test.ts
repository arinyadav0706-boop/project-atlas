import { describe, expect, it } from "vitest";
import { sliceHref } from "@/features/dashboards/lib/slice-href";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";

// What the Issues route reads back from a slice's link (DSH-3).
function opened(href: string | null) {
  if (!href) throw new Error("expected a link");
  const url = new URL(href, "http://x");
  expect(url.pathname).toBe("/issues");
  return { filter: parseIssueFilter(url.searchParams), group: url.searchParams.get("group") };
}

describe("sliceHref", () => {
  it("narrows the card's filter by the slice's status, and the status wins over open-only", () => {
    const { filter, group } = opened(sliceHref({ openOnly: true, type: "BUG" }, "STATUS", "IN_REVIEW"));
    expect(filter).toMatchObject({ status: "IN_REVIEW", type: "BUG" });
    expect(filter.openOnly).toBeUndefined();
    // Flat, so the list's header total is the slice's number.
    expect(group).toBe("none");
  });

  it("narrows by priority and by type", () => {
    expect(opened(sliceHref({ openOnly: true }, "PRIORITY", "HIGH")).filter).toMatchObject({ priority: "HIGH", openOnly: true });
    expect(opened(sliceHref({}, "TYPE", "SUBTASK")).filter).toMatchObject({ type: "SUBTASK" });
  });

  it("opens one person's issues, or nobody's", () => {
    expect(opened(sliceHref({ unassigned: true }, "ASSIGNEE", "11111111-1111-4111-8111-111111111111")).filter).toMatchObject({
      assigneeId: "11111111-1111-4111-8111-111111111111",
    });
    const none = opened(sliceHref({ assigneeId: "11111111-1111-4111-8111-111111111111" }, "ASSIGNEE", "__none__")).filter;
    expect(none).toMatchObject({ unassigned: true });
    expect(none.assigneeId).toBeUndefined();
  });

  it("keeps the card's scope, so the list reads what the card counted (FILT-21)", () => {
    expect(opened(sliceHref({ scope: "all", openOnly: true }, "STATUS", "TODO")).filter).toMatchObject({ scope: "all", status: "TODO" });
  });

  it("gives Other no link: it is several values at once", () => {
    expect(sliceHref({}, "ASSIGNEE", "__other__")).toBeNull();
  });
});
