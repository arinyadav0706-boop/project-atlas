"use client";

import { useEffect } from "react";

/**
 * Tells Home that this project was opened (02_home BR-5).
 *
 * From the browser, not while rendering: Next.js renders this layout early for
 * every project link in view, so a write during render would count projects
 * nobody opened.
 */
export function RecordProjectVisit({ projectId }: { projectId: string }) {
  useEffect(() => {
    // `keepalive` lets it finish if the reader moves on at once. A lost visit
    // only affects the order of a shortcut, so a failure is not worth a message.
    fetch(`/api/projects/${projectId}/visit`, { method: "POST", keepalive: true }).catch(() => {});
  }, [projectId]);
  return null;
}
