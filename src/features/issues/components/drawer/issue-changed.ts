"use client";

import { useEffect } from "react";

// Board and Backlog keep their cards in client state, loaded once and then
// paged and filtered on the client, so a server refresh doesn't reach them.
// The drawer says when it changed an issue; they reread their own lists.

const EVENT = "eagles:issue-changed";

export function announceIssueChanged(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function useIssueChanged(onChange: () => void): void {
  useEffect(() => {
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [onChange]);
}
