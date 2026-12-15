"use client";

import type * as React from "react";

import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "@/shared/lib/toast";
import { Plus } from "lucide-react";
import {
  createIssueSchema,
  type CreateIssueInput,
} from "@/features/issues/validation/issue.schemas";
import { apiRequest } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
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
import { DurationFields, toMinutes } from "@/features/time-tracking/components/duration-fields";
import type { IssueDetailDto } from "@/features/issues/types/issue.types";

const TYPES = ["TASK", "STORY", "BUG", "EPIC"] as const;
const PRIORITIES = ["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"] as const;

export function CreateIssueDialog({
  projectId,
  members,
  withHotkey = false,
  canSetEstimate = false,
  onCreated,
  trigger,
  open: openProp,
  onOpenChange,
}: {
  projectId: string;
  members: { userId: string; name: string }[];
  withHotkey?: boolean;
  // Estimate is a LEAD-only planning decision (ADR-0030 BR-5); the field only
  // renders for leads. The server enforces it regardless.
  canSetEstimate?: boolean;
  // Hands the created issue back so the list can insert it in place — no
  // full-page refresh, no second server round-trip (see issues-view).
  onCreated?: (issue: IssueDetailDto) => void;
  /** Replaces the default "New issue" button. Null renders no trigger — for a
   *  dialog opened only through `open`. */
  trigger?: React.ReactNode;
  /** Controlled open state, for callers that open it from several places. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOwnOpen(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange],
  );
  const [submitting, setSubmitting] = useState(false);
  const [estHours, setEstHours] = useState("");
  const [estMinutes, setEstMinutes] = useState("");

  const form = useForm<CreateIssueInput>({
    resolver: zodResolver(createIssueSchema),
    defaultValues: { type: "TASK", title: "", description: "", priority: "MEDIUM", storyPoints: null, epicId: null },
  });

  useEffect(() => {
    if (!withHotkey) return;
    function onKeyDown(event: KeyboardEvent) {
      const el = event.target as HTMLElement | null;
      const typing =
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el?.isContentEditable;
      if (event.key.toLowerCase() === "c" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [withHotkey, setOpen]);

  async function onSubmit(input: CreateIssueInput) {
    setSubmitting(true);
    try {
      const estimate = canSetEstimate ? toMinutes(estHours, estMinutes) || null : undefined;
      const issue = await apiRequest<IssueDetailDto>(
        `/api/projects/${projectId}/issues`,
        {
          method: "POST",
          body: {
            ...input,
            assigneeId: input.assigneeId || null,
            description: input.description || undefined,
            estimateMinutes: estimate,
          },
        },
      );
      toast.success(`${issue.key} created`);
      setOpen(false);
      form.reset();
      setEstHours("");
      setEstMinutes("");
      onCreated?.(issue);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the issue.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger === null ? null : (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button size="sm">
              <Plus className="h-4 w-4" />
              New issue
              {withHotkey && (
                <kbd className="ml-1 hidden rounded border border-white/25 px-1 text-micro font-normal opacity-75 sm:inline-block">
                  C
                </kbd>
              )}
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent className="max-w-lg">
        <DialogTitle>New issue</DialogTitle>
        <DialogDescription>Add a unit of work to this project.</DialogDescription>

        <form onSubmit={form.handleSubmit(onSubmit)} className="mt-5 space-y-4">
          <div>
            <Label htmlFor="issue-title">Title</Label>
            <Input
              id="issue-title"
              autoFocus
              placeholder="Short, action-oriented summary"
              aria-invalid={Boolean(form.formState.errors.title)}
              {...form.register("title")}
            />
            {form.formState.errors.title && (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {form.formState.errors.title.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label htmlFor="issue-type">Type</Label>
              <Select
                value={form.watch("type")}
                onValueChange={(v) => {
                  form.setValue("type", v as CreateIssueInput["type"]);
                  // An Epic can't have a parent (ADR-0026) — clear any selection.
                  if (v === "EPIC") form.setValue("epicId", null);
                }}
              >
                <SelectTrigger id="issue-type" className="w-full">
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
            <div>
              <Label htmlFor="issue-priority">Priority</Label>
              <Select
                value={form.watch("priority")}
                onValueChange={(v) =>
                  form.setValue("priority", v as CreateIssueInput["priority"])
                }
              >
                <SelectTrigger id="issue-priority" className="w-full">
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
              <Label htmlFor="issue-assignee">Assignee</Label>
              <Select
                value={form.watch("assigneeId") ?? "unassigned"}
                onValueChange={(v) =>
                  form.setValue("assigneeId", v === "unassigned" ? null : v)
                }
              >
                <SelectTrigger id="issue-assignee" className="w-full">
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

          {form.watch("type") !== "EPIC" && (
            <div>
              <Label>
                Parent epic <span className="font-normal">(optional)</span>
              </Label>
              <EpicSelect
                projectId={projectId}
                value={form.watch("epicId") ?? null}
                onChange={(id) => form.setValue("epicId", id)}
              />
            </div>
          )}

          <div>
            <Label htmlFor="issue-points">
              Story points <span className="font-normal">(optional)</span>
            </Label>
            <Input
              id="issue-points"
              type="number"
              min={0}
              max={100}
              inputMode="numeric"
              placeholder="—"
              className="max-w-28"
              aria-invalid={Boolean(form.formState.errors.storyPoints)}
              {...form.register("storyPoints", {
                setValueAs: (v) => (v === "" || v === null ? null : Number(v)),
              })}
            />
            {form.formState.errors.storyPoints && (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {form.formState.errors.storyPoints.message}
              </p>
            )}
          </div>

          {canSetEstimate && (
            <div>
              <Label>
                Estimate <span className="font-normal">(optional, lead)</span>
              </Label>
              <DurationFields
                idPrefix="create-estimate"
                hours={estHours}
                minutes={estMinutes}
                onHours={setEstHours}
                onMinutes={setEstMinutes}
              />
            </div>
          )}

          <div>
            <Label htmlFor="issue-description">
              Description <span className="font-normal">(optional)</span>
            </Label>
            <Textarea
              id="issue-description"
              placeholder="Add more detail…"
              {...form.register("description")}
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create issue
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
