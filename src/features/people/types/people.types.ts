// The organization directory (ADR-0101). Deliberately narrow: nothing about the
// account (role, status, sign-in) leaves the server through it.

export const PEOPLE_PAGE_SIZE = 20;
export const PEOPLE_PAGE_MAX = 50;
export const PEOPLE_QUERY_MAX = 100;

export type PersonProjectRole = "LEAD" | "MEMBER" | "VIEWER";

export interface PersonDto {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  team: { id: string; name: string } | null;
  /** Their live role in the `projectId` asked about; null otherwise. */
  projectRole: PersonProjectRole | null;
}

export interface PeoplePage {
  items: PersonDto[];
  nextCursor: string | null;
}
