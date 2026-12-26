"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { Zap } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { relativeTime } from "@/shared/lib/relative-time";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { CommentBody } from "@/features/comments/components/comment-body";
import { CommentFiles } from "@/features/comments/components/comment-files";
import { commentPermalink } from "@/features/comments/lib/permalink";
import {
  displayToTokens,
  tokensToDisplay,
  type PickedMention,
} from "@/features/comments/lib/mentions";
import type {
  CommentDto,
  CommentsVariant,
} from "@/features/comments/types/comment.types";

// One comment: author, body, files and the viewer's own affordances. Shared by
// the issue page, the drawer and the thread page so a comment reads the same
// everywhere — the same reasoning as `issueCardSelect` for issue rows.

const styles = {
  page: {
    root: {
      row: "gap-3.5",
      avatar: "size-8 text-meta",
      column: "gap-1.5",
      head: "items-center gap-2",
      time: "text-meta",
      // Stitch 11: 13px on a 20px line.
      body: "text-[13px] leading-5",
    },
    reply: {
      row: "gap-3.5",
      avatar: "size-7 text-micro",
      column: "gap-1",
      head: "items-center gap-2",
      time: "text-meta",
      body: "text-[13px] leading-5",
    },
    actions: "gap-3",
  },
  drawer: {
    root: {
      row: "gap-3",
      // Stitch 10b's initials are bold, where the page's are semibold.
      avatar: "size-8 text-micro [&>span]:font-bold",
      column: "gap-1.5",
      head: "items-baseline gap-2",
      time: "text-meta",
      body: "text-body leading-normal",
    },
    reply: {
      row: "gap-2.5",
      avatar: "size-[26px] text-[10px] [&>span]:font-bold",
      column: "gap-1",
      head: "items-baseline gap-1.5",
      time: "text-micro",
      body: "text-body leading-[1.4]",
    },
    actions: "gap-2",
  },
} as const;

const actionClass =
  "rounded-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-40";

export function CommentRow({
  projectId,
  comment,
  variant = "page",
  compact = false,
  onChanged,
  onDeleted,
  onReply,
  footer,
}: {
  projectId: string;
  comment: CommentDto;
  variant?: CommentsVariant;
  /** A reply: a smaller avatar and tighter type (Stitch 11, 10b). */
  compact?: boolean;
  onChanged: (c: CommentDto) => void;
  onDeleted: (id: string) => void;
  onReply?: () => void;
  /** Rendered under the actions, inside the text column — the drawer's replies. */
  footer?: React.ReactNode;
}) {
  const s = styles[variant][compact ? "reply" : "root"];
  const [editing, setEditing] = useState(false);
  // Edit shows the same display text the composer does — raw tokens must never
  // reach a person, on this path either.
  const [draft, setDraft] = useState(() => tokensToDisplay(comment.body).text);
  const [picked, setPicked] = useState<PickedMention[]>(
    () => tokensToDisplay(comment.body).picked,
  );
  const [busy, setBusy] = useState(false);

  async function save() {
    const display = draft.trim();
    if (!display || busy) return;
    setBusy(true);
    try {
      // Existing mentions survive an edit because their names are seeded into
      // `picked`; deleting a name from the text correctly drops the mention.
      const updated = await apiRequest<CommentDto>(`/api/comments/${comment.id}`, {
        method: "PATCH",
        body: {
          body: displayToTokens(display, picked),
          expectedVersion: comment.version,
        },
      });
      onChanged(updated);
      setEditing(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the edit.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest(`/api/comments/${comment.id}`, { method: "DELETE" });
      onDeleted(comment.id);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't delete the comment.",
      );
      setBusy(false);
    }
  }

  const actions: { label: string; onClick: () => void; danger?: boolean }[] = [];
  if (onReply) actions.push({ label: "Reply", onClick: onReply });
  if (comment.canEdit) {
    actions.push({
      label: "Edit",
      onClick: () => {
        const { text, picked: seeded } = tokensToDisplay(comment.body);
        setDraft(text);
        setPicked(seeded);
        setEditing(true);
      },
    });
  }
  if (comment.canDelete) actions.push({ label: "Delete", onClick: remove, danger: true });

  const permalink = commentPermalink(projectId, comment.issueId, comment);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${permalink}`);
      toast.success("Link to comment copied");
    } catch {
      toast.error("Couldn't copy the link.");
    }
  }
  // Anyone who can read the comment can share it, viewers included (I-13).
  actions.push({ label: "Copy link", onClick: () => void copyLink() });

  return (
    // The id is the permalink target: `#comment-<id>` scrolls here.
    <article id={`comment-${comment.id}`} className={cn("flex scroll-mt-24", s.row)}>
      {/* A rule gets a mark, not an avatar (ADR-0050 §4). A reader who thinks
          a teammate wrote the escalation checklist will go and ask that
          teammate about it. */}
      <UserAvatar
        name={comment.author.name}
        src={comment.author.avatarUrl}
        className={s.avatar}
        icon={comment.author.isAutomation ? <Zap className="size-3.5" /> : undefined}
      />
      <div className={cn("flex min-w-0 flex-1 flex-col", s.column)}>
        <div className={cn("flex flex-wrap", s.head)}>
          <span className="text-[13px] font-semibold leading-normal text-foreground">
            {comment.author.name}
          </span>
          {comment.author.isAutomation && (
            <span className="rounded-full bg-muted px-1.5 py-px text-micro font-medium uppercase tracking-wide text-muted-foreground">
              Automation
            </span>
          )}
          <span className={cn("text-muted-foreground", s.time)}>
            {/* The timestamp is the comment's permalink, as in Jira and GitHub. */}
            <Link href={permalink} className="hover:text-foreground hover:underline">
              <time
                dateTime={comment.createdAt}
                title={new Date(comment.createdAt).toLocaleString()}
                // The server and the browser read the clock a moment apart.
                suppressHydrationWarning
              >
                {relativeTime(comment.createdAt)}
              </time>
            </Link>
            {comment.editedAt && <span className="italic"> (edited)</span>}
          </span>
        </div>

        {editing ? (
          // A plain textarea, not the composer: editing an existing body does
          // not need the mention menu, and files are fixed once posted (BR-10).
          <div className="overflow-hidden rounded-xl border border-border bg-background focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand/[0.12]">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="Edit comment"
              autoFocus
              className={cn(
                "block max-h-80 min-h-[72px] w-full resize-none border-none bg-transparent px-3.5 py-3 text-foreground outline-none [field-sizing:content]",
                s.body,
              )}
            />
            <div className="flex justify-end gap-2 border-t border-border bg-surface-sunken px-3 py-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                disabled={busy}
                className="rounded-lg px-3 py-1.5 text-control font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy || !draft.trim()}
                aria-busy={busy || undefined}
                className="rounded-lg bg-action-stitch-diagonal px-4 py-1.5 text-control font-semibold text-white hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          // `whitespace-pre-wrap` lives on the paragraphs inside: the body is a
          // stack of blocks, and preserving whitespace on this container would
          // render the newlines BETWEEN blocks as blank lines.
          <CommentBody
            body={comment.body}
            className={cn("break-words text-foreground-soft", s.body)}
          />
        )}

        <CommentFiles files={comment.attachments} variant={variant} />

        {!editing && (
          <div
            className={cn(
              "mt-0.5 flex items-center text-meta text-muted-foreground",
              styles[variant].actions,
            )}
          >
            {actions.map((action, i) => (
              <Fragment key={action.label}>
                {i > 0 && <span aria-hidden>·</span>}
                <button
                  type="button"
                  onClick={action.onClick}
                  disabled={busy}
                  className={cn(actionClass, action.danger && "hover:text-danger-ink")}
                >
                  {action.label}
                </button>
              </Fragment>
            ))}
          </div>
        )}

        {footer}
      </div>
    </article>
  );
}
