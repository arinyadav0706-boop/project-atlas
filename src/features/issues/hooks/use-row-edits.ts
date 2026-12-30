"use client";

import { useCallback, useState, type RefObject } from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { zonedToday } from "@/shared/lib/org-day";
import { useOrgTimeZone } from "@/shared/hooks/use-org-today";
import {
  applyRowEdit,
  mergeSaved,
  rowEditIsNoop,
  rowEditProblem,
  rowEditRequest,
  type RowEdit,
  type RowMember,
} from "@/features/issues/lib/row-edit";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";

// Inline edit's write loop (04_issues BR-21), shared by every list that edits
// in place: the project Issues page, the Backlog and the cross-project table.
// The row changes at once, the write follows, and a refusal puts the row back
// and says why. One write per row at a time, so a second edit never races the
// first's version. Nothing re-sorts or re-groups: the row stays where it is
// until the list is next loaded, so it doesn't jump from under the pointer.

export function useRowEdits({
  replaceItem,
  membersOf,
  generation,
}: {
  /** Swaps one row wherever the list holds it. */
  replaceItem: (id: string, next: (item: IssueListItemDto) => IssueListItemDto) => void;
  /** The people the row's assignee may be: its own project's members. */
  membersOf: (item: IssueListItemDto) => readonly RowMember[];
  /** Bumped when the list is read again; a write that lands after that leaves the new rows alone. */
  generation: RefObject<number>;
}): {
  pending: ReadonlySet<string>;
  onEdit: (item: IssueListItemDto, edit: RowEdit) => Promise<void>;
} {
  // Overdue on the organization's clock (ADR-0095), as the server computes it.
  const timeZone = useOrgTimeZone();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const onEdit = useCallback(
    async (item: IssueListItemDto, edit: RowEdit) => {
      if (pending.has(item.id) || rowEditIsNoop(item, edit)) return;
      const problem = rowEditProblem(item, edit);
      if (problem) {
        toast.error(problem);
        return;
      }
      // BR-8: warn, never refuse, exactly as the issue page does.
      if (edit.field === "status" && edit.to.category === "DONE" && (item.blockedBy ?? 0) > 0) {
        const ok = window.confirm(`${item.key} is still blocked by ${item.blockedBy} open ${item.blockedBy === 1 ? "issue" : "issues"}.\n\nMark it done anyway?`);
        if (!ok) return;
      }
      const mine = generation.current;
      replaceItem(item.id, () => applyRowEdit(item, edit, membersOf(item), zonedToday(timeZone)));
      setPending((prev) => new Set(prev).add(item.id));
      const request = rowEditRequest(item, edit);
      try {
        const saved = await apiRequest<Partial<IssueListItemDto> & { version: number }>(request.path, {
          method: request.method,
          body: request.body,
        });
        if (generation.current === mine) replaceItem(item.id, (current) => mergeSaved(current, saved, zonedToday(timeZone)));
      } catch (error) {
        if (generation.current === mine) replaceItem(item.id, () => item);
        toast.error(error instanceof Error ? error.message : "Couldn't save that change.");
      } finally {
        setPending((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    },
    [generation, membersOf, pending, replaceItem, timeZone],
  );

  return { pending, onEdit };
}
