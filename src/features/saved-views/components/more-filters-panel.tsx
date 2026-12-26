"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { CustomFieldFilters } from "@/features/custom-fields/components/custom-field-filters";
import type { CustomFieldDefinitionDto } from "@/features/custom-fields/types/custom-field.types";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { useOrgTodayIso } from "@/shared/hooks/use-org-today";

// Behind "+ More filters" (ADR-0069 §4): the facets that are not pills, and
// due days (UI-42). Each control writes one question; an empty choice removes
// its key rather than storing a blank.

const ANY = "__any";
const OPEN = "__open";
const RANGE = "__range";

function without(filter: IssueFilter, ...keys: (keyof IssueFilter)[]): IssueFilter {
  const next = { ...filter };
  for (const key of keys) delete next[key];
  return next;
}

export function MoreFiltersPanel({
  filter,
  fields,
  onChange,
}: {
  filter: IssueFilter;
  fields: CustomFieldDefinitionDto[];
  onChange: (next: IssueFilter) => void;
}) {
  const dueValue = filter.due ?? (filter.dueFrom || filter.dueTo ? RANGE : ANY);
  // A new range starts on the organization's today (ADR-0095).
  const today = useOrgTodayIso();

  return (
    <div className="flex flex-col gap-3 text-[13px]">
      <Field label="Status">
        <Choice
          label="Status"
          value={filter.openOnly ? OPEN : (filter.status ?? ANY)}
          onChange={(v) => {
            const next = without(filter, "status", "openOnly");
            if (v === OPEN) next.openOnly = true;
            else if (v !== ANY) next.status = v as NonNullable<IssueFilter["status"]>;
            onChange(next);
          }}
          options={[
            [ANY, "Any status"],
            [OPEN, "Open only"],
            ["TODO", "To Do"],
            ["IN_PROGRESS", "In Progress"],
            ["IN_REVIEW", "In Review"],
            ["DONE", "Done"],
          ]}
        />
      </Field>

      <Field label="Priority">
        <Choice
          label="Priority"
          value={filter.priority ?? ANY}
          onChange={(v) =>
            onChange(
              v === ANY
                ? without(filter, "priority")
                : { ...filter, priority: v as NonNullable<IssueFilter["priority"]> },
            )
          }
          options={[
            [ANY, "Any priority"],
            ["HIGHEST", "Highest"],
            ["HIGH", "High"],
            ["MEDIUM", "Medium"],
            ["LOW", "Low"],
            ["LOWEST", "Lowest"],
          ]}
        />
      </Field>

      <Field label="Due">
        <Choice
          label="Due"
          value={dueValue}
          onChange={(v) => {
            const next = without(filter, "due", "dueFrom", "dueTo");
            if (v === RANGE) next.dueFrom = today;
            else if (v !== ANY) next.due = v as NonNullable<IssueFilter["due"]>;
            onChange(next);
          }}
          options={[
            [ANY, "Any due date"],
            ["TODAY", "Due today"],
            ["OVERDUE", "Overdue"],
            ["THIS_WEEK", "Due this week"],
            ["NONE", "No due date"],
            [RANGE, "Between days…"],
          ]}
        />
        {dueValue === RANGE && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <DayInput
              label="Due from"
              value={filter.dueFrom}
              max={filter.dueTo}
              onChange={(day) => onChange(day ? { ...filter, dueFrom: day } : without(filter, "dueFrom"))}
            />
            <DayInput
              label="Due to"
              value={filter.dueTo}
              min={filter.dueFrom}
              onChange={(day) => onChange(day ? { ...filter, dueTo: day } : without(filter, "dueTo"))}
            />
          </div>
        )}
      </Field>

      {/* 04_issues BR-20: exact days, so "started today" is from and to today. */}
      <Field label="Start">
        <div className="grid grid-cols-2 gap-2">
          <DayInput
            label="Starts from"
            value={filter.startFrom}
            max={filter.startTo}
            onChange={(day) => onChange(day ? { ...filter, startFrom: day } : without(filter, "startFrom"))}
          />
          <DayInput
            label="Starts to"
            value={filter.startTo}
            min={filter.startFrom}
            onChange={(day) => onChange(day ? { ...filter, startTo: day } : without(filter, "startTo"))}
          />
        </div>
      </Field>

      {/* 04_issues BR-18: resolved on these days. */}
      <Field label="Completed">
        <div className="grid grid-cols-2 gap-2">
          <DayInput
            label="Completed from"
            value={filter.completedFrom}
            max={filter.completedTo}
            onChange={(day) => onChange(day ? { ...filter, completedFrom: day } : without(filter, "completedFrom"))}
          />
          <DayInput
            label="Completed to"
            value={filter.completedTo}
            min={filter.completedFrom}
            onChange={(day) => onChange(day ? { ...filter, completedTo: day } : without(filter, "completedTo"))}
          />
        </div>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Blocked">
          <Choice
            label="Blocked"
            value={filter.blocked === undefined ? ANY : String(filter.blocked)}
            onChange={(v) => onChange(v === ANY ? without(filter, "blocked") : { ...filter, blocked: v === "true" })}
            options={[
              [ANY, "Either"],
              ["true", "Blocked"],
              ["false", "Not blocked"],
            ]}
          />
        </Field>
        <Field label="Estimate">
          <Choice
            label="Estimate"
            value={filter.hasEstimate === undefined ? ANY : String(filter.hasEstimate)}
            onChange={(v) =>
              onChange(v === ANY ? without(filter, "hasEstimate") : { ...filter, hasEstimate: v === "true" })
            }
            options={[
              [ANY, "Either"],
              ["true", "Estimated"],
              ["false", "No estimate"],
            ]}
          />
        </Field>
      </div>

      {fields.length > 0 && (
        <div className="border-t border-border-subtle pt-3">
          <CustomFieldFilters
            fields={fields}
            predicates={filter.customFields ?? []}
            onChange={(customFields) =>
              onChange(customFields.length ? { ...filter, customFields } : without(filter, "customFields"))
            }
          />
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-muted-foreground">{label}</div>
      {children}
    </div>
  );
}

function Choice({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (readonly [string, string])[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="h-8 w-full text-[13px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([v, text]) => (
          <SelectItem key={v} value={v}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function DayInput({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value?: string;
  min?: string;
  max?: string;
  onChange: (day: string | undefined) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <input
        type="date"
        value={value ?? ""}
        min={min}
        max={max}
        onChange={(event) => onChange(event.target.value || undefined)}
        className="h-8 rounded-md border border-border bg-surface px-2 text-[13px] text-foreground focus:border-eagle focus:outline-none"
      />
    </label>
  );
}
