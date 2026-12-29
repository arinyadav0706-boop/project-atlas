"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import {
  CardHeader,
  CountPill,
  INK,
  MUTED,
  SettingsCard,
} from "@/shared/components/settings/settings-parts";
import { hasOptions } from "@/features/custom-fields/types/custom-field.types";
import type {
  CustomFieldDefinitionDto,
  CustomFieldTypeDto,
  ProjectCustomFieldsDto,
} from "@/features/custom-fields/types/custom-field.types";
import { MAX_FIELDS_PER_PROJECT } from "@/features/custom-fields/validation/custom-field.schemas";

// Project → Settings → Custom fields (24_custom_fields.md §5), drawn as
// Stitch 22f: shown on the left with up/down ordering, available on the right.
// Arrows rather than drag-and-drop: the list is short and capped at 30, and
// arrows are keyboard-operable for free, where the board's dnd-kit setup would
// need a keyboard sensor configured to match.

// Stitch draws Select, Text, URL and User; the other four take the nearest of
// its tile colours.
const TYPE: Record<CustomFieldTypeDto, { word: string; icon: MaterialSymbolName; tile: string }> = {
  SELECT: { word: "Select", icon: ms.list, tile: "bg-[#EAF2FC] text-[#276ECA] dark:bg-cat-blue-tint dark:text-cat-blue-ink" },
  MULTI_SELECT: { word: "Multi-select", icon: ms.checklist, tile: "bg-[#EAF2FC] text-[#276ECA] dark:bg-cat-blue-tint dark:text-cat-blue-ink" },
  TEXT: { word: "Text", icon: ms.notes, tile: "bg-[#F3E8FF] text-[#7E22CE] dark:bg-cat-violet-tint dark:text-cat-violet-ink" },
  NUMBER: { word: "Number", icon: ms.numbers, tile: "bg-[#F3E8FF] text-[#7E22CE] dark:bg-cat-violet-tint dark:text-cat-violet-ink" },
  URL: { word: "URL", icon: ms.link, tile: "bg-[#ECFDF5] text-[#047857] dark:bg-cat-green-tint dark:text-cat-green-ink" },
  CHECKBOX: { word: "Checkbox", icon: ms.check_box, tile: "bg-[#ECFDF5] text-[#047857] dark:bg-cat-green-tint dark:text-cat-green-ink" },
  USER: { word: "User", icon: ms.person, tile: "bg-[#FFF1F2] text-[#BE123C] dark:bg-cat-pink-tint dark:text-cat-pink-ink" },
  DATE: { word: "Date", icon: ms.calendar_today, tile: "bg-[#FFF1F2] text-[#BE123C] dark:bg-cat-pink-tint dark:text-cat-pink-ink" },
};

const STEP =
  "flex size-[26px] items-center justify-center rounded-lg border border-[#E8EAED] bg-surface text-[#5F6672] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:bg-[#F8F9FA] disabled:text-[#C4C9D2] dark:border-border dark:text-muted-foreground dark:hover:bg-muted dark:disabled:bg-surface-sunken dark:disabled:text-muted-foreground/40";

export function ProjectCustomFields({
  projectId,
  initial,
  canDefineFields = false,
}: {
  projectId: string;
  canDefineFields?: boolean;
  initial: ProjectCustomFieldsDto;
}) {
  const [state, setState] = useState(initial);
  // The settings nav counts enabled fields (audit S-1).
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function commit(enabled: CustomFieldDefinitionDto[]) {
    // Optimistic: the list re-renders immediately and reverts on failure, so
    // reordering does not feel like it is fighting the network.
    const previous = state;
    setState({ ...state, enabled, available: state.available });
    setSaving(true);
    try {
      const updated = await apiRequest<ProjectCustomFieldsDto>(
        `/api/projects/${projectId}/custom-fields`,
        { method: "PUT", body: { fieldIds: enabled.map((f) => f.id) } },
      );
      setState(updated);
      router.refresh();
    } catch (error) {
      setState(previous);
      toast.error(error instanceof Error ? error.message : "Couldn't save the field list.");
    } finally {
      setSaving(false);
    }
  }

  function move(index: number, delta: number) {
    const next = [...state.enabled];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    void commit(next);
  }

  const count = state.enabled.length;

  return (
    <SettingsCard>
      <CardHeader
        icon={ms.tune}
        tile="bg-[#EAF2FC] text-[#276ECA] dark:bg-cat-blue-tint dark:text-cat-blue-ink"
        title="Custom fields"
        titleExtra={
          <CountPill>
            {count} of {MAX_FIELDS_PER_PROJECT}
          </CountPill>
        }
        description={
          <>
            Choose which fields appear on this project&apos;s issues. Fields are defined in{" "}
            {canDefineFields ? (
              <Link
                href="/admin/custom-fields"
                className="rounded font-medium text-[#1F63B8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
              >
                Admin → Custom fields
              </Link>
            ) : (
              "Admin → Custom fields"
            )}
            .
          </>
        }
        className={state.canManage ? undefined : "mb-0"}
      />

      {!state.canManage ? (
        <p className={cn("mt-4 text-[13px]", MUTED)}>
          {count === 0
            ? "No custom fields are shown on this project."
            : `This project shows ${count} custom ${count === 1 ? "field" : "fields"}. Only a project lead can change them.`}
        </p>
      ) : (
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <Column title="Shown on issues" empty="Nothing yet — add a field from the right." count={count}>
            {state.enabled.map((field, i) => (
              <Row key={field.id} field={field}>
                <button
                  type="button"
                  className={STEP}
                  disabled={saving || i === 0}
                  aria-label={`Move ${field.name} up`}
                  title="Move up"
                  onClick={() => move(i, -1)}
                >
                  <MaterialSymbol name={ms.arrow_upward} size={15} />
                </button>
                <button
                  type="button"
                  className={STEP}
                  disabled={saving || i === count - 1}
                  aria-label={`Move ${field.name} down`}
                  title="Move down"
                  onClick={() => move(i, 1)}
                >
                  <MaterialSymbol name={ms.arrow_downward} size={15} />
                </button>
                <button
                  type="button"
                  className={STEP}
                  disabled={saving}
                  aria-label={`Remove ${field.name} from this project`}
                  title="Remove"
                  onClick={() => void commit(state.enabled.filter((f) => f.id !== field.id))}
                >
                  <MaterialSymbol name={ms.remove} size={15} />
                </button>
              </Row>
            ))}
          </Column>

          <Column
            title="Available"
            empty="Every field in the library is already on this project."
            count={state.available.length}
          >
            {state.available.map((field) => (
              <Row key={field.id} field={field}>
                <button
                  type="button"
                  disabled={saving}
                  aria-label={`Add ${field.name} to this project`}
                  title="Add field"
                  onClick={() => void commit([...state.enabled, field])}
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#276ECA] text-white transition-colors hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
                >
                  <MaterialSymbol name={ms.add} size={16} />
                </button>
              </Row>
            ))}
          </Column>
        </div>
      )}
    </SettingsCard>
  );
}

function Column({
  title,
  empty,
  count,
  children,
}: {
  title: string;
  empty: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-[14px] border border-[#E3E5E9] bg-surface p-4 dark:border-border">
      <h3 className={cn("mb-3 text-xs font-semibold", MUTED)}>
        {title} ({count})
      </h3>
      {count === 0 ? (
        <p className={cn("rounded-xl bg-[#F8F9FA] px-3 py-6 text-center text-[13px] dark:bg-surface-sunken", MUTED)}>
          {empty}
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">{children}</ul>
      )}
    </div>
  );
}

function Row({ field, children }: { field: CustomFieldDefinitionDto; children: React.ReactNode }) {
  const type = TYPE[field.type];
  const detail = hasOptions(field.type)
    ? `${type.word} · ${field.options.length} ${field.options.length === 1 ? "option" : "options"}`
    : type.word;
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border border-[#E8EAED] bg-surface px-3 py-2.5 dark:border-border">
      <div className={cn("flex min-w-0 gap-2.5", field.required ? "items-start" : "items-center")}>
        <div
          aria-hidden
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-lg",
            field.required && "mt-0.5",
            type.tile,
          )}
        >
          <MaterialSymbol name={type.icon} size={16} />
        </div>
        <div className="min-w-0">
          <div className={cn("truncate text-[13px] font-semibold", INK)}>{field.name}</div>
          <div className={cn("mt-px text-xs", MUTED)}>{detail}</div>
          {field.required && (
            <span className="mt-1.5 inline-block rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#B45309] dark:bg-warning-tint dark:text-warning-ink">
              Required on new issues
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </li>
  );
}
