import { cn } from "@/shared/lib/utils";

/** The EAGLES mark, as drawn on the approved Home and Sign in screens. */
export function LogoMark({ className }: { className?: string }) {
  return (
    // The viewBox hugs the shape, so a size means the size of the eagle.
    <svg viewBox="4 16 56 32" className={cn("shrink-0", className)} role="img" aria-label="EAGLES">
      <path
        fill="currentColor"
        d="M32 20c-2.4 0-4.2 1.5-5 3.6C21 18 12.5 15.6 4 16.6c6.2 3 11 7 13.8 12.2-3.8-.9-7.8-.2-11 1.8 6 1 11 3.8 14.6 8L32 48l10.6-9.4c3.6-4.2 8.6-7 14.6-8-3.2-2-7.2-2.7-11-1.8C49 23.6 53.8 19.6 60 16.6c-8.5-1-17 1.4-23 7-.8-2.1-2.6-3.6-5-3.6z"
      />
    </svg>
  );
}
