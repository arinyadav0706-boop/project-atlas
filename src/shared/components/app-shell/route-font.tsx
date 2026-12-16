"use client";

import { usePathname } from "next/navigation";
import { cn } from "@/shared/lib/utils";

// Stitch set Home (02), the Inbox (04) and the Projects list (05) in Google Sans Flex and every
// other screen in Inter. Arin chose to keep each screen's own font
// (2026-12-15), so the shell takes the font of the page it holds.
const GOOGLE_SANS_PAGES = new Set(["/home", "/projects", "/notifications"]);

export function RouteFont({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <div
      className={cn(
        className,
        GOOGLE_SANS_PAGES.has(pathname) ? "font-gsans" : "font-sans",
      )}
    >
      {children}
    </div>
  );
}
