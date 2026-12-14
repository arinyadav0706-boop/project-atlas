import { describe, expect, it } from "vitest";
import { toIssueCardDto } from "@/features/issues/services/issue-card.mapper";
import { toPublicIssue } from "./public-mapper";

// The public API is a promise to people outside this codebase. Our own card
// gains fields as screens need them; a public list must not gain them too.
describe("toPublicIssue", () => {
  it("gives a list item exactly the documented fields, whatever the card carries", () => {
    const card = toIssueCardDto(
      {
        id: "i1",
        projectId: "p1",
        key: "VWP-1",
        type: "STORY",
        title: "Retry the payment webhook",
        status: "TODO",
        priority: "HIGH",
        storyPoints: 5,
        dueDate: new Date("2026-08-01T00:00:00.000Z"),
        updatedAt: new Date("2026-08-07T00:00:00.000Z"),
        version: 3,
        assignee: null,
        epicId: "e1",
        epic: { key: "VWP-9", title: "Billing" },
        subtasks: [{ status: "DONE" }],
      },
      new Date("2026-08-07T00:00:00.000Z"),
    );
    expect(Object.keys(toPublicIssue(card)).sort()).toEqual([
      "assignee",
      "epicId",
      "id",
      "key",
      "parentId",
      "priority",
      "projectId",
      "status",
      "storyPoints",
      "title",
      "type",
      "updatedAt",
      "version",
    ]);
  });
});
