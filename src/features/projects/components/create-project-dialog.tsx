"use client";

import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { PlusLine } from "@/shared/components/icons/line-icons";
import { useCHotkey } from "@/features/projects/hooks/use-c-hotkey";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { preload, preloadWhenIdle } from "@/shared/lib/preload";
import type { CreateProjectFormProps } from "@/features/projects/components/create-project-form";

// The form (react-hook-form, zod, the shared schema) loads apart from the
// page: when it is idle, or when the pointer or focus reaches a button that
// opens it (PERF-26). The button, the dialog and C stay in the page.
const loadForm = () => import("@/features/projects/components/create-project-form");
const LazyForm = lazy(() => loadForm().then((m) => ({ default: m.CreateProjectForm })));

/** Starts loading the create form; for buttons that open it. */
export function warmCreateProjectForm() {
  preload(loadForm).catch(() => {
    // Opening the dialog retries the import.
  });
}

/** Loads the create form when the page is idle. Returns a cancel function. */
export function preloadCreateProjectFormWhenIdle(): () => void {
  return preloadWhenIdle(loadForm);
}

/** Stitch 05b's form, loaded on demand (see `loadForm`). */
export function CreateProjectForm(props: CreateProjectFormProps) {
  return (
    <Suspense fallback={<ProjectFormLoading />}>
      <LazyForm {...props} />
    </Suspense>
  );
}

/** Holds the dialog's place while its form loads, usually a few milliseconds. */
export function ProjectFormLoading() {
  return (
    <div role="status" aria-label="Loading the form" className="flex h-64 items-center justify-center">
      <Loader2 aria-hidden className="size-5 animate-spin text-hint" />
    </div>
  );
}

/**
 * `withHotkey` opens it with the C key as well. For one button per page.
 * `large` is the solid button of the empty page (Stitch 05c).
 */
export function CreateProjectDialog({
  withHotkey = false,
  large = false,
}: {
  withHotkey?: boolean;
  large?: boolean;
}) {
  const [open, setOpen] = useState(false);
  useCHotkey(withHotkey, useCallback(() => setOpen(true), []));
  useEffect(() => preloadCreateProjectFormWhenIdle(), []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild onPointerEnter={warmCreateProjectForm} onFocus={warmCreateProjectForm}>
        {large ? (
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full bg-eagle px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-eagle-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
          >
            <PlusLine className="size-4" />
            <span>New project</span>
          </button>
        ) : (
          <Button
            variant="gradient"
            size="sm"
            className="text-xs"
            title={withHotkey ? "New project (C)" : undefined}
          >
            <PlusLine className="size-3.5" />
            <span>New project</span>
          </Button>
        )}
      </DialogTrigger>
      {/* Stitch 05b, class for class. */}
      <DialogContent
        closeButton={false}
        overlayClassName={PROJECT_DIALOG_OVERLAY}
        className={PROJECT_DIALOG}
      >
        <ProjectDialogHeader title="Create project" />
        {/* Inside the dialog, so every opening starts with an empty form. */}
        <CreateProjectForm onCancel={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Stitch 05b's frame, shared by Request a project and Approve request (ADR-0090). */
export const PROJECT_DIALOG_OVERLAY = "bg-[rgba(16,24,40,0.24)] backdrop-blur-[1px]";
export const PROJECT_DIALOG =
  "flex w-[calc(100%-2rem)] max-w-[560px] flex-col rounded-2xl border-0 bg-surface p-6 shadow-[0_20px_48px_-12px_rgba(16,24,40,0.2),0_0_0_1px_rgba(16,24,40,0.06)]";

export function ProjectDialogHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border pb-4">
      <DialogTitle className="text-lg font-semibold leading-7 tracking-normal text-foreground">
        {title}
      </DialogTitle>
      <DialogClose
        title="Close"
        className="flex size-8 items-center justify-center rounded-lg text-hint transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className="size-4"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
        <span className="sr-only">Close</span>
      </DialogClose>
    </div>
  );
}

/** Stitch 05b's error line: a solid alert icon, then the words, in red. */
export function InlineError({ id, children }: { id: string; children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <div
      id={id}
      role="alert"
      className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-destructive"
    >
      <svg
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden
        className="size-3.5 shrink-0"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
        />
      </svg>
      <span>{children}</span>
    </div>
  );
}
