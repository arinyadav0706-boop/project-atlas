"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { Loader2 } from "lucide-react";
import { PlusLine } from "@/shared/components/icons/line-icons";
import { useCHotkey } from "@/features/projects/hooks/use-c-hotkey";
import {
  PROJECT_DIALOG,
  PROJECT_DIALOG_OVERLAY,
  InlineError,
  ProjectDialogHeader,
} from "@/features/projects/components/create-project-dialog";
import { REQUEST_REASON_MAX } from "@/features/projects/types/project-request.types";
import type { CreateProjectRequestInput } from "@/features/projects/validation/project-request.schemas";
import { Button } from "@/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTrigger } from "@/shared/components/ui/dialog";
import { apiRequest, ApiRequestError } from "@/shared/lib/api-client";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { lazyResolver } from "@/shared/lib/lazy-resolver";

// The schema (and zod) loads when the page is idle, not with it (PERF-26).
const resolver = lazyResolver(() =>
  Promise.all([
    import("@hookform/resolvers/zod"),
    import("@/features/projects/validation/project-request.schemas"),
  ]).then(([{ zodResolver }, { createProjectRequestSchema }]) => zodResolver(createProjectRequestSchema)),
);

/**
 * Request a project (ADR-0090, 03_projects BR-15): what someone who can't
 * create sees where "New project" was. Same props and frame as
 * CreateProjectDialog, so the page swaps one for the other.
 */
export function RequestProjectDialog({
  withHotkey = false,
  large = false,
}: {
  withHotkey?: boolean;
  large?: boolean;
}) {
  const [open, setOpen] = useState(false);
  useCHotkey(withHotkey, useCallback(() => setOpen(true), []));
  useEffect(() => resolver.whenIdle(), []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {large ? (
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full bg-eagle px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-eagle-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
          >
            <PlusLine className="size-4" />
            <span>Request a project</span>
          </button>
        ) : (
          <Button
            variant="gradient"
            size="sm"
            className="text-xs"
            title={withHotkey ? "Request a project (C)" : undefined}
          >
            <PlusLine className="size-3.5" />
            <span>Request a project</span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent closeButton={false} overlayClassName={PROJECT_DIALOG_OVERLAY} className={PROJECT_DIALOG}>
        <ProjectDialogHeader title="Request a project" />
        {/* Inside the dialog, so every opening starts with an empty form. */}
        <RequestProjectForm onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function RequestProjectForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const form = useForm<CreateProjectRequestInput>({
    resolver,
    defaultValues: { name: "", key: "", reason: "" },
  });
  const { errors } = form.formState;
  const reasonLength = (useWatch({ control: form.control, name: "reason" }) ?? "").length;

  async function onSubmit(input: CreateProjectRequestInput) {
    setSaving(true);
    try {
      await apiRequest("/api/project-requests", { method: "POST", body: input });
      toast.success("Request sent");
      onDone();
      router.refresh();
    } catch (error) {
      // A taken suggested key names the key (BR-16); other refusals are toasts.
      if (error instanceof ApiRequestError && error.status === 409 && input.key && error.message.startsWith(input.key)) {
        form.setError("key", { message: error.message }, { shouldFocus: true });
      } else {
        toast.error(error instanceof Error ? error.message : "Couldn't send the request.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <div className="flex flex-col gap-[18px] py-4">
        <div>
          <label htmlFor="request-project-name" className={LABEL}>
            Name
          </label>
          <input
            id="request-project-name"
            type="text"
            autoFocus
            autoComplete="off"
            placeholder="e.g. Mobile App, Design System"
            maxLength={100}
            className={cn(FIELD, errors.name ? "border-destructive" : "border-border focus:border-brand")}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? "request-project-name-error" : undefined}
            {...form.register("name")}
          />
          <InlineError id="request-project-name-error">{errors.name?.message}</InlineError>
        </div>

        <div>
          <label htmlFor="request-project-key" className={LABEL}>
            Suggested key (optional)
          </label>
          <input
            id="request-project-key"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="ENG"
            maxLength={10}
            className={cn(
              FIELD,
              "font-[family-name:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace] uppercase",
              errors.key ? "border-destructive" : "border-border focus:border-brand",
            )}
            aria-invalid={errors.key ? true : undefined}
            aria-describedby={
              errors.key ? "request-project-key-error request-project-key-note" : "request-project-key-note"
            }
            {...form.register("key", {
              onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                const { target } = event;
                const cursor = target.selectionStart;
                form.setValue("key", target.value.toUpperCase());
                target.setSelectionRange(cursor, cursor);
              },
            })}
          />
          <InlineError id="request-project-key-error">{errors.key?.message}</InlineError>
          <p id="request-project-key-note" className="mt-1 text-xs text-hint">
            Issue keys are built from it, like ENG-42. The admin can change it.
          </p>
        </div>

        <div>
          <div className="mb-1.5 flex items-baseline justify-between">
            <label htmlFor="request-project-reason" className={cn(LABEL, "mb-0")}>
              Why do you need it?
            </label>
            <span
              aria-live="polite"
              className={cn(
                "text-xs tabular-nums",
                reasonLength > REQUEST_REASON_MAX ? "text-destructive" : "text-hint",
              )}
            >
              {reasonLength}/{REQUEST_REASON_MAX}
            </span>
          </div>
          <textarea
            id="request-project-reason"
            rows={3}
            placeholder="What the work is, and who will be on it"
            maxLength={REQUEST_REASON_MAX}
            className={cn(
              "w-full resize-none rounded-lg border bg-surface px-3.5 py-2 text-sm text-gray-900 transition-colors placeholder:text-gray-500 focus:outline-none",
              errors.reason ? "border-destructive" : "border-border focus:border-brand",
            )}
            aria-invalid={errors.reason ? true : undefined}
            aria-describedby={errors.reason ? "request-project-reason-error" : undefined}
            {...form.register("reason")}
          />
          <InlineError id="request-project-reason-error">{errors.reason?.message}</InlineError>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-accent-line bg-accent-tint p-3 text-xs text-eagle">
          <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden className="mt-0.5 size-4 shrink-0 text-brand">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
            />
          </svg>
          <DialogDescription className="mt-0 text-xs leading-relaxed text-eagle">
            Your organization limits who can create projects. An admin reviews your request, and when
            it&apos;s approved you&apos;ll be the project lead.
          </DialogDescription>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
        <button
          type="button"
          onClick={onDone}
          disabled={saving}
          className="rounded-full px-4 py-2 text-sm font-medium text-quiet transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          aria-busy={saving || undefined}
          className="inline-flex items-center gap-1.5 rounded-full bg-brand px-5 py-2 text-sm font-medium text-white shadow-sm transition-all hover:bg-eagle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-default"
        >
          {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Send request
        </button>
      </div>
    </form>
  );
}

const LABEL = "mb-1.5 block text-sm font-medium text-gray-700";
const FIELD =
  "w-full rounded-lg border bg-surface px-3.5 py-2.5 text-sm text-gray-900 transition-colors focus:outline-none";
