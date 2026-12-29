"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { suggestProjectKey } from "@/features/projects/lib/project-key";
import type { ProjectDto } from "@/features/projects/types/project.types";
import {
  createProjectSchema,
  type CreateProjectInput,
} from "@/features/projects/validation/project.schemas";
import { InlineError } from "@/features/projects/components/create-project-dialog";
import { DialogDescription } from "@/shared/components/ui/dialog";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";

// Apart from the dialog so zod and react-hook-form load only when a form
// opens (PERF-26); `CreateProjectForm` in create-project-dialog loads this.

export type CreateProjectFormProps = Parameters<typeof CreateProjectForm>[0];

/**
 * The create form. Approve request (BR-19) reuses it whole: prefilled, posted
 * to the approve endpoint, with its own note and button, so a reviewer gets the
 * same fields, checks and key messages as Create project.
 */
export function CreateProjectForm({
  onCancel,
  defaults,
  submitUrl = "/api/projects",
  submitLabel = "Create project",
  note = "You’ll be the project lead. Everyone in the organization can view active projects.",
  keyIsOwn = Boolean(defaults?.key),
  onCreated,
  onFailed,
}: {
  onCancel: () => void;
  defaults?: Partial<CreateProjectInput>;
  submitUrl?: string;
  submitLabel?: string;
  note?: string;
  /** A prefilled key that only suggests stays false, so it follows the name. */
  keyIsOwn?: boolean;
  /** Instead of opening the new project. */
  onCreated?: (project: ProjectDto) => void;
  /** After a refusal that isn't the key's, e.g. a request answered meanwhile. */
  onFailed?: () => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  // The key follows the name until the person writes their own (a requested
  // key counts as their own; one suggested from the name doesn't).
  const ownKey = useRef(keyIsOwn);

  const form = useForm<CreateProjectInput>({
    resolver: zodResolver(createProjectSchema),
    defaultValues: { key: "", name: "", description: "", ...defaults },
  });
  const { errors, isSubmitted } = form.formState;

  async function onSubmit(input: CreateProjectInput) {
    setSaving(true);
    try {
      const response = await fetch(submitUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = (await response.json().catch(() => null)) as
        (ProjectDto & { message?: string }) | null;
      // A key conflict (BR-10) names the key. Approving can also conflict on
      // the request itself (already answered), which isn't the key's fault.
      if (response.status === 409 && body?.message?.startsWith(input.key)) {
        form.setError("key", { message: body.message }, { shouldFocus: true });
        setSaving(false);
        return;
      }
      if (!response.ok || !body) {
        throw new Error(body?.message ?? "Couldn't create the project.");
      }
      if (onCreated) {
        onCreated(body);
        setSaving(false);
        return;
      }
      toast.success(`${body.name} created`);
      // Still "saving" until the new page replaces this one.
      router.push(`/projects/${body.id}/issues`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't create the project.",
      );
      setSaving(false);
      onFailed?.();
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <div className="flex flex-col gap-[18px] py-4">
        <div>
          <label htmlFor="new-project-name" className={LABEL}>
            Name
          </label>
          <input
            id="new-project-name"
            type="text"
            autoFocus
            autoComplete="off"
            placeholder="e.g. Mobile App, Design System"
            maxLength={100}
            className={cn(
              FIELD,
              errors.name ? "border-destructive" : "border-border focus:border-brand",
            )}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? "new-project-name-error" : undefined}
            // eslint-disable-next-line react-hooks/refs -- false positive: register() only stores this onChange; ownKey is read when the input fires, never during render
            {...form.register("name", {
              onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                if (ownKey.current) return;
                form.setValue("key", suggestProjectKey(event.target.value), {
                  shouldValidate: isSubmitted,
                });
              },
            })}
          />
          <InlineError id="new-project-name-error">{errors.name?.message}</InlineError>
        </div>

        <div>
          <label htmlFor="new-project-key" className={LABEL}>
            Key
          </label>
          <input
            id="new-project-key"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="ENG"
            maxLength={10}
            className={cn(
              FIELD,
              // Stitch 05b uses Tailwind's stock mono stack here, not the app's JetBrains Mono.
              "font-[family-name:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace] uppercase",
              errors.key ? "border-destructive" : "border-border focus:border-brand",
            )}
            aria-invalid={errors.key ? true : undefined}
            aria-describedby={
              errors.key
                ? "new-project-key-error new-project-key-note"
                : "new-project-key-note"
            }
            // eslint-disable-next-line react-hooks/refs -- false positive: register() only stores this onChange; ownKey is written when the input fires, never during render
            {...form.register("key", {
              onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                // Through the form: it has already stored what was typed. Setting
                // the value moves the cursor to the end, so put that back.
                const { target } = event;
                const cursor = target.selectionStart;
                form.setValue("key", target.value.toUpperCase());
                target.setSelectionRange(cursor, cursor);
                // Emptied again: go back to suggesting.
                ownKey.current = target.value !== "";
              },
            })}
          />
          <InlineError id="new-project-key-error">{errors.key?.message}</InlineError>
          <p id="new-project-key-note" className="mt-1 text-xs text-hint">
            Used in issue keys like ENG-42. Can’t be changed later.
          </p>
        </div>

        <div>
          <label htmlFor="new-project-description" className={LABEL}>
            Description (optional)
          </label>
          <textarea
            id="new-project-description"
            rows={3}
            placeholder="Add a short description for this project..."
            maxLength={2000}
            className="w-full resize-none rounded-lg border border-border bg-surface px-3.5 py-2 text-sm text-gray-900 transition-colors placeholder:text-gray-500 focus:border-brand focus:outline-none"
            {...form.register("description")}
          />
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-accent-line bg-accent-tint p-3 text-xs text-eagle">
          <svg
            viewBox="0 0 20 20"
            fill="currentColor"
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-brand"
          >
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
            />
          </svg>
          <DialogDescription className="mt-0 text-xs leading-relaxed text-eagle">
            {note}
          </DialogDescription>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
        <button
          type="button"
          onClick={onCancel}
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
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

const LABEL = "mb-1.5 block text-sm font-medium text-gray-700";
const FIELD =
  "w-full rounded-lg border bg-surface px-3.5 py-2.5 text-sm text-gray-900 transition-colors focus:outline-none";
