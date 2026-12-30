// The Teams list as a tree (Stitch 24e, ADR-0080), drawn from parentTeamId.
// Pure, so TeamService draws the page's rows with it (20_teams BR-12) and the
// rules it backs are tested without a database.

export interface TreeTeam {
  id: string;
  name: string;
  parentTeamId: string | null;
}

export interface TreeRow<T extends TreeTeam> {
  team: T;
  depth: number;
  hasChildren: boolean;
}

function childrenByParent<T extends TreeTeam>(teams: T[]): Map<string | null, T[]> {
  const ids = new Set(teams.map((t) => t.id));
  const byParent = new Map<string | null, T[]>();
  for (const t of teams) {
    // A parent that isn't in the list (it shouldn't happen) makes a root, so
    // nothing disappears from the page.
    const key = t.parentTeamId && ids.has(t.parentTeamId) ? t.parentTeamId : null;
    const list = byParent.get(key) ?? [];
    list.push(t);
    byParent.set(key, list);
  }
  for (const list of byParent.values()) list.sort((a, b) => a.name.localeCompare(b.name));
  return byParent;
}

/** Depth-first, siblings by name; a collapsed team hides everything under it. */
export function treeRows<T extends TreeTeam>(teams: T[], collapsed: ReadonlySet<string>): TreeRow<T>[] {
  const byParent = childrenByParent(teams);
  const rows: TreeRow<T>[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const team of byParent.get(parent) ?? []) {
      if (seen.has(team.id)) continue; // a cycle in bad data must not loop
      seen.add(team.id);
      const hasChildren = (byParent.get(team.id)?.length ?? 0) > 0;
      rows.push({ team, depth, hasChildren });
      if (hasChildren && !collapsed.has(team.id)) walk(team.id, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

/** The team and everything under it: what its parent picker must hide (BR-4). */
export function selfAndDescendants(teamId: string, teams: TreeTeam[]): Set<string> {
  const out = new Set<string>([teamId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of teams) {
      if (t.parentTeamId && out.has(t.parentTeamId) && !out.has(t.id)) {
        out.add(t.id);
        grew = true;
      }
    }
  }
  return out;
}

function listOf(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Stitch 24g's sentence: what deleting a team does (20_teams BR-6). The
 * sub-teams come with the team (BR-12): the first few by name and how many.
 */
export function deleteConsequence(team: {
  parentTeamName: string | null;
  memberCount: number;
  childTeamNames: string[];
  childTeamCount: number;
}): string {
  const parts: string[] = [];
  const count = Math.max(team.childTeamCount, team.childTeamNames.length);
  if (count > 0) {
    const rest = count - team.childTeamNames.length;
    const names = rest > 0 ? [...team.childTeamNames, `${rest} more ${rest === 1 ? "team" : "teams"}`] : team.childTeamNames;
    const verb = count === 1 ? "moves" : "move";
    parts.push(`${listOf(names)} ${verb} ${team.parentTeamName ? `under ${team.parentTeamName}` : "to the top level"}.`);
  }
  const n = team.memberCount;
  parts.push(
    n === 0
      ? "It has no members."
      : n === 1
        ? "Its 1 member leaves the team but stays in the organization."
        : `Its ${n} members leave the team but stay in the organization.`,
  );
  return parts.join(" ");
}

/** "PL" for Platform, "PD" for Product & Design: the team's tile (no stored icon). */
export function teamInitials(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}
