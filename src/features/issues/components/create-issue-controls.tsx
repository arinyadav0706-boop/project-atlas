"use client";

import * as React from "react";
import { useRef, useState } from "react";
import {
  Bold,
  Calendar,
  Check,
  ChevronDown,
  CircleAlert,
  Code,
  Italic,
  Link2,
  List,
  Tag,
  X,
} from "lucide-react";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { cn } from "@/shared/lib/utils";

// Stitch 12's form parts. Classes are 12's own; hexes are tokens (#0B0D12
// foreground, #5F6672 muted-foreground, #E8EAED border, #1F63B8 accent). The
// required star and errors use the darker shades that pass contrast (UI-48).

export const BOX =
  "flex h-10 w-full items-center justify-between rounded-[10px] border border-border bg-surface px-3 text-left transition-colors hover:border-outline-variant focus-visible:border-brand focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand disabled:cursor-not-allowed disabled:bg-muted";
export const BOX_INVALID =
  "border-[1.5px] border-danger-ink hover:border-danger-ink focus:border-[1.5px] focus:border-danger-ink focus:px-3 focus-visible:border-danger-ink focus-visible:ring-danger-ink";
export const VALUE = "truncate text-[14px] font-medium text-foreground";
export const PLACEHOLDER = "truncate text-[14px] text-muted-foreground";
const MENU =
  "w-[var(--radix-popover-trigger-width)] min-w-56 rounded-[10px] border border-border bg-popover p-0 py-1 shadow-[0_20px_48px_rgba(11,13,18,0.18)]";
const ITEM =
  "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] text-foreground outline-none hover:bg-surface-sunken focus-visible:bg-surface-sunken";

export function Field({
  label,
  htmlFor,
  required,
  aside,
  error,
  id,
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  required?: boolean;
  aside?: React.ReactNode;
  error?: string;
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div id={id} className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <div className="flex items-center justify-between">
        <label htmlFor={htmlFor} className="text-[13px] font-medium text-foreground">
          {label}
          {required && (
            <>
              {" "}
              <span aria-hidden className="text-cat-pink-ink">
                *
              </span>
              <span className="sr-only">(required)</span>
            </>
          )}
        </label>
        {aside}
      </div>
      {children}
      {error && <FieldError message={error} />}
    </div>
  );
}

export function FieldError({ message }: { message: string }) {
  return (
    <div className="flex items-center gap-1.5 text-[12px] text-danger-ink">
      <CircleAlert className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
      <span>{message}</span>
    </div>
  );
}

export function Chevron({ up = false }: { up?: boolean }) {
  return (
    <ChevronDown
      aria-hidden
      className={cn("size-4 shrink-0 text-muted-foreground", up && "rotate-180")}
      strokeWidth={2}
    />
  );
}

export interface PickerOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  hint?: React.ReactNode;
  /** Extra text the search matches, e.g. an epic's key. */
  keywords?: string;
}

/** Moves focus between the options with the arrow keys. */
function onListKeyDown(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-option]")];
  if (items.length === 0) return;
  event.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next =
    event.key === "ArrowDown"
      ? items[Math.min(at + 1, items.length - 1)]
      : at <= 0
        ? null
        : items[at - 1];
  if (next) next.focus();
  else event.currentTarget.querySelector<HTMLInputElement>("input")?.focus();
}

function matches(option: PickerOption, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return `${option.label} ${option.keywords ?? ""}`.toLowerCase().includes(q);
}

/** A single choice in Stitch 12's 40px box, opening a list under it. */
export function Picker({
  id,
  value,
  options,
  onChange,
  display,
  placeholder,
  clearLabel,
  searchable = false,
  searchPlaceholder = "Search",
  invalid,
  disabled,
  empty = "Nothing to choose",
}: {
  id?: string;
  value: string | null;
  options: PickerOption[];
  onChange: (value: string | null) => void;
  /** What the box shows for the chosen value; defaults to its icon and label. */
  display?: React.ReactNode;
  placeholder: React.ReactNode;
  /** Offers "no value" first, with this text. */
  clearLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  empty?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const chosen = options.find((o) => o.value === value) ?? null;
  const shown = options.filter((o) => matches(o, query));

  function pick(next: string | null) {
    onChange(next);
    setOpen(false);
    setQuery("");
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          className={cn(BOX, invalid && BOX_INVALID)}
        >
          {chosen ? (
            (display ?? (
              <span className="flex min-w-0 items-center gap-2">
                {chosen.icon}
                <span className={VALUE}>{chosen.label}</span>
              </span>
            ))
          ) : (
            <span className={PLACEHOLDER}>{placeholder}</span>
          )}
          <Chevron />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className={MENU} onKeyDown={onListKeyDown}>
        {searchable && (
          <div className="border-b border-border-subtle px-3 pb-1.5 pt-1">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="h-7 w-full bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
        )}
        <div role="listbox" className="max-h-64 overflow-y-auto">
          {clearLabel && !query && (
            <button
              type="button"
              role="option"
              aria-selected={value === null}
              data-option
              className={cn(ITEM, "text-muted-foreground")}
              onClick={() => pick(null)}
            >
              {clearLabel}
              {value === null && <ChosenMark />}
            </button>
          )}
          {shown.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === value}
              data-option
              className={ITEM}
              onClick={() => pick(option.value)}
            >
              <span className="flex min-w-0 items-center gap-2">
                {option.icon}
                <span className="truncate font-medium">{option.label}</span>
                {option.hint}
              </span>
              {option.value === value && <ChosenMark />}
            </button>
          ))}
          {shown.length === 0 && (
            <p className="px-3 py-2 text-[13px] text-muted-foreground">{empty}</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ChosenMark() {
  return <Check aria-hidden className="size-4 shrink-0 text-brand" strokeWidth={2.5} />;
}

/** A removable chip, as 12 draws chosen components and labels. */
export function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="flex shrink-0 items-center gap-1 rounded-[6px] bg-muted px-2 py-0.5 text-[12px] font-medium text-foreground-soft">
      {label}
      <button
        type="button"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        className="rounded text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus"
      >
        <X className="size-3" strokeWidth={2} aria-hidden />
      </button>
    </span>
  );
}

/** Several choices from a fixed list: chips, then "+ Add" (12's Components). */
export function MultiPicker({
  id,
  values,
  options,
  onChange,
  placeholder,
  invalid,
}: {
  id?: string;
  values: string[];
  options: PickerOption[];
  onChange: (values: string[]) => void;
  placeholder: string;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const byValue = new Map(options.map((o) => [o.value, o]));
  const toggle = (value: string) =>
    onChange(
      values.includes(value) ? values.filter((v) => v !== value) : [...values, value],
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div
          className={cn(
            "flex min-h-10 items-center justify-between gap-2 rounded-[10px] border border-border bg-surface px-2.5 py-1",
            invalid && BOX_INVALID,
          )}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {values.length === 0 && (
              <span className={cn(PLACEHOLDER, "px-0.5")}>{placeholder}</span>
            )}
            {values.map((value) => (
              <Chip
                key={value}
                label={byValue.get(value)?.label ?? "Removed"}
                onRemove={() => toggle(value)}
              />
            ))}
          </div>
          <PopoverTrigger asChild>
            <button
              id={id}
              type="button"
              disabled={options.length === 0}
              className="shrink-0 text-[12px] font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus disabled:text-muted-foreground disabled:no-underline"
            >
              + Add
            </button>
          </PopoverTrigger>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className={MENU}
        onKeyDown={onListKeyDown}
      >
        <div role="listbox" aria-multiselectable className="max-h-64 overflow-y-auto">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={values.includes(option.value)}
              data-option
              autoFocus={option === options[0]}
              className={ITEM}
              onClick={() => toggle(option.value)}
            >
              <span className="flex min-w-0 items-center gap-2">
                {option.icon}
                <span className="truncate font-medium">{option.label}</span>
              </span>
              {values.includes(option.value) && <ChosenMark />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * 12's Labels: chips and a text input in one box; typing suggests labels and
 * offers to create one (17_labels BR-1).
 */
export function LabelInput({
  id,
  values,
  labels,
  onChange,
  canCreate,
  onCreate,
}: {
  id?: string;
  values: string[];
  labels: { id: string; name: string }[];
  onChange: (values: string[]) => void;
  canCreate: boolean;
  onCreate: (name: string) => Promise<string | null>;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const byId = new Map(labels.map((l) => [l.id, l]));
  const q = query.trim();
  const suggestions = labels
    .filter(
      (l) => !values.includes(l.id) && l.name.toLowerCase().includes(q.toLowerCase()),
    )
    .slice(0, 8);
  const exact = labels.some((l) => l.name.toLowerCase() === q.toLowerCase());

  function add(labelId: string) {
    onChange([...values, labelId]);
    setQuery("");
    input.current?.focus();
  }

  async function create() {
    if (!q || creating) return;
    setCreating(true);
    const labelId = await onCreate(q);
    setCreating(false);
    if (labelId) add(labelId);
  }

  return (
    <Popover
      open={open && (suggestions.length > 0 || (canCreate && q.length > 0))}
      onOpenChange={setOpen}
    >
      <PopoverAnchor asChild>
        <div
          className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-[10px] border border-border bg-surface px-2.5 py-1 focus-within:border-brand"
          onClick={() => input.current?.focus()}
        >
          {values.map((value) => (
            <Chip
              key={value}
              label={byId.get(value)?.name ?? "Removed"}
              onRemove={() => onChange(values.filter((v) => v !== value))}
            />
          ))}
          <input
            ref={input}
            id={id}
            value={query}
            maxLength={50}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && q) {
                e.preventDefault();
                const first = suggestions[0];
                if (first && first.name.toLowerCase() === q.toLowerCase()) add(first.id);
                else if (first && !canCreate) add(first.id);
                else void create();
              } else if (e.key === "Backspace" && !query && values.length > 0) {
                onChange(values.slice(0, -1));
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                document.querySelector<HTMLElement>("[data-label-option]")?.focus();
              }
            }}
            placeholder={values.length === 0 ? "Add labels" : ""}
            className="h-7 min-w-24 flex-1 bg-transparent px-0.5 text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className={MENU}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === "Escape") input.current?.focus();
          onListKeyDown(e);
        }}
      >
        {suggestions.map((label) => (
          <button
            key={label.id}
            type="button"
            data-option
            data-label-option
            className={ITEM}
            onClick={() => add(label.id)}
          >
            <span className="flex items-center gap-2">
              <Tag
                aria-hidden
                className="size-3.5 text-muted-foreground"
                strokeWidth={2}
              />
              <span className="font-medium">{label.name}</span>
            </span>
          </button>
        ))}
        {canCreate && q && !exact && (
          <button
            type="button"
            data-option
            data-label-option
            disabled={creating}
            className={cn(
              ITEM,
              "font-medium text-accent",
              suggestions.length > 0 && "border-t border-border-subtle",
            )}
            onClick={() => void create()}
          >
            + Create label &quot;{q}&quot;
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

const TOOLS = [
  { label: "Bold", icon: Bold, before: "**", after: "**" },
  { label: "Italic", icon: Italic, before: "_", after: "_" },
  { label: "Code", icon: Code, before: "`", after: "`" },
  { label: "Link", icon: Link2, before: "[", after: "](https://)" },
] as const;

/**
 * 12's description: a toolbar over a plain textarea. The description is stored
 * as Markdown (04_issues Validation), so the buttons write Markdown around the
 * selection rather than switching to a rich-text editor.
 */
export function DescriptionField({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);

  function wrap(before: string, after: string) {
    const el = area.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const next =
      value.slice(0, start) + before + value.slice(start, end) + after + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, end + before.length);
    });
  }

  function bullet() {
    const el = area.current;
    if (!el) return;
    const lineStart = value.lastIndexOf("\n", el.selectionStart - 1) + 1;
    onChange(value.slice(0, lineStart) + "- " + value.slice(lineStart));
    const caret = el.selectionStart + 2;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }

  const tool =
    "flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus";
  return (
    <div className="overflow-hidden rounded-[10px] border border-border bg-surface focus-within:border-brand">
      <div className="flex items-center gap-3 border-b border-border bg-surface-sunken px-3 py-2">
        {TOOLS.map((t) => (
          <button
            key={t.label}
            type="button"
            aria-label={t.label}
            title={t.label}
            className={tool}
            onClick={() => wrap(t.before, t.after)}
          >
            <t.icon className="size-3.5" strokeWidth={2} aria-hidden />
          </button>
        ))}
        <button
          type="button"
          aria-label="Bulleted list"
          title="Bulleted list"
          className={tool}
          onClick={bullet}
        >
          <List className="size-3.5" strokeWidth={2} aria-hidden />
        </button>
      </div>
      <textarea
        ref={area}
        id={id}
        value={value}
        maxLength={20000}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Add more detail (optional)"
        className="block min-h-[90px] w-full resize-y bg-surface p-3 text-[14px] leading-relaxed text-foreground-soft outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** "YYYY-MM-DD" in, "Nov 28, 2026" shown; the browser's own calendar picks. */
export function DateField({
  id,
  value,
  onChange,
  invalid,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const shown = value ? DATE_FORMAT.format(new Date(`${value}T00:00:00Z`)) : null;
  return (
    <div className={cn(BOX, "relative justify-start gap-2 px-0", invalid && BOX_INVALID)}>
      <button
        id={id}
        type="button"
        className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-[10px] px-3 text-left focus-visible:outline-none"
        onClick={() => {
          const el = input.current;
          if (!el) return;
          // showPicker is missing in older Safari; focusing still lets the
          // keyboard enter a date there.
          if (typeof el.showPicker === "function") el.showPicker();
          else el.focus();
        }}
      >
        <Calendar
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
          strokeWidth={2}
        />
        <span className={shown ? VALUE : PLACEHOLDER}>{shown ?? "Pick a date"}</span>
      </button>
      {value && (
        <button
          type="button"
          aria-label="Clear date"
          onClick={() => onChange("")}
          className="mr-2 rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus"
        >
          <X className="size-3.5" strokeWidth={2} aria-hidden />
        </button>
      )}
      <input
        ref={input}
        type="date"
        tabIndex={-1}
        aria-hidden
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pointer-events-none absolute bottom-0 left-3 h-0 w-0 opacity-0"
      />
    </div>
  );
}
