"use client";

import { useState } from "react";
import { useIssueRefresh } from "@/features/issues/components/detail/issue-refresh";
import { CornerDownRight, MoreHorizontal, Pencil, Repeat, Trash2 } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { useIssueSurface } from "./issue-surface";
import { EditIssueDialog } from "@/features/issues/components/edit-issue-dialog";
import { ConvertIssueDialog } from "@/features/issues/components/convert-issue-dialog";
import {
  blankRecurrence,
  RecurrenceBuilder,
} from "@/features/recurrence/components/recurrence-builder";
import type { IssueDetailDto } from "@/features/issues/types/issue.types";

// The ⋯ menu of the issue page and the drawer (Stitch 10, 11). The actions that
// used to be buttons down the old rail: Edit issue (where story points are set,
// 04_issues BR-15), Convert, Repeat this…, Delete.

/** The 32px bordered square of Stitch 11's top bar. */
export const BAR_BUTTON =
  "flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none disabled:opacity-40 data-[state=open]:bg-surface-sunken";

export function IssueActionsMenu({
  projectId,
  issue,
  members,
  onDeleted,
}: {
  projectId: string;
  issue: IssueDetailDto;
  members: { userId: string; name: string }[];
  /** Where to go once the issue is gone; the page goes to the list. */
  onDeleted: () => void;
}) {
  const refresh = useIssueRefresh();
  const surface = useIssueSurface();
  const [editing, setEditing] = useState(false);
  const [converting, setConverting] = useState(false);
  // "Repeat this…" (32_recurring BR-2) saves a TEMPLATE, not a property of this
  // issue, so editing this week's standup never changes next week's.
  const [repeating, setRepeating] = useState(false);
  const [savingRepeat, setSavingRepeat] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Convert is offered on anything that can move between the two levels: a
  // subtask promoting out, or a Story/Task/Bug moving under a parent. Never on
  // an Epic, which is neither (26_subtasks BR-10).
  const canConvert = issue.canEdit && (issue.type === "SUBTASK" || issue.canHaveSubtasks);
  const canRepeat = issue.canEdit && issue.type !== "SUBTASK";
  if (!issue.canEdit && !issue.canDelete) return null;

  async function onDelete() {
    setDeleting(true);
    try {
      await apiRequest(`/api/issues/${issue.id}`, { method: "DELETE" });
      toast.success(`${issue.key} deleted`);
      setConfirmingDelete(false);
      onDeleted();
      void refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the issue.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="More actions" className={BAR_BUTTON}>
            {/* Stitch 10's drawer draws Material more_horiz 18; Stitch 11's page a lucide 16. */}
            {surface === "drawer" ? (
              <MaterialSymbol name="more_horiz" size={18} className="text-muted-foreground" />
            ) : (
              <MoreHorizontal className="size-4 text-muted-foreground" />
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {issue.canEdit && (
            <DropdownMenuItem onSelect={() => setEditing(true)} className="gap-2">
              <Pencil className="size-4" />
              Edit issue
            </DropdownMenuItem>
          )}
          {canConvert && (
            <DropdownMenuItem onSelect={() => setConverting(true)} className="gap-2">
              <CornerDownRight className="size-4" />
              {issue.type === "SUBTASK" ? "Convert to issue" : "Convert to subtask"}
            </DropdownMenuItem>
          )}
          {canRepeat && (
            <DropdownMenuItem onSelect={() => setRepeating(true)} className="gap-2">
              <Repeat className="size-4" />
              Repeat this…
            </DropdownMenuItem>
          )}
          {issue.canDelete && (
            <>
              {issue.canEdit && <DropdownMenuSeparator />}
              <DropdownMenuItem
                onSelect={() => setConfirmingDelete(true)}
                className={cn("gap-2 text-danger-ink focus:text-danger-ink")}
              >
                <Trash2 className="size-4" />
                Delete
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {repeating && (
        <RecurrenceBuilder
          open
          isNew
          // Prefilled from this issue, then owned by the template it creates.
          editing={blankRecurrence({
            name: issue.title,
            title: issue.title,
            description: issue.description,
            type: issue.type === "SUBTASK" ? "TASK" : issue.type,
            priority: issue.priority,
            assigneeId: issue.assignee?.id ?? null,
          })}
          members={members}
          saving={savingRepeat}
          onClose={() => setRepeating(false)}
          onSave={async (value) => {
            setSavingRepeat(true);
            try {
              await apiRequest(`/api/projects/${projectId}/recurrences`, {
                method: "POST",
                body: value,
              });
              toast.success("This will now repeat. Manage it in project settings.");
              setRepeating(false);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "That didn't work.");
            } finally {
              setSavingRepeat(false);
            }
          }}
        />
      )}

      {issue.canEdit && (
        <EditIssueDialog
          issue={issue}
          members={members}
          open={editing}
          onOpenChange={setEditing}
        />
      )}

      {canConvert && (
        <ConvertIssueDialog
          issue={issue}
          open={converting}
          onOpenChange={setConverting}
        />
      )}

      <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Delete {issue.key}?</DialogTitle>
          <DialogDescription>
            This removes the issue from the project. This can&apos;t be undone from here.
            {/* 26_subtasks BR-8: subtasks go with the parent. Said before the
                click: this is the one delete that takes other rows with it. */}
            {issue.subtasks.length > 0 && (
              <>
                {" "}
                <span className="font-medium text-foreground">
                  Its {issue.subtasks.length}{" "}
                  {issue.subtasks.length === 1 ? "subtask" : "subtasks"} will be deleted
                  too.
                </span>
              </>
            )}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => setConfirmingDelete(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button variant="destructive" loading={deleting} onClick={onDelete}>
              Delete issue
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
