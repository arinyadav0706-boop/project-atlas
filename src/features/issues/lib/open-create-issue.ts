// Opens the top bar's Create issue dialog from elsewhere on the page — the
// command palette's "Create issue" and "Create issue “q”" (12_search BR-11).
// An event rather than shared state: the top bar and the palette are siblings
// with no common client parent to hold it.
export const OPEN_CREATE_ISSUE_EVENT = "eagles:open-create-issue";

export interface OpenCreateIssueDetail {
  title?: string;
}

export function openCreateIssue(detail: OpenCreateIssueDetail = {}): void {
  window.dispatchEvent(new CustomEvent<OpenCreateIssueDetail>(OPEN_CREATE_ISSUE_EVENT, { detail }));
}
