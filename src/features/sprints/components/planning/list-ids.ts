// The planning view's droppable lists (ADR-0015): the backlog, a backlog
// epic group (ADR-0026), or one sprint. Plain module so every part agrees.

export const BACKLOG_LIST = "backlog";
export const SPRINT_PREFIX = "sprint:";
// Backlog epic-group droppable prefix (ADR-0026): when "Group by epic" is on,
// the backlog is split into one droppable per epic + a "No epic" group. Every
// bepic:* list is still the backlog for rank/sprint purposes — it only carries a
// target epicId. `bepic:none` = the No-epic group.
export const BEPIC_PREFIX = "bepic:";
export const NO_EPIC = "none";
// A list id is the backlog, a backlog epic-group, or a specific sprint.
export type ListId = typeof BACKLOG_LIST | `sprint:${string}` | `bepic:${string}`;

export function sprintListId(sprintId: string): ListId {
  return `${SPRINT_PREFIX}${sprintId}`;
}
export function backlogGroupId(epicId: string | null): ListId {
  return `${BEPIC_PREFIX}${epicId ?? NO_EPIC}`;
}
export function isBacklogGroup(listId: string): boolean {
  return listId.startsWith(BEPIC_PREFIX);
}
// Any list that lives in the backlog rank space (the flat backlog or a group).
export function isBacklogList(listId: string): boolean {
  return listId === BACKLOG_LIST || isBacklogGroup(listId);
}
// The target epic of a backlog group list (null for the No-epic group).
export function epicOfGroup(listId: ListId): string | null {
  const raw = listId.slice(BEPIC_PREFIX.length);
  return raw === NO_EPIC ? null : raw;
}
// The sprint id a list id refers to, or null for any backlog list.
export function sprintIdOf(listId: ListId): string | null {
  return isBacklogList(listId) ? null : listId.slice(SPRINT_PREFIX.length);
}
