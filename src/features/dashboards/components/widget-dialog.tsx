"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { cn } from "@/shared/lib/utils";
import { CustomFieldFilters } from "@/features/custom-fields/components/custom-field-filters";
import type { CustomFieldDefinitionDto } from "@/features/custom-fields/types/custom-field.types";
import {
  IssueFilterBar,
  type ProjectOption,
} from "@/features/saved-views/components/issue-filter-bar";
import type { SavedViewDto } from "@/features/saved-views/types/saved-view.types";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { ISSUE_SORTS, type IssueSortDto } from "@/features/issues/types/issue-sort.types";
import { SORT_PHRASE } from "@/features/dashboards/lib/describe-widget";
import { MAX_WIDGETS, MAX_WIDGET_TITLE } from "@/features/dashboards/validation/dashboard.schemas";
import type {
  BreakdownByDto,
  DashboardWidgetDto,
  WidgetTypeDto,
  WidgetWidthDto,
} from "@/features/dashboards/types/dashboard.types";

// Add or edit one card (25_dashboards §5, Stitch 17c).
//
// The source is an explicit either/or — a filter you build here, or a saved
// view read live — because BR-4 says a card carries one, not both. Making it a
// choice in the UI is what stops someone setting a filter, pointing at a view,
// and then wondering which one won.

const TYPES: { value: WidgetTypeDto; label: string; icon: MaterialSymbolName }[] = [
  { value: "STAT", label: "Number", icon: "tag" },
  { value: "BREAKDOWN", label: "Breakdown", icon: "bar_chart" },
  { value: "LIST", label: "List", icon: "format_list_bulleted" },
];

const WIDTHS: { value: WidgetWidthDto; label: string; hint: string }[] = [
  { value: "SMALL", label: "Small", hint: "Small = 1 of 3 columns" },
  { value: "MEDIUM", label: "Medium", hint: "Medium = 2 of 3 columns" },
  { value: "LARGE", label: "Large", hint: "Large = the full width" },
];

const BREAKDOWNS: { value: BreakdownByDto; label: string }[] = [
  { value: "STATUS", label: "Status" },
  { value: "PRIORITY", label: "Priority" },
  { value: "TYPE", label: "Type" },
  { value: "ASSIGNEE", label: "Assignee" },
];

/** What the dialog hands back — no id yet when the card is new. */
export interface WidgetDraft {
  id?: string;
  title: string;
  type: WidgetTypeDto;
  width: WidgetWidthDto;
  filter: IssueFilter;
  savedViewId: string | null;
  breakdownBy: BreakdownByDto | null;
  sort: IssueSortDto | null;
}

const BLANK: WidgetDraft = {
  title: "",
  type: "STAT",
  width: "SMALL",
  filter: {},
  savedViewId: null,
  breakdownBy: null,
  sort: null,
};

const FIELD_LABEL = "mb-1.5 block text-[12px] font-semibold text-foreground-soft";
const PILL_FIELD =
  "h-10 w-full rounded-full border border-border bg-surface px-4 text-[13px] text-foreground";
/** Stitch 17c's chevron is Material's expand_more; the shared trigger's lucide
 *  one (always its last child) is hidden in favour of it. */
const SELECT_FIELD = cn(PILL_FIELD, "[&>svg:last-child]:hidden");

function Chevron() {
  return <MaterialSymbol name="expand_more" size={18} className="text-muted-foreground" />;
}

export function WidgetDialog({
  open,
  onOpenChange,
  widget,
  cardCount,
  projects,
  currentUserId,
  savedViews,
  filterableFields,
  onSave,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null adds a new card; a widget edits that one. */
  widget: DashboardWidgetDto | null;
  /** Cards on the dashboard now, for "7 of 12 cards". */
  cardCount: number;
  projects: ProjectOption[];
  currentUserId: string;
  savedViews: SavedViewDto[];
  filterableFields: CustomFieldDefinitionDto[];
  onSave: (draft: WidgetDraft) => void;
  onDelete?: () => void;
}) {
  const [draft, setDraft] = useState<WidgetDraft>(BLANK);
  const [source, setSource] = useState<"filter" | "view">("filter");

  // Seed each time it opens, so cancelling then reopening does not show the
  // abandoned attempt.
  useEffect(() => {
    if (!open) return;
    setDraft(
      widget
        ? {
            id: widget.id,
            title: widget.title,
            type: widget.type,
            width: widget.width,
            filter: widget.filter,
            savedViewId: widget.savedViewId,
            breakdownBy: widget.breakdownBy,
            sort: widget.sort,
          }
        : BLANK,
    );
    setSource(widget?.savedViewId ? "view" : "filter");
  }, [open, widget]);

  function patch(next: Partial<WidgetDraft>) {
    setDraft((prev) => ({ ...prev, ...next }));
  }

  const trimmed = draft.title.trim();
  const valid =
    trimmed.length > 0 &&
    trimmed.length <= MAX_WIDGET_TITLE &&
    (draft.type === "BREAKDOWN" ? Boolean(draft.breakdownBy) : true) &&
    (source === "view" ? Boolean(draft.savedViewId) : true);

  function submit() {
    if (!valid) return;
    onSave({
      ...draft,
      title: trimmed,
      // The unchosen source is cleared here rather than left to the server, so
      // what the dialog showed is exactly what gets stored.
      savedViewId: source === "view" ? draft.savedViewId : null,
      filter: source === "view" ? {} : draft.filter,
      breakdownBy: draft.type === "BREAKDOWN" ? draft.breakdownBy : null,
      // A saved-view list follows the view's order (BR-13).
      sort: draft.type === "LIST" && source === "filter" ? draft.sort : null,
    });
    onOpenChange(false);
  }

  const count = widget ? cardCount : cardCount + 1;
  const width = WIDTHS.find((w) => w.value === draft.width) ?? WIDTHS[0]!;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(16,24,40,0.24)]"
        className="flex max-h-[90vh] max-w-[560px] flex-col gap-4 rounded-[28px] border-0 bg-surface p-6 shadow-[0_24px_48px_rgba(16,24,40,0.16)]"
      >
        <div className="flex items-center justify-between">
          <DialogTitle className="text-[18px] leading-normal tracking-normal">
            {widget ? "Edit card" : "Add card"}
          </DialogTitle>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            // Stitch's 20px glyph sits on a 27px line; the wider box is the hit area.
            className="-mr-1 inline-flex h-[27px] w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <MaterialSymbol name="close" size={20} />
          </button>
        </div>
        <DialogDescription className="sr-only">
          A card is a saved question about your issues. Everyone who opens this
          dashboard still sees only the projects they belong to.
        </DialogDescription>

        <div className="-mx-1 flex min-h-0 flex-col gap-4 overflow-y-auto px-1">
          <div>
            <span className={FIELD_LABEL} id="widget-type-label">Type</span>
            <Segmented
              labelledBy="widget-type-label"
              value={draft.type}
              options={TYPES}
              onChange={(type) =>
                patch({
                  type,
                  breakdownBy: type === "BREAKDOWN" ? (draft.breakdownBy ?? "STATUS") : null,
                  // A breakdown or a list needs room; a number does not.
                  width: type === "STAT" ? "SMALL" : draft.width === "SMALL" ? "MEDIUM" : draft.width,
                })
              }
            />
          </div>

          <div>
            <label htmlFor="widget-title" className={FIELD_LABEL}>Title</label>
            <input
              id="widget-title"
              value={draft.title}
              autoFocus
              maxLength={MAX_WIDGET_TITLE}
              placeholder="Open bugs"
              onChange={(e) => patch({ title: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") submit();
              }}
              className={cn(PILL_FIELD, "outline-none transition-colors placeholder:text-hint focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus/30")}
            />
          </div>

          <div>
            <span className={FIELD_LABEL} id="widget-size-label">Size</span>
            <Segmented
              labelledBy="widget-size-label"
              value={draft.width}
              options={WIDTHS}
              onChange={(w) => patch({ width: w })}
            />
            <p className="mt-1.5 text-[12px] text-muted-foreground">{width.hint}</p>
          </div>

          {draft.type === "BREAKDOWN" && (
            <div>
              <label htmlFor="widget-breakdown" className={FIELD_LABEL}>Break down by</label>
              <Select
                value={draft.breakdownBy ?? "STATUS"}
                onValueChange={(v) => patch({ breakdownBy: v as BreakdownByDto })}
              >
                <SelectTrigger id="widget-breakdown" className={SELECT_FIELD}>
                  <SelectValue />
                  <Chevron />
                </SelectTrigger>
                <SelectContent>
                  {BREAKDOWNS.map((b) => (
                    <SelectItem key={b.value} value={b.value}>
                      {b.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {draft.type === "LIST" && source === "filter" && (
            <div>
              <label htmlFor="widget-sort" className={FIELD_LABEL}>Sort</label>
              <Select
                value={draft.sort ?? "UPDATED_DESC"}
                onValueChange={(v) => patch({ sort: v === "UPDATED_DESC" ? null : (v as IssueSortDto) })}
              >
                <SelectTrigger id="widget-sort" className={SELECT_FIELD}>
                  <SelectValue />
                  <Chevron />
                </SelectTrigger>
                <SelectContent>
                  {ISSUE_SORTS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {SORT_PHRASE[value].charAt(0).toUpperCase() + SORT_PHRASE[value].slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div>
            <span className={FIELD_LABEL} id="widget-source-label">Source</span>
            <div role="radiogroup" aria-labelledby="widget-source-label" className="grid grid-cols-2 gap-3">
              <SourceCard
                active={source === "filter"}
                onClick={() => setSource("filter")}
                icon="filter_alt"
                title="Build a filter"
                hint="Pick projects, types, statuses…"
              />
              <SourceCard
                active={source === "view"}
                onClick={() => setSource("view")}
                icon="bookmark"
                title="Use a saved view"
                hint="Stays in sync when the view changes"
              />
            </div>

            <div className="mt-2.5">
              {source === "view" ? (
                savedViews.length === 0 ? (
                  <p className="rounded-2xl bg-muted px-4 py-3 text-[13px] text-muted-foreground">
                    You have no saved views yet. Save one from the Issues page, or
                    build a filter here instead.
                  </p>
                ) : (
                  <Select
                    value={draft.savedViewId ?? ""}
                    onValueChange={(v) => patch({ savedViewId: v })}
                  >
                    <SelectTrigger aria-label="Saved view" className={SELECT_FIELD}>
                      <SelectValue placeholder="Choose a view…" />
                      <Chevron />
                    </SelectTrigger>
                    <SelectContent>
                      {savedViews.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          <span className="flex items-center gap-2">
                            {v.name}
                            {v.visibility === "SHARED" && (
                              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                Shared
                              </span>
                            )}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )
              ) : (
                <div className="space-y-3">
                  <IssueFilterBar
                    filter={draft.filter}
                    projects={projects}
                    currentUserId={currentUserId}
                    onChange={(filter) => patch({ filter })}
                  />
                  <CustomFieldFilters
                    fields={filterableFields}
                    predicates={draft.filter.customFields ?? []}
                    onChange={(customFields) =>
                      patch({
                        filter: {
                          ...draft.filter,
                          customFields: customFields.length ? customFields : undefined,
                        },
                      })
                    }
                  />
                </div>
              )}
            </div>
          </div>

          <p className="text-[12px] tabular-nums text-muted-foreground">
            {count} of {MAX_WIDGETS} cards on this dashboard
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3">
          {onDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete();
                onOpenChange(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-full text-[13px] font-semibold text-danger-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <MaterialSymbol name="delete" size={18} />
              Remove card
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="rounded-full text-[13px] font-semibold text-foreground-soft"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            {/* Stitch 17c's Save is flat eagle blue, not the gradient primary.
                Only while enabled: disabled, Button swaps to its grey look. */}
            <Button
              className={cn(
                "rounded-full px-[18px]",
                valid && "bg-eagle bg-none shadow-none hover:bg-eagle-hover",
              )}
              onClick={submit}
              disabled={!valid}
            >
              {widget ? "Save card" : "Add card"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Stitch 17c's 40px track: the choice is a white pill. A radio group, so a
 *  screen reader says "2 of 3" and the arrow keys move. */
function Segmented<T extends string>({
  labelledBy,
  value,
  options,
  onChange,
}: {
  labelledBy: string;
  value: T;
  options: readonly { value: T; label: string; icon?: MaterialSymbolName }[];
  onChange: (value: T) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  }
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex h-10 gap-1 rounded-full bg-muted p-[3px]">
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              active
                ? "bg-surface font-semibold text-foreground shadow-[0_1px_2px_rgba(11,13,18,0.08)]"
                : "font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            {option.icon && <MaterialSymbol name={option.icon} size={16} />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function SourceCard({
  active,
  onClick,
  icon,
  title,
  hint,
}: {
  active: boolean;
  onClick: () => void;
  icon: "filter_alt" | "bookmark";
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex flex-col gap-1 rounded-2xl text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        active
          ? "border-2 border-eagle bg-[#F5F9FF] p-[13px] dark:bg-accent-tint"
          : "border border-border bg-surface p-3.5 hover:bg-muted",
      )}
    >
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
        <span className={active ? "text-eagle" : "text-muted-foreground"}>
          <MaterialSymbol name={active && icon === "bookmark" ? "bookmark:fill=1" : icon} size={18} />
        </span>
        {title}
      </span>
      <span className="text-[12px] leading-[1.4] text-muted-foreground">{hint}</span>
    </button>
  );
}
