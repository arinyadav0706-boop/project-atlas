// One issue's checklist (docs/02_Modules/41_checklists.md, ADR-0094).

/** BR-3: past this it is a plan, and belongs in subtasks or issues. */
export const MAX_CHECKLIST_ITEMS = 100;
/** BR-4. The column is VARCHAR(500) too. */
export const MAX_CHECKLIST_TEXT = 500;

export interface ChecklistItemDto {
  id: string;
  text: string;
  done: boolean;
  position: number;
  /** Who ticked it, while it is ticked (BR-6). Null once unticked, or if that person was removed. */
  doneBy: { id: string; name: string } | null;
  doneAt: string | null;
}

export interface ChecklistProgressDto {
  done: number;
  total: number;
}

/** What every checklist read and write returns: the list as it now stands. */
export interface ChecklistDto {
  issueId: string;
  items: ChecklistItemDto[];
  progress: ChecklistProgressDto;
  /** Write access on an active project (BR-5), resolved server-side. */
  canEdit: boolean;
  /** `canEdit`, and the issue may parent a subtask (BR-9). */
  canConvert: boolean;
  max: number;
}

export interface ChecklistConvertDto {
  subtask: { id: string; key: string };
  checklist: ChecklistDto;
}
