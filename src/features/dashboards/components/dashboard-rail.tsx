"use client";

import { UserAvatar } from "@/shared/components/ui/avatar";
import { cn } from "@/shared/lib/utils";
import type { DashboardSummaryDto } from "@/features/dashboards/types/dashboard.types";

// The dashboards a reader may open (Stitch 17): their own, then everything
// shared by others with the owner under each, so a reader knows whose numbers
// they are looking at and who to ask.
//
// Grouped by OWNER, not by `canEdit`: an org admin can edit anyone's shared
// dashboard, and filing those under "My dashboards" would claim they own them.
export function DashboardRail({
  dashboards,
  activeId,
  currentUserId,
  onSelect,
  onCreate,
}: {
  dashboards: DashboardSummaryDto[];
  activeId: string | null;
  currentUserId: string;
  onSelect: (dashboard: DashboardSummaryDto) => void;
  onCreate: () => void;
}) {
  const mine = dashboards.filter((d) => d.owner.id === currentUserId);
  const shared = dashboards.filter((d) => d.owner.id !== currentUserId);

  return (
    <nav
      aria-label="Dashboards"
      className="rounded-[14px] border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(11,13,18,0.03)]"
    >
      <Heading>My dashboards</Heading>
      {mine.length === 0 ? (
        <p className="px-3 py-1.5 text-[12px] text-muted-foreground">None yet.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {mine.map((d) => (
            <li key={d.id}>
              <Item active={d.id === activeId} onClick={() => onSelect(d)}>
                {d.name}
              </Item>
            </li>
          ))}
        </ul>
      )}

      {shared.length > 0 && (
        <>
          <Heading className="mt-5">Shared</Heading>
          <ul className="flex flex-col gap-1.5">
            {shared.map((d) => (
              <li key={d.id}>
                <Item active={d.id === activeId} onClick={() => onSelect(d)}>
                  {/* Stitch 17 sets a shared name darker than your own. */}
                  <span className={cn("block truncate", d.id !== activeId && "text-foreground")}>
                    {d.name}
                  </span>
                  <span className="mt-1 flex items-center gap-1.5 text-[12px] font-normal text-muted-foreground">
                    <UserAvatar name={d.owner.name} src={d.owner.avatarUrl} className="size-[18px] text-[9px]" />
                    <span className="truncate">{d.owner.name}</span>
                  </span>
                </Item>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-4 border-t border-border pt-3">
        <button
          type="button"
          onClick={onCreate}
          className="w-full rounded-full px-3 py-2 text-left text-[13px] font-semibold text-accent transition-colors hover:bg-accent-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          + New dashboard
        </button>
      </div>
    </nav>
  );
}

function Heading({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <h2
      className={cn(
        "mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground",
        className,
      )}
    >
      {children}
    </h2>
  );
}

function Item({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "block w-full rounded-full px-3 py-2 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        active
          ? "bg-accent-tint font-semibold text-accent"
          : "font-medium text-foreground-soft hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}
