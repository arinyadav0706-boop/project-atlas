"use client";

import { forwardRef, useMemo, useState } from "react";
import Link from "next/link";
import { useIssueRefresh } from "@/features/issues/components/detail/issue-refresh";
import { toast } from "@/shared/lib/toast";
import { Plus, Tag, Boxes } from "lucide-react";
import { apiRequest } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import type { LabelDto, LabelListDto } from "@/features/labels/types/label.types";
import type {
  ComponentDto,
  ComponentListDto,
} from "@/features/components/types/component.types";
import { DetailRow } from "@/features/issues/components/detail/detail-row";
import { useIssueSurface } from "@/features/issues/components/detail/issue-surface";
import { cn } from "@/shared/lib/utils";
import { searchIsCurrent } from "@/shared/lib/paged-search";
import { useLabelSearch } from "@/features/labels/hooks/use-label-search";
import { TypeToFindMore } from "@/features/issues/components/epic-menu-items";

// Labels + components on the issue detail (17_labels.md, 18_components.md).
// In the Details rows (Stitch 10, 11) they read as Stitch draws them: plain
// grey chips and plain text, no dots, no ×. For an editor the whole value is
// the trigger of the same menu, which adds and removes (a ✓ marks what is on).
// The `stack` variant keeps its chips with ×, and its add-dropdown. Labels can be created inline by any
// member (BR-1); components are selected from the project's set (LEADs manage
// them in Settings). Writes replace the whole set via the idempotent PUT.

// A small, fixed palette for inline-created labels so colors stay legible in
// both themes without a color picker in the MVP.
const LABEL_PALETTE = [
  "#2563EB", "#7C3AED", "#DB2777", "#DC2626", "#EA580C",
  "#CA8A04", "#16A34A", "#0891B2", "#4F46E5", "#0D9488",
];

/** The project's Issues list filtered to one label or component (audit I-7). */
function filteredHref(projectId: string, key: "labelIds" | "componentIds", id: string): string {
  return `/projects/${projectId}/issues?${new URLSearchParams({ [key]: id })}`;
}

export function IssueClassification({
  projectId,
  issueId,
  canWrite,
  initialLabels,
  labelCatalog,
  initialComponents,
  componentCatalog,
  variant = "stack",
}: {
  /** `rows`: two rows of the issue page's Details card (Stitch 11). */
  variant?: "stack" | "rows";
  projectId: string;
  issueId: string;
  canWrite: boolean;
  initialLabels: LabelDto[];
  labelCatalog: LabelListDto;
  initialComponents: ComponentDto[];
  componentCatalog: ComponentListDto;
}) {
  const refresh = useIssueRefresh();
  const drawer = useIssueSurface() === "drawer";
  const [labels, setLabels] = useState<LabelDto[]>(initialLabels);
  const [catalog, setCatalog] = useState<LabelDto[]>(labelCatalog.items);
  const [components, setComponents] = useState<ComponentDto[]>(initialComponents);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  const selectedLabelIds = useMemo(() => new Set(labels.map((l) => l.id)), [labels]);
  const selectedComponentIds = useMemo(
    () => new Set(components.map((c) => c.id)),
    [components],
  );

  // The first page, filtered in place; past it, the server is searched (17_labels BR-9).
  const search = useLabelSearch(query, {
    enabled: true,
    initial: { items: catalog, hasMore: labelCatalog.hasMore },
  });
  const filtered = search.items;
  const current = searchIsCurrent(search, query);
  // A search always lists the exact match, so this holds past the first page too.
  const exactExists = filtered.some(
    (l) => l.name.toLowerCase() === query.trim().toLowerCase(),
  );
  // Create only once the list answers these words: the label may exist past the page.
  const offerCreate = Boolean(query.trim()) && current && !exactExists;

  async function setIssueLabels(ids: string[]) {
    setBusy(true);
    try {
      const updated = await apiRequest<LabelDto[]>(`/api/issues/${issueId}/labels`, {
        method: "PUT",
        body: { labelIds: ids },
      });
      setLabels(updated);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't update labels.");
    } finally {
      setBusy(false);
    }
  }

  function toggleLabel(id: string) {
    const ids = selectedLabelIds.has(id)
      ? labels.filter((l) => l.id !== id).map((l) => l.id)
      : [...labels.map((l) => l.id), id];
    void setIssueLabels(ids);
  }

  async function createAndAddLabel() {
    const name = query.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const color = LABEL_PALETTE[catalog.length % LABEL_PALETTE.length]!;
      const created = await apiRequest<LabelDto>(`/api/labels`, {
        method: "POST",
        body: { name, color },
      });
      setCatalog((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setQuery("");
      await setIssueLabels([...labels.map((l) => l.id), created.id]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't create the label.");
    } finally {
      setBusy(false);
    }
  }

  async function setIssueComponents(ids: string[]) {
    setBusy(true);
    try {
      const updated = await apiRequest<ComponentDto[]>(
        `/api/issues/${issueId}/components`,
        { method: "PUT", body: { componentIds: ids } },
      );
      setComponents(updated);
      // A newly added component with a lead may have auto-assigned the issue —
      // refresh so the assignee panel reflects it (BR-3).
      void refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't update components.");
    } finally {
      setBusy(false);
    }
  }

  function toggleComponent(id: string) {
    const ids = selectedComponentIds.has(id)
      ? components.filter((c) => c.id !== id).map((c) => c.id)
      : [...components.map((c) => c.id), id];
    void setIssueComponents(ids);
  }

  const rows = variant === "rows";
  const labelValue = (
    <span className="flex flex-wrap items-center gap-1.5">
      {labels.map((label) => (
        <LabelChip
          key={label.id}
          label={label}
          // Inside an editor's trigger button a link would nest; the menu
          // carries the links there instead.
          href={rows && canWrite ? null : filteredHref(projectId, "labelIds", label.id)}
          flat={rows}
          drawer={drawer}
          removable={canWrite && !rows}
          onRemove={() => toggleLabel(label.id)}
        />
      ))}
      {labels.length === 0 && (!canWrite || rows) && (
        <span className="text-[13px] text-muted-foreground">None</span>
      )}
    </span>
  );
  const componentValue =
    rows && components.length > 0 ? (
      <span
        className={cn(
          "text-[13px] font-medium",
          drawer ? "text-foreground-soft" : "text-foreground",
        )}
      >
        {canWrite
          ? components.map((c) => c.name).join(", ")
          : components.map((c, i) => (
              <span key={c.id}>
                {i > 0 && ", "}
                <Link
                  href={filteredHref(projectId, "componentIds", c.id)}
                  className="hover:text-primary hover:underline"
                >
                  {c.name}
                </Link>
              </span>
            ))}
      </span>
    ) : (
      <span className="flex flex-wrap items-center gap-1.5">
        {components.map((component) => (
          <ComponentChip
            key={component.id}
            component={component}
            href={filteredHref(projectId, "componentIds", component.id)}
            removable={canWrite}
            onRemove={() => toggleComponent(component.id)}
          />
        ))}
        {components.length === 0 && (!canWrite || rows) && (
          <span className="text-[13px] text-muted-foreground">None</span>
        )}
      </span>
    );

  return (
    <Wrap variant={variant}>
      <Field variant={variant} label="Labels" loose icon={<Tag className="h-3.5 w-3.5" />}>
        <div className="flex flex-wrap items-center gap-1.5">
          {!(rows && canWrite) && labelValue}
          {canWrite && (
            <DropdownMenu onOpenChange={(o) => !o && setQuery("")}>
              <DropdownMenuTrigger asChild>
                {rows ? (
                  <ValueButton
                    label={`Labels: ${labels.map((l) => l.name).join(", ") || "none"}. Edit labels`}
                  >
                    {labelValue}
                  </ValueButton>
                ) : (
                  <AddButton label="Add label" />
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-60">
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter" && query.trim()) {
                      e.preventDefault();
                      if (offerCreate) void createAndAddLabel();
                    }
                  }}
                  placeholder="Filter or create…"
                  className="mb-1 w-full rounded-md border border-border bg-background px-2 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
                <div
                  className={cn("max-h-56 overflow-y-auto", query.trim() && !current && "opacity-60")}
                  aria-busy={(query.trim() !== "" && !current) || undefined}
                >
                  {filtered.map((label) => (
                    <DropdownMenuItem
                      key={label.id}
                      onSelect={(e) => {
                        e.preventDefault();
                        toggleLabel(label.id);
                      }}
                      className="gap-2 text-sm"
                    >
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: label.color ?? LABEL_PALETTE[0] }}
                      />
                      <span className="flex-1 truncate">{label.name}</span>
                      {selectedLabelIds.has(label.id) && (
                        <span className="text-xs text-accent">✓</span>
                      )}
                    </DropdownMenuItem>
                  ))}
                  {offerCreate && labelCatalog.canCreate && (
                    <DropdownMenuItem
                      onSelect={(e) => {
                        e.preventDefault();
                        void createAndAddLabel();
                      }}
                      className="gap-2 text-sm"
                    >
                      <Plus className="h-3.5 w-3.5" /> Create &ldquo;{query.trim()}&rdquo;
                    </DropdownMenuItem>
                  )}
                  {filtered.length === 0 && !query.trim() && (
                    <p className="px-2 py-1.5 text-xs text-muted-foreground">
                      No labels yet.
                    </p>
                  )}
                  {search.status === "error" && (
                    <button
                      type="button"
                      onClick={search.retry}
                      className="w-full px-2 py-1.5 text-left text-xs text-muted-foreground hover:text-foreground"
                    >
                      Couldn&apos;t search labels. Try again
                    </button>
                  )}
                  {search.hasMore && <TypeToFindMore className="text-xs" />}
                </div>
                <ViewIssuesLinks
                  items={labels}
                  href={(id) => filteredHref(projectId, "labelIds", id)}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </Field>

      <Field variant={variant} label="Components" icon={<Boxes className="h-3.5 w-3.5" />}>
        <div className="flex flex-wrap items-center gap-1.5">
          {!(rows && canWrite) && componentValue}
          {canWrite && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                {rows ? (
                  <ValueButton
                    label={`Components: ${components.map((c) => c.name).join(", ") || "none"}. Edit components`}
                  >
                    {componentValue}
                  </ValueButton>
                ) : (
                  <AddButton label="Add component" />
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-60">
                <div className="max-h-56 overflow-y-auto">
                  {componentCatalog.items.map((component) => (
                    <DropdownMenuItem
                      key={component.id}
                      onSelect={(e) => {
                        e.preventDefault();
                        toggleComponent(component.id);
                      }}
                      className="gap-2 text-sm"
                    >
                      <span className="flex-1 truncate">{component.name}</span>
                      {selectedComponentIds.has(component.id) && (
                        <span className="text-xs text-accent">✓</span>
                      )}
                    </DropdownMenuItem>
                  ))}
                  {componentCatalog.items.length === 0 && (
                    <p className="px-2 py-1.5 text-xs text-muted-foreground">
                      No components. A project lead can add them in Settings.
                    </p>
                  )}
                </div>
                <ViewIssuesLinks
                  items={components}
                  href={(id) => filteredHref(projectId, "componentIds", id)}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </Field>
    </Wrap>
  );
}

/** "View issues" under an editor's menu: one link per value on this issue. */
function ViewIssuesLinks({
  items,
  href,
}: {
  items: { id: string; name: string }[];
  href: (id: string) => string;
}) {
  if (items.length === 0) return null;
  return (
    <>
      <DropdownMenuSeparator />
      <p className="px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        View issues
      </p>
      {items.map((item) => (
        <DropdownMenuItem key={item.id} asChild className="text-sm">
          <Link href={href(item.id)}>
            <span className="flex-1 truncate">{item.name}</span>
            <span aria-hidden className="text-muted-foreground">→</span>
          </Link>
        </DropdownMenuItem>
      ))}
    </>
  );
}

type Variant = "stack" | "rows";

function Wrap({ variant, children }: { variant: Variant; children: React.ReactNode }) {
  return variant === "rows" ? <>{children}</> : <div className="space-y-4">{children}</div>;
}

function Field({
  variant,
  label,
  icon,
  loose = false,
  children,
}: {
  variant: Variant;
  label: string;
  icon: React.ReactNode;
  /** Stitch 10's 6px under "LABELS", in the drawer's stacked rows. */
  loose?: boolean;
  children: React.ReactNode;
}) {
  if (variant === "rows") {
    return (
      // Labels can run onto a second line; the label then sits by the first.
      <DetailRow
        label={label}
        align={loose ? "start" : "center"}
        stackGap={loose ? "loose" : "tight"}
      >
        {children}
      </DetailRow>
    );
  }
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {icon} {label}
      </div>
      {children}
    </div>
  );
}

// forwardRef: Radix's trigger hands its ref and handlers to these buttons.
const AddButton = forwardRef<
  HTMLButtonElement,
  { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>
>(function AddButton({ label, ...props }, ref) {
  return (
    <Button
      ref={ref}
      variant="outline"
      size="sm"
      className="h-6 gap-1 px-2 text-xs"
      aria-label={label}
      {...props}
    >
      <Plus className="h-3 w-3" /> Add
    </Button>
  );
});

/** The value itself, as the menu's trigger: quiet until hovered, like DETAIL_TRIGGER. */
const ValueButton = forwardRef<
  HTMLButtonElement,
  { label: string; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>
>(function ValueButton({ label, children, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      {...props}
      className="-mx-1.5 -my-0.5 max-w-full rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none data-[state=open]:bg-surface-sunken"
    >
      {children}
    </button>
  );
});

function LabelChip({
  label,
  href,
  flat,
  drawer,
  removable,
  onRemove,
}: {
  /** Stitch's grey chip: no dot, 4px corners in the drawer (10), 6px on the page (11). */
  flat: boolean;
  drawer: boolean;
  label: LabelDto;
  /** Null inside an editor's trigger, where a link can't nest. */
  href: string | null;
  removable: boolean;
  onRemove: () => void;
}) {
  if (flat) {
    const className = cn(
      "inline-flex items-center bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground-soft",
      drawer ? "rounded" : "rounded-[6px]",
    );
    return href ? (
      <Link
        href={href}
        title={`Issues labelled ${label.name}`}
        className={cn(className, "hover:bg-surface-sunken hover:text-foreground")}
      >
        {label.name}
      </Link>
    ) : (
      <span className={className}>{label.name}</span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: label.color }} />
      {href ? (
        <Link href={href} title={`Issues labelled ${label.name}`} className="hover:underline">
          {label.name}
        </Link>
      ) : (
        label.name
      )}
      {removable && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove label ${label.name}`}
          className="text-muted-foreground hover:text-destructive"
        >
          ×
        </button>
      )}
    </span>
  );
}

function ComponentChip({
  component,
  href,
  removable,
  onRemove,
}: {
  component: ComponentDto;
  href: string;
  removable: boolean;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs">
      <Link href={href} title={`Issues in ${component.name}`} className="hover:underline">
        {component.name}
      </Link>
      {removable && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove component ${component.name}`}
          className="text-muted-foreground hover:text-destructive"
        >
          ×
        </button>
      )}
    </span>
  );
}
