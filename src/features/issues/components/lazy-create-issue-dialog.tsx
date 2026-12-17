"use client";

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Slot } from "@radix-ui/react-slot";
import { Plus } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { preload, preloadWhenIdle } from "@/shared/lib/preload";
import { useCreateHotkey } from "@/features/issues/hooks/use-create-hotkey";
import type { CreateIssueDialogProps } from "./create-issue-dialog";

// Create issue is on every page but opens only on a click or `C`, and its
// form (validation, pickers, custom fields) is a large part of the shell's
// JavaScript. So the button and the hotkey load with the page and the dialog
// loads apart (PERF-16): when the page is idle, or when the pointer or focus
// reaches the button, whichever is first.
const loadDialog = () => import("./create-issue-dialog");
const CreateIssueDialog = lazy(() =>
  loadDialog().then((m) => ({ default: m.CreateIssueDialog })),
);

function warm() {
  preload(loadDialog).catch(() => {
    // Opening the dialog retries the import.
  });
}

export function LazyCreateIssueDialog({
  trigger,
  open: openProp,
  onOpenChange,
  withHotkey = false,
  ...rest
}: CreateIssueDialogProps) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOwnOpen(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange],
  );

  // Mounted from the first open on, so it closes with its animation and the
  // next open doesn't wait.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  const triggerRef = useRef<HTMLElement>(null);
  useEffect(() => preloadWhenIdle(loadDialog), []);
  useCreateHotkey(withHotkey, () => setOpen(true));

  return (
    <>
      {trigger === null ? null : (
        // What Radix's DialogTrigger would add, without loading the dialog.
        <Slot
          ref={triggerRef}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-state={open ? "open" : "closed"}
          onClick={() => setOpen(true)}
          onPointerEnter={warm}
          onFocus={warm}
        >
          {trigger ?? (
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Create issue
            </Button>
          )}
        </Slot>
      )}
      {mounted && (
        <Suspense fallback={null}>
          <CreateIssueDialog
            {...rest}
            trigger={null}
            open={open}
            onOpenChange={setOpen}
            onCloseAutoFocus={(event) => {
              // Back to the button that opened it, as DialogTrigger did.
              const button = triggerRef.current;
              if (!button) return;
              event.preventDefault();
              button.focus();
            }}
          />
        </Suspense>
      )}
    </>
  );
}
