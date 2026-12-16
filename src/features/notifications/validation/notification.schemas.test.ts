import { describe, expect, it } from "vitest";
import { parseNotificationListQuery } from "./notification.schemas";

describe("parseNotificationListQuery", () => {
  it("reads repeated projectId and defaults the view", () => {
    const q = parseNotificationListQuery(new URLSearchParams("projectId=a&projectId=b&take=10"));
    expect(q).toEqual({ view: "all", projectIds: ["a", "b"], take: 10 });
  });

  it("refuses an unknown view, a huge take and a bad date", () => {
    expect(() => parseNotificationListQuery(new URLSearchParams("view=spam"))).toThrow();
    expect(() => parseNotificationListQuery(new URLSearchParams("take=500"))).toThrow();
    expect(() => parseNotificationListQuery(new URLSearchParams("since=yesterday"))).toThrow();
  });
});
