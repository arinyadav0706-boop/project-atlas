import { describe, expect, it } from "vitest";
import type { SavedViewDto } from "@/features/saved-views/types/saved-view.types";
import { panelLists } from "./panel-lists";

function view(id: string, ownerId: string): SavedViewDto {
  return {
    id,
    name: id,
    filter: {},
    sort: "UPDATED_DESC",
    group: null,
    visibility: ownerId === "me" ? "PRIVATE" : "SHARED",
    owner: { id: ownerId, name: ownerId, avatarUrl: null },
    canEdit: ownerId === "me",
    filterCorrupt: false,
  };
}

describe("panelLists (ADR-0069 §1)", () => {
  it("splits mine from shared and bounds each", () => {
    const views = [
      ...Array.from({ length: 11 }, (_, i) => view(`m${i}`, "me")),
      ...Array.from({ length: 7 }, (_, i) => view(`s${i}`, "priya")),
    ];
    const lists = panelLists(views, "me");
    expect(lists.mine).toHaveLength(11);
    expect(lists.mineShown.map((v) => v.id)).toEqual(["m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7"]);
    expect(lists.shared).toHaveLength(7);
    expect(lists.sharedShown).toHaveLength(5);
  });
});
