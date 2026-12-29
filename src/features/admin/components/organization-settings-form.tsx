"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { toast } from "@/shared/lib/toast";
import { lazyResolver } from "@/shared/lib/lazy-resolver";
import type {
  updateOrganizationSchema,
  UpdateOrganizationInput,
} from "@/features/admin/validation/admin.schemas";
import type { OrgSettingsDto, ProjectCreationPolicyDto } from "@/features/admin/types/admin.types";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import {
  CardHeader,
  MUTED,
  RISE,
  SettingsCard,
  stagger,
} from "@/shared/components/settings/settings-parts";
import { ADMIN_FIELD, ADMIN_LABEL, FieldError } from "./admin-parts";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// Who can create projects (ADR-0090, 13_admin BR-7), in the admin's words.
const POLICY_CHOICES: { value: ProjectCreationPolicyDto; title: string; hint: string }[] = [
  {
    value: "EVERYONE",
    title: "Everyone",
    hint: "Anyone in the organization can create a project.",
  },
  {
    value: "RESTRICTED",
    title: "Admins and people granted “Create projects”",
    hint: "Everyone else sees Request a project, and you approve or decline.",
  },
];

// The schema (and zod) loads when the page is idle, not with it: the form only
// needs it to check a save (PERF-26).
const resolver = lazyResolver(() =>
  Promise.all([import("@hookform/resolvers/zod"), import("@/features/admin/validation/admin.schemas")]).then(
    ([{ zodResolver }, { updateOrganizationSchema: schema }]) => zodResolver(schema),
  ),
);

const CARD_LINK =
  "rounded text-[13px] font-medium text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink";

// Stitch 24: Identity and Working week as two setting cards, Save under them;
// Project creation (ADR-0090) is a third card in the same form.
export function OrganizationSettingsForm({ settings }: { settings: OrgSettingsDto }) {
  const [submitting, setSubmitting] = useState(false);
  // zod 4: the form holds the schema's input; submit receives its output.
  const form = useForm<z.input<typeof updateOrganizationSchema>, unknown, UpdateOrganizationInput>({
    resolver,
    defaultValues: {
      name: settings.name,
      domain: settings.domain,
      workingHoursPerDay: settings.workingHoursPerDay,
      workingDaysPerWeek: settings.workingDaysPerWeek,
      projectCreationPolicy: settings.projectCreationPolicy,
    },
  });
  useEffect(() => resolver.whenIdle(), []);
  const policy = form.watch("projectCreationPolicy") ?? settings.projectCreationPolicy;
  const errors = form.formState.errors;

  // Live preview of the week the capacity metrics will use.
  const hours = Number(form.watch("workingHoursPerDay")) || 0;
  const days = Number(form.watch("workingDaysPerWeek")) || 0;
  const weekly = Math.round(hours * days * 10) / 10;

  async function onSubmit(input: UpdateOrganizationInput) {
    setSubmitting(true);
    try {
      await apiRequest<OrgSettingsDto>("/api/admin/organization", {
        method: "PATCH",
        body: input,
      });
      toast.success("Organization settings saved");
      form.reset(input);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save settings.");
    } finally {
      setSubmitting(false);
    }
  }

  const canSave = form.formState.isDirty && !submitting;

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
      <div className={RISE}>
      <SettingsCard label="Identity">
        <CardHeader
          icon={ms.apartment}
          tile="bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink"
          title="Identity"
          description="How your organization appears in EAGLES."
        />
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="org-name" className={ADMIN_LABEL}>
              Organization name
            </label>
            <input
              id="org-name"
              className={ADMIN_FIELD}
              aria-invalid={Boolean(errors.name)}
              {...form.register("name")}
            />
            <FieldError message={errors.name?.message} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="org-domain" className={ADMIN_LABEL}>
              Email domain
            </label>
            <input
              id="org-domain"
              placeholder="example.com"
              className={ADMIN_FIELD}
              aria-invalid={Boolean(errors.domain)}
              aria-describedby="org-domain-help"
              {...form.register("domain")}
            />
            <FieldError message={errors.domain?.message} />
            <p id="org-domain-help" className={cn("mt-0.5 text-xs", MUTED)}>
              Metadata only. Sign-in restriction is controlled by the deployment&apos;s
              ALLOWED_EMAIL_DOMAINS environment variable.
            </p>
          </div>
        </div>
      </SettingsCard>
      </div>

      <div className={RISE} style={stagger(1, 60)}>
      <SettingsCard label="Working week">
        <CardHeader
          icon={ms.date_range}
          tile="bg-[#FDF3E3] text-[#F76707] dark:bg-cat-orange-tint dark:text-cat-orange-ink"
          title="Working week"
          description="Used to turn estimates into weeks of work and to work out expected timesheet hours."
        />
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="org-hours" className={ADMIN_LABEL}>
              Hours per day
            </label>
            <input
              id="org-hours"
              type="number"
              step="0.5"
              min={1}
              max={24}
              className={cn(ADMIN_FIELD, "w-24 tabular-nums")}
              aria-invalid={Boolean(errors.workingHoursPerDay)}
              {...form.register("workingHoursPerDay")}
            />
          </div>
          <span aria-hidden className={cn("flex h-10 items-center text-lg", MUTED)}>
            ×
          </span>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="org-days" className={ADMIN_LABEL}>
              Days per week
            </label>
            <input
              id="org-days"
              type="number"
              min={1}
              max={7}
              className={cn(ADMIN_FIELD, "w-24 tabular-nums")}
              aria-invalid={Boolean(errors.workingDaysPerWeek)}
              {...form.register("workingDaysPerWeek")}
            />
          </div>
          <span aria-hidden className={cn("flex h-10 items-center text-lg", MUTED)}>
            =
          </span>
          {/* Stitch's #2F7EDA on #EAF3FD is 3.7:1 at 18px/600 — #1C6EC9 passes. */}
          <output
            aria-live="polite"
            className="rounded-[14px] border border-[#C5DDF9] bg-[#EAF3FD] px-5 py-2.5 text-lg font-semibold tabular-nums text-[#1C6EC9] dark:border-primary/40 dark:bg-accent-tint dark:text-primary-ink"
          >
            {weekly ? `${weekly}h week` : "—"}
          </output>
        </div>
        <FieldError
          message={errors.workingHoursPerDay?.message ?? errors.workingDaysPerWeek?.message}
        />
      </SettingsCard>
      </div>

      <div className={RISE} style={stagger(2, 60)}>
      <SettingsCard label="Project creation">
        <CardHeader
          icon={ms.layers}
          tile="bg-[#EBFBEE] text-[#2B8A3E] dark:bg-cat-green-tint dark:text-cat-green-ink"
          title="Project creation"
          description="Who can create projects. Everyone else can ask for one."
        />
        <div role="radiogroup" aria-label="Who can create projects" className="grid gap-3 sm:grid-cols-2">
          {POLICY_CHOICES.map((choice) => {
            const on = policy === choice.value;
            return (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() =>
                  form.setValue("projectCreationPolicy", choice.value, { shouldDirty: true })
                }
                className={cn(
                  "flex items-start gap-3 rounded-[14px] border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                  on
                    ? "border-[#2F7EDA] bg-[#EAF3FD] ring-1 ring-inset ring-[#2F7EDA] dark:border-primary dark:bg-accent-tint dark:ring-primary"
                    : "border-[#E8EAED] hover:border-[#D0D5DD] dark:border-border",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2",
                    on ? "border-[#2373CF] dark:border-primary" : "border-[#C5C9D0] dark:border-border",
                  )}
                >
                  {on && <span className="size-2 rounded-full bg-[#2373CF] dark:bg-primary" />}
                </span>
                <span>
                  <span className="block text-sm font-semibold text-[#0B0D12] dark:text-foreground">
                    {choice.title}
                  </span>
                  <span className={cn("mt-0.5 block text-xs leading-[1.45]", MUTED)}>{choice.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/admin/users?capability=CREATE_PROJECTS" className={CARD_LINK}>
            Grant “Create projects” on the Users page
          </Link>
          <Link href="/projects/requests?view=review" className={CARD_LINK}>
            Review project requests
          </Link>
        </div>
      </SettingsCard>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={!canSave}
          className={cn(
            "h-10 rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2",
            canSave
              ? "bg-[#2373CF] text-white hover:bg-[#1F63B8]"
              : "cursor-not-allowed bg-[#ECEEF1] text-[#9FA0B5] dark:bg-muted dark:text-muted-foreground",
          )}
        >
          {submitting ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
