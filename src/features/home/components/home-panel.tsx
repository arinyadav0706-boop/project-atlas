import type { ReactNode } from "react";
import Link from "next/link";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import { cn } from "@/shared/lib/utils";
import type { HomePanelId } from "@/features/home/lib/home-layout";
import { HidePanelMenu } from "./hide-panel-menu";

// Stitch 02's card grammar, shared by every Home panel: a 15px title with an
// optional quiet note or count, an optional link on the right, the body, and
// an optional footer over a hairline.

export const CARD = "rounded-card border border-border bg-surface shadow-card";

export function HomePanel({
  id,
  title,
  note,
  count,
  link,
  aside,
  tabs,
  footer,
  children,
  className,
  wide = false,
  hide,
}: {
  id: string;
  title: ReactNode;
  /** "· Active sprint", "12 open · 3 due this week". */
  note?: ReactNode;
  count?: ReactNode;
  link?: { href: string; label: string };
  /** Right side of the header when it is not a link (legends, a period). */
  aside?: ReactNode;
  tabs?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  /** The span-2 panels pad 24px at the sides, as in Stitch. */
  wide?: boolean;
  /** The panels Stitch 02 gives a "⋯": it hides this one (BR-26). */
  hide?: HomePanelId;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(CARD, "flex min-w-0 flex-col overflow-hidden py-5", wide ? "px-5 sm:px-6" : "px-5", className)}
    >
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 items-center gap-2">
          <h2 id={id} className="truncate text-[15px] font-semibold text-foreground">
            {title}
          </h2>
          {count}
          {note && <span className="truncate text-[12.5px] text-muted-foreground">{note}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {link ? (
            <Link
              href={link.href}
              className="shrink-0 rounded-sm text-[13px] font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {link.label}
            </Link>
          ) : (
            aside
          )}
          {hide && <HidePanelMenu panel={hide} />}
        </div>
      </div>
      {tabs}
      {children}
      {footer && (
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-border-subtle pt-2 text-[11.5px] text-muted-foreground">
          {footer}
        </div>
      )}
    </section>
  );
}

const PILL = {
  danger: "bg-danger-tint text-danger-ink",
  accent: "bg-cat-blue-tint text-cat-blue-ink",
} as const;

export function CountPill({ tone, children }: { tone: keyof typeof PILL; children: ReactNode }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums", PILL[tone])}>
      {children}
    </span>
  );
}

// Stitch 02's icon colours where they reach 3:1 on their tint; orange, green
// and cyan don't, so they take the -ink shade (UI-48). The pink tile's ground
// is Stitch's #FFF0F0.
const TILE = {
  blue: "bg-cat-blue-tint text-cat-blue",
  orange: "bg-cat-orange-tint text-cat-orange-ink",
  violet: "bg-cat-violet-tint text-cat-violet",
  green: "bg-cat-green-tint text-cat-green-ink",
  pink: "bg-[#FFF0F0] text-cat-pink dark:bg-cat-pink-tint",
  cyan: "bg-cat-cyan-tint text-cat-cyan-ink",
} as const;

export type TileTone = keyof typeof TILE;

/** A 36px tinted icon tile, the attention rows' marker. */
export function IconTile({
  icon,
  tone,
  className,
}: {
  icon: MaterialSymbolName;
  tone: TileTone;
  className?: string;
}) {
  return (
    <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-[10px]", TILE[tone], className)}>
      <MaterialSymbol name={icon} size={18} />
    </span>
  );
}

/** An empty panel: the tile, a title and one sentence, centred in the body. */
export function HomeEmpty({
  icon,
  tone = "blue",
  title,
  children,
}: {
  icon: MaterialSymbolName;
  tone?: TileTone;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-6 text-center">
      <IconTile icon={icon} tone={tone} className="size-11 rounded-xl" />
      <p className="mt-3 text-[13.5px] font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-[340px] text-[12.5px] text-muted-foreground">{children}</p>
    </div>
  );
}
