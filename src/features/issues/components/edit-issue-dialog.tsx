"use client";

import { useState } from "react";
import { useIssueRefresh } from "@/features/issues/components/detail/issue-refresh";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "@/shared/lib/toast";
import {
  updateIssueSchema,
  type UpdateIssueInput,
} from "@/features/issues/validation/issue.schemas";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { typeLabel, priorityLabel } from "./issue-meta";
import { EpicSelect } from "./epic-select";
import type { IssueDetailDto } from "@/features/issues/types/issue.types";

const TYPES = ["TASK", "STORY", "BUG", "EPIC"] as const;
const PRIORITIES = ["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"] as const;

export function EditIssueDialog({
  issue,
  members,
  open,
  onOpenChange,
}: {
  issue: IssueDetailDto;
  members: { userId: string; name: string }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const refresh = useIssueRefresh();
  const [submitting, setSubmitting] = useState(false);
  const isSubtask = issue.type === "SUBTASK";

  // The form edits fields only; the optimistic-concurrency token
  // (expectedVersion, ADR-0011) is supplied from the loaded issue at submit.
  const form = useForm<Omit<UpdateIssueInput, "expectedVersion">>({
    resolver: zodResolver(updateIssueSchema.omit({ expectedVersion: true })),
    defaultValues: {
      title: issue.title,
      description: issue.description ?? "",
      type: issue.type,
      priority: issue.priority,
      assigneeId: issue.assignee?.id ?? null,
      storyPoints: issue.storyPoints ?? null,
      epicId: issue.epicId ?? null,
    },
  });

  async function onSubmit(input: Omit<UpdateIssueInput, "expectedVersion">) {
    setSubmitting(true);
    try {
      await apiRequest<IssueDetailDto>(`/api/issues/${issue.id}`, {
        method: "PATCH",
        body: {
          ...input,
          description: input.description?.trim() ? input.description : null,
          assigneeId: input.assigneeId || null,
          expectedVersion: issue.version,
        },
      });
      toast.success("Issue updated");
      onOpenChange(false);
      void refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the issue.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogTitle>Edit issue</DialogTitle>
        <DialogDescription>Update the details of {issue.key}.</DialogDescription>

        <form onSubmit={form.handleSubmit(onSubmit)} className="mt-5 space-y-4">
          <div>
            <Label htmlFor="edit-title">Title</Label>
            <Input
              id="edit-title"
              autoFocus
              aria-invalid={Boolean(form.formState.errors.title)}
              {...form.register("title")}
            />
            {form.formState.errors.title && (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {form.formState.errors.title.message}
              </p>
            )}
          </div>

          <div className={cn("grid gap-3", isSubtask ? "grid-cols-2" : "grid-cols-3")}>
            {/* A subtask's type is not a free choice — it is decided by having
                a parent (BR-1). Offering the picker here would let a save
                silently promote the subtask out of its parent; the "Convert to
                issue" action does that deliberately, with a warning. */}
            {!isSubtask && (
              <div>
                <Label htmlFor="edit-type">Type</Label>
                <Select
                  value={form.watch("type")}
                  onValueChange={(v) => {
                    form.setValue("type", v as UpdateIssueInput["type"]);
                    if (v === "EPIC") form.setValue("epicId", null);
                  }}
                >
                  <SelectTrigger id="edit-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {typeLabel(t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label htmlFor="edit-priority">Priority</Label>
              <Select
                value={form.watch("priority")}
                onValueChange={(v) =>
                  form.setValue("priority", v as UpdateIssueInput["priority"])
                }
              >
                <SelectTrigger id="edit-priority" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {priorityLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-assignee">Assignee</Label>
              <Select
                value={form.watch("assigneeId") ?? "unassigned"}
                onValueChange={(v) =>
                  form.setValue("assigneeId", v === "unassigned" ? null : v)
                }
              >
                <SelectTrigger id="edit-assignee" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.userId} value={m.userId}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* BR-3: a subtask reaches its epic through its parent, so there is
              no epic of its own to set here. */}
          {form.watch("type") !== "EPIC" && !isSubtask && (
            <div>
              <Label>
                Parent epic <span className="font-normal">(optional)</span>
              </Label>
              <EpicSelect
                projectId={issue.projectId}
                value={form.watch("epicId") ?? null}
                onChange={(id) => form.setValue("epicId", id)}
                excludeId={issue.id}
              />
            </div>
          )}

          {/* BR-6: a subtask carries no points. Absent rather than disabled —
              a greyed-out field invites someone to work out how to enable it,
              when the answer is "estimate the parent". */}
          <div className={cn(isSubtask && "hidden")}>
            <Label htmlFor="edit-points">
              Story points <span className="font-normal">(optional)</span>
            </Label>
            <Input
              id="edit-points"
              type="number"
              min={0}
              max={100}
              inputMode="numeric"
              placeholder="—"
              className="max-w-28"
              aria-invalid={Boolean(form.formState.errors.storyPoints)}
              {...form.register("storyPoints", {
                // Empty field → null (clears the estimate); otherwise a number.
                setValueAs: (v) => (v === "" || v === null ? null : Number(v)),
              })}
            />
            {form.formState.errors.storyPoints && (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {form.formState.errors.storyPoints.message}
              </p>
            )}
          </div>

          <div>
            <Label htmlFor="edit-description">
              Description <span className="font-normal">(optional)</span>
            </Label>
            <Textarea id="edit-description" {...form.register("description")} />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Save changes
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
