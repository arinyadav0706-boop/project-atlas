"use client";

import type * as React from "react";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Plus } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { Switch } from "@/shared/components/ui/switch";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { ProjectKeyChip } from "@/shared/components/ui/project-key-chip";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { createIssueSchema } from "@/features/issues/validation/issue.schemas";
import { toMinutes } from "@/features/time-tracking/components/duration-fields";
import { useCreateHotkey } from "@/features/issues/hooks/use-create-hotkey";
import {
  useCreateIssueOptions,
  useOrgLabels,
  type CreateIssueOptions,
} from "@/features/issues/hooks/use-create-issue-options";
import type {
  IssueDetailDto,
  IssuePriorityDto,
} from "@/features/issues/types/issue.types";
import type { CustomFieldValueDto } from "@/features/custom-fields/types/custom-field.types";
import type { LabelDto } from "@/features/labels/types/label.types";
import type { ProjectDirectoryPageDto } from "@/features/projects/types/project-directory.types";
import {
  AlertIcon,
  BOX,
  BOX_INVALID,
  BugIcon,
  CloseIcon,
  DateField,
  DisclosureIcon,
  EpicIcon,
  LockIcon,
  PersonIcon,
  PriorityIcon,
  StoryIcon,
  TaskIcon,
  DescriptionField,
  Field,
  LabelInput,
  MultiPicker,
  Picker,
  VALUE,
  type PickerOption,
} from "./create-issue-controls";

// Stitch 12, 12b and 12c (04_issues BR-12). The page that opens it only knows
// its own project; everything else is loaded for whichever project is chosen.

type CreatableType = "EPIC" | "STORY" | "TASK" | "BUG";

const TYPES: {
  value: CreatableType;
  label: string;
  icon: (on: boolean) => React.ReactNode;
  // 12 draws Task and Bug chosen; Epic and Story follow the same pattern.
  chosen: string;
}[] = [
  {
    value: "EPIC",
    label: "Epic",
    icon: () => <EpicIcon className="size-3.5 text-cat-violet" />,
    chosen: "border-cat-violet bg-cat-violet-tint text-cat-violet-ink",
  },
  {
    value: "STORY",
    label: "Story",
    icon: () => <StoryIcon className="size-3.5 text-type-story" />,
    chosen: "border-cat-green bg-cat-green-tint text-cat-green-ink",
  },
  {
    value: "TASK",
    label: "Task",
    // 12b: the chosen Task's box turns brand blue and thickens; off, it is grey.
    icon: (on) =>
      on ? (
        <TaskIcon className="size-3.5 text-brand" strokeWidth={2.5} />
      ) : (
        <TaskIcon className="size-3.5 text-muted-foreground" />
      ),
    chosen: "border-brand bg-accent-tint text-accent",
  },
  {
    value: "BUG",
    label: "Bug",
    icon: () => <BugIcon className="size-3.5 text-cat-pink" />,
    chosen: "border-cat-pink bg-cat-pink-tint text-cat-pink-ink",
  },
];

const PRIORITIES: { value: IssuePriorityDto; label: string; icon: React.ReactNode }[] = [
  {
    value: "HIGHEST",
    label: "Highest",
    icon: <PriorityIcon priority="HIGHEST" className="size-4 text-danger-ink" />,
  },
  {
    value: "HIGH",
    label: "High",
    icon: <PriorityIcon priority="HIGH" className="size-4 text-cat-orange-ink" />,
  },
  {
    value: "MEDIUM",
    label: "Medium",
    icon: <PriorityIcon priority="MEDIUM" className="size-4 text-muted-foreground" />,
  },
  {
    value: "LOW",
    label: "Low",
    icon: <PriorityIcon priority="LOW" className="size-4 text-muted-foreground" />,
  },
  {
    value: "LOWEST",
    label: "Lowest",
    icon: <PriorityIcon priority="LOWEST" className="size-4 text-muted-foreground" />,
  },
];

type Problem = { anchor: string; message: string };

interface Draft {
  type: CreatableType;
  title: string;
  description: string;
  priority: IssuePriorityDto;
  assigneeId: string | null;
  epicId: string | null;
  dueDate: string;
  startDate: string;
  hours: string;
  minutes: string;
  sprintId: string | null;
  componentIds: string[];
  labelIds: string[];
  custom: Record<string, CustomFieldValueDto>;
}

const EMPTY: Draft = {
  type: "TASK",
  title: "",
  description: "",
  priority: "MEDIUM",
  assigneeId: null,
  epicId: null,
  dueDate: "",
  startDate: "",
  hours: "",
  minutes: "",
  sprintId: null,
  componentIds: [],
  labelIds: [],
  custom: {},
};

/** The fields that belong to one project, cleared when the project changes. */
const PROJECT_SCOPED: Partial<Draft> = {
  assigneeId: null,
  epicId: null,
  sprintId: null,
  componentIds: [],
  custom: {},
};

function isBlank(value: CustomFieldValueDto | undefined) {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

export interface CreateIssueDialogProps {
  /** The project to start in; null when opened away from any project. */
  projectId: string | null;
  /** Keeps the project fixed, for a create inside one of its status groups. */
  lockProject?: boolean;
  /** Where the issue will end up, when that isn't the default status (BR-11). */
  statusName?: string;
  /** Starts in this sprint, for a create inside a Backlog sprint card. */
  sprintId?: string | null;
  /** Starts under this epic, for an epic's "Add child issue" (audit I-10). */
  epicId?: string | null;
  /** The title to start with, e.g. the command palette's query (12_search BR-11). */
  initialTitle?: string;
  withHotkey?: boolean;
  onCreated?: (issue: IssueDetailDto) => void | Promise<void>;
  /** Replaces the default button. Null renders none, for a dialog opened only
   *  through `open`. */
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Where focus goes on close when there is no trigger of its own. */
  onCloseAutoFocus?: (event: Event) => void;
}

export function CreateIssueDialog({
  projectId: initialProjectId,
  lockProject = false,
  statusName,
  sprintId: initialSprintId = null,
  epicId: initialEpicId = null,
  initialTitle = "",
  withHotkey = false,
  onCreated,
  trigger,
  open: openProp,
  onOpenChange,
  onCloseAutoFocus,
}: CreateIssueDialogProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const me = session?.user?.id ?? null;

  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOwnOpen(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange],
  );

  const [projectId, setProjectId] = useState<string | null>(initialProjectId);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [moreOpen, setMoreOpen] = useState(false);
  const [createAnother, setCreateAnother] = useState(false);
  const [keptFrom, setKeptFrom] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  // A fresh dialog each time it opens, in the project of the page behind it.
  // Starts "closed" so a dialog mounted already open (it loads on demand,
  // PERF-16) still takes its starting title and sprint.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setProjectId(initialProjectId);
      setDraft({
        ...EMPTY,
        title: initialTitle,
        ...(initialSprintId ? { sprintId: initialSprintId } : {}),
        ...(initialEpicId ? { epicId: initialEpicId } : {}),
      });
      // The chosen sprint and epic live under "More", so it opens to show them.
      setMoreOpen(Boolean(initialSprintId || initialEpicId));
      setKeptFrom(null);
      setAttempted(false);
    }
  }

  const loaded = useCreateIssueOptions(projectId, open);
  const options = loaded.status === "ready" ? loaded.options : null;
  const { labels, setLabels, canCreate: canCreateLabel } = useOrgLabels(open);
  const projects = useWritableProjects(open && !lockProject);

  useCreateHotkey(withHotkey, () => setOpen(true));

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const canEstimate = options?.project.myRole === "LEAD";
  const isMember = !!options?.members.some((m) => m.userId === me);
  const problems = options ? check(draft, options, canEstimate) : [];
  const shownProblems = attempted ? problems : [];
  const problemAt = (anchor: string) =>
    shownProblems.find((p) => p.anchor === anchor)?.message;
  const moreSet =
    (draft.sprintId ? 1 : 0) + draft.componentIds.length + draft.labelIds.length;

  async function createLabel(name: string): Promise<string | null> {
    try {
      const label = await apiRequest<LabelDto>("/api/labels", {
        method: "POST",
        body: { name, color: "#64748B" },
      });
      setLabels((all) => [...all, label]);
      return label.id;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't create that label.");
      return null;
    }
  }

  async function submit() {
    if (!options || !projectId || submitting) return;
    setAttempted(true);
    if (problems.length > 0) {
      document.getElementById(problems[0]!.anchor)?.scrollIntoView({ block: "center" });
      return;
    }
    const custom = Object.fromEntries(
      Object.entries(draft.custom).filter(([, value]) => !isBlank(value)),
    );
    const body = {
      type: draft.type,
      title: draft.title,
      description: draft.description.trim() || undefined,
      priority: draft.priority,
      assigneeId: draft.assigneeId,
      epicId: draft.type === "EPIC" ? null : draft.epicId,
      dueDate: draft.dueDate ? `${draft.dueDate}T00:00:00.000Z` : null,
      startDate: draft.startDate ? `${draft.startDate}T00:00:00.000Z` : null,
      estimateMinutes: canEstimate
        ? toMinutes(draft.hours, draft.minutes) || null
        : undefined,
      sprintId: draft.sprintId,
      labelIds: draft.labelIds,
      componentIds: draft.componentIds,
      customFields: Object.keys(custom).length > 0 ? custom : undefined,
    };
    // The schema the server runs, so the two can't disagree about what's valid.
    const parsed = createIssueSchema.safeParse(body);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check the form and try again.");
      return;
    }
    setSubmitting(true);
    try {
      const issue = await apiRequest<IssueDetailDto>(
        `/api/projects/${projectId}/issues`,
        {
          method: "POST",
          body: parsed.data,
        },
      );
      const href = `/projects/${projectId}/issues/${issue.id}`;
      toast.success(`${issue.key} created`, {
        action: { label: "View issue", onClick: () => router.push(href) },
      });
      await onCreated?.(issue);
      if (createAnother) {
        // 12c: everything stays except what makes it a different issue.
        setDraft((d) => ({ ...d, title: "", description: "" }));
        setKeptFrom(issue.key);
        setAttempted(false);
        titleRef.current?.focus();
      } else {
        setOpen(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't create the issue.");
    } finally {
      setSubmitting(false);
    }
  }

  const blocked =
    submitting || !options || !draft.title.trim() || shownProblems.length > 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger === null ? null : (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Create issue
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent
        closeButton={false}
        overlayClassName="bg-foreground/25 backdrop-blur-[2px]"
        onCloseAutoFocus={onCloseAutoFocus}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void submit();
          }
        }}
        className="top-[46px] flex max-h-[calc(100dvh-92px)] w-[calc(100vw-2rem)] max-w-[680px] translate-y-0 flex-col overflow-hidden rounded-[16px] border-border bg-surface p-0 shadow-[0_20px_48px_rgba(11,13,18,0.18)] data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100"
      >
        <header className="flex items-start justify-between border-b border-border bg-surface p-6 pb-5">
          <div>
            <DialogTitle className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
              Create issue
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">
              Add a unit of work to a project.
            </DialogDescription>
            {keptFrom && (
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                Kept from {keptFrom} · Title and description cleared
              </p>
            )}
          </div>
          <DialogClose
            aria-label="Close dialog"
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <CloseIcon className="size-5" />
          </DialogClose>
        </header>

        <form
          id="create-issue-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto bg-surface p-6"
        >
          {shownProblems.length > 0 && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-[10px] border border-danger-line bg-danger-tint p-3 px-4"
            >
              <AlertIcon className="mt-0.5 size-5 text-danger-ink" />
              <div className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-danger-ink">
                  Fix {shownProblems.length}{" "}
                  {shownProblems.length === 1 ? "field" : "fields"} to create this issue
                </span>
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-danger-ink">
                  {shownProblems.map((p, i) => (
                    <span key={p.anchor} className="flex items-center gap-2">
                      {i > 0 && <span className="text-[10px]">·</span>}
                      <a
                        href={`#${p.anchor}`}
                        className="underline hover:opacity-80"
                        onClick={(event) => {
                          event.preventDefault();
                          const target = document.getElementById(p.anchor);
                          target?.scrollIntoView({ block: "center" });
                          target
                            ?.querySelector<HTMLElement>("input,button,textarea")
                            ?.focus();
                        }}
                      >
                        {p.message}
                      </a>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Project" required htmlFor="ci-project">
              <Picker
                id="ci-project"
                value={projectId}
                disabled={lockProject}
                searchable
                searchPlaceholder="Find a project"
                placeholder="Choose a project"
                empty="No projects you can add issues to"
                options={projectOptions(projects, options)}
                display={
                  options && (
                    <span className="flex min-w-0 items-center gap-2">
                      <ProjectKeyChip
                        projectKey={options.project.key}
                        className="h-5 min-w-5 rounded-[4px] px-1 text-[10px] font-bold"
                      />
                      <span className={VALUE}>{options.project.name}</span>
                    </span>
                  )
                }
                onChange={(next) => {
                  if (!next || next === projectId) return;
                  setProjectId(next);
                  setDraft((d) => ({ ...d, ...PROJECT_SCOPED }));
                }}
              />
            </Field>
            <Field label="Type" required>
              <div
                role="radiogroup"
                aria-label="Type"
                className="flex h-10 items-center gap-1 rounded-[10px] border border-border bg-surface-sunken p-1"
              >
                {TYPES.map((t) => {
                  const on = draft.type === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => set("type", t.value)}
                      className={cn(
                        "flex h-full flex-1 items-center justify-center gap-1 rounded-[7px] text-[12px] font-medium text-muted-foreground transition-colors hover:bg-surface/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus",
                        on && cn("border-[1.5px] font-semibold shadow-sm", t.chosen),
                      )}
                    >
                      {t.icon(on)}
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="-mt-0.5 text-[12px] text-muted-foreground">
                Subtasks are created from their parent issue.
              </p>
            </Field>
          </div>

          <Field
            label="Title"
            required
            htmlFor="ci-title"
            id="ci-title-field"
            error={problemAt("ci-title-field")}
            aside={
              <span className="font-mono text-[12px] text-muted-foreground">
                {draft.title.length}/200
              </span>
            }
          >
            <input
              ref={titleRef}
              id="ci-title"
              value={draft.title}
              maxLength={200}
              onChange={(e) => set("title", e.target.value)}
              placeholder="What needs to be done?"
              aria-invalid={!!problemAt("ci-title-field") || undefined}
              className={cn(
                "h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-foreground outline-none placeholder:text-muted-foreground focus:border-2 focus:border-brand focus:px-[11px]",
                problemAt("ci-title-field") && BOX_INVALID,
              )}
            />
          </Field>

          <Field label="Description" htmlFor="ci-description">
            <DescriptionField
              id="ci-description"
              value={draft.description}
              onChange={(v) => set("description", v)}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Priority" htmlFor="ci-priority">
              <Picker
                id="ci-priority"
                value={draft.priority}
                options={PRIORITIES.map((p) => ({
                  value: p.value,
                  label: p.label,
                  icon: p.icon,
                }))}
                placeholder="Medium"
                onChange={(v) => v && set("priority", v as IssuePriorityDto)}
              />
            </Field>
            <Field
              label="Assignee"
              htmlFor="ci-assignee"
              aside={
                isMember &&
                me &&
                draft.assigneeId !== me && (
                  <button
                    type="button"
                    onClick={() => set("assigneeId", me)}
                    className="text-[12px] font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus"
                  >
                    Assign to me
                  </button>
                )
              }
            >
              <Picker
                id="ci-assignee"
                value={draft.assigneeId}
                searchable
                searchPlaceholder="Find a member"
                clearLabel="Unassigned"
                placeholder={
                  <span className="flex items-center gap-2">
                    <PersonIcon className="size-5 text-muted-foreground" />
                    Unassigned
                  </span>
                }
                options={(options?.members ?? []).map((m) => ({
                  value: m.userId,
                  label: m.name,
                  keywords: m.email,
                  icon: (
                    <UserAvatar
                      name={m.name}
                      src={m.avatarUrl}
                      className="size-5 text-[10px] font-semibold"
                    />
                  ),
                }))}
                onChange={(v) => set("assigneeId", v)}
              />
            </Field>
            {draft.type !== "EPIC" && (
              <Field label="Epic" htmlFor="ci-epic">
                <Picker
                  id="ci-epic"
                  value={draft.epicId}
                  searchable
                  searchPlaceholder="Find an epic"
                  clearLabel="None"
                  placeholder="None"
                  empty="No epics in this project"
                  options={(options?.epics ?? []).map((e) => ({
                    value: e.id,
                    label: e.title,
                    keywords: e.key,
                  }))}
                  display={
                    <span className="flex min-w-0 items-center gap-1.5 rounded-[6px] bg-cat-violet-tint px-2 py-0.5 text-[12px] font-semibold text-cat-violet-ink">
                      <EpicIcon className="size-3.5" />
                      <span className="truncate">
                        {options?.epics.find((e) => e.id === draft.epicId)?.title}
                      </span>
                    </span>
                  }
                  onChange={(v) => set("epicId", v)}
                />
              </Field>
            )}
            {/* BR-17: the start is set where the issue is made, not only on Timeline. */}
            <Field label="Start date" htmlFor="ci-start" id="ci-start-field" error={problemAt("ci-start-field")}>
              <DateField
                id="ci-start"
                value={draft.startDate}
                onChange={(v) => set("startDate", v)}
              />
            </Field>
            <Field label="Due date" htmlFor="ci-due">
              <DateField
                id="ci-due"
                value={draft.dueDate}
                onChange={(v) => set("dueDate", v)}
              />
            </Field>
          </div>

          <Field
            id="ci-estimate"
            label={
              <span className="flex items-center gap-1.5">
                Estimate
                {!canEstimate && (
                  <LockIcon className="size-3.5 text-muted-foreground" />
                )}
              </span>
            }
            error={problemAt("ci-estimate")}
          >
            <div className="flex flex-wrap items-center gap-3">
              {(["hours", "minutes"] as const).map((unit) => (
                <label key={unit} className="flex flex-col items-center">
                  <span className="mb-0.5 text-[11px] font-medium text-muted-foreground">
                    {unit === "hours" ? "Hours" : "Minutes"}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={unit === "minutes" ? 59 : undefined}
                    inputMode="numeric"
                    placeholder="0"
                    disabled={!canEstimate}
                    value={canEstimate ? draft[unit] : "0"}
                    onChange={(e) => set(unit, e.target.value)}
                    className="h-9 w-[88px] rounded-[8px] border border-border bg-surface px-2 text-center text-[14px] font-medium text-foreground outline-none focus:border-brand disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
                  />
                </label>
              ))}
              <div className="self-end pb-2 text-[12px] text-muted-foreground">
                {canEstimate
                  ? "Minutes 0–59 · Only project leads can set an estimate"
                  : "Only project leads can set an estimate"}
              </div>
            </div>
          </Field>

          <div
            className={cn(
              "flex flex-col rounded-[12px] border border-border",
              moreOpen ? "bg-surface" : "bg-surface-sunken hover:border-outline-variant",
            )}
          >
            <button
              type="button"
              aria-expanded={moreOpen}
              aria-controls="ci-more"
              onClick={() => setMoreOpen((o) => !o)}
              className={cn(
                "flex items-center justify-between rounded-[12px] p-3 px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                moreOpen &&
                  "rounded-b-none border-b border-border hover:bg-surface-sunken",
              )}
            >
              <span className="flex items-center gap-2">
                <span className="text-[14px] font-semibold text-foreground">
                  More fields
                </span>
                {moreSet > 0 ? (
                  <span className="rounded-full bg-accent-tint px-2 py-0.5 text-[11px] font-semibold text-accent">
                    {moreSet} set
                  </span>
                ) : (
                  <span className="text-[12px] text-muted-foreground">
                    Sprint · Labels · Components
                  </span>
                )}
              </span>
              {/* 12's open chevron, m18 15-6-6-6 6, is 12b's closed one turned over. */}
              <DisclosureIcon
                className={cn(
                  "size-4 text-muted-foreground transition-transform",
                  moreOpen && "rotate-180",
                )}
              />
            </button>
            {moreOpen && (
              <div id="ci-more" className="flex flex-col gap-4 p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Sprint" htmlFor="ci-sprint">
                    <Picker
                      id="ci-sprint"
                      value={draft.sprintId}
                      clearLabel="Backlog"
                      placeholder="Backlog"
                      empty="No open sprints"
                      options={(options?.sprints ?? []).map((s) => ({
                        value: s.id,
                        label: s.name,
                        hint: s.status === "ACTIVE" ? <ActiveChip /> : undefined,
                      }))}
                      display={
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={VALUE}>
                            {options?.sprints.find((s) => s.id === draft.sprintId)?.name}
                          </span>
                          {options?.sprints.find((s) => s.id === draft.sprintId)
                            ?.status === "ACTIVE" && <ActiveChip />}
                        </span>
                      }
                      onChange={(v) => set("sprintId", v)}
                    />
                    <span className="text-[11px] text-muted-foreground">
                      Leave empty to add it to the Backlog
                    </span>
                  </Field>
                  <Field label="Components" htmlFor="ci-components">
                    <MultiPicker
                      id="ci-components"
                      values={draft.componentIds}
                      placeholder={
                        options?.components.length ? "None" : "No components yet"
                      }
                      options={(options?.components ?? []).map((c) => ({
                        value: c.id,
                        label: c.name,
                      }))}
                      onChange={(v) => set("componentIds", v)}
                    />
                  </Field>
                </div>
                <Field label="Labels" htmlFor="ci-labels">
                  <LabelInput
                    id="ci-labels"
                    values={draft.labelIds}
                    labels={labels}
                    canCreate={canCreateLabel}
                    onCreate={createLabel}
                    onChange={(v) => set("labelIds", v)}
                  />
                </Field>
              </div>
            )}
          </div>

          {options && options.fields.length > 0 && (
            <div className="flex flex-col gap-2 pt-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Project fields
              </div>
              {options.fields.map((field) => (
                <CustomFieldInput
                  key={field.id}
                  field={field}
                  members={options.members}
                  value={draft.custom[field.id]}
                  error={problemAt(`ci-field-${field.id}`)}
                  onChange={(value) =>
                    setDraft((d) => ({
                      ...d,
                      custom: { ...d.custom, [field.id]: value },
                    }))
                  }
                />
              ))}
            </div>
          )}

          {loaded.status === "error" && (
            <p role="alert" className="text-[13px] text-danger-ink">
              {loaded.message}
            </p>
          )}
        </form>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-sunken p-4 px-6">
          <div className="flex items-center gap-3">
            <Switch
              size="sm"
              checked={createAnother}
              onCheckedChange={setCreateAnother}
              aria-labelledby="ci-another"
            />
            <span
              id="ci-another"
              className="text-[13px] font-medium text-foreground-soft"
            >
              Create another
            </span>
            {options && (
              <span className="ml-1 hidden text-[12px] text-muted-foreground sm:inline">
                Creates in {statusName ?? options.defaultStatusName}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <kbd className="hidden rounded-[6px] border border-border bg-muted px-2 py-1 font-mono text-[12px] tracking-tight text-muted-foreground sm:inline">
              ⌘ ↵
            </kbd>
            <DialogClose className="rounded-[8px] px-3 py-2 text-[14px] font-medium text-foreground-soft transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              Cancel
            </DialogClose>
            <button
              type="submit"
              form="create-issue-form"
              disabled={blocked}
              className="select-none rounded-[10px] bg-action-stitch-diagonal px-4 py-2 text-[14px] font-medium text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? "Creating…" : "Create issue"}
            </button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function ActiveChip() {
  return (
    <span className="rounded bg-sprint-active-tint px-1.5 py-0.5 text-[10px] font-semibold text-sprint-active">
      Active
    </span>
  );
}

/** What has to be fixed before the issue can be created (12b). */
function check(
  draft: Draft,
  options: CreateIssueOptions,
  canEstimate: boolean,
): Problem[] {
  const problems: Problem[] = [];
  if (!draft.title.trim())
    problems.push({ anchor: "ci-title-field", message: "Title is required" });
  // Days as YYYY-MM-DD compare as text.
  if (draft.startDate && draft.dueDate && draft.startDate > draft.dueDate) {
    problems.push({ anchor: "ci-start-field", message: "Start can't be after the due date" });
  }
  if (canEstimate) {
    const minutes = Number(draft.minutes || 0);
    const hours = Number(draft.hours || 0);
    const whole = Number.isInteger(hours) && Number.isInteger(minutes);
    if (!whole || hours < 0 || minutes < 0 || minutes > 59) {
      problems.push({ anchor: "ci-estimate", message: "Minutes must be 0–59" });
    }
  }
  for (const field of options.fields) {
    if (field.required && isBlank(draft.custom[field.id])) {
      problems.push({
        anchor: `ci-field-${field.id}`,
        message: `${field.name} is required`,
      });
    }
  }
  return problems;
}

type WritableProject = { id: string; key: string; name: string };

/** Projects the reader can add issues to, for the picker (03_projects BR-7). */
function useWritableProjects(enabled: boolean): WritableProject[] {
  const [projects, setProjects] = useState<WritableProject[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    apiRequest<ProjectDirectoryPageDto>("/api/projects?take=100")
      .then((page) => {
        if (cancelled) return;
        setProjects(
          page.items
            .filter(
              (p) => p.memberRole === "MEMBER" || p.memberRole === "LEAD" || p.canManage,
            )
            .map((p) => ({ id: p.id, key: p.key, name: p.name })),
        );
      })
      .catch(() => {
        // The current project is still offered; only switching is lost.
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return projects;
}

function projectOptions(
  projects: WritableProject[],
  current: CreateIssueOptions | null,
): PickerOption[] {
  const list = [...projects];
  if (current && !list.some((p) => p.id === current.project.id)) {
    list.unshift({
      id: current.project.id,
      key: current.project.key,
      name: current.project.name,
    });
  }
  return list.map((p) => ({
    value: p.id,
    label: p.name,
    keywords: p.key,
    icon: (
      <ProjectKeyChip
        projectKey={p.key}
        className="h-5 min-w-5 rounded-[4px] px-1 text-[10px] font-bold"
      />
    ),
  }));
}

function CustomFieldInput({
  field,
  members,
  value,
  error,
  onChange,
}: {
  field: CreateIssueOptions["fields"][number];
  members: CreateIssueOptions["members"];
  value: CustomFieldValueDto | undefined;
  error?: string;
  onChange: (value: CustomFieldValueDto) => void;
}) {
  const id = `ci-field-${field.id}`;
  const control = `${id}-control`;
  const invalid = !!error;
  const input = cn(
    "h-10 rounded-[10px] border border-border bg-surface px-3 text-[14px] text-foreground outline-none placeholder:text-muted-foreground focus:border-brand",
    invalid && BOX_INVALID,
  );
  let body: React.ReactNode;
  switch (field.type) {
    case "TEXT":
    case "URL":
      body = (
        <input
          id={control}
          type={field.type === "URL" ? "url" : "text"}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid || undefined}
          className={input}
        />
      );
      break;
    case "NUMBER":
      body = (
        <input
          id={control}
          type="number"
          value={typeof value === "number" ? String(value) : ""}
          onChange={(e) =>
            onChange(e.target.value === "" ? null : Number(e.target.value))
          }
          aria-invalid={invalid || undefined}
          className={input}
        />
      );
      break;
    case "DATE":
      body = (
        <DateField
          id={control}
          value={typeof value === "string" ? value : ""}
          invalid={invalid}
          onChange={(v) => onChange(v || null)}
        />
      );
      break;
    case "CHECKBOX":
      body = (
        <label className={cn(BOX, "cursor-pointer justify-start gap-2")}>
          <input
            id={control}
            type="checkbox"
            checked={value === true}
            onChange={(e) => onChange(e.target.checked)}
            className="size-4 accent-[hsl(var(--brand))]"
          />
          <span className="text-[14px] text-foreground">
            {field.description ?? "Yes"}
          </span>
        </label>
      );
      break;
    case "SELECT":
      body = (
        <Picker
          id={control}
          value={typeof value === "string" ? value : null}
          invalid={invalid}
          placeholder="Select…"
          clearLabel={field.required ? undefined : "None"}
          options={field.options.map((o) => ({ value: o.id, label: o.label }))}
          onChange={onChange}
        />
      );
      break;
    case "MULTI_SELECT":
      body = (
        <MultiPicker
          id={control}
          values={Array.isArray(value) ? value : []}
          invalid={invalid}
          placeholder="None"
          options={field.options.map((o) => ({ value: o.id, label: o.label }))}
          onChange={onChange}
        />
      );
      break;
    case "USER":
      body = (
        <Picker
          id={control}
          value={typeof value === "string" ? value : null}
          invalid={invalid}
          searchable
          placeholder="Select…"
          clearLabel={field.required ? undefined : "Nobody"}
          options={members.map((m) => ({
            value: m.userId,
            label: m.name,
            keywords: m.email,
          }))}
          onChange={onChange}
        />
      );
      break;
  }
  return (
    <Field
      id={id}
      label={field.name}
      required={field.required}
      htmlFor={control}
      error={error}
    >
      {body}
    </Field>
  );
}
