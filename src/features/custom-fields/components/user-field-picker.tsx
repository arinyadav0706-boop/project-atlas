"use client";

import { UserAvatar } from "@/shared/components/ui/avatar";
import { Picker, type PickerOption } from "@/features/issues/components/create-issue-controls";
import type {
  CustomFieldMemberDto,
  IssueCustomFieldDto,
} from "@/features/custom-fields/types/custom-field.types";

// A USER field on the issue rail (24_custom_fields BR-9a): the Create dialog's
// searchable member picker, over the issue's project members — the only people
// the server accepts (BR-9). Loaded apart from the rail (custom-field-control),
// so a project with no USER field never downloads the picker.

export function UserFieldPicker({
  field,
  members,
  disabled,
  onCommit,
}: {
  field: IssueCustomFieldDto;
  members: readonly CustomFieldMemberDto[];
  disabled: boolean;
  onCommit: (userId: string | null) => void;
}) {
  const value = typeof field.value === "string" ? field.value : null;
  const options: PickerOption[] = members.map((m) => ({
    value: m.userId,
    label: m.name,
    keywords: m.email,
    icon: <UserAvatar name={m.name} src={m.avatarUrl} className="size-5 text-[9px]" />,
  }));
  // Someone who has since left the project still shows as the value, so the
  // box never reads "nobody" for a field that names a person.
  const current = field.user ?? null;
  const selected: PickerOption | null =
    options.find((o) => o.value === value) ??
    (current
      ? {
          value: current.id,
          label: current.name,
          icon: (
            <UserAvatar name={current.name} src={current.avatarUrl} className="size-5 text-[9px]" />
          ),
        }
      : null);

  return (
    <Picker
      value={value}
      options={options}
      selected={selected}
      searchable
      searchPlaceholder="Find a member"
      clearLabel="Nobody"
      empty="No member matches"
      placeholder={<span className="text-[13px]">—</span>}
      display={
        selected ? (
          <span className="flex min-w-0 items-center gap-2">
            {selected.icon}
            <span className="truncate text-[13px] text-foreground">{selected.label}</span>
          </span>
        ) : undefined
      }
      disabled={disabled}
      triggerLabel={`Change ${field.name}`}
      triggerClassName="h-8 rounded-field px-2.5"
      onChange={(next) => {
        if (next !== value) onCommit(next);
      }}
    />
  );
}
