"use client";

import { useState } from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { useOrgTimeZone } from "@/shared/hooks/use-org-today";
import {
  blankRecurrence,
  RecurrenceBuilder,
} from "@/features/recurrence/components/recurrence-builder";
import type { IssueDetailDto } from "@/features/issues/types/issue.types";
import type { ComponentProps } from "react";

// "Repeat this…" from an issue's ⋯ menu. Its own module so the recurrence
// builder loads only when someone asks for it (PERF-16).
export function RepeatIssueDialog({
  issue,
  projectId,
  members,
  onClose,
}: {
  issue: IssueDetailDto;
  projectId: string;
  members: ComponentProps<typeof RecurrenceBuilder>["members"];
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const orgZone = useOrgTimeZone();
  return (
    <RecurrenceBuilder
      open
      isNew
      // Prefilled from this issue, then owned by the template it creates.
      editing={blankRecurrence({
        name: issue.title,
        title: issue.title,
        description: issue.description,
        type: issue.type === "SUBTASK" ? "TASK" : issue.type,
        priority: issue.priority,
        assigneeId: issue.assignee?.id ?? null,
      }, orgZone)}
      members={members}
      saving={saving}
      onClose={onClose}
      onSave={async (value) => {
        setSaving(true);
        try {
          await apiRequest(`/api/projects/${projectId}/recurrences`, {
            method: "POST",
            body: value,
          });
          toast.success("This will now repeat. Manage it in project settings.");
          onClose();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "That didn't work.");
        } finally {
          setSaving(false);
        }
      }}
    />
  );
}
