"use client";

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import { PageShell } from "@/shared/components/ui/page-shell";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { Switch } from "@/shared/components/ui/switch";
import type { CustomFieldDefinitionDto } from "@/features/custom-fields/types/custom-field.types";
import type { ProjectOption } from "@/features/saved-views/components/issue-filter-bar";
import type { SavedViewDto } from "@/features/saved-views/types/saved-view.types";
import { useOpenedOnce } from "@/shared/hooks/use-opened-once";
import { preloadWhenIdle } from "@/shared/lib/preload";
import { DashboardRail } from "@/features/dashboards/components/dashboard-rail";
import { SortableWidget } from "@/features/dashboards/components/sortable-widget";
import type { WidgetDraft } from "@/features/dashboards/components/widget-dialog";
import { MAX_WIDGETS } from "@/features/dashboards/types/dashboard.types";
import { defaultDeliveryOptions, isDeliveryWidgetType } from "@/features/dashboards/lib/delivery-widget";
import { deliveryOptionsPayload } from "@/features/dashboards/lib/delivery-widget";
import type { DeliveryChoices } from "@/features/dashboards/components/widget-dialog";
import type {
  DashboardDto,
  DashboardSummaryDto,
  DashboardWidgetDto,
  WidgetDataDto,
} from "@/features/dashboards/types/dashboard.types";

// Dashboards (25_dashboards.md §5, ADR-0044).
//
// Config and data are two separate requests on purpose: the config is small and
// changes when someone edits it, the data is the expensive part and is fetched
// for EVERY widget in one call. A reorder therefore does not refetch anything —
// widget ids survive a save, so the data already on screen stays correct.

// The dashboard and card dialogs (Radix Select, the filter bar, the delivery
// fields) open only on a click, so they load apart from the page (PERF-21):
// when it is idle, and stay mounted from their first opening so they close
// with their animation.
const loadDashboardDialog = () => import("@/features/dashboards/components/dashboard-dialog");
const loadWidgetDialog = () => import("@/features/dashboards/components/widget-dialog");
const DashboardDialog = lazy(() => loadDashboardDialog().then((m) => ({ default: m.DashboardDialog })));
const WidgetDialog = lazy(() => loadWidgetDialog().then((m) => ({ default: m.WidgetDialog })));

function toPayload(w: DashboardWidgetDto | WidgetDraft) {
  if (isDeliveryWidgetType(w.type)) {
    // A delivery card sends its options and nothing of an issue card's.
    return {
      id: w.id,
      title: w.title,
      type: w.type,
      width: w.width,
      options: deliveryOptionsPayload(w.type, w.options ?? defaultDeliveryOptions(w.type)),
    };
  }
  return {
    id: w.id,
    title: w.title,
    type: w.type,
    width: w.width,
    filter: w.filter,
    savedViewId: w.savedViewId,
    breakdownBy: w.breakdownBy,
    sort: w.sort,
  };
}

export function DashboardsWorkspace({
  initialDashboards,
  initialDashboard,
  projects,
  currentUserId,
  savedViews,
  filterableFields,
  deliveryChoices,
}: {
  initialDashboards: DashboardSummaryDto[];
  /** Resolved server-side from `?d=`, so a link opens on the right one. */
  initialDashboard: DashboardDto | null;
  projects: ProjectOption[];
  currentUserId: string;
  savedViews: SavedViewDto[];
  filterableFields: CustomFieldDefinitionDto[];
  /** A delivery card's project and team choices: the Delivery page's (BR-15). */
  deliveryChoices: DeliveryChoices;
}) {
  const [dashboards, setDashboards] = useState(initialDashboards);
  const [dashboard, setDashboard] = useState<DashboardDto | null>(initialDashboard);
  const [data, setData] = useState<Record<string, WidgetDataDto>>({});
  const [loadingData, setLoadingData] = useState(false);
  // When the data was read: list rows count their age from it, so every row
  // on screen agrees and nothing reads the clock during render.
  const [loadedAt, setLoadedAt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [widgetDialog, setWidgetDialog] = useState<{
    open: boolean;
    widget: DashboardWidgetDto | null;
  }>({ open: false, widget: null });

  const settingsMounted = useOpenedOnce(settingsOpen);
  const widgetDialogMounted = useOpenedOnce(widgetDialog.open);
  useEffect(() => preloadWhenIdle(loadDashboardDialog), []);
  useEffect(() => preloadWhenIdle(loadWidgetDialog), []);

  // Guards a slow data response for one dashboard landing after a faster one
  // for the dashboard the reader has since switched to.
  const requestId = useRef(0);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const loadData = useCallback(async (id: string) => {
    const token = ++requestId.current;
    setLoadingData(true);
    try {
      const rows = await apiRequest<WidgetDataDto[]>(`/api/dashboards/${id}/data`);
      if (token !== requestId.current) return;
      setData(Object.fromEntries(rows.map((r) => [r.widgetId, r])));
      setLoadedAt(Date.now());
    } catch (error) {
      if (token !== requestId.current) return;
      toast.error(error instanceof Error ? error.message : "Couldn't load the cards.");
    } finally {
      if (token === requestId.current) setLoadingData(false);
    }
  }, []);

  const dashboardId = dashboard?.id ?? null;
  const widgetCount = dashboard?.widgets.length ?? 0;

  // Only when the dashboard itself changes. Editing a widget refetches from
  // `persist` instead — keying this on the widget count too would fire a second
  // identical request every time a card was added or removed.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches from the server; the synchronous setState is that request's loading flag
    if (dashboardId) void loadData(dashboardId);
  }, [dashboardId, loadData]);

  // Keep the URL pointing at what is on screen, so a dashboard is a link.
  useEffect(() => {
    window.history.replaceState(
      null,
      "",
      dashboardId ? `/dashboards?d=${dashboardId}` : "/dashboards",
    );
  }, [dashboardId]);

  async function select(summary: DashboardSummaryDto) {
    if (summary.id === dashboardId) return;
    setEditing(false);
    setData({});
    try {
      setDashboard(await apiRequest<DashboardDto>(`/api/dashboards/${summary.id}`));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't open that dashboard.");
    }
  }

  /**
   * Persist the whole widget set. The array's order IS the display order, so a
   * reorder and an edit are the same call and cannot disagree with each other.
   */
  async function persist(widgets: (DashboardWidgetDto | WidgetDraft)[], refetch: boolean) {
    if (!dashboard) return;
    setSaving(true);
    try {
      const saved = await apiRequest<DashboardDto>(
        `/api/dashboards/${dashboard.id}/widgets`,
        { method: "PUT", body: { widgets: widgets.map(toPayload) } },
      );
      setDashboard(saved);
      setDashboards((prev) =>
        prev.map((d) =>
          d.id === saved.id ? { ...d, widgetCount: saved.widgets.length } : d,
        ),
      );
      if (refetch) await loadData(saved.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the layout.");
      // Re-read rather than guessing what the server kept.
      try {
        setDashboard(await apiRequest<DashboardDto>(`/api/dashboards/${dashboard.id}`));
      } catch {
        /* the toast above is the report; a failed re-read changes nothing. */
      }
    } finally {
      setSaving(false);
    }
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!dashboard || !over || active.id === over.id) return;
    const from = dashboard.widgets.findIndex((w) => w.id === active.id);
    const to = dashboard.widgets.findIndex((w) => w.id === over.id);
    if (from === -1 || to === -1) return;

    // Optimistic: the grid settles immediately. Nothing is refetched, because
    // moving a card does not change what it counts.
    const next = arrayMove(dashboard.widgets, from, to);
    setDashboard({ ...dashboard, widgets: next });
    void persist(next, false);
  }

  function saveWidget(draft: WidgetDraft) {
    if (!dashboard) return;
    const exists = dashboard.widgets.some((w) => w.id === draft.id);
    const next: (DashboardWidgetDto | WidgetDraft)[] = exists
      ? dashboard.widgets.map((w) => (w.id === draft.id ? { ...w, ...draft } : w))
      : [...dashboard.widgets, draft];
    void persist(next, true);
  }

  function removeWidget(id: string) {
    if (!dashboard) return;
    void persist(
      dashboard.widgets.filter((w) => w.id !== id),
      false,
    );
  }

  async function deleteDashboard() {
    if (!dashboard) return;
    if (!window.confirm(`Delete "${dashboard.name}"? This can't be undone from here.`)) {
      return;
    }
    try {
      await apiRequest(`/api/dashboards/${dashboard.id}`, { method: "DELETE" });
      const remaining = dashboards.filter((d) => d.id !== dashboard.id);
      setDashboards(remaining);
      setDashboard(null);
      setEditing(false);
      toast.success(`Deleted "${dashboard.name}".`);
      const first = remaining[0];
      if (first) void select(first);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete the dashboard.");
    }
  }

  const canEdit = dashboard?.canEdit ?? false;
  const atWidgetCap = widgetCount >= MAX_WIDGETS;

  const openNew = () => setWidgetDialog({ open: true, widget: null });
  const startCreate = () => {
    setCreating(true);
    setSettingsOpen(true);
  };

  return (
    <PageShell width="wide">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[248px_minmax(0,1fr)]">
        <DashboardRail
          dashboards={dashboards}
          activeId={dashboardId}
          currentUserId={currentUserId}
          onSelect={select}
          onCreate={startCreate}
        />

        <div className="flex min-w-0 flex-col gap-5">
          {dashboard && (
            <Header
              dashboard={dashboard}
              currentUserId={currentUserId}
              editing={editing}
              onEditing={setEditing}
              addDisabled={atWidgetCap || saving}
              onAdd={openNew}
            />
          )}

          {editing && dashboard && canEdit && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-dashed border-[#C9CDD3] bg-surface px-4 py-3 dark:border-border-strong">
              <p className="text-[13px] text-muted-foreground">
                Drag a card by its grip to reorder. Changes save as you make them.
              </p>
              <div className="flex items-center gap-3">
                <span className="text-[12px] tabular-nums text-muted-foreground">
                  {widgetCount} of {MAX_WIDGETS} cards
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCreating(false);
                    setSettingsOpen(true);
                  }}
                  className="rounded-full border border-border px-3 py-1.5 text-[12px] font-medium text-foreground-soft transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  Rename or share
                </button>
                <button
                  type="button"
                  onClick={deleteDashboard}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-[12px] font-medium text-danger-ink transition-colors hover:bg-danger-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <MaterialSymbol name={ms.delete} size={16} />
                  Delete dashboard
                </button>
              </div>
            </div>
          )}

          {!dashboard ? (
            <EmptyCard
              title={dashboards.length === 0 ? "No dashboards yet" : "Choose a dashboard"}
              body={
                dashboards.length === 0
                  ? "A dashboard is a page of saved questions — open bugs, work by assignee, what's due this week."
                  : "Pick one from the list to open it."
              }
              action={dashboards.length === 0 ? { label: "+ New dashboard", onClick: startCreate } : null}
            />
          ) : dashboard.widgets.length === 0 ? (
            <EmptyCard
              title="No cards yet"
              body={
                canEdit
                  ? "Add a card to pin a count, a breakdown, or a list of issues."
                  : "The owner hasn't added any cards to this dashboard."
              }
              action={canEdit ? { label: "+ Add your first card", onClick: openNew } : null}
            />
          ) : (
            <DndContext
              // A fixed id: dnd-kit numbers its aria ids from a module counter, which
              // differs between the server render and the client and fails hydration.
              id="dashboards-dnd"
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onDragEnd}
            >
              <SortableContext
                items={dashboard.widgets.map((w) => w.id)}
                strategy={rectSortingStrategy}
              >
                {/* Fixed-size cards (Stitch 17: 300px rows): a long list or
                    breakdown scrolls inside its card instead of stretching
                    its whole row. */}
                <div className="grid grid-cols-1 gap-4 lg:auto-rows-[300px] lg:grid-cols-3">
                  {dashboard.widgets.map((widget) => (
                    <SortableWidget
                      key={widget.id}
                      widget={widget}
                      data={data[widget.id]}
                      editing={editing}
                      canEdit={canEdit}
                      onEdit={() => setWidgetDialog({ open: true, widget })}
                      currentUserId={currentUserId}
                      now={loadedAt}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}

          {loadingData && dashboard && dashboard.widgets.length > 0 && (
            <Skeleton className="h-1 w-full rounded-full" />
          )}
        </div>
      </div>

      {settingsMounted && (
        <Suspense fallback={null}>
          <DashboardDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            dashboard={creating ? null : dashboard}
            onSaved={(saved, created) => {
              setDashboard(saved);
              setDashboards((prev) => {
                const summary: DashboardSummaryDto = {
                  id: saved.id,
                  name: saved.name,
                  visibility: saved.visibility,
                  owner: saved.owner,
                  canEdit: saved.canEdit,
                  widgetCount: saved.widgets.length,
                };
                return created
                  ? [...prev, summary].sort((a, b) => a.name.localeCompare(b.name))
                  : prev.map((d) => (d.id === saved.id ? summary : d));
              });
              if (created) setEditing(true);
              toast.success(created ? `Created "${saved.name}".` : "Dashboard updated.");
            }}
          />
        </Suspense>
      )}

      {widgetDialogMounted && (
        <Suspense fallback={null}>
          <WidgetDialog
            open={widgetDialog.open}
            onOpenChange={(open) => setWidgetDialog((prev) => ({ ...prev, open }))}
            widget={widgetDialog.widget}
            cardCount={widgetCount}
            projects={projects}
            currentUserId={currentUserId}
            savedViews={savedViews}
            filterableFields={filterableFields}
            deliveryChoices={deliveryChoices}
            onSave={saveWidget}
            onDelete={
              widgetDialog.widget
                ? () => removeWidget(widgetDialog.widget!.id)
                : undefined
            }
          />
        </Suspense>
      )}
    </PageShell>
  );
}

/** Stitch 17's header: what this is, whose it is, and the Edit switch. */
function Header({
  dashboard,
  currentUserId,
  editing,
  onEditing,
  addDisabled,
  onAdd,
}: {
  dashboard: DashboardDto;
  currentUserId: string;
  editing: boolean;
  onEditing: (next: boolean) => void;
  addDisabled: boolean;
  onAdd: () => void;
}) {
  const own = dashboard.owner.id === currentUserId;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#F5EEED] text-[#845C58] dark:bg-[#2B2322] dark:text-[#CFA9A4]">
          <MaterialSymbol name={ms.grid_view_fill1} size={20} />
        </span>
        <h1 className="truncate text-[24px] font-semibold tracking-[-0.01em] text-foreground">
          {dashboard.name}
        </h1>
        {dashboard.visibility === "SHARED" ? (
          <span className="rounded-full bg-muted px-2.5 py-1 text-[12px] font-medium text-muted-foreground">
            Shared with everyone
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[12px] font-medium text-muted-foreground">
            <MaterialSymbol name={ms.lock} size={14} />
            Private
          </span>
        )}
        {own ? (
          <span className="text-[13px] text-muted-foreground">Owned by you</span>
        ) : (
          <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <UserAvatar name={dashboard.owner.name} src={dashboard.owner.avatarUrl} className="size-5 text-[9px]" />
            Owned by {dashboard.owner.name}
          </span>
        )}
      </div>

      {dashboard.canEdit ? (
        <div className="flex items-center gap-2">
          <label htmlFor="dashboard-edit" className="text-[13px] font-medium text-foreground-soft">
            Edit
          </label>
          <Switch id="dashboard-edit" size="sm" checked={editing} onCheckedChange={onEditing} />
          {editing && (
            <Button
              variant="gradient"
              className="ml-2 rounded-full font-semibold shadow-none"
              disabled={addDisabled}
              title={addDisabled ? `A dashboard holds at most ${MAX_WIDGETS} cards.` : undefined}
              onClick={onAdd}
            >
              + Add card
            </Button>
          )}
        </div>
      ) : (
        <span className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
          <MaterialSymbol name={ms.lock} size={16} />
          View only
        </span>
      )}
    </div>
  );
}

/** Stitch 17e: a card, an illustration of three cards, one line and one action. */
function EmptyCard({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action: { label: string; onClick: () => void } | null;
}) {
  return (
    <div className="flex h-[420px] flex-col items-center justify-center rounded-[14px] border border-border bg-surface p-8 text-center shadow-[0_1px_2px_rgba(11,13,18,0.03)]">
      {/* Stitch 17e's hexes in light; dark mode mixes the same hues down. */}
      <svg width="164" height="104" viewBox="0 0 164 104" fill="none" aria-hidden className="mb-5">
        <rect x="8" y="20" width="64" height="52" rx="10" className="fill-cat-blue-tint stroke-[#BFD9F9] dark:stroke-[color-mix(in_srgb,hsl(var(--cat-blue))_30%,transparent)]" strokeWidth="1.5" />
        <rect x="18" y="32" width="16" height="16" rx="4" className="fill-cat-blue" fillOpacity="0.2" />
        <rect x="40" y="35" width="20" height="10" rx="3" className="fill-cat-blue" fillOpacity="0.45" />
        <rect x="18" y="56" width="42" height="5" rx="2.5" className="fill-[#BFD9F9] dark:fill-[color-mix(in_srgb,hsl(var(--cat-blue))_30%,transparent)]" />
        <rect x="92" y="14" width="64" height="52" rx="10" className="fill-[#F1EDFB] stroke-[#D8CCF8] dark:fill-cat-violet-tint dark:stroke-[color-mix(in_srgb,hsl(var(--cat-violet))_30%,transparent)]" strokeWidth="1.5" />
        <rect x="102" y="26" width="44" height="6" rx="3" className="fill-cat-violet" fillOpacity="0.3" />
        <rect x="102" y="38" width="34" height="6" rx="3" className="fill-cat-violet" fillOpacity="0.2" />
        <rect x="102" y="50" width="40" height="6" rx="3" className="fill-cat-violet" fillOpacity="0.2" />
        <rect x="46" y="36" width="72" height="56" rx="10" className="fill-[#FFF4EC] stroke-[#FFD8BF] dark:fill-cat-orange-tint dark:stroke-[color-mix(in_srgb,hsl(var(--cat-orange))_30%,transparent)]" strokeWidth="1.5" />
        <rect x="58" y="48" width="24" height="5" rx="2.5" className="fill-cat-orange" fillOpacity="0.35" />
        <rect x="58" y="60" width="48" height="7" rx="3.5" className="fill-cat-orange" fillOpacity="0.5" />
        <rect x="58" y="73" width="32" height="7" rx="3.5" className="fill-cat-orange" fillOpacity="0.25" />
      </svg>
      <h2 className="mb-2 text-[18px] font-semibold text-foreground">{title}</h2>
      <p className={cn("max-w-[340px] text-[14px] leading-normal text-muted-foreground", action && "mb-6")}>
        {body}
      </p>
      {action && (
        <Button
          variant="gradient"
          className="h-auto rounded-full px-5 py-2.5 font-semibold leading-normal shadow-[0_1px_2px_rgba(37,105,201,0.25)]"
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}
