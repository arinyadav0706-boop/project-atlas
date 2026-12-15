"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { withDrawerIssue } from "@/features/issues/lib/issue-drawer-url";

/**
 * A link that opens an issue in the drawer: a real href, so a middle click or
 * "open in new tab" still works, and a plain click that adds a history entry
 * without a server round trip (Next syncs useSearchParams with pushState).
 */
export function useIssueDrawerLink() {
  const pathname = usePathname();
  const search = useSearchParams();

  return (key: string) => {
    const href = withDrawerIssue(pathname, search.toString(), key);
    return {
      href,
      onClick(e: React.MouseEvent<HTMLAnchorElement>) {
        if (e.defaultPrevented || e.button !== 0) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        window.history.pushState(null, "", href);
      },
    };
  };
}
