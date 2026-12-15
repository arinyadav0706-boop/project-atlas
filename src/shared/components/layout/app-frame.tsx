import * as React from "react";
import { cn } from "@/shared/lib/utils";

// The workspace frame (04_Modernization_Audit.md §F2).
//
// Replaces `PageShell` for pages that have been migrated. Two things it does
// that PageShell did not:
//
//   1. FULL-BLEED BY DEFAULT. PageShell capped content at 1152–1280px and
//      centred it. Measured at 1920×1080 that left 168–232px of dead gutter on
//      EACH side — up to 464px of a screen the user paid for, unused. At 1440
//      the gutter is zero, which is why the problem survived review: it was
//      built at the width it looks fine at.
//
//   2. OWNS ITS HEIGHT. The workspace is a flex column with `min-h-0`, so a
//      toolbar and a table header can stay fixed while only rows scroll.
//      Before, `/issues` scrolled the whole document to 2,567px in a 1,024px
//      viewport.
//
// `measure` is the declared exception, not the default: forms and settings
// need a reading width, and 1,600px of input fields is worse than a gutter.
//
// TEMPORARY, and deliberately visible: `(app)/layout.tsx` still puts `p-6`
// on <main> for the 31 pages that have not migrated. A migrated page
// cancels it with negative margins. That inversion — padding owned by the page
// rather than the shell — is what the global flip does after the /issues gate,
// at which point `bleed` here becomes a no-op and is deleted.

const SHELL_PADDING_CANCEL = "-m-6";

const MEASURES = {
  /** Data surfaces: tables, boards, dashboards. Everything the audit measured. */
  full: "w-full",
  /** Prose and forms: settings, profile, configuration. */
  regular: "mx-auto w-full max-w-4xl",
} as const;

export function AppFrame({
  measure = "full",
  className,
  children,
}: {
  measure?: keyof typeof MEASURES;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        SHELL_PADDING_CANCEL,
        // The frame is the scroll container's child and must fill it, so the
        // workspace below can claim the remaining height rather than growing
        // the document.
        //
        // `100% + 3rem`, not `100%`: `h-full` measures the CONTENT box, which
        // `p-6` has already shortened by 24px top and bottom. Cancelling the
        // padding with a negative margin without giving those 48px back left a
        // dead strip under the pagination bar — measured, not theorised. The
        // calc disappears with the padding at the global flip.
        "flex h-[calc(100%+3rem)] min-h-0 flex-col",
        className,
      )}
    >
      <div className={cn("flex min-h-0 flex-1 flex-col", MEASURES[measure])}>{children}</div>
    </div>
  );
}

/**
 * Cancels a container's padding so a child can run to its edges and fill its
 * height.
 *
 * The project layout pads its children, because six of the seven pages inside
 * it are still V1 and expect it. The board is the seventh, and a board that
 * cannot reach the bottom of its container cannot give its columns their own
 * scrollbars. Rather than special-casing the route in the layout, the page that
 * wants the edges says so.
 *
 * TEMPORARY and deliberately visible, exactly like `SHELL_PADDING_CANCEL`
 * above: it is deleted when the last project page is migrated and the layout
 * stops padding.
 */
export function Bleed({
  padding = "p-5",
  fill = true,
  className,
  children,
}: {
  /** Must match the container's padding class. */
  padding?: "p-5";
  /** Take the container's full height (the Board). Off for a page that
   *  scrolls as a document, like Issues. */
  fill?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  // 2.5rem = the 1.25rem of `p-5` given back at the top and the bottom.
  return (
    <div
      className={cn(
        "-m-5",
        fill && "flex h-[calc(100%+2.5rem)] min-h-0 flex-col",
        className,
      )}
      data-cancels={padding}
    >
      {children}
    </div>
  );
}

/**
 * The page's identity line: breadcrumb, title, actions. 44px, one row.
 *
 * The old `PageHeader` stacked a 26px title over a subtitle and cost ~92px
 * before tabs. On the project board that contributed to 239px of chrome — 22%
 * of a 1080px viewport spent before the first card. The subtitle is not
 * deleted, it moves: `description` renders as a title tooltip, so the sentence
 * that says what a page's numbers mean is still one hover away.
 */
export function WorkspaceHeader({
  title,
  description,
  breadcrumb,
  actions,
  className,
}: {
  title: string;
  description?: string;
  breadcrumb?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex h-14 shrink-0 items-center gap-3 px-5",
        className,
      )}
    >
      {breadcrumb && (
        <div className="flex min-w-0 items-center gap-1.5 text-meta text-muted-foreground">
          {breadcrumb}
        </div>
      )}
      <h1 className="min-w-0 truncate text-page-title text-foreground" title={description}>
        {title}
      </h1>
      {actions && <div className="ml-auto flex shrink-0 items-center gap-1.5">{actions}</div>}
    </header>
  );
}

/**
 * The control strip under the header: search, filters, view switcher, actions.
 *
 * A real element rather than an ad-hoc flex row, because the audit found filter
 * bars hand-rolled per page and wrapping to two lines at 1280px. Fixed height
 * so the workspace below it can be computed rather than guessed.
 */
export function Toolbar({
  children,
  trailing,
  className,
}: {
  children: React.ReactNode;
  /** Right-aligned: counts, pagination, density — things that are not filters. */
  trailing?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-toolbar shrink-0 items-center gap-2 border-b border-border bg-surface px-5",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">{children}</div>
      {trailing && (
        <div className="flex shrink-0 items-center gap-2 pl-2">{trailing}</div>
      )}
    </div>
  );
}

/**
 * The scrolling region. Everything above it is fixed; only this moves.
 *
 * This is the piece that removes document-level scrolling, and with it the
 * "content pushed downward" complaint: the header and toolbar cannot be
 * scrolled away because they are not in the scroller.
 */
export const Workspace = React.forwardRef<
  HTMLDivElement,
  { className?: string; children: React.ReactNode }
>(function Workspace({ className, children }, ref) {
  // Forwards a ref so a page can scroll it back to the top — turning a page in
  // a table and landing halfway down the new rows is disorienting, and the
  // document is no longer the scroller, so `window.scrollTo` cannot do it.
  return (
    <div ref={ref} className={cn("min-h-0 flex-1 overflow-auto", className)}>
      {children}
    </div>
  );
});
