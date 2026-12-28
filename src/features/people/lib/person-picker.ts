import {
  PEOPLE_PAGE_SIZE,
  type PeoplePage,
  type PersonDto,
  type PersonProjectRole,
} from "@/features/people/types/people.types";

// The person picker's decisions, kept out of the component so they can be
// tested without a DOM (ADR-0101 §2).

/** Search waits this long after the last keystroke. */
export const SEARCH_DEBOUNCE_MS = 200;

export type PeopleStatus = "loading" | "ready" | "error";

const ROLE_LABEL: Record<PersonProjectRole, string> = {
  LEAD: "Lead",
  MEMBER: "Member",
  VIEWER: "Viewer",
};

/** `/api/people?…` for one page. Empty values are left out. */
export function peopleUrl(params: {
  q?: string;
  cursor?: string | null;
  projectId?: string;
  limit?: number;
}): string {
  const sp = new URLSearchParams();
  const q = params.q?.trim();
  if (q) sp.set("q", q);
  if (params.cursor) sp.set("cursor", params.cursor);
  if (params.projectId) sp.set("projectId", params.projectId);
  if (params.limit && params.limit !== PEOPLE_PAGE_SIZE) sp.set("limit", String(params.limit));
  const qs = sp.toString();
  return qs ? `/api/people?${qs}` : "/api/people";
}

/** The next page appended; anyone already listed (a rename between pages) once. */
export function appendPage(current: PersonDto[], page: PeoplePage): PersonDto[] {
  const seen = new Set(current.map((p) => p.id));
  return [...current, ...page.items.filter((p) => !seen.has(p.id))];
}

/**
 * Where the highlight goes for a key. Disabled rows are skipped; the ends
 * don't wrap, so ↓ at the bottom can mean "show more" instead.
 * Returns -1 when nothing can be highlighted.
 */
export function moveActive(
  current: number,
  key: "ArrowDown" | "ArrowUp" | "Home" | "End",
  enabled: readonly boolean[],
): number {
  const n = enabled.length;
  const first = enabled.indexOf(true);
  if (first === -1) return -1;
  const last = enabled.lastIndexOf(true);
  if (key === "Home") return first;
  if (key === "End") return last;
  const step = key === "ArrowDown" ? 1 : -1;
  for (let i = current + step; i >= 0 && i < n; i += step) {
    if (enabled[i]) return i;
  }
  return current >= 0 && current < n && enabled[current] ? current : step === 1 ? last : first;
}

/**
 * Whether the list on screen answers what is typed now. While a search waits
 * out the debounce or is in flight it still shows the last answer, which a key
 * press must not act on: Enter would pick, and "show more" would append, from
 * a list for different words.
 */
export function listIsCurrent(status: PeopleStatus, settledQuery: string, query: string): boolean {
  return status === "ready" && settledQuery === query.trim();
}

/**
 * What Enter in the field does. "pick" takes the highlighted row; "block"
 * swallows the key; "submit" lets it reach an enclosing form, which only an
 * empty field with nothing highlighted may do. With text typed, a form must
 * never submit from the field: there's no match, or the match isn't in yet,
 * and Add a member would add the people already picked.
 */
export function enterAction(state: {
  query: string;
  settledQuery: string;
  status: PeopleStatus;
  active: number;
}): "pick" | "block" | "submit" {
  if (state.active >= 0 && listIsCurrent(state.status, state.settledQuery, state.query)) return "pick";
  if (state.query !== "" || state.active >= 0) return "block";
  return "submit";
}

/** What the live region says once a search settles. */
export function resultAnnouncement(count: number, hasMore: boolean, query: string): string {
  const q = query.trim();
  if (count === 0) return q ? `No one matches “${q}”` : "No people to show";
  const people = count === 1 ? "1 person" : `${count} people`;
  if (q) return `${people} match${count === 1 ? "es" : ""} “${q}”${hasMore ? ", more below" : ""}`;
  return hasMore ? `${people} · more below` : people;
}

/** True for something that reads as a whole address, e.g. "a.b@company.com". */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

/** The second line under a name: their email, and their team when they have one. */
export function personSubtitle(person: Pick<PersonDto, "email" | "team">): string {
  return person.team ? `${person.email} · ${person.team.name}` : person.email;
}

/** Add a member: why a current member can't be picked (03_projects BR-6a). */
export function projectMemberReason(person: Pick<PersonDto, "projectRole">): string | null {
  return person.projectRole ? `Already a member · ${ROLE_LABEL[person.projectRole]}` : null;
}

/** Admin Teams: why a person can't be added to this team (20_teams BR-10). */
export function teamMemberReason(person: Pick<PersonDto, "team">, teamId: string): string | null {
  return person.team?.id === teamId ? "Already in this team" : null;
}

/** Picked people's names for a toast: "Priya", "Priya and Rahul", "Priya and 2 others". */
export function namesSummary(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]} and ${names.length - 1} others`;
}

/**
 * Escape in a picker with text in it clears the text; the dialog or popover
 * around it must not close too. For a Radix `onEscapeKeyDown`.
 */
export function escapeClearsSearch(target: EventTarget | null): boolean {
  return (
    typeof HTMLInputElement !== "undefined" &&
    target instanceof HTMLInputElement &&
    target.getAttribute("role") === "combobox" &&
    target.value !== ""
  );
}
