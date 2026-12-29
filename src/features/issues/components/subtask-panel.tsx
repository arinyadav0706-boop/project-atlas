"use client";

import { useState } from "react";
import Link from "next/link";
import { IssueLink } from "@/features/issues/components/detail/issue-link";
import { useIssueRefresh } from "@/features/issues/components/detail/issue-refresh";
import { useIssueSurface } from "@/features/issues/components/detail/issue-surface";
import { Check, SlidersHorizontal } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { UserAvatar } from "@/shared/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { StatusSwatch } from "@/features/workflow/components/status-swatch";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import { statusPillClass } from "@/features/issues/components/issue-list-parts";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  DRAWER_SECTION_LABEL,
  SECTION_ACTION,
  SectionLabel,
} from "@/features/issues/components/detail/detail-ui";
import { MAX_SUBTASKS_PER_PARENT } from "@/features/issues/types/issue.types";
import { CreateSubtaskDialog } from "@/features/issues/components/create-subtask-dialog";
import type {
  SubtaskDto,
  SubtaskProgressDto,
} from "@/features/issues/types/issue.types";

// The Subtasks table on a parent's page and drawer (26_subtasks.md §5, Stitch 11).

/** 04_issues BR-15: at most five rows, then "View all". */
const SHOWN = 5;

// The status chip: Stitch 11's inline pill, Stitch 10's 10px chip filling its column.
const STATUS_CHIP_PAGE = "inline-flex rounded-[6px] px-2 py-0.5 text-[11px]";
const STATUS_CHIP_DRAWER = "block w-full rounded px-1.5 py-px text-center text-[10px]";
//
// Breaking work down happens while you are reading the parent, so adding one is
// a single inline field, not a modal — a dialog for one text input is exactly
// the friction that stops people doing it at all. Each row's status is editable
// in place for the same reason.

export function SubtaskPanel({
  projectId,
  parentId,
  parentKey,
  members,
  statuses,
  subtasks,
  progress,
  canEdit,
}: {
  projectId: string;
  parentId: string;
  parentKey: string;
  members: { userId: string; name: string }[];
  /**
   * The project's statuses. A subtask lives in the same project as its parent,
   * so the parent's list is exactly the right one — no per-row fetch.
   */
  statuses: WorkflowStatusDto[];
  subtasks: SubtaskDto[];
  progress: SubtaskProgressDto;
  canEdit: boolean;
}) {
  const refresh = useIssueRefresh();
  const [title, setTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const [fullFormOpen, setFullFormOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);

  const atCap = subtasks.length >= MAX_SUBTASKS_PER_PARENT;

  async function add() {
    const trimmed = title.trim();
    if (!trimmed || adding) return;
    setAdding(true);
    try {
      await apiRequest(`/api/issues/${parentId}/subtasks`, {
        method: "POST",
        body: { title: trimmed },
      });
      setTitle("");
      void refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't add the subtask.");
    } finally {
      setAdding(false);
    }
  }

  async function setStatus(subtask: SubtaskDto, to: WorkflowStatusDto) {
    if (to.id === subtask.workflowStatus.id) return;
    setBusyId(subtask.id);
    try {
      await apiRequest(`/api/issues/${subtask.id}/transition`, {
        method: "POST",
        body: { statusId: to.id, expectedVersion: subtask.version },
      });
      void refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't change the status.");
    } finally {
      setBusyId(null);
    }
  }

  const pct = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);
  // BR-15: a bounded part, then "View all N subtasks" on the Issues page.
  const shown = subtasks.slice(0, SHOWN);
  // The drawer's column is 380px (Stitch 10): narrower columns, and the
  // assignee as an avatar alone. The page's five fixed columns need 366px,
  // more than a phone has, so below sm it drops Assignee and keeps the title.
  const drawer = useIssueSurface() === "drawer";
  const grid = drawer
    ? "grid grid-cols-[40px_56px_minmax(0,1fr)_68px_24px] items-center gap-x-3"
    : "grid grid-cols-[32px_68px_minmax(0,1fr)_84px] items-center gap-x-2 sm:grid-cols-[44px_72px_minmax(0,1fr)_110px_140px] sm:gap-x-0";

  // Stitch's #40C057 is 2.6:1 on white; text takes the ink shade.
  const percent = progress.total > 0 && (
    <span className="text-[11px] font-semibold tabular-nums text-success-ink">{pct}%</span>
  );

  return (
    <section aria-labelledby="subtasks-heading" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {drawer ? (
            // Stitch 10: the count beside the label in a darker grey, the
            // percentage at the far right.
            <>
              <SectionLabel className={DRAWER_SECTION_LABEL}>
                <span id="subtasks-heading">Subtasks</span>
              </SectionLabel>
              {progress.total > 0 && (
                <span className="text-[12px] font-semibold tabular-nums text-foreground-soft">
                  {progress.done}/{progress.total}
                </span>
              )}
            </>
          ) : (
            <>
              <SectionLabel>
                <span id="subtasks-heading">Subtasks</span>
                {progress.total > 0 && (
                  <span className="tabular-nums">
                    {" "}
                    {progress.done}/{progress.total}
                  </span>
                )}
              </SectionLabel>
              {percent}
            </>
          )}
          {/* Minutes roll up, points never do (BR-6/BR-11): a 5-point story
              split into a 3 and a 2 would make velocity read 10. */}
          {/* With no subtasks the "total" is just this issue's own estimate,
              already on the Time card, so it would only repeat it (I-2). */}
          {/* BR-11: the question is what's LEFT, so remaining leads and an
              overrun says so rather than reading as zero (19_time_tracking BR-6). */}
          {progress.total > 0 && (progress.estimateMinutes !== null || (progress.loggedMinutes ?? 0) > 0) && (
            <span
              className="text-[11px] tabular-nums text-muted-foreground"
              title="This issue plus its subtasks: estimates, and time logged on all of them"
            >
              {progress.remainingMinutes !== null && (
                <>
                  ·{" "}
                  {progress.remainingMinutes < 0 ? (
                    <span className="font-semibold text-danger-ink">
                      Over by {formatHours(-progress.remainingMinutes)}
                    </span>
                  ) : (
                    <span className="font-semibold text-foreground-soft">
                      {formatHours(progress.remainingMinutes)} remaining
                    </span>
                  )}{" "}
                </>
              )}
              {progress.estimateMinutes !== null && <>· {formatHours(progress.estimateMinutes)} estimated </>}
              {progress.loggedMinutes !== null && <>· {formatHours(progress.loggedMinutes)} logged</>}
              , this issue and subtasks
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {subtasks.length > SHOWN && (
            <Link
              href={`/projects/${projectId}/issues?parentId=${parentId}&group=none`}
              className={SECTION_ACTION}
            >
              View all {subtasks.length} subtasks
            </Link>
          )}
          {drawer && percent}
        </div>
      </div>

      {progress.total > 0 && (
        <ProgressBar done={progress.done} total={progress.total} drawer={drawer} />
      )}

      <div
        className={cn(
          "overflow-hidden border border-border bg-surface",
          drawer ? "rounded-[10px]" : "rounded-xl",
        )}
      >
        {subtasks.length > 0 && (
          <>
            <div
              className={cn(
                grid,
                "border-b border-border bg-surface-sunken font-semibold uppercase text-muted-foreground",
                drawer
                  ? "px-3 py-1.5 text-[10px] tracking-[0.03em]"
                  : "px-3.5 py-2 text-[11px] tracking-[0.06em]",
              )}
            >
              <span>Type</span>
              <span>Key</span>
              <span>Title</span>
              <span>Status</span>
              <span className={cn("text-right", !drawer && "max-sm:hidden")}>
                {drawer ? "Who" : "Assignee"}
              </span>
            </div>
            <ul>
              {shown.map((subtask) => (
                <li
                  key={subtask.id}
                  className={cn(
                    grid,
                    "border-b",
                    drawer
                      ? "border-border px-3 py-2 text-[12px]"
                      : "border-muted px-3.5 py-2.5 text-[13px]",
                  )}
                >
                  {/* Stitch's #15AABF is 2.8:1 on white; the icon takes the nearest shade at 3:1 (UI-48). */}
                  <span className="flex items-center text-type-subtask">
                    <MaterialSymbol
                      name={drawer ? ms.subdirectory_arrow_right : ms.subdirectory_arrow_right_opsz24}
                      size={drawer ? 14 : 16}
                    />
                    <span className="sr-only">Subtask</span>
                  </span>
                  <span
                    className={cn(
                      "font-mono text-muted-foreground",
                      drawer ? "text-[11px]" : "text-[12px] font-medium",
                    )}
                  >
                    {subtask.key}
                  </span>
                  <IssueLink
                    projectId={projectId}
                    issueId={subtask.id}
                    issueKey={subtask.key}
                    className={cn(
                      "truncate pr-3 hover:text-accent focus-visible:underline focus-visible:outline-none",
                      drawer ? "text-foreground-soft" : "font-medium text-foreground",
                    )}
                  >
                    {subtask.title}
                  </IssueLink>
                  <div>
                    {canEdit ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            disabled={busyId === subtask.id}
                            aria-label={`Status of ${subtask.key}`}
                            className={cn(
                              "max-w-full items-center gap-1 truncate font-semibold transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50",
                              drawer ? STATUS_CHIP_DRAWER : STATUS_CHIP_PAGE,
                              statusPillClass(subtask.workflowStatus.color),
                            )}
                          >
                            <span className="truncate">{subtask.workflowStatus.name}</span>
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="w-[180px]">
                          {statuses.map((s) => (
                            <DropdownMenuItem
                              key={s.id}
                              onSelect={() => setStatus(subtask, s)}
                              className="flex items-center gap-2"
                            >
                              <StatusSwatch color={s.color} />
                              {s.name}
                              {s.id === subtask.workflowStatus.id && (
                                <Check className="ml-auto h-3.5 w-3.5 text-accent" />
                              )}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : (
                      <span
                        className={cn(
                          "max-w-full truncate font-semibold",
                          drawer ? STATUS_CHIP_DRAWER : STATUS_CHIP_PAGE,
                          statusPillClass(subtask.workflowStatus.color),
                        )}
                      >
                        {subtask.workflowStatus.name}
                      </span>
                    )}
                  </div>
                  <div
                    className={cn(
                      "flex min-w-0 items-center justify-end gap-1.5",
                      !drawer && "max-sm:hidden",
                    )}
                  >
                    {subtask.assignee ? (
                      <>
                        <UserAvatar
                          name={subtask.assignee.name}
                          src={subtask.assignee.avatarUrl}
                          className={drawer ? "size-5 text-[9px]" : "size-[22px] text-[10px]"}
                        />
                        <span
                          className={cn(
                            "truncate text-[12px] text-foreground-soft",
                            drawer && "sr-only",
                          )}
                        >
                          {subtask.assignee.name}
                        </span>
                      </>
                    ) : (
                      <span
                        className={cn("text-[12px] text-muted-foreground", drawer && "sr-only")}
                      >
                        Unassigned
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className={drawer && canEdit && !atCap && !composing ? undefined : "px-3.5 py-2.5"}>
          {canEdit ? (
            atCap ? (
              <p className="text-[13px] text-muted-foreground">
                This issue has the maximum of {MAX_SUBTASKS_PER_PARENT} subtasks. Anything
                more belongs in its own issue.
              </p>
            ) : composing ? (
              <div className="flex items-center gap-2">
                <Input
                  autoFocus
                  value={title}
                  placeholder="Add a subtask…"
                  maxLength={200}
                  aria-label="New subtask title"
                  className="h-8"
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void add();
                    if (e.key === "Escape") {
                      setTitle("");
                      setComposing(false);
                    }
                  }}
                />
                <Button size="sm" onClick={add} loading={adding} disabled={title.trim().length === 0}>
                  Add
                </Button>
                {/* The full form, for when a title is not the whole thought.
                    Whatever is typed carries into it, so switching costs nothing. */}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setFullFormOpen(true)}
                  title="Add a subtask with a description, assignee and estimate"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  More options
                </Button>
              </div>
            ) : drawer ? (
              // Stitch 10: a full-width row with a Material add.
              <button
                type="button"
                onClick={() => setComposing(true)}
                className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-[12px] font-semibold text-accent hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
              >
                <MaterialSymbol name={ms.add} size={16} />
                Create subtask
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setComposing(true)}
                className="rounded text-[13px] font-semibold text-accent hover:text-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                + Create subtask
              </button>
            )
          ) : (
            subtasks.length === 0 && (
              <p className="text-[13px] text-muted-foreground">No subtasks.</p>
            )
          )}
        </div>
      </div>

      <CreateSubtaskDialog
        parentId={parentId}
        parentKey={parentKey}
        members={members}
        open={fullFormOpen}
        onOpenChange={setFullFormOpen}
        initialTitle={title}
        onCreated={() => {
          setTitle("");
          setComposing(false);
        }}
      />
    </section>
  );
}

function ProgressBar({
  done,
  total,
  drawer,
}: {
  done: number;
  total: number;
  drawer: boolean;
}) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div
      className={cn(
        "h-[5px] w-full overflow-hidden rounded-full",
        drawer ? "bg-[#EDEFF3] dark:bg-border" : "bg-border",
      )}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${done} of ${total} subtasks done`}
    >
      <div
        className="h-full rounded-full bg-success transition-[width] duration-300"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Minutes as hours, because nobody plans in 480-minute units. */
function formatHours(minutes: number): string {
  const hours = minutes / 60;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}h`;
}
