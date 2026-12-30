"use client";

import * as React from "react";
import { useRef, useState } from "react";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { cn } from "@/shared/lib/utils";
import { searchIsCurrent } from "@/shared/lib/paged-search";
import { useLabelSearch, type LabelOption } from "@/features/labels/hooks/use-label-search";

// Stitch 12's form parts. Classes are 12's own; hexes are tokens (#0B0D12
// foreground, #5F6672 muted-foreground, #E8EAED border, #1F63B8 accent). The
// required star and errors use the darker shades that pass contrast (UI-48).

// Stitch 12's own drawings, path for path. Most come without round caps as
// 12 draws them; only the chevrons and the bug ask for round ends there.
function Svg({
  className,
  strokeWidth = 2,
  filled = false,
  children,
}: {
  className?: string;
  strokeWidth?: number;
  filled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      focusable="false"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? undefined : "currentColor"}
      strokeWidth={filled ? undefined : strokeWidth}
      className={cn("shrink-0", className)}
    >
      {children}
    </svg>
  );
}

const ROUND = { strokeLinecap: "round", strokeLinejoin: "round" } as const;

type IconProps = { className?: string; strokeWidth?: number };

export function ChevronDownIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="m19 9-7 7-7-7" {...ROUND} />
    </Svg>
  );
}

/** The narrower chevron 12b draws on "More fields". */
export function DisclosureIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="m6 9 6 6 6-6" {...ROUND} />
    </Svg>
  );
}

export function CloseIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <line x1="18" x2="6" y1="6" y2="18" />
      <line x1="6" x2="18" y1="6" y2="18" />
    </Svg>
  );
}

export function AlertIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <circle cx="12" cy="12" r="10" />
      <line x1="12" x2="12" y1="8" y2="12" />
      <line x1="12" x2="12.01" y1="16" y2="16" />
    </Svg>
  );
}

export function PersonIcon({ className }: IconProps) {
  return (
    <Svg className={className} strokeWidth={1.8}>
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </Svg>
  );
}

export function LockIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect height="11" rx="2" ry="2" width="18" x="3" y="11" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </Svg>
  );
}

export function EpicIcon({ className }: IconProps) {
  return (
    <Svg className={className} filled>
      <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
    </Svg>
  );
}

export function StoryIcon({ className }: IconProps) {
  return (
    <Svg className={className} filled>
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </Svg>
  );
}

export function TaskIcon({ className, strokeWidth }: IconProps) {
  return (
    <Svg className={className} strokeWidth={strokeWidth}>
      <rect height="18" rx="2" width="18" x="3" y="3" />
      <path d="m9 12 2 2 4-4" />
    </Svg>
  );
}

export function BugIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path
        d="M12 4v4m-4 0a4 4 0 0 0 8 0M8 8H6a2 2 0 0 0-2 2v2m16-4h-2a2 2 0 0 0-2 2v2M4 14l2-1m14 1-2-1m-10 5 1-2m8 2-1-2M9 12h6m-6 3h6m-4 5h2a4 4 0 0 0 4-4v-3a4 4 0 0 0-4-4h-2a4 4 0 0 0-4 4v3a4 4 0 0 0 4 4z"
        {...ROUND}
      />
    </Svg>
  );
}

// 12 draws Highest and Medium; High, Low and Lowest are the same chevrons
// turned and halved (Low is Stitch's own single down chevron, 7 10 12 15 17 10).
const PRIORITY_LINES = {
  HIGHEST: ["7 11 12 6 17 11", "7 17 12 12 17 17"],
  HIGH: ["7 14.5 12 9.5 17 14.5"],
  LOW: ["7 10 12 15 17 10"],
  LOWEST: ["7 7 12 12 17 7", "7 13 12 18 17 13"],
} as const;

export function PriorityIcon({
  priority,
  className,
}: {
  priority: "HIGHEST" | "HIGH" | "MEDIUM" | "LOW" | "LOWEST";
  className?: string;
}) {
  return (
    <Svg className={className} strokeWidth={2.5}>
      {priority === "MEDIUM" ? (
        <>
          <line x1="4" x2="20" y1="9" y2="9" />
          <line x1="4" x2="20" y1="15" y2="15" />
        </>
      ) : (
        PRIORITY_LINES[priority].map((points) => <polyline key={points} points={points} />)
      )}
    </Svg>
  );
}

function CalendarIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect height="18" rx="2" ry="2" width="18" x="3" y="4" />
      <line x1="16" x2="16" y1="2" y2="6" />
      <line x1="8" x2="8" y1="2" y2="6" />
      <line x1="3" x2="21" y1="10" y2="10" />
    </Svg>
  );
}

function TagIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
      <line x1="7" x2="7.01" y1="7" y2="7" />
    </Svg>
  );
}

function CheckIcon({ className }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.5}>
      <polyline points="20 6 9 17 4 12" />
    </Svg>
  );
}

function LinkIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path
        d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
        {...ROUND}
      />
    </Svg>
  );
}

function ListIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <line x1="8" x2="21" y1="6" y2="6" />
      <line x1="8" x2="21" y1="12" y2="12" />
      <line x1="8" x2="21" y1="18" y2="18" />
      <line x1="3" x2="3.01" y1="6" y2="6" />
      <line x1="3" x2="3.01" y1="12" y2="12" />
      <line x1="3" x2="3.01" y1="18" y2="18" />
    </Svg>
  );
}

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
      <AlertIcon className="size-3.5" />
      <span>{message}</span>
    </div>
  );
}

export function Chevron({ up = false }: { up?: boolean }) {
  return (
    <ChevronDownIcon
      className={cn("size-4 text-muted-foreground", up && "rotate-180")}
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
  selected,
  onSearch,
  stale = false,
  footer,
  triggerClassName,
  triggerLabel,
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
  /** The chosen option when `options` (a search's answer) may not hold it. */
  selected?: PickerOption | null;
  /**
   * The words typed, for a picker whose `options` are already the server's
   * answer to them (PERF-30); it then doesn't filter them again.
   */
  onSearch?: (query: string) => void;
  /** The options answer other words than the typed ones: dimmed. */
  stale?: boolean;
  /** Under the options, e.g. "Type to find more". */
  footer?: React.ReactNode;
  /** Resizes the 40px box, e.g. to an issue rail's 32px rows. */
  triggerClassName?: string;
  /** The box's accessible name where no `<label htmlFor>` names it. */
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const chosen =
    selected !== undefined ? selected : (options.find((o) => o.value === value) ?? null);
  const shown = onSearch ? options : options.filter((o) => matches(o, query));
  const typed = (next: string) => {
    setQuery(next);
    onSearch?.(next);
  };

  function pick(next: string | null) {
    onChange(next);
    setOpen(false);
    typed("");
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) typed("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-label={triggerLabel}
          className={cn(BOX, invalid && BOX_INVALID, triggerClassName)}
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
              onChange={(e) => typed(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="h-7 w-full bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
        )}
        <div
          role="listbox"
          aria-busy={stale || undefined}
          className={cn("max-h-64 overflow-y-auto", stale && "opacity-60")}
        >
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
          {footer}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ChosenMark() {
  return <CheckIcon className="size-4 text-brand" />;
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
        ×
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
 * offers to create one (17_labels BR-1). Past a cut first page the
 * suggestions come from the server (BR-9).
 */
export function LabelInput({
  id,
  values,
  labels,
  hasMore = false,
  onChange,
  canCreate,
  onCreate,
}: {
  id?: string;
  values: string[];
  /** The first page of the organization's labels, and any created here. */
  labels: { id: string; name: string }[];
  /** The first page was cut: suggestions are searched on the server. */
  hasMore?: boolean;
  onChange: (values: string[]) => void;
  canCreate: boolean;
  onCreate: (name: string) => Promise<string | null>;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  // Labels added from a search, so their chips stay named.
  const [picked, setPicked] = useState<LabelOption[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const search = useLabelSearch(query, { enabled: true, initial: { items: labels, hasMore } });
  const current = searchIsCurrent(search, query);
  const byId = new Map([...picked, ...labels].map((l) => [l.id, l]));
  const q = query.trim();
  const suggestions = search.items.filter((l) => !values.includes(l.id)).slice(0, 8);
  // A search always lists the exact match, so this holds past the first page.
  const exact = search.items.some((l) => l.name.toLowerCase() === q.toLowerCase());
  const first = suggestions[0];
  // 12's blue check marks the label that Enter adds (see onKeyDown below).
  // Only an answer to these words may be picked from, or created past.
  const enterPicks =
    q && current && first && (first.name.toLowerCase() === q.toLowerCase() || !canCreate)
      ? first.id
      : null;

  function add(labelId: string) {
    const label = search.items.find((l) => l.id === labelId);
    if (label && !byId.has(labelId)) setPicked((known) => [...known, label]);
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
      open={open && (suggestions.length > 0 || (canCreate && q.length > 0) || search.hasMore)}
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
                if (enterPicks) add(enterPicks);
                else if (current && !exact) void create();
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
              <TagIcon className="size-3.5 text-muted-foreground" />
              <span className="font-medium">{label.name}</span>
            </span>
            {label.id === enterPicks && <CheckIcon className="size-4 text-brand" />}
          </button>
        ))}
        {search.hasMore && !q && (
          <p className="px-3 py-1.5 text-[12px] text-muted-foreground">Type to find more</p>
        )}
        {canCreate && q && current && !exact && (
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

// 12 writes B, I and </> as letters in their own type; only the link and the
// list are drawings.
const TOOLS = [
  { label: "Bold", glyph: "B", style: "font-bold text-[13px]", before: "**", after: "**" },
  {
    label: "Italic",
    glyph: "I",
    style: "font-serif text-[14px] italic",
    before: "_",
    after: "_",
  },
  { label: "Code", glyph: "</>", style: "font-mono text-[12px]", before: "`", after: "`" },
  {
    label: "Link",
    glyph: <LinkIcon className="size-3.5" />,
    style: "",
    before: "[",
    after: "](https://)",
  },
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
    "flex size-6 items-center justify-center rounded transition-colors hover:bg-slate-200/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus dark:hover:bg-muted";
  return (
    <div className="overflow-hidden rounded-[10px] border border-border bg-surface focus-within:border-brand">
      <div className="flex items-center gap-3 border-b border-border bg-surface-sunken px-3 py-2 text-muted-foreground">
        {TOOLS.map((t) => (
          <button
            key={t.label}
            type="button"
            aria-label={t.label}
            title={t.label}
            className={cn(tool, t.style)}
            onClick={() => wrap(t.before, t.after)}
          >
            {t.glyph}
          </button>
        ))}
        <button
          type="button"
          aria-label="Bulleted list"
          title="Bulleted list"
          className={tool}
          onClick={bullet}
        >
          <ListIcon className="size-3.5" />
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
        <CalendarIcon className="size-4 text-muted-foreground" />
        <span className={shown ? VALUE : PLACEHOLDER}>{shown ?? "Pick a date"}</span>
      </button>
      {value && (
        <button
          type="button"
          aria-label="Clear date"
          onClick={() => onChange("")}
          className="mr-2 rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus"
        >
          <CloseIcon className="size-3.5" />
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
