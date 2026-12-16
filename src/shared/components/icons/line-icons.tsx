import { cn } from "@/shared/lib/utils";

// The line icons the Stitch screens draw inline (Projects, Home), copied as they
// are so they look the same: 24px grid, round caps. Size comes from `className`.

type IconProps = { className?: string };

function Line({
  className,
  strokeWidth = 2,
  children,
}: IconProps & { strokeWidth?: number; children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
      className={cn("shrink-0", className)}
    >
      {children}
    </svg>
  );
}

export function SearchLine({ className }: IconProps) {
  return (
    <Line className={className}>
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </Line>
  );
}

export function PlusLine({
  className,
  strokeWidth = 2.5,
}: IconProps & { strokeWidth?: number }) {
  return (
    <Line className={className} strokeWidth={strokeWidth}>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </Line>
  );
}

export function ListLine({ className }: IconProps) {
  return (
    <Line className={className}>
      <line x1="8" y1="6" x2="21" y2="6" />
      <line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" />
      <line x1="3" y1="6" x2="3.01" y2="6" />
      <line x1="3" y1="12" x2="3.01" y2="12" />
      <line x1="3" y1="18" x2="3.01" y2="18" />
    </Line>
  );
}

export function GridLine({ className }: IconProps) {
  return (
    <Line className={className}>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
    </Line>
  );
}

const STAR =
  "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z";

/** Filled when on; an outline when off, as on Stitch's unstarred rows. */
export function StarShape({ on, className }: IconProps & { on: boolean }) {
  return on ? (
    // The edge carries the 3:1 a starred state needs; the fill stays Stitch's gold.
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      strokeWidth={1.25}
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
      className={cn("shrink-0", className)}
    >
      <path d={STAR} />
    </svg>
  ) : (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
      focusable="false"
      className={cn("shrink-0", className)}
    >
      <path d={STAR} />
    </svg>
  );
}

export function DotsLine({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
      focusable="false"
      className={cn("shrink-0", className)}
    >
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="6" cy="12" r="1.5" />
      <circle cx="18" cy="12" r="1.5" />
    </svg>
  );
}

/** Stitch 05c's empty-state folder, at stroke 1.75. */
export function FolderPlusLine({ className }: IconProps) {
  return (
    <Line className={className} strokeWidth={1.75}>
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
      <line x1="12" y1="11" x2="12" y2="17" />
      <line x1="9" y1="14" x2="15" y2="14" />
    </Line>
  );
}
