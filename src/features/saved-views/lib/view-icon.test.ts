import { describe, expect, it } from "vitest";
import { viewIcon } from "./view-icon";

describe("viewIcon (22_saved_views BR-17)", () => {
  it("reads the icon from the filter, first match wins", () => {
    expect(viewIcon({ type: "BUG", due: "THIS_WEEK" }, "me")).toBe("bug_report:opsz=24");
    expect(viewIcon({ due: "THIS_WEEK", blocked: true }, "me")).toBe("calendar_today");
    expect(viewIcon({ dueFrom: "2026-12-01" }, "me")).toBe("calendar_today");
    expect(viewIcon({ blocked: true }, "me")).toBe("block");
    expect(viewIcon({ hasEstimate: false }, "me")).toBe("hourglass_empty");
    expect(viewIcon({ assigneeId: "me" }, "me")).toBe("person");
  });

  it("falls back to a filter icon, including for someone else's work", () => {
    expect(viewIcon({}, "me")).toBe("filter_list");
    expect(viewIcon({ assigneeId: "you" }, "me")).toBe("filter_list");
    expect(viewIcon({ blocked: false }, "me")).toBe("filter_list");
  });
});
