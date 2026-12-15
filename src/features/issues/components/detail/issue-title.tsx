"use client";

import { useRef, useState } from "react";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { TypeTile } from "./detail-ui";
import { useIssueEdit } from "./issue-edit-lock";
import type { IssueDetailDto } from "@/features/issues/types/issue.types";

// The title row of Stitch 11 (36px type tile, 28px title) and the drawer's
// (Stitch 10: 32px tile, 22px title). Edited where it is read: click it, Enter saves, Esc abandons.

export function IssueTitle({
  issue,
  size = "page",
}: {
  issue: IssueDetailDto;
  size?: "page" | "drawer";
}) {
  const { locked, run } = useIssueEdit();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(issue.title);
  // Enter saves and the input then loses focus, which saves again: the second
  // would carry the same version and be refused. One save per edit.
  const saving = useRef(false);
  const Heading = size === "page" ? "h1" : "h2";

  const text =
    size === "page"
      ? "text-[28px] font-semibold leading-[34px] tracking-[-0.02em]"
      : "text-[22px] font-semibold leading-[28px] tracking-[-0.015em]";

  async function save() {
    if (saving.current) return;
    const next = value.trim();
    if (!next || next === issue.title) {
      setValue(issue.title);
      setEditing(false);
      return;
    }
    saving.current = true;
    // Version-checked (ADR-0011): an edit made meanwhile is not overwritten.
    const ok = await run(
      () =>
        apiRequest(`/api/issues/${issue.id}`, {
          method: "PATCH",
          body: { title: next, expectedVersion: issue.version },
        }),
      "Couldn't save the title.",
    );
    saving.current = false;
    if (ok) setEditing(false);
  }

  return (
    <div
      className={cn("flex", size === "page" ? "items-center gap-3.5" : "items-start gap-3")}
    >
      <TypeTile
        type={issue.type}
        className={size === "drawer" ? "size-8 min-w-8" : undefined}
      />
      {editing ? (
        <input
          autoFocus
          value={value}
          maxLength={200}
          disabled={locked}
          aria-label="Title"
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void save();
            }
            if (e.key === "Escape") {
              setValue(issue.title);
              setEditing(false);
            }
          }}
          className={cn(
            text,
            "-mx-2 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          )}
        />
      ) : (
        <Heading
          className={cn(
            text,
            "min-w-0 flex-1 break-words text-foreground",
            issue.canEdit &&
              "-mx-2 cursor-text rounded-lg px-2 transition-colors hover:bg-surface-sunken",
          )}
          onClick={() => {
            if (!issue.canEdit || locked) return;
            // Selecting the title to copy it is not a request to edit it.
            if (window.getSelection()?.toString()) return;
            setValue(issue.title);
            setEditing(true);
          }}
        >
          {issue.title}
        </Heading>
      )}
      {!editing && issue.canEdit && !locked && (
        // The click target above is for the mouse; this is the keyboard's way in.
        <button
          type="button"
          onClick={() => {
            setValue(issue.title);
            setEditing(true);
          }}
          className="sr-only rounded-md px-2 py-1 text-[12px] font-semibold text-accent focus:not-sr-only focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Edit title
        </button>
      )}
    </div>
  );
}
