import { describe, expect, it } from "vitest";
import {
  developmentHref,
  kindFromParam,
  mergeRequestRef,
  pipelineView,
  shortAgo,
  shortSha,
  splitLeadingKey,
} from "./code-link-format";

describe("pipelineView", () => {
  it("maps each provider's words onto the outcomes a reader acts on", () => {
    expect(pipelineView("success")).toEqual({ outcome: "PASSED", label: "Passed" });
    expect(pipelineView("passed")).toEqual({ outcome: "PASSED", label: "Passed" });
    expect(pipelineView("failed")).toEqual({ outcome: "FAILED", label: "Failed" });
    expect(pipelineView("failure")).toEqual({ outcome: "FAILED", label: "Failed" });
    for (const running of ["running", "pending", "in_progress", "queued", "RUNNING"]) {
      expect(pipelineView(running)?.outcome).toBe("RUNNING");
    }
  });

  it("shows anything else verbatim and nothing for no status", () => {
    expect(pipelineView("canceled")).toEqual({ outcome: "OTHER", label: "canceled" });
    expect(pipelineView(null)).toBeNull();
    expect(pipelineView("  ")).toBeNull();
  });
});

describe("mergeRequestRef", () => {
  it("uses each host's own sigil", () => {
    expect(
      mergeRequestRef({
        externalId: "482",
        url: "https://gitlab.example/a/b/-/merge_requests/482",
      }),
    ).toBe("!482");
    expect(
      mergeRequestRef({ externalId: "12", url: "https://github.com/a/b/pull/12" }),
    ).toBe("#12");
  });
});

describe("splitLeadingKey", () => {
  it("splits a message that starts with the key", () => {
    expect(splitLeadingKey("PL-142 set SameSite", "PL-142")).toEqual({
      key: "PL-142",
      rest: "set SameSite",
    });
    expect(splitLeadingKey("pl-142: fix", "PL-142")).toEqual({
      key: "pl-142",
      rest: "fix",
    });
  });

  it("leaves a longer key and an unrelated message alone", () => {
    expect(splitLeadingKey("PL-1420 other", "PL-142")).toBeNull();
    expect(splitLeadingKey("fix PL-142", "PL-142")).toBeNull();
  });
});

describe("small helpers", () => {
  it("abbreviates a sha the way git does", () => {
    expect(shortSha("9f3c2a1e5b7d")).toBe("9f3c2a1");
  });

  it("round-trips the tab parameter", () => {
    expect(developmentHref("p", "i", "COMMIT")).toBe(
      "/projects/p/issues/i/development?tab=commits",
    );
    expect(kindFromParam("merge-requests")).toBe("MERGE_REQUEST");
    expect(kindFromParam("nonsense")).toBeNull();
  });

  it("says hours this week and a date after", () => {
    const now = Date.parse("2026-11-20T12:00:00Z");
    expect(shortAgo("2026-11-20T10:00:00Z", now)).toBe("2h ago");
    expect(shortAgo("2026-11-01T12:00:00Z", now)).toBe("Nov 1");
  });
});
