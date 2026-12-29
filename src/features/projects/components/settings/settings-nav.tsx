"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import { CountPill } from "@/shared/components/settings/settings-parts";
import type { SettingsSection } from "@/features/projects/types/settings.types";

export type SettingsCounts = Partial<Record<SettingsSection, number>>;

const ITEMS: { section: SettingsSection; label: string; icon: MaterialSymbolName }[] = [
  { section: "general", label: "General", icon: ms.tune },
  { section: "members", label: "Members", icon: ms.group },
  { section: "statuses", label: "Statuses & workflow", icon: ms.account_tree },
  { section: "labels", label: "Labels", icon: ms.label },
  { section: "components", label: "Components", icon: ms.widgets },
  { section: "fields", label: "Custom fields", icon: ms.tune },
];

// After the divider: the two sections that act on their own (Stitch 23).
const ONWARD: { section: SettingsSection; label: string; icon: MaterialSymbolName }[] = [
  { section: "automations", label: "Automations", icon: ms.bolt },
  { section: "recurring", label: "Recurring work", icon: ms.event_repeat },
];

// Stitch 22's 240px section list. Links, so every section has its own URL
// (ADR-0078); `/settings` itself is General.
export function SettingsNav({ projectId, counts }: { projectId: string; counts: SettingsCounts }) {
  const active = (useSelectedLayoutSegment() ?? "general") as SettingsSection;

  const item = ({ section, label, icon }: (typeof ITEMS)[number]) => {
    const on = section === active;
    return (
      <Link
        key={section}
        href={`/projects/${projectId}/settings/${section}`}
        aria-current={on ? "page" : undefined}
        className={cn(
          "flex h-9 items-center justify-between rounded-full px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          on
            ? "bg-[#EAF3FD] font-semibold text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink"
            : "font-medium text-[#2E3440] hover:bg-[#F1F3F5] dark:text-foreground-soft dark:hover:bg-muted",
        )}
      >
        <span className="flex items-center gap-2">
          <MaterialSymbol
            name={icon}
            size={18}
            className={on ? undefined : "text-[#5F6672] dark:text-muted-foreground"}
          />
          <span>{label}</span>
        </span>
        {counts[section] !== undefined && <CountPill>{counts[section]}</CountPill>}
      </Link>
    );
  };

  return (
    <nav aria-label="Settings sections" className="flex w-60 flex-col gap-1">
      {ITEMS.map(item)}
      <div className="mx-3 my-2 h-px bg-[#E8EAED] dark:bg-border" aria-hidden />
      {ONWARD.map(item)}
    </nav>
  );
}
