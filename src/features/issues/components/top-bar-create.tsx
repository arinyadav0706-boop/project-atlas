"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { LazyCreateIssueDialog } from "./lazy-create-issue-dialog";
import {
  OPEN_CREATE_ISSUE_EVENT,
  type OpenCreateIssueDetail,
} from "@/features/issues/lib/open-create-issue";

// The top bar's "+ Create" (UI-37), the gradient pill of Stitch 05. It works from any page:
// on a project page it starts in that project, anywhere else the person picks
// one. It also owns the `C` shortcut, because it is on every page, and opens
// for the command palette's Create issue (openCreateIssue).
export function TopBarCreate() {
  const pathname = usePathname();
  const router = useRouter();
  const projectId = /^\/projects\/([^/]+)/.exec(pathname)?.[1] ?? null;
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");

  useEffect(() => {
    function onOpen(event: Event) {
      setTitle((event as CustomEvent<OpenCreateIssueDetail>).detail?.title ?? "");
      setOpen(true);
    }
    window.addEventListener(OPEN_CREATE_ISSUE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CREATE_ISSUE_EVENT, onOpen);
  }, []);

  return (
    <LazyCreateIssueDialog
      projectId={projectId}
      initialTitle={title}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setTitle("");
      }}
      withHotkey
      onCreated={() => router.refresh()}
      trigger={
        <button
          type="button"
          aria-keyshortcuts="c"
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-action-stitch px-4 text-xs font-medium text-white shadow-[0_1px_2px_rgba(37,105,201,0.2)] transition-all hover:bg-action-stitch-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          <MaterialSymbol name={ms.add} size={16} />
          Create
        </button>
      }
    />
  );
}
