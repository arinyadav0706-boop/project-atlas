"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { ADMIN_SECTIONS } from "@/features/admin/registry/admin-sections";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { cn } from "@/shared/lib/utils";

// Stitch 24's 240px section list, built from the registry (ADR-0022 §3,
// ADR-0080) and filtered to the ids the server said this actor may see. A new
// admin area is one registry entry; nothing here changes.
export function AdminConsoleNav({ allowedIds }: { allowedIds: string[] }) {
  const segment = useSelectedLayoutSegment();
  const items = ADMIN_SECTIONS.filter((s) => allowedIds.includes(s.id)).sort(
    (a, b) => a.order - b.order,
  );

  return (
    <nav aria-label="Admin sections" className="flex flex-col gap-1">
      {items.map((s) => {
        const on = s.href === `/admin/${segment ?? ""}`;
        return (
          <Link
            key={s.id}
            href={s.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-2.5 rounded-full px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              // Stitch's #2F7EDA words on #EAF3FD are 3.7:1; #1C6EC9 is the
              // nearest passing shade (as the project settings nav, UI-71).
              on
                ? "bg-[#EAF3FD] font-semibold text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink"
                : "font-medium text-[#2E3440] hover:bg-[#F1F3F5] dark:text-foreground-soft dark:hover:bg-muted",
            )}
          >
            <MaterialSymbol
              name={on ? s.iconFilled : s.icon}
              size={18}
              className={on ? undefined : "text-[#5F6672] dark:text-muted-foreground"}
            />
            <span>{s.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
