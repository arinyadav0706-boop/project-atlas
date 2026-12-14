import * as React from "react";

/** A whole page that is only a message: not found, or something broke. */
export function StatePage({
  art,
  title,
  description,
  action,
}: {
  art: React.ReactNode;
  title: string;
  description: string;
  action: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center text-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2">
      <div aria-hidden>{art}</div>
      <h1 className="mt-5 text-2xl font-semibold tracking-[-0.01em] text-foreground">
        {title}
      </h1>
      <p className="mt-2 max-w-[480px] text-[15px] leading-6 text-muted-foreground">
        {description}
      </p>
      <div className="mt-6">{action}</div>
    </div>
  );
}

/** Soft overlapping cards: somewhere a page should be. Decoration only. */
export function MissingPageArt() {
  return (
    <svg
      width="220"
      height="160"
      viewBox="0 0 220 160"
      fill="none"
      className="text-brand"
    >
      <rect
        x="28"
        y="34"
        width="112"
        height="76"
        rx="16"
        transform="rotate(-6 28 34)"
        className="fill-accent-tint"
      />
      <rect
        x="74"
        y="48"
        width="116"
        height="80"
        rx="16"
        transform="rotate(5 74 48)"
        fill="currentColor"
        fillOpacity="0.3"
      />
      <rect x="52" y="42" width="116" height="78" rx="16" fill="currentColor" />
      <circle cx="164" cy="40" r="18" fill="currentColor" fillOpacity="0.7" />
      <rect x="68" y="64" width="52" height="10" rx="5" fill="white" fillOpacity="0.9" />
      <rect x="68" y="82" width="84" height="8" rx="4" fill="white" fillOpacity="0.45" />
    </svg>
  );
}
