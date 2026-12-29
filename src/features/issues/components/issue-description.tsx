"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { apiRequest } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";
import { Textarea } from "@/shared/components/ui/textarea";
import type { IssueDetailDto } from "@/features/issues/types/issue.types";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { SectionLabel } from "./detail/detail-ui";
import { useIssueEdit } from "./detail/issue-edit-lock";
import { useIssueSurface } from "./detail/issue-surface";

// The description, edited where it is read.
//
// It used to be a static paragraph whose only editor was the "Edit issue"
// modal in the rail — which works, but nothing on the page said so. An empty
// description rendered as the grey words "No description." and a reader's
// entirely reasonable conclusion was that there was nowhere to put one. That is
// the failure this fixes: an empty field that looks like a dead end rather than
// an invitation.
//
// Jira, ClickUp and Asana all edit the description in place. So does this.

export function IssueDescription({ issue }: { issue: IssueDetailDto }) {
  const { locked, run } = useIssueEdit();
  const drawer = useIssueSurface() === "drawer";
  // Stitch 10 sets the drawer's text a size down from the page's.
  const text = drawer ? "text-[13px] leading-5" : "text-[14px] leading-[22px]";
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(issue.description ?? "");
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  // Re-seed whenever the saved text changes underneath (someone else's edit
  // arriving via a refresh), but never while typing. During render rather than
  // in an effect, so no frame shows the old text (UPG-1).
  const [seededFrom, setSeededFrom] = useState({ description: issue.description, editing });
  if (seededFrom.description !== issue.description || seededFrom.editing !== editing) {
    setSeededFrom({ description: issue.description, editing });
    if (!editing) setValue(issue.description ?? "");
  }

  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);

  async function save() {
    if (saving) return;
    const next = value.trim();
    if (next === (issue.description ?? "")) {
      setEditing(false);
      return;
    }
    setSaving(true);
    // Version-checked like every other edit (ADR-0011): if someone changed the
    // issue while this box was open, the save is refused rather than silently
    // overwriting their description with a stale one.
    const ok = await run(
      () =>
        apiRequest(`/api/issues/${issue.id}`, {
          method: "PATCH",
          body: { description: next || null, expectedVersion: issue.version },
        }),
      "Couldn't save the description.",
    );
    setSaving(false);
    if (ok) setEditing(false);
  }

  function cancel() {
    setValue(issue.description ?? "");
    setEditing(false);
  }

  if (editing) {
    return (
      <section>
        <Heading drawer={drawer} />
        <Textarea
          ref={ref}
          value={value}
          rows={6}
          maxLength={20000}
          placeholder="What needs doing, and what does done look like?"
          aria-label="Description"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            // ⌘/Ctrl+Enter saves, Escape abandons — the two shortcuts anyone
            // who has used a comment box already expects.
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void save();
            if (e.key === "Escape") cancel();
          }}
        />
        <div className="mt-2 flex items-center gap-2">
          <Button size="sm" onClick={save} loading={saving} disabled={locked && !saving}>
            Save
          </Button>
          <Button size="sm" variant="ghost" onClick={cancel} disabled={saving}>
            Cancel
          </Button>
          <span className="text-micro text-muted-foreground">⌘↵ to save · Esc to cancel</span>
        </div>
      </section>
    );
  }

  if (!issue.description) {
    return (
      <section>
        <Heading drawer={drawer} />
        {issue.canEdit ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="flex w-full items-center gap-2 rounded-xl border border-dashed border-border px-3 py-3 text-left text-[13px] text-muted-foreground transition-colors hover:border-accent/50 hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {drawer ? <MaterialSymbol name={ms.add} size={14} /> : <Plus className="h-3.5 w-3.5" />}
            Add a description
          </button>
        ) : (
          <p className="text-sm italic text-muted-foreground">No description.</p>
        )}
      </section>
    );
  }

  return (
    <section className="group/desc">
      <Heading
        drawer={drawer}
        action={
          issue.canEdit && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label="Edit description"
              // Revealed on hover so the panel stays quiet, but always reachable
              // by keyboard. The negative margin keeps the heading row as tall
              // as the label alone, as Stitch draws it.
              className="-my-1 rounded-lg p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent group-hover/desc:opacity-100"
            >
              {drawer ? <MaterialSymbol name={ms.edit} size={14} /> : <Pencil className="h-3.5 w-3.5" />}
            </button>
          )
        }
      />
      <p
        className={
          issue.canEdit
            ? `-mx-2 -my-1 cursor-text whitespace-pre-wrap rounded-lg px-2 py-1 ${text} text-foreground-soft transition-colors hover:bg-surface-sunken`
            : `whitespace-pre-wrap ${text} text-foreground-soft`
        }
        onClick={() => issue.canEdit && setEditing(true)}
      >
        {issue.description}
      </p>
    </section>
  );
}

function Heading({ action, drawer }: { action?: React.ReactNode; drawer: boolean }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      {/* Stitch 10 tracks this one label at 0.05em; the page's are 0.06em. */}
      <SectionLabel className={drawer ? "tracking-[0.05em]" : undefined}>
        Description
      </SectionLabel>
      {action}
    </div>
  );
}
