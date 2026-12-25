"use client";

import { useEffect } from "react";
import { useSelectedLayoutSegments } from "next/navigation";

/**
 * Tells Home that this project was opened (02_home BR-5).
 *
 * From the browser, not while rendering: Next.js renders this layout early for
 * every project link in view, so a write during render would count projects
 * nobody opened.
 */
export function RecordProjectVisit({ projectId }: { projectId: string }) {
  const segments = useSelectedLayoutSegments();
  // The issue page and its Development tab record the visit on the server,
  // just before the issue (RecentItemService.recordIssuePage). A second visit
  // from here would land later and push the project above the issue.
  const recordedByPage = isIssuePage(segments);
  useEffect(() => {
    if (recordedByPage) return;
    // `keepalive` lets it finish if the reader moves on at once. A lost visit
    // only affects the order of a shortcut, so a failure is not worth a message.
    fetch(`/api/projects/${projectId}/visit`, { method: "POST", keepalive: true }).catch(() => {});
  }, [projectId, recordedByPage]);
  return null;
}

/** `issues/<id>` or `issues/<id>/development`; `issues/(list)` is the list. */
export function isIssuePage(segments: string[]): boolean {
  const [section, issueId, tab] = segments;
  if (section !== "issues" || !issueId || issueId.startsWith("(")) return false;
  return tab === undefined || tab === "development";
}
