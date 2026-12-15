import Link from "next/link";
import { cn } from "@/shared/lib/utils";

// Home's in-panel tabs (BR-13, BR-14), Stitch 02's underlined strip. Links,
// not client state: a tab is a URL parameter, so it is shareable and survives
// a reload. `scroll={false}` keeps the reader where they were.
export function PanelTabs({
  label,
  tabs,
  size = "md",
}: {
  label: string;
  tabs: { href: string; label: string; active: boolean; count?: string }[];
  /** My work's 13px tabs, or Recent activity's 12.5px ones. */
  size?: "md" | "sm";
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "flex items-center overflow-x-auto border-b border-border-subtle",
        size === "md" ? "mt-2.5 gap-5" : "mt-2 gap-4",
      )}
    >
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          scroll={false}
          aria-current={tab.active ? "page" : undefined}
          className={cn(
            "relative flex shrink-0 items-center whitespace-nowrap rounded-sm transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
            size === "md" ? "pb-2 text-[13px]" : "pb-1.5 text-[12.5px]",
            tab.active
              ? "font-semibold text-accent after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-accent"
              : "font-medium text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
          {tab.active && tab.count !== undefined && (
            <span className="ml-1.5 rounded-full bg-cat-blue-tint px-1.5 text-[11px] tabular-nums text-cat-blue-ink">
              {tab.count}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
