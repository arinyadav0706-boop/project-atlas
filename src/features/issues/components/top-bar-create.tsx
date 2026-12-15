"use client";

import { usePathname, useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { CreateIssueDialog } from "./create-issue-dialog";

// The top bar's "+ Create" (UI-37, Stitch 12's shell). It works from any page:
// on a project page it starts in that project, anywhere else the person picks
// one. It also owns the `C` shortcut, because it is on every page.
export function TopBarCreate() {
  const pathname = usePathname();
  const router = useRouter();
  const projectId = /^\/projects\/([^/]+)/.exec(pathname)?.[1] ?? null;
  return (
    <CreateIssueDialog
      projectId={projectId}
      withHotkey
      onCreated={() => router.refresh()}
      trigger={
        <button
          type="button"
          aria-keyshortcuts="c"
          className="flex h-[34px] shrink-0 items-center gap-1.5 rounded-[8px] bg-eagle px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-eagle-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          Create
        </button>
      }
    />
  );
}
