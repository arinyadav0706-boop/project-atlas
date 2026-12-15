import type {
  CodeLinkDto,
  CodeLinkKindDto,
} from "@/features/code-integration/types/code-integration.types";

// Pure formatting for the Development panel and "View all development"
// (Stitch 10, 11, 11b), kept apart from the components so it can be tested
// without rendering.

export type PipelineOutcome = "PASSED" | "FAILED" | "RUNNING" | "OTHER";

export interface PipelineView {
  outcome: PipelineOutcome;
  label: string;
}

// `pipelineStatus` is the provider's own word (BR-17): GitLab says
// "success"/"failed", GitHub's check suite says "success"/"failure" once it
// has a conclusion and "queued"/"in_progress" before. Only the outcomes a
// reader acts on get a coloured chip; anything else is shown verbatim rather
// than guessed at.
const PASSED = new Set(["success", "passed"]);
const FAILED = new Set(["failed", "failure"]);
const RUNNING = new Set(["running", "pending", "in_progress", "queued"]);

export function pipelineView(status: string | null): PipelineView | null {
  if (!status) return null;
  const value = status.trim().toLowerCase();
  if (!value) return null;
  if (PASSED.has(value)) return { outcome: "PASSED", label: "Passed" };
  if (FAILED.has(value)) return { outcome: "FAILED", label: "Failed" };
  if (RUNNING.has(value)) return { outcome: "RUNNING", label: "Running" };
  return { outcome: "OTHER", label: status };
}

/**
 * "!482" on GitLab, "#482" on GitHub — each host's own way of naming its
 * merge request. The DTO carries no provider, but the URL is unambiguous:
 * only GitHub puts a pull request under `/pull/`.
 */
export function mergeRequestRef(link: Pick<CodeLinkDto, "externalId" | "url">): string {
  return `${/\/pull\/\d+/.test(link.url) ? "#" : "!"}${link.externalId}`;
}

/** Git's own default abbreviation. */
export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}

/**
 * A commit message that starts with the issue key, split so the key can be
 * set in mono (Stitch 11b). Null when it doesn't start with it.
 */
export function splitLeadingKey(
  title: string,
  issueKey: string,
): { key: string; rest: string } | null {
  if (!issueKey) return null;
  const head = title.slice(0, issueKey.length);
  if (head.toUpperCase() !== issueKey.toUpperCase()) return null;
  const after = title.slice(issueKey.length);
  // "PL-1420 …" is a different issue; only a separator ends the key.
  if (after && !/^[\s:]/.test(after)) return null;
  return { key: head, rest: after.replace(/^[\s:]+/, "") };
}

export const KIND_PARAM: Record<CodeLinkKindDto, string> = {
  MERGE_REQUEST: "merge-requests",
  BRANCH: "branches",
  COMMIT: "commits",
};

export function kindFromParam(value: string | undefined): CodeLinkKindDto | null {
  const match = (Object.keys(KIND_PARAM) as CodeLinkKindDto[]).find(
    (kind) => KIND_PARAM[kind] === value,
  );
  return match ?? null;
}

export function kindNoun(kind: CodeLinkKindDto, count: number): string {
  const one = count === 1;
  if (kind === "MERGE_REQUEST") return one ? "merge request" : "merge requests";
  if (kind === "BRANCH") return one ? "branch" : "branches";
  return one ? "commit" : "commits";
}

export function developmentHref(
  projectId: string,
  issueId: string,
  kind?: CodeLinkKindDto,
): string {
  const base = `/projects/${projectId}/issues/${issueId}/development`;
  return kind ? `${base}?tab=${KIND_PARAM[kind]}` : base;
}

/** "2h ago" for this week, then "Nov 18" (Stitch 11). */
export function shortAgo(iso: string, now: number = Date.now()): string {
  const mins = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(
    new Date(iso),
  );
}

/** "Nov 19, 14:02" (Stitch 11b's date column). */
export function shortDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}
