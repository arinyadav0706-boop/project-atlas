"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { cn } from "@/shared/lib/utils";
import type { ProjectDto } from "@/features/projects/types/project.types";
import { ClientPicker, type ClientChoice } from "@/features/timesheets/components/client-picker";
import {
  CardHeader,
  INK,
  MUTED,
  PRIMARY_BUTTON,
  SettingsCard,
  TEXT_INPUT,
} from "@/shared/components/settings/settings-parts";

// Stitch 22: General, then the Danger zone (lead only). Hidden controls are a
// convenience; the server re-checks every change (Coding Standards §7).

const generalFormSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  description: z.string().trim().max(2000),
  clientId: z.string().nullable(),
  defaultBillable: z.boolean().nullable(),
});
type GeneralFormInput = z.infer<typeof generalFormSchema>;

const LABEL = "mb-1.5 block text-[13px] font-medium text-[#2E3440] dark:text-foreground-soft";

type ProjectClient = { id: string; name: string; archived: boolean; defaultBillable: boolean } | null;

export function GeneralSettings({ project, client }: { project: ProjectDto; client: ProjectClient }) {
  const isLead = project.myRole === "LEAD";
  return (
    <div className="flex flex-col gap-6">
      <GeneralCard project={project} client={client} isLead={isLead} />
      {isLead && <DangerZone project={project} />}
    </div>
  );
}

function GeneralCard({ project, client, isLead }: { project: ProjectDto; client: ProjectClient; isLead: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  // The picked client as the picker returned it; its default names "Inherit".
  const [picked, setPicked] = useState<ClientChoice | null>(client);
  const form = useForm<GeneralFormInput>({
    resolver: zodResolver(generalFormSchema),
    defaultValues: {
      name: project.name,
      description: project.description ?? "",
      clientId: project.clientId,
      defaultBillable: project.defaultBillable,
    },
  });
  const isDirty = form.formState.isDirty;
  const billable = useWatch({ control: form.control, name: "defaultBillable" });
  const inherit =
    picked?.defaultBillable === undefined
      ? picked
        ? "Inherit from client"
        : "Inherit"
      : `Inherit from client (${picked.defaultBillable ? "Billable" : "Non-billable"})`;

  async function onSubmit(input: GeneralFormInput) {
    setSaving(true);
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: "PATCH",
        body: {
          name: input.name,
          description: input.description || null,
          clientId: input.clientId,
          defaultBillable: input.defaultBillable,
        },
      });
      toast.success("Project updated");
      form.reset(input);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Update failed.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsCard>
      <CardHeader
        icon={ms.settings}
        tile="bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink"
        title="General"
        description="The basics people see across EAGLES."
      />
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <div className="flex flex-col gap-4">
          <div>
            <label htmlFor="project-name" className={LABEL}>
              Name
            </label>
            <input
              id="project-name"
              disabled={!isLead}
              aria-invalid={Boolean(form.formState.errors.name)}
              className={TEXT_INPUT}
              {...form.register("name")}
            />
            {form.formState.errors.name && (
              <p role="alert" className="mt-1.5 text-xs text-danger-text">
                {form.formState.errors.name.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="project-key" className={LABEL}>
              Key
            </label>
            <div className="relative flex items-center">
              <input
                id="project-key"
                readOnly
                value={project.key}
                aria-describedby="project-key-hint"
                className="h-[38px] w-full rounded-full border border-[#E8EAED] bg-[#F8F9FA] pl-3.5 pr-[38px] font-mono text-[13px] text-[#5F6672] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:bg-surface-sunken dark:text-muted-foreground"
              />
              <MaterialSymbol
                name={ms.lock}
                size={16}
                className={cn("pointer-events-none absolute right-3.5", MUTED)}
              />
            </div>
            <p id="project-key-hint" className={cn("mt-1.5 text-xs", MUTED)}>
              Issue keys are built from it, so it can&apos;t change.
            </p>
          </div>
          <div>
            <label htmlFor="project-description" className={LABEL}>
              Description
            </label>
            <textarea
              id="project-description"
              rows={3}
              disabled={!isLead}
              className={cn(TEXT_INPUT, "h-auto resize-y rounded-[14px] px-3.5 py-2.5 font-[inherit]")}
              {...form.register("description")}
            />
          </div>
          {/* Stitch 30j: the project's client and billable default (03 BR-11). */}
          <div>
            <label htmlFor="project-client" className={LABEL}>
              Client
            </label>
            <ClientPicker
              id="project-client"
              className="h-[38px]"
              allowNone
              disabled={!isLead}
              value={picked}
              describedBy="project-client-hint"
              onChange={(next) => {
                setPicked(next);
                form.setValue("clientId", next?.id ?? null, { shouldDirty: true });
              }}
            />
            <p id="project-client-hint" className={cn("mt-1.5 text-xs", MUTED)}>
              {client?.archived && picked?.id === client.id
                ? `${client.name} is archived. It stays until you choose another.`
                : "Billable time for this project resolves through the client unless you set it here."}
            </p>
          </div>
          <div>
            <span id="project-billable" className={LABEL}>
              Billable by default
            </span>
            <div
              role="radiogroup"
              aria-labelledby="project-billable"
              className="inline-flex flex-wrap gap-1 rounded-full border border-[#E8EAED] bg-[#F8F9FA] p-[3px] dark:border-border dark:bg-surface-sunken"
            >
              {(
                [
                  [null, inherit],
                  [true, "Billable"],
                  [false, "Non-billable"],
                ] as const
              ).map(([value, label]) => {
                const on = billable === value;
                return (
                  <button
                    key={String(value)}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!isLead}
                    onClick={() => form.setValue("defaultBillable", value, { shouldDirty: true })}
                    className={cn(
                      "h-[30px] rounded-full border px-3.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed",
                      // #2F7EDA words on white are 4.0:1 → #1C6EC9.
                      on
                        ? "border-[#2F7EDA] bg-surface font-semibold text-[#1C6EC9] dark:border-brand dark:text-primary-ink"
                        : "border-transparent font-medium text-[#5F6672] hover:text-[#2E3440] dark:text-muted-foreground dark:hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        {isLead && (
          <div className="mt-5 flex items-center justify-end gap-3">
            {isDirty && <span className={cn("text-xs", MUTED)}>Unsaved changes</span>}
            <button
              type="submit"
              disabled={!isDirty || saving}
              className={cn(
                PRIMARY_BUTTON,
                // Stitch's resting state: a grey pill, not a faded blue one.
                "disabled:border disabled:border-[#E8EAED] disabled:bg-[#F8F9FA] disabled:text-[#9AA0A6] disabled:opacity-100 dark:disabled:border-border dark:disabled:bg-surface-sunken dark:disabled:text-muted-foreground",
              )}
            >
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        )}
      </form>
    </SettingsCard>
  );
}

const ROW_BUTTON =
  "inline-flex h-[34px] shrink-0 items-center rounded-full border bg-surface px-3.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60";

function DangerZone({ project }: { project: ProjectDto }) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const archived = project.status === "ARCHIVED";

  async function setStatus(status: "ACTIVE" | "ARCHIVED") {
    await apiRequest(`/api/projects/${project.id}`, { method: "PATCH", body: { status } });
    router.refresh();
  }

  // Archiving is reversible, so it gets the toast+Undo pattern
  // (Design Principles §5) instead of a blocking confirmation.
  async function toggleArchive() {
    setWorking(true);
    try {
      await setStatus(archived ? "ACTIVE" : "ARCHIVED");
      toast.success(archived ? "Project restored" : "Project archived", {
        action: {
          label: "Undo",
          onClick: () => {
            void setStatus(archived ? "ARCHIVED" : "ACTIVE").catch(() =>
              toast.error("Could not undo."),
            );
          },
        },
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action failed.");
    } finally {
      setWorking(false);
    }
  }

  async function deleteProject() {
    setWorking(true);
    try {
      await apiRequest(`/api/projects/${project.id}`, { method: "DELETE" });
      toast.success(`Project ${project.key} deleted`);
      router.push("/projects");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed.");
      setWorking(false);
    }
  }

  return (
    <SettingsCard danger>
      <h2 className={cn("mb-4 text-base font-semibold", INK)}>Danger zone</h2>
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className={cn("mb-0.5 text-[13px] font-semibold", INK)}>
            {archived ? "Restore project" : "Archive project"}
          </div>
          <div className={cn("text-[13px]", MUTED)}>
            {archived
              ? "Brings it back to everyday lists, open for changes again."
              : "Hides it from everyday lists. You can restore it at any time."}
          </div>
        </div>
        <button
          type="button"
          onClick={toggleArchive}
          disabled={working}
          className={cn(
            ROW_BUTTON,
            "border-[#E8EAED] font-medium text-[#2E3440] hover:bg-[#F8F9FA] dark:border-border dark:text-foreground-soft dark:hover:bg-muted",
          )}
        >
          {archived ? "Restore project" : "Archive project"}
        </button>
      </div>
      <div className="my-4 h-px bg-[#E8EAED] dark:bg-border" aria-hidden />
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className={cn("mb-0.5 text-[13px] font-semibold", INK)}>Delete project</div>
          <div className={cn("text-[13px]", MUTED)}>
            The project disappears from every list and search.
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDeleteOpen(true)}
          disabled={working}
          className={cn(
            ROW_BUTTON,
            "border-[#E8706E] font-semibold text-[#C2413F] hover:bg-danger-tint dark:border-danger/60 dark:text-danger-text",
          )}
        >
          Delete project
        </button>
      </div>

      {/* Stitch 22i. */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent
          closeButton={false}
          overlayClassName="bg-[rgba(16,24,40,0.24)]"
          className="max-w-[480px] rounded-[28px] border-0 bg-surface p-6 shadow-[0_24px_48px_rgba(16,24,40,0.16)]"
        >
          <DialogClose
            aria-label="Close dialog"
            className="absolute right-5 top-5 flex size-8 items-center justify-center rounded-full text-[#5F6672] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:bg-muted"
          >
            <MaterialSymbol name={ms.close} size={20} />
          </DialogClose>
          <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-[#FDEDEC] text-[#C2413F] dark:bg-danger-tint dark:text-danger-text">
            <MaterialSymbol name={ms.delete} size={20} />
          </div>
          <DialogTitle className={cn("mb-2 text-lg font-semibold leading-[1.4] tracking-normal", INK)}>
            Delete {project.key}?
          </DialogTitle>
          <DialogDescription className={cn("mb-6 mt-0 text-[13px] leading-[1.55]", MUTED)}>
            The project disappears from every list and search. Its data is retained for audit
            purposes and an admin can ask for it to be restored, but there is no self-service
            undo.
          </DialogDescription>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              disabled={working}
              className="h-9 rounded-full px-4 text-[13px] font-medium text-[#2E3440] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground-soft dark:hover:bg-muted"
            >
              Cancel
            </button>
            {/* Stitch's #E8706E, darkened to #C55051 so the white label passes. */}
            <button
              type="button"
              onClick={deleteProject}
              disabled={working}
              className="h-9 rounded-full bg-[#C55051] px-[18px] text-[13px] font-semibold text-white transition-colors hover:bg-[#B4413F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {working ? "Deleting…" : "Delete project"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </SettingsCard>
  );
}
