"use client";

import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import { initialsOf, stableColour } from "@/shared/lib/stable-colour";
import {
  FIELD,
  GHOST_BUTTON,
  ICON_BUTTON,
  INK,
  LINK_BUTTON,
  MUTED,
  PRIMARY_BUTTON,
  PillSelect,
  WIDE_DIALOG,
} from "@/shared/components/settings/settings-parts";
import { SentencePill } from "@/features/automations/components/rule-sentence";
import { STATUS_CATEGORIES, type WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import { CATEGORY_LABEL } from "@/features/workflow/lib/defaults";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { LabelMenuItems } from "@/features/issues/components/label-menu-items";
import type { LabelOption } from "@/features/labels/hooks/use-label-search";
import {
  AUTOMATION_TRIGGERS,
  type AutomationAction,
  type AutomationActionKind,
  type AutomationCondition,
  type AutomationConditionKind,
  type AutomationRuleDto,
  type AutomationTriggerDto,
} from "@/features/automations/types/automation.types";
import {
  MAX_ACTIONS_PER_RULE,
  MAX_CONDITIONS_PER_RULE,
} from "@/features/automations/validation/automation.schemas";
import {
  ruleSentence,
  ruleSentenceText,
  type NameBook,
} from "@/features/automations/lib/engine";

// The When / If / Then builder (31_automations.md §6), drawn as Stitch 23b.
//
// Three stacked sections in that order, because that is the shape Jira, ClickUp
// and Asana all use and the mental model people already have. Inventing a
// different arrangement would buy nothing and cost every user their intuition.

export interface BuilderOptions {
  statuses: WorkflowStatusDto[];
  members: { userId: string; name: string }[];
  /**
   * Names of the labels the rules use, read by id, and of any picked here: the
   * label list itself is searched as it opens (17_labels BR-9, FILT-32).
   */
  labelNames: Readonly<Record<string, string>>;
  nameLabel: (label: LabelOption) => void;
}

const TRIGGER_LABEL: Record<AutomationTriggerDto, string> = {
  ISSUE_CREATED: "An issue is created",
  STATUS_CHANGED: "Status changes",
  ASSIGNEE_CHANGED: "The assignee changes",
  PRIORITY_CHANGED: "Priority changes",
};

const CONDITION_LABEL: Record<AutomationConditionKind, string> = {
  TYPE_IS: "Issue type is",
  PRIORITY_IS: "Priority is",
  STATUS_CATEGORY_IS: "Status category is",
  STATUS_IS: "Status is",
  ASSIGNEE_IS: "Assignee is",
  HAS_LABEL: "Has label",
};

const ACTION_LABEL: Record<AutomationActionKind, string> = {
  SET_STATUS: "Move to status",
  ASSIGN: "Assign to",
  SET_PRIORITY: "Set priority to",
  ADD_COMMENT: "Post a comment",
  NOTIFY: "Notify",
};

const ISSUE_TYPES = ["EPIC", "STORY", "TASK", "BUG", "SUBTASK"] as const;
const PRIORITIES = ["LOWEST", "LOW", "MEDIUM", "HIGH", "HIGHEST"] as const;

const pretty = (v: string) => v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, " ");

/** A blank condition of each kind — what "Add condition" starts you with. */
function blankCondition(kind: AutomationConditionKind, o: BuilderOptions): AutomationCondition {
  switch (kind) {
    case "TYPE_IS":
      return { kind, types: ["BUG"] };
    case "PRIORITY_IS":
      return { kind, priorities: ["HIGHEST"] };
    case "STATUS_CATEGORY_IS":
      return { kind, categories: ["DONE"] };
    case "STATUS_IS":
      return { kind, statusIds: o.statuses[0] ? [o.statuses[0].id] : [] };
    case "ASSIGNEE_IS":
      return { kind, userIds: [null] };
    case "HAS_LABEL":
      // Nothing chosen yet: the menu reads the labels once it opens.
      return { kind, labelIds: [] };
  }
}

function blankAction(kind: AutomationActionKind, o: BuilderOptions): AutomationAction {
  switch (kind) {
    case "SET_STATUS":
      return { kind, statusId: o.statuses[0]?.id ?? "" };
    case "ASSIGN":
      return { kind, userId: o.members[0]?.userId ?? null };
    case "SET_PRIORITY":
      return { kind, priority: "HIGH" };
    case "ADD_COMMENT":
      return { kind, body: "" };
    case "NOTIFY":
      return { kind, target: "ASSIGNEE" };
  }
}

/** A native select drawn as Stitch 23b's 8px-radius field. */
function FieldSelect({
  className,
  selectClassName,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { selectClassName?: string }) {
  return (
    <PillSelect
      {...props}
      className={className}
      selectClassName={cn(
        "h-[30px] rounded-lg border border-[#E8EAED] bg-surface pl-2.5 pr-7 text-xs font-medium [field-sizing:content] text-[#0B0D12] dark:border-border dark:text-foreground",
        selectClassName,
      )}
      iconClassName={cn("right-1.5", MUTED)}
    />
  );
}

function ValueChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#E8EAED] bg-surface py-0.5 pl-2 pr-1 text-xs font-medium text-[#0B0D12] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-150 dark:border-border dark:text-foreground">
      {label}
      <button
        type="button"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        className="rounded-full text-[#5F6672] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:text-foreground"
      >
        <MaterialSymbol name={ms.close} size={14} />
      </button>
    </span>
  );
}

/**
 * "Has label"'s chips and its "Add a label" menu: the organization's labels,
 * a first page with "Find a label" once it was cut (17_labels BR-9).
 */
function LabelChips({
  selected,
  options,
  onChange,
}: {
  selected: string[];
  options: BuilderOptions;
  onChange: (next: string[]) => void;
}) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {selected.map((id) => (
        <ValueChip
          key={id}
          label={options.labelNames[id] ?? "Unknown"}
          onRemove={() => onChange(selected.filter((v) => v !== id))}
        />
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Add a label"
            className="inline-flex h-6 items-center gap-0.5 rounded-lg border border-dashed border-[#E8EAED] bg-surface pl-2 pr-1 text-xs font-medium text-[#5F6672] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-muted-foreground dark:hover:bg-muted"
          >
            {selected.length === 0 ? "Choose a label" : "+ Add"}
            <MaterialSymbol name={ms.keyboard_arrow_down} size={14} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <LabelMenuItems
            selectedIds={selected}
            onToggle={(label) => {
              options.nameLabel(label);
              onChange(selected.includes(label.id) ? selected.filter((v) => v !== label.id) : [...selected, label.id]);
            }}
            listClassName="max-h-64 overflow-y-auto"
            emptyText="This organisation has no labels yet. Add some in Labels first."
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}

/** The value a condition matches, as removable chips plus an "Add" picker. */
function ValueChips<T extends string | null>({
  noun,
  options,
  selected,
  onChange,
}: {
  noun: string;
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (next: T[]) => void;
}) {
  const key = (v: T) => (v === null ? "__null" : v);
  const remaining = options.filter((o) => !selected.includes(o.value));
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {selected.map((value) => (
        <ValueChip
          key={key(value)}
          label={options.find((o) => o.value === value)?.label ?? "Unknown"}
          onRemove={() => onChange(selected.filter((v) => v !== value))}
        />
      ))}
      {remaining.length > 0 && (
        <FieldSelect
          aria-label={`Add a ${noun}`}
          value=""
          onChange={(e) => {
            const picked = remaining.find((o) => key(o.value) === e.target.value);
            if (picked) onChange([...selected, picked.value]);
          }}
          selectClassName="h-6 border-dashed pl-2 pr-6 text-[#5F6672] dark:text-muted-foreground"
        >
          <option value="" disabled>
            {selected.length === 0 ? `Choose a ${noun}` : "+ Add"}
          </option>
          {remaining.map((o) => (
            <option key={key(o.value)} value={key(o.value)}>
              {o.label}
            </option>
          ))}
        </FieldSelect>
      )}
    </span>
  );
}

function ConditionRow({
  condition,
  options,
  onChange,
  onRemove,
}: {
  condition: AutomationCondition;
  options: BuilderOptions;
  onChange: (next: AutomationCondition) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#E8EAED] bg-[#F8F9FA] px-2.5 py-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-[180ms] dark:border-border dark:bg-surface-sunken">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <PillSelect
          aria-label="Condition"
          value={condition.kind}
          onChange={(e) =>
            onChange(blankCondition(e.target.value as AutomationConditionKind, options))
          }
          selectClassName="rounded-md bg-transparent py-0.5 pl-1 pr-6 text-[13px] font-medium [field-sizing:content] text-[#2E3440] hover:bg-[#EEF0F2] dark:text-foreground-soft dark:hover:bg-muted"
          iconClassName={cn("right-1", MUTED)}
          iconSize={14}
        >
          {(Object.keys(CONDITION_LABEL) as AutomationConditionKind[]).map((k) => (
            <option key={k} value={k}>
              {CONDITION_LABEL[k]}
            </option>
          ))}
        </PillSelect>

        {condition.kind === "TYPE_IS" && (
          <ValueChips
            noun="type"
            options={ISSUE_TYPES.map((t) => ({ value: t, label: pretty(t) }))}
            selected={condition.types}
            onChange={(types) => onChange({ ...condition, types })}
          />
        )}
        {condition.kind === "PRIORITY_IS" && (
          <ValueChips
            noun="priority"
            options={PRIORITIES.map((p) => ({ value: p, label: pretty(p) }))}
            selected={condition.priorities}
            onChange={(priorities) => onChange({ ...condition, priorities })}
          />
        )}
        {condition.kind === "STATUS_CATEGORY_IS" && (
          <ValueChips
            noun="category"
            options={STATUS_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
            selected={condition.categories}
            onChange={(categories) => onChange({ ...condition, categories })}
          />
        )}
        {condition.kind === "STATUS_IS" && (
          <ValueChips
            noun="status"
            options={options.statuses.map((s) => ({ value: s.id, label: s.name }))}
            selected={condition.statusIds}
            onChange={(statusIds) => onChange({ ...condition, statusIds })}
          />
        )}
        {condition.kind === "ASSIGNEE_IS" && (
          <ValueChips<string | null>
            noun="person"
            // "Unassigned" is offered as a value, not as a separate control: it
            // is a real state people build rules around, and hiding it would
            // make the commonest triage rule hard to express.
            options={[
              { value: null, label: "Unassigned" },
              ...options.members.map((m) => ({ value: m.userId, label: m.name })),
            ]}
            selected={condition.userIds}
            onChange={(userIds) => onChange({ ...condition, userIds })}
          />
        )}
        {condition.kind === "HAS_LABEL" && (
          <LabelChips
            selected={condition.labelIds}
            options={options}
            onChange={(labelIds) => onChange({ ...condition, labelIds })}
          />
        )}
      </div>
      <button
        type="button"
        className={cn(ICON_BUTTON, "size-6")}
        onClick={onRemove}
        aria-label={`Remove “${CONDITION_LABEL[condition.kind]}”`}
        title="Remove"
      >
        <MaterialSymbol name={ms.delete} size={16} />
      </button>
    </div>
  );
}

/** The person picker: an initials dot beside the name, as 23b draws it. */
function PersonSelect({
  value,
  members,
  onChange,
  label,
  noneLabel,
}: {
  value: string | null;
  members: BuilderOptions["members"];
  onChange: (userId: string | null) => void;
  label: string;
  /** Offer "nobody" as a choice, with these words. */
  noneLabel?: string;
}) {
  const name = members.find((m) => m.userId === value)?.name;
  return (
    <span className="relative inline-flex h-[30px] items-center gap-1.5 rounded-lg border border-[#E8EAED] bg-surface pl-2 pr-7 dark:border-border">
      {name && (
        <span
          aria-hidden
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white",
            stableColour(name),
          )}
        >
          {initialsOf(name)}
        </span>
      )}
      <select
        aria-label={label}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="cursor-pointer appearance-none bg-transparent text-xs font-medium [field-sizing:content] text-[#0B0D12] focus-visible:outline-none dark:text-foreground"
      >
        {noneLabel !== undefined ? (
          <option value="">{noneLabel}</option>
        ) : (
          !value && (
            <option value="" disabled>
              Choose a person
            </option>
          )
        )}
        {members.map((m) => (
          <option key={m.userId} value={m.userId}>
            {m.name}
          </option>
        ))}
      </select>
      <MaterialSymbol
        name={ms.expand_more}
        size={16}
        className={cn("pointer-events-none absolute right-1.5", MUTED)}
      />
    </span>
  );
}

function ActionRow({
  action,
  options,
  onChange,
  onRemove,
}: {
  action: AutomationAction;
  options: BuilderOptions;
  onChange: (next: AutomationAction) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-[#E8EAED] bg-[#F8F9FA] p-2.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-[180ms] dark:border-border dark:bg-surface-sunken">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <PillSelect
            aria-label="Action"
            value={action.kind}
            onChange={(e) => onChange(blankAction(e.target.value as AutomationActionKind, options))}
            selectClassName={cn(
              "rounded-md bg-transparent py-0.5 pl-1 pr-6 text-[13px] font-semibold [field-sizing:content] hover:bg-[#EEF0F2] dark:hover:bg-muted",
              INK,
            )}
            iconClassName={cn("right-1", MUTED)}
            iconSize={14}
          >
            {(Object.keys(ACTION_LABEL) as AutomationActionKind[]).map((k) => (
              <option key={k} value={k}>
                {ACTION_LABEL[k]}
              </option>
            ))}
          </PillSelect>

          {action.kind === "SET_STATUS" && (
            <FieldSelect
              aria-label="Status to move to"
              value={action.statusId}
              onChange={(e) => onChange({ ...action, statusId: e.target.value })}
            >
              {!action.statusId && (
                <option value="" disabled>
                  Choose a status
                </option>
              )}
              {options.statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </FieldSelect>
          )}
          {action.kind === "ASSIGN" && (
            <PersonSelect
              label="Assign to"
              value={action.userId}
              members={options.members}
              noneLabel="Nobody (unassign)"
              onChange={(userId) => onChange({ ...action, userId })}
            />
          )}
          {action.kind === "SET_PRIORITY" && (
            <FieldSelect
              aria-label="Priority"
              value={action.priority}
              onChange={(e) =>
                onChange({ ...action, priority: e.target.value as (typeof PRIORITIES)[number] })
              }
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {pretty(p)}
                </option>
              ))}
            </FieldSelect>
          )}
          {action.kind === "NOTIFY" && (
            <>
              <FieldSelect
                aria-label="Who to notify"
                value={action.target}
                onChange={(e) => {
                  const target = e.target.value as "ASSIGNEE" | "REPORTER" | "USER";
                  onChange({
                    kind: "NOTIFY",
                    target,
                    ...(target === "USER" ? { userId: options.members[0]?.userId } : {}),
                  });
                }}
              >
                <option value="ASSIGNEE">The assignee</option>
                <option value="REPORTER">The reporter</option>
                <option value="USER">One person</option>
              </FieldSelect>
              {action.target === "USER" && (
                <PersonSelect
                  label="Person to notify"
                  value={action.userId ?? null}
                  members={options.members}
                  onChange={(userId) => onChange({ ...action, userId: userId ?? undefined })}
                />
              )}
            </>
          )}
        </div>
        <button
          type="button"
          className={cn(ICON_BUTTON, "size-6")}
          onClick={onRemove}
          aria-label={`Remove “${ACTION_LABEL[action.kind]}”`}
          title="Remove"
        >
          <MaterialSymbol name={ms.delete} size={16} />
        </button>
      </div>
      {action.kind === "ADD_COMMENT" && (
        <textarea
          aria-label="Comment to post"
          value={action.body}
          onChange={(e) => onChange({ ...action, body: e.target.value })}
          rows={2}
          maxLength={2000}
          placeholder="What the rule should post, e.g. “Escalated. Follow the incident checklist.”"
          className={cn(FIELD, "h-auto resize-none py-2 leading-[1.45]")}
        />
      )}
    </div>
  );
}

/** One of the three stacked cards, with its node on the connector. */
function Step({
  word,
  count,
  children,
}: {
  word: "When" | "If" | "Then";
  count?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={word}
      className="relative flex flex-col gap-2.5 rounded-[14px] border border-[#E8EAED] bg-surface px-4 py-3.5 dark:border-border"
    >
      <span
        aria-hidden
        className="absolute -left-6 top-[18px] size-3.5 rounded-full border-[3px] border-surface bg-[#637AD5] shadow-[0_0_0_1px_#637AD5]"
      />
      <div className="flex items-center justify-between">
        <SentencePill word={word} />
        {count && <span className={cn("text-[11px] font-medium", MUTED)}>{count}</span>}
      </div>
      {children}
    </section>
  );
}

export function RuleBuilder({
  open,
  rule,
  draft,
  options,
  saving,
  onSave,
  onClose,
}: {
  open: boolean;
  /** The rule being edited, or null for a new one. */
  rule: AutomationRuleDto | null;
  /** A new rule's starting point, e.g. the empty state's example (audit S-7). */
  draft?: Pick<AutomationRuleDto, "name" | "trigger" | "conditions" | "actions">;
  options: BuilderOptions;
  saving: boolean;
  onSave: (input: {
    name: string;
    trigger: AutomationTriggerDto;
    conditions: AutomationCondition[];
    actions: AutomationAction[];
  }) => void;
  onClose: () => void;
}) {
  const start = rule ?? draft ?? null;
  const [name, setName] = useState(start?.name ?? "");
  const [trigger, setTrigger] = useState<AutomationTriggerDto>(start?.trigger ?? "ISSUE_CREATED");
  const [conditions, setConditions] = useState<AutomationCondition[]>(start?.conditions ?? []);
  const [actions, setActions] = useState<AutomationAction[]>(
    start?.actions.length ? start.actions : [blankAction("SET_PRIORITY", options)],
  );

  const names: NameBook = useMemo(
    () => ({
      statuses: Object.fromEntries(options.statuses.map((s) => [s.id, s.name])),
      users: Object.fromEntries(options.members.map((m) => [m.userId, m.name])),
      labels: options.labelNames,
    }),
    [options],
  );

  // The same sentence the rule list will show, live. A builder that only tells
  // you what you built after you save it is a builder people misconfigure.
  const summary = ruleSentenceText(ruleSentence({ trigger, conditions, actions }, names));

  // Mirrors the server's schema rather than trusting it to explain itself
  // afterwards: an empty selection is a half-configured rule, not "match
  // everything", and a comment action with no text posts nothing.
  const problem = useMemo(() => {
    if (!name.trim()) return "Give the rule a name.";
    if (actions.length === 0) return "Add at least one action.";
    for (const c of conditions) {
      const empty =
        (c.kind === "TYPE_IS" && c.types.length === 0) ||
        (c.kind === "PRIORITY_IS" && c.priorities.length === 0) ||
        (c.kind === "STATUS_CATEGORY_IS" && c.categories.length === 0) ||
        (c.kind === "STATUS_IS" && c.statusIds.length === 0) ||
        (c.kind === "ASSIGNEE_IS" && c.userIds.length === 0) ||
        (c.kind === "HAS_LABEL" && c.labelIds.length === 0);
      if (empty) return `Pick at least one value for “${CONDITION_LABEL[c.kind]}”.`;
    }
    for (const a of actions) {
      if (a.kind === "ADD_COMMENT" && !a.body.trim()) return "Write the comment to post.";
      if (a.kind === "SET_STATUS" && !a.statusId) return "Choose the status to move to.";
      if (a.kind === "NOTIFY" && a.target === "USER" && !a.userId) {
        return "Choose who to notify.";
      }
    }
    return null;
  }, [name, conditions, actions]);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className={cn(WIDE_DIALOG, "flex flex-col gap-5")} closeButton={false}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-1 flex-col gap-3">
            <DialogTitle className={cn("text-lg font-semibold", INK)}>
              {rule ? "Edit rule" : "New rule"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Choose a trigger, optional conditions, and the actions to run.
            </DialogDescription>
            <input
              aria-label="Rule name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder="Escalate incoming bugs"
              className={cn(FIELD, "h-10 w-full rounded-[10px] px-3.5 text-sm font-medium")}
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            title="Close"
            className={cn(ICON_BUTTON, "size-8")}
          >
            <MaterialSymbol name={ms.close} size={20} />
          </button>
        </div>

        <div className="flex flex-col items-start gap-6 md:flex-row">
          <div className="relative flex w-full flex-col gap-4 pl-6 md:w-[540px] md:shrink-0">
            {/* The connector: it is as tall as the cards, so it grows with them. */}
            <span
              aria-hidden
              className="absolute bottom-[22px] left-[7px] top-[22px] w-0.5 bg-[#637AD5]/35"
            />
            <Step word="When">
              <PillSelect
                aria-label="Trigger"
                value={trigger}
                onChange={(e) => setTrigger(e.target.value as AutomationTriggerDto)}
                className="w-full"
                selectClassName="h-9 rounded-lg border border-[#E8EAED] bg-surface pl-3 pr-8 text-[13px] font-medium text-[#0B0D12] dark:border-border dark:text-foreground"
                iconClassName={cn("right-2.5", MUTED)}
                iconSize={18}
              >
                {AUTOMATION_TRIGGERS.map((t) => (
                  <option key={t} value={t}>
                    {TRIGGER_LABEL[t]}
                  </option>
                ))}
              </PillSelect>
            </Step>

            <Step
              word="If"
              count={`${conditions.length} of ${MAX_CONDITIONS_PER_RULE} conditions`}
            >
              {conditions.length === 0 && (
                <p className={cn("text-xs", MUTED)}>
                  No conditions: the rule runs every time. Add one to narrow it.
                </p>
              )}
              {conditions.map((c, i) => (
                <ConditionRow
                  key={i}
                  condition={c}
                  options={options}
                  onChange={(next) => setConditions(conditions.map((x, j) => (j === i ? next : x)))}
                  onRemove={() => setConditions(conditions.filter((_, j) => j !== i))}
                />
              ))}
              <button
                type="button"
                className={LINK_BUTTON}
                disabled={conditions.length >= MAX_CONDITIONS_PER_RULE}
                onClick={() => setConditions([...conditions, blankCondition("TYPE_IS", options)])}
              >
                + Add condition
              </button>
            </Step>

            <Step word="Then" count={`${actions.length} of ${MAX_ACTIONS_PER_RULE} actions`}>
              {actions.map((a, i) => (
                <ActionRow
                  key={i}
                  action={a}
                  options={options}
                  onChange={(next) => setActions(actions.map((x, j) => (j === i ? next : x)))}
                  onRemove={() => setActions(actions.filter((_, j) => j !== i))}
                />
              ))}
              <button
                type="button"
                className={LINK_BUTTON}
                disabled={actions.length >= MAX_ACTIONS_PER_RULE}
                onClick={() => setActions([...actions, blankAction("ADD_COMMENT", options)])}
              >
                + Add action
              </button>
            </Step>
          </div>

          <div className="flex w-full flex-col gap-3 md:w-[260px] md:shrink-0">
            <div className="flex flex-col gap-2 rounded-[14px] bg-[#EEF0FB] p-4 dark:bg-cat-violet-tint">
              <p className="text-xs font-semibold text-[#4B5FBF] dark:text-cat-violet-ink">
                In plain words
              </p>
              {/* Keyed on the text, so each change crossfades in. */}
              <p
                key={summary}
                aria-live="polite"
                className="text-[13px] leading-normal text-[#2E3440] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150 dark:text-foreground-soft"
              >
                {summary}
              </p>
            </div>
            <p className={cn("flex items-start gap-1.5 text-xs leading-[1.4]", MUTED)}>
              <MaterialSymbol name={ms.info} size={15} className="mt-px" />
              Changes a rule makes never trigger another rule.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[#E8EAED] pt-2 dark:border-border">
          {problem && (
            <p role="status" className="mr-auto text-xs font-medium text-[#C2413F] dark:text-danger-text">
              {problem}
            </p>
          )}
          <button type="button" className={GHOST_BUTTON} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className={PRIMARY_BUTTON}
            disabled={Boolean(problem) || saving}
            onClick={() => onSave({ name: name.trim(), trigger, conditions, actions })}
          >
            {rule ? "Save changes" : "Create rule"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
