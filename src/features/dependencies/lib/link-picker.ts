import { enterAction, type PeopleStatus } from "@/features/people/lib/person-picker";
import {
  RELATION_LABEL,
  type LinkCandidateDto,
  type LinkRelationDto,
} from "@/features/dependencies/types/dependency.types";

// The link row's search decisions (27_dependencies BR-14, DEP-3), kept out of
// the component so they can be tested without a DOM, as the person picker's
// and the epic pickers' are.

export type LinkSearchStatus = PeopleStatus;

/**
 * True for text that reads as an issue key, "VWP-42" in any case — the same
 * shape the Issues list's search treats as a key (22_saved_views BR-15).
 */
export function looksLikeIssueKey(text: string): boolean {
  return /^[A-Z][A-Z0-9]*-\d+$/.test(text.trim().toUpperCase());
}

/** `/api/issues/{id}/links/candidates?q=…`. */
export function linkCandidatesUrl(issueId: string, query: string): string {
  return `/api/issues/${issueId}/links/candidates?q=${encodeURIComponent(query.trim())}`;
}

/** "Linked · Blocks, Relates to": the sentences a row already makes with this issue. */
export function linkedLabel(linked: readonly LinkRelationDto[]): string | null {
  if (linked.length === 0) return null;
  return `Linked · ${linked.map((r) => RELATION_LABEL[r]).join(", ")}`;
}

/**
 * Why a row can't be picked for the relation chosen, or null. The same pair
 * may hold another relation (the table allows it), so only the one being
 * chosen is refused — the server would answer it with its 409 anyway.
 */
export function alreadyLinkedReason(
  candidate: Pick<LinkCandidateDto, "linked">,
  relation: LinkRelationDto,
): string | null {
  return candidate.linked.includes(relation) ? "Already linked this way" : null;
}

/**
 * Where a new answer starts the highlight. The exact key typed, when listed;
 * for words, the first pickable row, so Enter takes the top match. A key with
 * no exact row highlights nothing, so Enter still links what was typed and
 * never a neighbour like VWP-420.
 */
export function initialActive(
  items: readonly Pick<LinkCandidateDto, "key">[],
  enabled: readonly boolean[],
  query: string,
): number {
  const q = query.trim().toUpperCase();
  if (looksLikeIssueKey(q)) {
    const exact = items.findIndex((item) => item.key === q);
    return exact >= 0 && enabled[exact] ? exact : -1;
  }
  return enabled.indexOf(true);
}

/**
 * What Enter (or Link) does. "pick" links the highlighted row by id — only
 * from a list that answers what is typed now (`enterAction`'s guard). Without
 * one, text that reads as a key is sent as a key, exactly as the row worked
 * before it searched. Anything else waits: Enter must never link whatever an
 * older search happened to show.
 */
export function linkEnterAction(state: {
  query: string;
  settledQuery: string;
  status: LinkSearchStatus;
  active: number;
}): "pick" | "key" | "block" {
  if (enterAction(state) === "pick") return "pick";
  return looksLikeIssueKey(state.query) ? "key" : "block";
}
