"use client";

import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useOpenedOnce } from "@/shared/hooks/use-opened-once";
import { preload, preloadWhenIdle } from "@/shared/lib/preload";
import { ADMIN_PRIMARY } from "@/features/admin/components/admin-parts";

// Invite user's button. The dialog (react-hook-form, its fields) opens only on
// a click, so it loads apart from the Users page (PERF-21): when the page is
// idle, or when the pointer or focus reaches the button, and stays mounted
// from its first opening so it closes with its animation.
const loadDialog = () => import("./invite-user-dialog");
const InviteUserDialog = lazy(() => loadDialog().then((m) => ({ default: m.InviteUserDialog })));

function warm() {
  preload(loadDialog).catch(() => {
    // Opening the dialog retries the import.
  });
}

export function InviteUserButton({ onInvited }: { onInvited: () => void }) {
  const [open, setOpen] = useState(false);
  const mounted = useOpenedOnce(open);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => preloadWhenIdle(loadDialog), []);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        onPointerEnter={warm}
        onFocus={warm}
        className={ADMIN_PRIMARY}
      >
        Invite user
      </button>
      {mounted && (
        <Suspense fallback={null}>
          <InviteUserDialog open={open} onOpenChange={setOpen} onInvited={onInvited} returnFocusTo={buttonRef} />
        </Suspense>
      )}
    </>
  );
}
