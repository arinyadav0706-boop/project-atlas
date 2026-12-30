"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { Switch } from "@/shared/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import {
  CardHeader,
  CountPill,
  DIMMABLE,
  GHOST_BUTTON,
  ICON_BUTTON,
  INK,
  MUTED,
  PRIMARY_BUTTON,
  RISE,
  SECONDARY_BUTTON,
  SettingsCard,
  SMALL_DIALOG,
  SWITCH_ON,
  TEXT_INPUT,
  TonePill,
  stagger,
} from "@/shared/components/settings/settings-parts";
import { describeRule, ruleSentence, type NameBook } from "@/features/automations/lib/engine";
import { runTime } from "@/features/automations/lib/run-time";
import type { AutomationRuleDto, AutomationsDto } from "@/features/automations/types/automation.types";
import { MAX_RULES_PER_PROJECT } from "@/features/automations/validation/automation.schemas";
import { RuleBuilder, type BuilderOptions } from "@/features/automations/components/rule-builder";
import {
  OUTCOME,
  RuleSentence,
  SentencePill,
} from "@/features/automations/components/rule-sentence";
import { RunLog } from "@/features/automations/components/run-log";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type { LabelOption } from "@/features/labels/hooks/use-label-search";

// Project → Settings → Automations (31_automations.md §6), drawn as Stitch 23:
// the rule list, with the run log (23c) in the card's place when opened.

/** Above this many rules a filter appears (as Labels and Components do, UI-71). */
const FILTER_FROM = 6;

const TILE = "bg-[#EEF0FB] text-[#4B5FBF] dark:bg-cat-violet-tint dark:text-cat-violet-ink";

export function AutomationsManager({
  projectId,
  members,
  initial,
  statuses,
  labels,
}: {
  projectId: string;
  members: { userId: string; name: string }[];
  initial: AutomationsDto;
  statuses: WorkflowStatusDto[];
  /** The labels the rules use, read by id (17_labels BR-9, FILT-32). */
  labels: LabelOption[];
}) {
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  // The settings nav counts these; a create or delete refreshes it (audit S-1).
  const router = useRouter();
  const [editing, setEditing] = useState<{ rule: AutomationRuleDto | null; draft?: typeof EXAMPLE_RULE } | null>(null);
  // A rule's last-run pill opens the log on that rule (audit S-6).
  const [logRuleId, setLogRuleId] = useState("");
  const [deleting, setDeleting] = useState<AutomationRuleDto | null>(null);
  const [view, setView] = useState<"rules" | "log">("rules");
  const [search, setSearch] = useState("");
  // One clock for every row's "10:18 / Mon 15:02", read once.
  const [now] = useState(() => Date.now());

  // The rules' labels by id, plus each one picked in the builder, so a saved
  // rule's sentence names a label from past the menu's first page.
  const [labelNames, setLabelNames] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(labels.map((l) => [l.id, l.name])),
  );
  const nameLabel = useCallback(
    (label: LabelOption) =>
      setLabelNames((prev) => (prev[label.id] === label.name ? prev : { ...prev, [label.id]: label.name })),
    [],
  );
  const options: BuilderOptions = useMemo(
    () => ({ statuses, members, labelNames, nameLabel }),
    [statuses, members, labelNames, nameLabel],
  );
  const names: NameBook = useMemo(
    () => ({
      statuses: Object.fromEntries(statuses.map((s) => [s.id, s.name])),
      users: Object.fromEntries(members.map((m) => [m.userId, m.name])),
      labels: labelNames,
    }),
    [statuses, members, labelNames],
  );

  const load = useCallback(async () => {
    setData(await apiRequest<AutomationsDto>(`/api/projects/${projectId}/automations`));
  }, [projectId]);

  const mutate = useCallback(
    async (fn: () => Promise<unknown>, success: string) => {
      setBusy(true);
      try {
        await fn();
        await load();
        router.refresh();
        toast.success(success);
        return true;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "That didn't work.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load, router],
  );

  // Optimistic, so the thumb slides and the row dims as it's clicked.
  const toggle = useCallback(
    async (rule: AutomationRuleDto, enabled: boolean) => {
      const previous = data;
      setData({
        ...data,
        rules: data.rules.map((r) => (r.id === rule.id ? { ...r, enabled } : r)),
      });
      try {
        await apiRequest(`/api/projects/${projectId}/automations/${rule.id}`, {
          method: "PATCH",
          body: { enabled },
        });
        toast.success(enabled ? "Rule turned on." : "Rule turned off.");
      } catch (error) {
        setData(previous);
        toast.error(error instanceof Error ? error.message : "That didn't work.");
      }
    },
    [data, projectId],
  );

  const { rules, canManage } = data;

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter(
      (r) =>
        r.name.toLowerCase().includes(q) || describeRule(r, names).toLowerCase().includes(q),
    );
  }, [rules, search, names]);

  if (view === "log") {
    return (
      <RunLog
        key={logRuleId}
        projectId={projectId}
        initialRuleId={logRuleId}
        rules={rules}
        canManage={canManage}
        now={now}
        onBack={() => setView("rules")}
        onEditRule={(ruleId) => {
          const rule = rules.find((r) => r.id === ruleId);
          if (!rule) return;
          setView("rules");
          setEditing({ rule });
        }}
      />
    );
  }

  return (
    <SettingsCard className={RISE}>
      <CardHeader
        icon={ms.bolt_fill1}
        tile={TILE}
        title="Automations"
        titleExtra={
          <CountPill>
            {rules.length} of {MAX_RULES_PER_PROJECT} rules
          </CountPill>
        }
        description="When something happens, if it matches, then do this."
        className="mb-4"
        action={
          <div className="flex shrink-0 items-center gap-2">
            {rules.length > 0 && (
              <button
                type="button"
                className={SECONDARY_BUTTON}
                onClick={() => {
                  setLogRuleId("");
                  setView("log");
                }}
              >
                Run log
              </button>
            )}
            {canManage && (
              <button
                type="button"
                className={cn(PRIMARY_BUTTON, "h-[34px]")}
                disabled={rules.length >= MAX_RULES_PER_PROJECT}
                title={
                  rules.length >= MAX_RULES_PER_PROJECT
                    ? `A project can have ${MAX_RULES_PER_PROJECT} rules.`
                    : undefined
                }
                onClick={() => setEditing({ rule: null })}
              >
                + New rule
              </button>
            )}
          </div>
        }
      />

      {rules.length === 0 ? (
        <EmptyRules onStart={canManage ? () => setEditing({ rule: null, draft: EXAMPLE_RULE }) : undefined} />
      ) : (
        <>
          {rules.length >= FILTER_FROM && (
            <div className="relative mb-3 max-w-xs">
              <MaterialSymbol
                name={ms.search}
                size={16}
                className={cn("pointer-events-none absolute left-3 top-1/2 -translate-y-1/2", MUTED)}
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter rules"
                aria-label="Filter rules"
                className={cn(TEXT_INPUT, "h-[34px] pl-9")}
              />
            </div>
          )}
          <ul aria-label="Rules">
            {shown.length === 0 && (
              <li className={cn("border-t border-[#E8EAED] py-8 text-center text-[13px] dark:border-border", MUTED)}>
                No rule matches “{search.trim()}”.
              </li>
            )}
            {shown.map((rule, i) => (
              <li
                key={rule.id}
                style={stagger(i, 30)}
                className={cn(
                  "flex items-center justify-between gap-4 border-t border-[#E8EAED] py-4 dark:border-border",
                  RISE,
                  DIMMABLE,
                  !rule.enabled && "opacity-60",
                )}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <Switch
                    size="sm"
                    checked={rule.enabled}
                    disabled={!canManage}
                    aria-label={`${rule.name}: ${rule.enabled ? "on" : "off"}`}
                    className={cn(rule.enabled && SWITCH_ON, !canManage && "disabled:cursor-default disabled:opacity-[.45]")}
                    onCheckedChange={(enabled) => void toggle(rule, enabled)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center gap-2">
                      <span className={cn("truncate text-sm font-semibold", INK)}>{rule.name}</span>
                      {rule.broken && <TonePill tone="coral">Needs fixing</TonePill>}
                    </div>
                    {rule.broken ? (
                      <p className="text-[13px] text-[#C2413F] dark:text-danger-text">
                        This rule {rule.broken}. {canManage ? "Edit it to fix." : "A project lead can fix it."}
                      </p>
                    ) : (
                      <RuleSentence parts={ruleSentence(rule, names)} />
                    )}
                  </div>
                </div>
                <div className="flex w-[260px] shrink-0 items-center gap-3">
                  {rule.lastRun ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLogRuleId(rule.id);
                        setView("log");
                      }}
                      title={`${new Date(rule.lastRun.createdAt).toLocaleString()} — open this rule's runs`}
                      aria-label={`Runs of ${rule.name} — last: ${OUTCOME[rule.lastRun.outcome].label}`}
                      className="flex flex-1 items-center gap-3 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus [&:hover_.when]:underline"
                    >
                      <span className="flex w-[76px] justify-start">
                        <TonePill tone={OUTCOME[rule.lastRun.outcome].tone}>{OUTCOME[rule.lastRun.outcome].label}</TonePill>
                      </span>
                      <span
                        className={cn("when flex-1 whitespace-nowrap text-right text-xs tabular-nums", MUTED)}
                        // The server and the browser read the clock a moment apart.
                        suppressHydrationWarning
                      >
                        {runTime(rule.lastRun.createdAt, now, "list")}
                      </span>
                    </button>
                  ) : (
                    <>
                      <span className="w-[76px]" />
                      <span className={cn("flex-1 whitespace-nowrap text-right text-xs tabular-nums", MUTED)}>Not run yet</span>
                    </>
                  )}
                  {canManage && (
                    <>
                      <button
                        type="button"
                        className={cn(ICON_BUTTON, "size-7")}
                        aria-label={`Edit ${rule.name}`}
                        title="Edit"
                        onClick={() => setEditing({ rule })}
                      >
                        <MaterialSymbol name={ms.edit} size={17} />
                      </button>
                      <button
                        type="button"
                        className={cn(ICON_BUTTON, "size-7")}
                        aria-label={`Delete ${rule.name}`}
                        title="Delete"
                        onClick={() => setDeleting(rule)}
                      >
                        <MaterialSymbol name={ms.delete} size={17} />
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p
            className={cn(
              "mt-3 flex items-center gap-1.5 border-t border-[#E8EAED] pt-3 text-xs dark:border-border",
              MUTED,
            )}
          >
            <MaterialSymbol name={ms.info} size={15} />
            Changes a rule makes never trigger another rule.
          </p>
        </>
      )}

      {editing && (
        <RuleBuilder
          key={editing.rule?.id ?? (editing.draft ? "example" : "new")}
          open
          rule={editing.rule}
          draft={editing.draft}
          options={options}
          saving={busy}
          onClose={() => setEditing(null)}
          onSave={(input) => {
            const target = editing.rule;
            void mutate(
              () =>
                target
                  ? apiRequest(`/api/projects/${projectId}/automations/${target.id}`, {
                      method: "PATCH",
                      body: input,
                    })
                  : apiRequest(`/api/projects/${projectId}/automations`, {
                      method: "POST",
                      body: { ...input, enabled: true },
                    }),
              target ? "Rule updated." : "Rule created.",
            ).then((ok) => ok && setEditing(null));
          }}
        />
      )}

      <Dialog open={deleting !== null} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent className={SMALL_DIALOG}>
          <DialogTitle>Delete “{deleting?.name}”?</DialogTitle>
          <DialogDescription>
            It stops running straight away. Its past runs stay in the run log.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={GHOST_BUTTON} onClick={() => setDeleting(null)} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              className="inline-flex h-9 items-center justify-center rounded-full bg-[#C2413F] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#A93533] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
              onClick={() => {
                const target = deleting;
                if (!target) return;
                void mutate(
                  () =>
                    apiRequest(`/api/projects/${projectId}/automations/${target.id}`, {
                      method: "DELETE",
                    }),
                  "Rule deleted.",
                ).then((ok) => ok && setDeleting(null));
              }}
            >
              Delete rule
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </SettingsCard>
  );
}

/** Stitch 23g. */
// The empty state's example, as a rule the builder can open (audit S-7):
// every part of the sentence is something a rule can do.
const EXAMPLE_RULE: Pick<AutomationRuleDto, "name" | "trigger" | "conditions" | "actions"> = {
  name: "Triage new Highest bugs",
  trigger: "ISSUE_CREATED",
  conditions: [
    { kind: "TYPE_IS", types: ["BUG"] },
    { kind: "PRIORITY_IS", priorities: ["HIGHEST"] },
  ],
  actions: [
    {
      kind: "ADD_COMMENT",
      body: "Triage checklist:\n- Reproduce it and note the steps\n- Note the affected version\n- Link any related issues",
    },
    { kind: "NOTIFY", target: "REPORTER" },
  ],
};

function EmptyRules({ onStart }: { onStart?: () => void }) {
  return (
    <div className="flex h-60 flex-col items-center justify-center border-t border-[#E8EAED] px-4 py-6 text-center dark:border-border">
      <div className="mb-3.5 flex size-14 items-center justify-center rounded-[14px] bg-[#EEF0FB] text-[#637AD5] dark:bg-cat-violet-tint dark:text-cat-violet-ink">
        <MaterialSymbol name={ms.bolt_fill1} size={26} />
      </div>
      <h3 className={cn("mb-1.5 text-[15px] font-semibold", INK)}>Let the project do its own admin</h3>
      <p className={cn("mb-3.5 max-w-[460px] text-[13px] leading-[1.45]", MUTED)}>
        A rule watches for one thing — an issue created, a status change — checks what you
        tell it to, and acts.
      </p>
      <p className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-[#E8EAED] bg-[#F8F9FA] px-3.5 py-1.5 text-xs text-[#2E3440] dark:border-border dark:bg-surface-sunken dark:text-foreground-soft">
        <SentencePill word="When" />
        <span>a bug is created,</span>
        <SentencePill word="If" />
        <span>priority is Highest,</span>
        <SentencePill word="Then" />
        <span>post the triage checklist and notify the reporter.</span>
      </p>
      {onStart && (
        <button type="button" className={cn(SECONDARY_BUTTON, "mt-3.5")} onClick={onStart}>
          Start from this example
        </button>
      )}
    </div>
  );
}
