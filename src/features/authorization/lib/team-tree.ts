// The nested-team walk (ADR-0032, ADR-0096 §1). Pure, so the one definition of
// "a manager manages every team below theirs" is testable without a database.

export interface TeamNode {
  id: string;
  parentTeamId: string | null;
  managerId: string | null;
}

/** Team ids reachable downward from `roots` by parentTeamId, roots included. */
export function descendantTeamIds(roots: string[], rows: TeamNode[]): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const r of rows) {
    if (!r.parentTeamId) continue;
    const list = childrenOf.get(r.parentTeamId) ?? [];
    list.push(r.id);
    childrenOf.set(r.parentTeamId, list);
  }
  const out = new Set<string>();
  const queue = [...roots];
  while (queue.length) {
    const id = queue.shift()!;
    // A cycle can't be saved (TeamService refuses it), but a walk that trusted
    // that would spin forever on one bad row.
    if (out.has(id)) continue;
    out.add(id);
    for (const child of childrenOf.get(id) ?? []) queue.push(child);
  }
  return out;
}

/** The teams `userId` manages directly, and every team below them. */
export function managedTeamIds(userId: string, rows: TeamNode[]): Set<string> {
  const roots = rows.filter((r) => r.managerId === userId).map((r) => r.id);
  return roots.length ? descendantTeamIds(roots, rows) : new Set();
}
