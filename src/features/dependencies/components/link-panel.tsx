"use client";

import { useEffect, useRef, useState } from "react";
import { LINKS_ANCHOR } from "@/features/issues/lib/issue-drawer-url";
import { IssueLink } from "@/features/issues/components/detail/issue-link";
import { useIssueRefresh } from "@/features/issues/components/detail/issue-refresh";
import { useIssueSurface } from "@/features/issues/components/detail/issue-surface";
import { EyeOff, X } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { cn } from "@/shared/lib/utils";
import {
  statusPillClass,
  TYPE_META,
  TypeIcon,
} from "@/features/issues/components/issue-list-parts";
import {
  DRAWER_SECTION_LABEL,
  DRAWER_TYPE_ICON,
  SECTION_ACTION,
  SectionLabel,
} from "@/features/issues/components/detail/detail-ui";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  RELATION_LABEL,
  RELATION_ORDER,
  type IssueLinkDto,
  type LinkRelationDto,
} from "@/features/dependencies/types/dependency.types";

// Linked issues (27_dependencies.md §5).
//
// Grouped by the SENTENCE the relationship makes — "Blocked by", "Blocks",
// "Relates to" — not by an arrow glyph the reader has to decode. "Blocked by"
// is first because what is in your way is the reason anybody opens this panel.

/** 04_issues BR-15: at most five rows before "View all". */
const SHOWN = 5;

/** The five sentences, as the five things you can pick when adding one. */
const ADD_OPTIONS: { relation: LinkRelationDto; type: string; direction: string }[] = [
  { relation: "IS_BLOCKED_BY", type: "BLOCKS", direction: "inward" },
  { relation: "BLOCKS", type: "BLOCKS", direction: "outward" },
  { relation: "RELATES_TO", type: "RELATES_TO", direction: "outward" },
  { relation: "DUPLICATES", type: "DUPLICATES", direction: "outward" },
  { relation: "IS_DUPLICATED_BY", type: "DUPLICATES", direction: "inward" },
];

export function LinkPanel({
  issueId,
  links,
  canEdit,
}: {
  issueId: string;
  links: IssueLinkDto[];
  canEdit: boolean;
}) {
  const refresh = useIssueRefresh();
  const drawer = useIssueSurface() === "drawer";
  const [adding, setAdding] = useState(false);
  const [relation, setRelation] = useState<LinkRelationDto>("IS_BLOCKED_BY");
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  // A board card's "Blocked by N" opens the issue here (audit P-14): the
  // blockers are this list, so it is what that chip points at.
  useEffect(() => {
    if (window.location.hash === `#${LINKS_ANCHOR}`) {
      sectionRef.current?.scrollIntoView({ block: "start" });
    }
  }, []);

  async function add() {
    const typed = key.trim();
    if (!typed || saving) return;
    const option = ADD_OPTIONS.find((o) => o.relation === relation)!;
    setSaving(true);
    try {
      await apiRequest(`/api/issues/${issueId}/links`, {
        method: "POST",
        body: { type: option.type, direction: option.direction, targetKey: typed },
      });
      setKey("");
      setAdding(false);
      void refresh();
    } catch (error) {
      // The cycle refusal names the whole loop, so it is worth the room.
      toast.error(error instanceof Error ? error.message : "Couldn't link those issues.", {
        duration: 8000,
      });
    } finally {
      setSaving(false);
    }
  }

  async function remove(link: IssueLinkDto) {
    try {
      await apiRequest(`/api/issue-links/${link.id}`, { method: "DELETE" });
      void refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't remove the link.");
    }
  }

  const grouped = RELATION_ORDER.map((r) => ({
    relation: r,
    items: links.filter((l) => l.relation === r),
  })).filter((g) => g.items.length > 0);

  // Nothing to show and nothing to do — stay out of the way entirely.
  if (grouped.length === 0 && !canEdit) return null;

  // 04_issues BR-15: at most five rows, the rest behind "View all". Taken in
  // group order, so "Blocked by" is never the part that is cut.
  const cap = expanded ? links.length : SHOWN;
  const visible = grouped
    .map((g, i) => {
      const before = grouped.slice(0, i).reduce((n, x) => n + x.items.length, 0);
      return { ...g, items: g.items.slice(0, Math.max(0, cap - before)) };
    })
    .filter((g) => g.items.length > 0);
  const shownCount = visible.reduce((n, g) => n + g.items.length, 0);

  return (
    <section
      ref={sectionRef}
      id={LINKS_ANCHOR}
      aria-labelledby="links-heading"
      className={cn("flex flex-col", drawer ? "gap-2.5" : "gap-3")}
    >
      <div className="flex items-center justify-between gap-3">
        <SectionLabel className={drawer ? DRAWER_SECTION_LABEL : undefined}>
          <span id="links-heading">Linked issues</span>
        </SectionLabel>
        <div className="flex items-center gap-3">
          {links.length > 0 && (
            <span className="text-[12px] text-hint">
              Showing {shownCount} of {links.length}
            </span>
          )}
          {links.length > SHOWN && (
            <button type="button" className={SECTION_ACTION} onClick={() => setExpanded((e) => !e)}>
              {expanded ? "Show fewer" : "View all"}
            </button>
          )}
          {canEdit && !adding && (
            <button
              type="button"
              className={cn(SECTION_ACTION, drawer && "flex items-center gap-1")}
              onClick={() => setAdding(true)}
            >
              {drawer ? (
                <>
                  <MaterialSymbol name={ms.add} size={14} />
                  Link issue
                </>
              ) : (
                "+ Link issue"
              )}
            </button>
          )}
        </div>
      </div>

      {grouped.length === 0 && !adding && (
        <p className="text-[13px] text-muted-foreground">
          Nothing linked yet. Record what this is waiting on, or what it duplicates.
        </p>
      )}

      {visible.map((group) => (
        <div
          key={group.relation}
          className={cn("flex flex-col", drawer ? "gap-1" : "gap-1.5")}
        >
          <h3
            className={cn(
              "text-[11px] uppercase",
              drawer ? "tracking-[0.02em]" : "tracking-[0.06em]",
              // What is in your way is the reason anybody opens this panel.
              group.relation === "IS_BLOCKED_BY"
                ? cn("text-danger-ink", drawer ? "font-semibold" : "font-bold")
                : "font-semibold text-muted-foreground",
            )}
          >
            {RELATION_LABEL[group.relation]}
          </h3>
          <ul className={cn("flex flex-col", drawer ? "gap-1" : "gap-1.5")}>
            {group.items.map((link) => (
              <li
                key={link.id}
                className={cn(
                  "group/link flex items-center gap-2 border",
                  // Stitch 10's rows are tighter, on a fill; a blocker's is red.
                  drawer
                    ? group.relation === "IS_BLOCKED_BY"
                      ? "rounded-lg border-[#FFE3E3] bg-[#FFFBFB] px-2.5 py-[7px] dark:border-danger-line dark:bg-danger-tint"
                      : "rounded-lg border-border bg-surface-sunken px-2.5 py-[7px]"
                    : "rounded-[10px] border-border bg-surface px-3.5 py-2.5",
                )}
              >
                <Row link={link} />
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => remove(link)}
                    aria-label={`Remove link to ${link.issue.restricted ? "a restricted issue" : link.issue.key}`}
                    className="shrink-0 rounded-lg p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-danger-ink focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus group-hover/link:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}

      {canEdit && adding && (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={relation}
            onValueChange={(v) => setRelation(v as LinkRelationDto)}
          >
            <SelectTrigger aria-label="Relationship" className="w-auto min-w-[10rem]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ADD_OPTIONS.map((o) => (
                <SelectItem key={o.relation} value={o.relation}>
                  {RELATION_LABEL[o.relation]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            autoFocus
            value={key}
            // A key, not a search box: people know the key of the thing that is
            // blocking them, and typing "VWP-42" is faster than any picker.
            // A cross-project search is the follow-up (backlog DEP-3).
            placeholder="Issue key, e.g. VWP-42"
            aria-label="Issue key to link"
            className="w-52"
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void add();
              if (e.key === "Escape") setAdding(false);
            }}
          />
          <Button size="sm" onClick={add} loading={saving} disabled={!key.trim()}>
            Link
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAdding(false)} disabled={saving}>
            Cancel
          </Button>
        </div>
      )}
    </section>
  );
}

function Row({ link }: { link: IssueLinkDto }) {
  const drawer = useIssueSurface() === "drawer";
  // BR-6: the link is real and shown, the issue behind it is not described.
  // Dropping the row instead would make "nothing is blocking this" a lie.
  if (link.issue.restricted) {
    return (
      <span className="flex min-w-0 flex-1 items-center gap-2.5 text-[13px] text-muted-foreground">
        <EyeOff className="h-4 w-4 shrink-0" />
        <span className="italic">An issue in a project you can&apos;t access</span>
      </span>
    );
  }

  const issue = link.issue;
  return (
    <IssueLink
      projectId={issue.projectId}
      issueId={issue.id}
      issueKey={issue.key}
      className={cn(
        "flex min-w-0 flex-1 items-center focus-visible:outline-none focus-visible:underline",
        drawer ? "gap-1.5" : "gap-2.5",
      )}
    >
      {drawer ? (
        <span title={TYPE_META[issue.type].label} className={cn("inline-flex shrink-0", TYPE_META[issue.type].tone)}>
          <MaterialSymbol name={DRAWER_TYPE_ICON[issue.type]} size={14} />
          <span className="sr-only">{TYPE_META[issue.type].label}</span>
        </span>
      ) : (
        <TypeIcon type={issue.type} />
      )}
      {/* Stitch 10 keeps the key grey and regular; Stitch 11 makes it the link blue. */}
      <span
        className={cn(
          "shrink-0 font-mono",
          drawer ? "text-[11px] text-muted-foreground" : "text-[12px] font-medium text-accent",
        )}
      >
        {issue.key}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate font-medium text-foreground",
          drawer ? "text-[12px]" : "text-[13px]",
        )}
      >
        {issue.title}
      </span>
      <span
        className={cn(
          "shrink-0 font-semibold",
          drawer ? "rounded px-1.5 py-px text-[10px]" : "rounded-[6px] px-2 py-0.5 text-[11px]",
          statusPillClass(issue.workflowStatus.color),
        )}
      >
        {issue.workflowStatus.name}
      </span>
    </IssueLink>
  );
}
