// Email identity rules (01_authentication.md BR-1a, GL-14). Pure, so the
// matching rule is tested without a database.

/** The form every newly stored address takes. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface EmailMatch {
  id: string;
  isActive: boolean;
}

export type EmailResolution<T extends EmailMatch> =
  | { kind: "none" }
  | { kind: "one"; user: T }
  | { kind: "ambiguous"; ids: string[] };

/**
 * Picks the account a case-insensitive lookup found. Two active accounts that
 * differ only by case are never guessed between: the caller refuses sign-in.
 * One active plus deactivated twins → the active one; only deactivated twins
 * → ambiguous too, since either could be the person's.
 */
export function resolveEmailMatches<T extends EmailMatch>(matches: T[]): EmailResolution<T> {
  const [first, ...rest] = matches;
  if (!first) return { kind: "none" };
  if (rest.length === 0) return { kind: "one", user: first };
  const [onlyActive, ...moreActive] = matches.filter((m) => m.isActive);
  if (onlyActive && moreActive.length === 0) return { kind: "one", user: onlyActive };
  return { kind: "ambiguous", ids: matches.map((m) => m.id) };
}
