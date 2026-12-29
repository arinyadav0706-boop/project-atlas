"use client";

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { DRAWER_PARAM, withDrawerIssue } from "@/features/issues/lib/issue-drawer-url";
import { preload, preloadWhenIdle } from "@/shared/lib/preload";
import { announceIssueChanged } from "./issue-changed";
import type { IssueDrawerDto } from "@/features/issues/types/issue-drawer.types";

// The issue drawer (Stitch 10, 04_issues BR-15), mounted once in the project
// layout and opened by `?issue=KEY` on any project page: Board, Backlog and
// the Issues list link there. Its data is one read of the drawer endpoint;
// every edit goes through the issue's own endpoints, then the drawer rereads
// and the page behind refreshes.

// The drawer's body (tabs, comments, time, subtasks) is most of a project
// page's JavaScript and shows only after a click, so it loads apart from the
// page (PERF-16): when idle, or the moment an issue is asked for.
const loadView = () => import("./issue-drawer-view");
const IssueDrawerView = lazy(() => loadView().then((m) => ({ default: m.IssueDrawerView })));

interface Loaded {
  key: string;
  data: IssueDrawerDto | null;
  error: string | null;
  thisYear: number;
}

async function readDrawer(projectId: string, key: string): Promise<Loaded> {
  const thisYear = new Date().getUTCFullYear();
  try {
    const data = await apiRequest<IssueDrawerDto>(
      `/api/projects/${projectId}/issues/drawer?key=${encodeURIComponent(key)}`,
    );
    return { key, data, error: null, thisYear };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn't open the issue.";
    return { key, data: null, error: message, thisYear };
  }
}

export function IssueDrawer({
  projectId,
  projectName,
  viewerId,
}: {
  projectId: string;
  projectName: string;
  viewerId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const key = search.get(DRAWER_PARAM);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  // The latest key, so a slow response for an issue no longer open is dropped.
  const current = useRef(key);
  // Opened from this page in this visit (a click pushed the history entry), so
  // closing is Back. Landed on with the drawer open, closing replaces instead:
  // Back would leave the site.
  const sawClosed = useRef(key === null);
  useEffect(() => {
    current.current = key;
    if (key === null) sawClosed.current = true;
  }, [key]);

  useEffect(() => preloadWhenIdle(loadView), []);

  useEffect(() => {
    if (key === null) return;
    // Alongside the read, not after it.
    preload(loadView).catch(() => {
      // Rendering the view retries the import and shows its own error.
    });
    void readDrawer(projectId, key).then((next) => {
      if (current.current === key) setLoaded(next);
    });
  }, [projectId, key]);

  const refresh = useCallback(async () => {
    router.refresh();
    announceIssueChanged();
    const k = current.current;
    if (k === null) return;
    const next = await readDrawer(projectId, k);
    if (current.current === k) setLoaded(next);
  }, [router, projectId]);

  function close(how: "back" | "replace" = "back") {
    if (how === "back" && sawClosed.current) {
      window.history.back();
      return;
    }
    window.history.replaceState(
      null,
      "",
      withDrawerIssue(pathname, search.toString(), null),
    );
  }

  const shown = key !== null && loaded?.key === key ? loaded : null;

  return (
    <DialogPrimitive.Root
      open={key !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(11,13,18,0.24)] backdrop-blur-[1.5px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-50 flex w-[640px] max-w-full flex-col overflow-hidden rounded-l-2xl bg-surface dark:border-l dark:border-border shadow-[-8px_0_32px_rgba(11,13,18,0.16),-2px_0_8px_rgba(11,13,18,0.06)] duration-200 focus:outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-right"
        >
          {shown?.data ? (
            <Suspense fallback={<DrawerLoading label={key ?? ""} />}>
              <IssueDrawerView
                // A new issue starts fresh: open tab, drafts and edit state.
                key={shown.data.issue.id}
                projectId={projectId}
                projectName={projectName}
                viewerId={viewerId}
                data={shown.data}
                thisYear={shown.thisYear}
                refresh={refresh}
                onDeleted={() => close("replace")}
              />
            </Suspense>
          ) : shown?.error ? (
            <DrawerMessage
              title={`Couldn't open ${key}`}
              body={`${shown.error} It may have been deleted, or be in a project you can't see.`}
            />
          ) : (
            <DrawerLoading label={key ?? ""} />
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function CloseButton() {
  return (
    <DialogPrimitive.Close
      aria-label="Close"
      className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <MaterialSymbol name={ms.close} size={18} />
    </DialogPrimitive.Close>
  );
}

function DrawerLoading({ label }: { label: string }) {
  return (
    <div aria-busy className="flex flex-col gap-5 p-6">
      <DialogPrimitive.Title asChild>
        <span className="sr-only">Loading {label}</span>
      </DialogPrimitive.Title>
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-48" />
        <CloseButton />
      </div>
      <Skeleton className="h-8 w-3/4" />
      <div className="flex gap-2">
        <Skeleton className="h-7 w-24 rounded-full" />
        <Skeleton className="h-7 w-28 rounded-full" />
        <Skeleton className="h-7 w-20 rounded-full" />
      </div>
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function DrawerMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-start justify-between gap-4">
        <DialogPrimitive.Title className="text-[17px] font-semibold text-foreground">
          {title}
        </DialogPrimitive.Title>
        <CloseButton />
      </div>
      <p className="text-[13px] text-muted-foreground">{body}</p>
    </div>
  );
}
