"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import Link from "next/link";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { DASH, TimesheetCell } from "@/features/timesheets/components/timesheet-cell";
import { MENU_ITEM, POPOVER } from "@/features/timesheets/components/timesheet-parts";
import { dayHeading, dayLong, minutesLabel } from "@/features/timesheets/lib/format";
import { cn } from "@/shared/lib/utils";
import type { TimesheetDayDto, TimesheetRowDto } from "@/features/timesheets/types/timesheet.types";

// The week grid (37_timesheets §5.3), ported from Stitch 21's table. Plain
// table semantics so a screen reader can move by row and column; overtime is
// a number in the header, the coral tint only supports it.

export type RowAction = "edit" | "pin" | "unpin" | "duplicate" | "up" | "down" | "remove";

export function rowDomId(rowId: string): string {
  return `ts-row-${rowId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

// Column tints: the overtime day (Stitch #FFF8F8), then weekends (#F8F9FA).
function columnTint(day: TimesheetDayDto | undefined): string {
  if (!day) return "";
  if (day.overtime) return "bg-[#FFF8F8] dark:bg-[color-mix(in_srgb,#E8706E_7%,transparent)]";
  if (day.kind === "WEEKEND") return "bg-surface-sunken";
  return "";
}

function RowIcon({ row }: { row: TimesheetRowDto }) {
  const tile = "flex size-7 shrink-0 items-center justify-center rounded-lg";
  if (row.kind === "ISSUE") {
    return (
      <span aria-label="Issue" role="img" className={cn(tile, "bg-accent-tint text-brand")}>
        <MaterialSymbol name={ms.check_box_fill1} size={16} />
      </span>
    );
  }
  // Stitch draws Internal with a briefcase and every other category with people.
  const internal = row.activity?.categoryName === "Internal";
  return (
    <span aria-label="Activity" role="img" className={cn(tile, "bg-warning-tint text-[#EF6200] dark:text-[#FF9F5A]")}>
      <MaterialSymbol name={internal ? ms.work_outline_fill1 : ms.group_fill1} size={16} />
    </span>
  );
}

function issueHref(issue: NonNullable<TimesheetRowDto["issue"]>): string {
  return `/projects/${issue.projectId}/issues/${issue.id}`;
}

function rowText(row: TimesheetRowDto): { key: string | null; title: string; sub: string } {
  if (row.issue) {
    return { key: row.issue.key, title: row.issue.title, sub: row.issue.projectName };
  }
  const tags = [row.project?.name, row.client?.name].filter(Boolean);
  return { key: null, title: row.activity?.name ?? "Activity", sub: ["Activity", ...tags].join(" · ") };
}

export function TimesheetGrid({
  rows,
  days,
  canEdit,
  canOverrideBillable,
  highlightRowId,
  compact = false,
  emptyState,
  onSaveCell,
  onToggleBillable,
  onRowAction,
  selectable,
  selected,
  onToggleSelected,
  onToggleAll,
}: {
  rows: TimesheetRowDto[];
  days: TimesheetDayDto[];
  canEdit: boolean;
  canOverrideBillable: boolean;
  highlightRowId: string | null;
  // 21b: the narrower grid beside the submit panel.
  compact?: boolean;
  // 21f: drawn under the header row when there are no rows.
  emptyState?: React.ReactNode;
  onSaveCell?: (row: TimesheetRowDto, date: string, duration: string, note?: string | null) => Promise<boolean>;
  onToggleBillable?: (row: TimesheetRowDto) => void;
  onRowAction?: (row: TimesheetRowDto, action: RowAction) => void;
  // Approver mode (21h): pick lines to return.
  selectable?: boolean;
  selected?: ReadonlySet<string>;
  onToggleSelected?: (rowId: string) => void;
  onToggleAll?: () => void;
}) {
  const weekTotal = rows.reduce((s, r) => s + r.totalMinutes, 0);
  const anyOvertime = days.some((d) => d.overtime);
  const actions = Boolean(onRowAction);
  const selectableIds = rows.filter((r) => r.id).map((r) => r.id!);
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selected?.has(id));

  const pad = compact ? "px-2.5" : "px-3";
  const totalPad = actions ? (compact ? "px-2.5" : "px-3") : "pl-2 pr-4";

  return (
    <table
      className={cn(
        "w-full table-fixed border-collapse tabular-nums",
        compact ? "min-w-[840px]" : "min-w-[960px]",
      )}
    >
      <colgroup>
        {selectable && <col className="w-10" />}
        <col className={selectable ? "w-[38px]" : compact ? "w-8" : "w-[42px]"} />
        <col className={compact ? "w-[262px]" : undefined} />
        <col className={compact ? "w-8" : "w-11"} />
        {days.map((d) => (
          <col key={d.date} className={compact ? "w-[55px]" : "w-[78px]"} />
        ))}
        <col className={actions ? (compact ? "w-[84px]" : "w-20") : "w-[84px]"} />
        {actions && <col className={compact ? "w-10" : "w-11"} />}
      </colgroup>
      <thead>
        <tr
          className={cn(
            "border-b border-line bg-surface-sunken text-[12px] font-semibold uppercase text-muted-foreground",
            anyOvertime ? "h-[68px]" : "h-14",
          )}
        >
          {selectable && (
            <th scope="col" className="px-1 text-center">
              <Checkbox label="Select all lines" checked={allSelected} onChange={() => onToggleAll?.()} />
            </th>
          )}
          <th scope="col" className={cn("text-center", selectable || compact ? "px-1" : "px-2")}>
            #
          </th>
          <th scope="col" className={cn("text-left", pad)}>
            Work item
          </th>
          <th scope="col" className="px-1 text-center">
            <span aria-hidden>$</span>
            <span className="sr-only">Billable</span>
          </th>
          {days.map((day) => {
            const h = dayHeading(day.date);
            const note =
              day.kind === "LEAVE" ? (day.label ?? "Leave") : day.kind === "HOLIDAY" ? (day.label ?? "Holiday") : null;
            return (
              <th
                key={day.date}
                scope="col"
                className={cn("text-center leading-tight", compact ? "px-0.5" : "px-1", columnTint(day))}
                title={day.overtime ? `${minutesLabel(day.totalMinutes)} logged — ${minutesLabel(day.overtimeMinutes)} over the overtime threshold` : (day.label ?? undefined)}
              >
                <div>{h.weekday}</div>
                <div className="text-[11px] font-medium">{h.day}</div>
                {day.overtime && (
                  <div className="mt-0.5">
                    <span className="inline-block whitespace-nowrap rounded-full bg-[#FDECEB] px-1.5 py-px text-[10px] font-semibold normal-case text-[#BA4648] dark:bg-[#3D1D1D] dark:text-[#F4A3A1]">
                      {/* What is over, not the day's total (audit T-6). */}
                      +{minutesLabel(day.overtimeMinutes)}
                      <span className="sr-only"> overtime ({minutesLabel(day.totalMinutes)} logged)</span>
                    </span>
                  </div>
                )}
                {note && <div className="truncate text-[10px] font-medium normal-case">{note}</div>}
              </th>
            );
          })}
          <th scope="col" className={cn("whitespace-nowrap text-right", totalPad)}>
            Total
          </th>
          {actions && (
            <th scope="col" className="px-1">
              <span className="sr-only">Actions</span>
            </th>
          )}
        </tr>
      </thead>
      {rows.length === 0 && emptyState ? (
        <tbody>
          <tr>
            <td colSpan={days.length + (selectable ? 5 : 4) + (actions ? 1 : 0)}>{emptyState}</td>
          </tr>
        </tbody>
      ) : (
        <>
          <tbody>
            {rows.map((row, index) => {
              const t = rowText(row);
              const label = t.key ? `${t.key} ${t.title}` : t.title;
              const rowKey = row.id ?? `row-${index}`;
              const isSelected = Boolean(row.id && selected?.has(row.id));
              const billableToggle = row.editable && canOverrideBillable && Boolean(row.id) && !row.id!.startsWith("pinned:");
              return (
                <tr
                  key={rowKey}
                  id={row.id ? rowDomId(row.id) : undefined}
                  className={cn(
                    "border-b border-line transition-colors duration-[2500ms]",
                    row.returnedReason
                      ? "h-[72px] bg-[#FFF8EB] dark:bg-[color-mix(in_srgb,#F59E0B_8%,transparent)]"
                      : "h-[60px]",
                    isSelected && "bg-[#F4F8FE] dark:bg-[color-mix(in_srgb,#2F7EDA_10%,transparent)]",
                    highlightRowId !== null && highlightRowId === row.id && "bg-accent-tint duration-150",
                  )}
                >
                  {selectable && (
                    <td className="text-center">
                      {row.id && (
                        <Checkbox label={`Return ${label}`} checked={isSelected} onChange={() => onToggleSelected?.(row.id!)} />
                      )}
                    </td>
                  )}
                  <td className="text-center text-[13px] text-muted-foreground">{index + 1}</td>
                  <td className={cn(pad, row.returnedReason && "py-2")}>
                    <div className="flex items-center gap-2.5">
                      <RowIcon row={row} />
                      <div className="flex min-w-0 flex-col">
                        <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-medium text-foreground">
                          {row.issue ? (
                            // The issue itself is one click away (audit T-7).
                            <Link
                              href={issueHref(row.issue)}
                              title={`Open ${row.issue.key}`}
                              className="flex min-w-0 items-center gap-1.5 rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                            >
                              <span className="shrink-0 font-mono text-[12px] font-normal text-muted-foreground">{t.key}</span>
                              <span
                                className={cn("truncate", compact && "text-[12px] font-normal text-muted-foreground")}
                                title={t.title}
                              >
                                {t.title}
                              </span>
                            </Link>
                          ) : (
                            <span className="truncate" title={t.title}>
                              {t.title}
                            </span>
                          )}
                          {row.pinned && (
                            <span role="img" aria-label="Recurring" className="shrink-0 text-muted-foreground">
                              <MaterialSymbol name={ms.push_pin} size={14} />
                            </span>
                          )}
                        </div>
                        <span className="truncate text-[12px] text-muted-foreground">{t.sub}</span>
                        {row.returnedReason && (
                          <span className="mt-0.5 truncate text-[11px] font-medium text-[#B45309] dark:text-[#F5C26B]" title={row.returnedReason}>
                            Returned: {row.returnedReason}
                          </span>
                        )}
                        {row.activity?.requiresProject && !row.project && (
                          <span className="mt-0.5 text-[11px] font-medium text-danger-text dark:text-[#F4A3A1]">Project required</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="text-center">
                    <button
                      type="button"
                      disabled={!billableToggle}
                      onClick={() => onToggleBillable?.(row)}
                      aria-label={`${label}: ${row.billable ? "billable" : "non-billable"}${billableToggle ? ", click to change" : ""}`}
                      className={cn(
                        "inline-flex size-6 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                        billableToggle && "hover:bg-muted",
                      )}
                    >
                      {row.billable ? (
                        <span className="inline-flex size-5 items-center justify-center rounded-full bg-success-tint text-[12px] font-semibold text-[#18A53D] dark:text-[#69DB7C]">
                          $
                        </span>
                      ) : (
                        <span className={cn("text-[12px]", DASH)}>—</span>
                      )}
                    </button>
                  </td>
                  {row.cells.map((cell) => {
                    const day = days.find((d) => d.date === cell.date);
                    return (
                      <td key={cell.date} className={cn("relative text-center", columnTint(day))}>
                        <TimesheetCell
                          rowId={row.id ?? rowKey}
                          cell={cell}
                          label={`${label}, ${dayLong(cell.date)}`}
                          compact={compact}
                          editable={Boolean(canEdit && row.editable && day?.editable && row.id)}
                          onSave={(duration, note) => onSaveCell?.(row, cell.date, duration, note) ?? Promise.resolve(false)}
                          issue={row.issue ? { key: row.issue.key, href: issueHref(row.issue) } : null}
                        />
                      </td>
                    );
                  })}
                  <td className={cn("whitespace-nowrap text-right text-[13px] font-semibold text-foreground", totalPad)}>
                    {minutesLabel(row.totalMinutes)}
                  </td>
                  {actions && (
                    <td className="text-center">
                      {onRowAction && row.id && !row.id.startsWith("pinned:") && (
                        <RowMenu
                          row={row}
                          label={label}
                          canEdit={canEdit}
                          first={index === 0}
                          last={index === rows.length - 1}
                          onAction={onRowAction}
                        />
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="h-12 bg-surface-sunken text-[13px]">
              <td colSpan={selectable ? 4 : 3} className="pl-4 pr-3 font-semibold text-foreground-soft">
                Total ({rows.length} {rows.length === 1 ? "item" : "items"})
              </td>
              {days.map((day) => (
                <td
                  key={day.date}
                  className={cn(
                    "text-center",
                    day.overtime && "bg-[#FFF8F8] dark:bg-[color-mix(in_srgb,#E8706E_7%,transparent)]",
                    day.totalMinutes === 0
                      ? DASH
                      : day.overtime
                        ? "font-semibold text-[#BA4648] dark:text-[#F4A3A1]"
                        : "font-semibold text-foreground",
                  )}
                >
                  {minutesLabel(day.totalMinutes)}
                </td>
              ))}
              <td className={cn("whitespace-nowrap text-right font-bold text-foreground", totalPad)}>{minutesLabel(weekTotal)}</td>
              {actions && <td />}
            </tr>
          </tfoot>
        </>
      )}
    </table>
  );
}

// Stitch's 16px checkbox: its #C4C9D0 outline darkened to pass 3:1 (UI-48),
// a brand square with a white tick when on.
function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <span className="relative inline-flex size-4 align-middle">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        onChange={onChange}
        className="peer absolute inset-0 m-0 size-4 cursor-pointer appearance-none rounded border-[1.5px] border-[#8C9197] bg-background checked:border-brand checked:bg-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 dark:border-muted-foreground"
      />
      <MaterialSymbol name={ms.check} size={13} className="pointer-events-none absolute inset-0 m-auto hidden text-white peer-checked:block" />
    </span>
  );
}

function RowMenu({
  row,
  label,
  canEdit,
  first,
  last,
  onAction,
}: {
  row: TimesheetRowDto;
  label: string;
  canEdit: boolean;
  first: boolean;
  last: boolean;
  onAction: (row: TimesheetRowDto, action: RowAction) => void;
}) {
  // Pinning is a preference and works in any week state; the rest change the
  // week and follow its rules (BR-18, BR-19).
  const wholeWeek = canEdit && row.editable && !row.returnedReason;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${label}`}
          className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand data-[state=open]:bg-accent-tint data-[state=open]:text-brand"
        >
          <MaterialSymbol name={ms.more_horiz} size={18} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="left" align="start" sideOffset={8} className={cn("flex w-[184px] min-w-0 flex-col gap-0.5", POPOVER)}>
        <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction(row, row.pinned ? "unpin" : "pin")}>
          {row.pinned ? "Unpin (recurring)" : "Pin as recurring"}
        </DropdownMenuItem>
        {row.editable && canEdit && (
          <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction(row, "edit")}>
            Edit
          </DropdownMenuItem>
        )}
        {wholeWeek && (
          <>
            <DropdownMenuItem className={MENU_ITEM} onSelect={() => onAction(row, "duplicate")}>
              Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem className={MENU_ITEM} disabled={first} onSelect={() => onAction(row, "up")}>
              Move up
            </DropdownMenuItem>
            <DropdownMenuItem className={MENU_ITEM} disabled={last} onSelect={() => onAction(row, "down")}>
              Move down
            </DropdownMenuItem>
            <div role="separator" className="mx-1.5 my-0.5 h-px bg-line" />
            <DropdownMenuItem
              className={cn(
                MENU_ITEM,
                "text-danger-text data-[highlighted]:bg-danger-tint data-[highlighted]:text-[#C1413F] dark:text-[#F4A3A1] dark:data-[highlighted]:text-[#F4A3A1]",
              )}
              onSelect={() => onAction(row, "remove")}
            >
              Remove
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
