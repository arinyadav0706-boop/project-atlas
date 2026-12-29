"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { CommentComposer } from "@/features/comments/components/comment-composer";
import { CommentRow } from "@/features/comments/components/comment-row";
import { formatMention } from "@/features/comments/lib/mentions";
import { useIssueRefresh } from "@/features/issues/components/detail/issue-refresh";
import { announceWatchersChanged } from "@/features/issues/components/detail/watch-button";
import type {
  CommentDto,
  CommentPageDto,
  CommentViewerDto,
  CommentsVariant,
} from "@/features/comments/types/comment.types";

// The Comments tab of an issue, from the composer down (08_comments.md,
// ADR-0038; Stitch 11 on the page, 10b in the drawer). The tab strip above it
// belongs to the page or drawer that mounts this.
//
// Top-level comments, each with its newest few replies. A thread bigger than
// that preview links to its own page rather than expanding here — that is what
// keeps this section's cost constant however large a discussion grows
// (ADR-0038 §4).
export function CommentsSection({
  issueId,
  projectId,
  initialPage,
  variant = "page",
  viewer,
  maxUploadBytes,
}: {
  issueId: string;
  projectId: string;
  initialPage: CommentPageDto;
  variant?: CommentsVariant;
  /** The signed-in person, for the composer's avatar. */
  viewer?: CommentViewerDto;
  /** `AttachmentListDto.maxUploadBytes`, for an instant size check on files. */
  maxUploadBytes?: number;
}) {
  const headingId = useId();
  const [items, setItems] = useState<CommentDto[]>(initialPage.items);
  const [nextCursor, setNextCursor] = useState<string | null>(initialPage.nextCursor);
  const [total, setTotal] = useState(initialPage.totalCount);
  const [posting, setPosting] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Which root's composer is open, and what it starts with. Replying to a
  // reply re-parents to the root (threads are one level deep) — so the box
  // opens pre-addressed to the person being answered, exactly as YouTube and
  // Instagram do. Without it the re-parenting loses who was being replied to.
  const [replyingTo, setReplyingTo] = useState<{
    rootId: string;
    prefill: string;
  } | null>(null);
  const canComment = initialPage.canComment;
  // A post or delete changes more than this list: the tab's count, Activity,
  // and watchers (posting watches the issue). The issue re-reads (I-3, I-4, I-9).
  const refreshIssue = useIssueRefresh();
  const drawer = variant === "drawer";

  function replaceIn(list: CommentDto[], updated: CommentDto): CommentDto[] {
    return list.map((c) =>
      c.id === updated.id
        ? { ...updated, replies: c.replies, replyCount: c.replyCount }
        : { ...c, replies: c.replies.map((r) => (r.id === updated.id ? updated : r)) },
    );
  }

  function remove(id: string) {
    if (items.some((c) => c.id === id)) setTotal((t) => Math.max(t - 1, 0));
    void refreshIssue();
    setItems((prev) =>
      prev
        .filter((c) => c.id !== id)
        .map((c) =>
          c.replies.some((r) => r.id === id)
            ? {
                ...c,
                replies: c.replies.filter((r) => r.id !== id),
                replyCount: Math.max(c.replyCount - 1, 0),
              }
            : c,
        ),
    );
  }

  async function post(
    body: string,
    attachmentIds: string[],
    parentCommentId?: string,
  ): Promise<boolean> {
    if (posting) return false;
    setPosting(true);
    try {
      const created = await apiRequest<CommentDto>(`/api/issues/${issueId}/comments`, {
        method: "POST",
        body: {
          body,
          ...(parentCommentId ? { parentCommentId } : {}),
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        },
      });
      if (parentCommentId) {
        setItems((prev) =>
          prev.map((c) =>
            c.id === parentCommentId
              ? { ...c, replies: [...c.replies, created], replyCount: c.replyCount + 1 }
              : c,
          ),
        );
        setReplyingTo(null);
      } else {
        setItems((prev) => [...prev, created]);
        setTotal((t) => t + 1);
        // The composer is above the threads (Stitch 11) and a new thread is
        // the newest, so it lands at the foot: bring it into view, or a long
        // issue would swallow the post out of sight.
        requestAnimationFrame(() =>
          document
            .getElementById(`comment-${created.id}`)
            ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
        );
      }
      void refreshIssue();
      announceWatchersChanged(issueId);
      return true;
    } catch (error) {
      // The composer keeps the draft and its files, so a retry is one click.
      toast.error(error instanceof Error ? error.message : "Couldn't post the comment.");
      return false;
    } finally {
      setPosting(false);
    }
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await apiRequest<CommentPageDto>(
        `/api/issues/${issueId}/comments?order=newest&cursor=${encodeURIComponent(nextCursor)}`,
      );
      // Earlier comments go above, in reading order (BR-2) — but the button is
      // at the foot (Stitch), so bring the newest of them into view, or the
      // click would seem to do nothing.
      setItems((prev) => [...page.items, ...prev]);
      setNextCursor(page.nextCursor);
      const landing = page.items.at(-1);
      if (landing) {
        requestAnimationFrame(() =>
          document
            .getElementById(`comment-${landing.id}`)
            ?.scrollIntoView({ block: "center", behavior: "smooth" }),
        );
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't load earlier comments.",
      );
    } finally {
      setLoadingMore(false);
    }
  }

  function renderReplies(comment: CommentDto) {
    const hidden = comment.replyCount - comment.replies.length;
    if (comment.replies.length === 0 && replyingTo?.rootId !== comment.id) return null;
    return (
      <div
        className={cn(
          "flex flex-col border-border",
          drawer ? "ml-2 mt-2 gap-4 border-l pl-5" : "ml-[46px] gap-3 border-l-2 pl-3.5",
        )}
      >
        {hidden > 0 && (
          <Link
            href={`/projects/${projectId}/issues/${issueId}/comments/${comment.id}`}
            className="w-fit rounded-sm text-meta font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            View all {comment.replyCount} replies
          </Link>
        )}

        {comment.replies.map((reply) => (
          <CommentRow
            projectId={projectId}
            key={reply.id}
            comment={reply}
            variant={variant}
            compact
            onReply={
              canComment
                ? () =>
                    setReplyingTo({
                      rootId: comment.id,
                      // A real mention token, so the person being answered is
                      // actually notified — not just named in passing.
                      prefill: `${formatMention({ id: reply.author.id, name: reply.author.name })} `,
                    })
                : undefined
            }
            onChanged={(updated) => setItems((prev) => replaceIn(prev, updated))}
            onDeleted={remove}
          />
        ))}

        {replyingTo?.rootId === comment.id && (
          <CommentComposer
            // Remount when the prefill changes, so clicking Reply on a
            // different reply re-addresses the open box.
            key={replyingTo.prefill}
            issueId={issueId}
            variant={variant}
            autoFocus
            initialValue={replyingTo.prefill}
            label={`Reply to ${comment.author.name}`}
            placeholder={`Reply to ${comment.author.name}…`}
            submitLabel="Reply"
            busy={posting}
            maxUploadBytes={maxUploadBytes}
            onSubmit={(body, attachmentIds) => post(body, attachmentIds, comment.id)}
            onCancel={() => setReplyingTo(null)}
          />
        )}
      </div>
    );
  }

  // Never below what is on screen, even if a stale total lags a post.
  const shownTotal = Math.max(total, items.length);

  return (
    <section
      aria-labelledby={headingId}
      className={cn("flex flex-col", drawer ? "gap-6" : "gap-7")}
    >
      {/* Named for assistive tech; the visible name is the tab above. */}
      <h2 id={headingId} className="sr-only">
        Comments
      </h2>

      {canComment && (
        <CommentComposer
          issueId={issueId}
          variant={variant}
          viewer={viewer}
          busy={posting}
          maxUploadBytes={maxUploadBytes}
          onSubmit={(body, attachmentIds) => post(body, attachmentIds)}
        />
      )}

      {drawer && canComment && items.length > 0 && (
        <div className="h-px bg-border" aria-hidden />
      )}

      <div className={cn("flex flex-col", drawer ? "gap-6" : "mt-1 gap-5")}>
        {items.length === 0 && (
          <p className="text-control text-muted-foreground">No comments yet.</p>
        )}

        {items.map((comment) => {
          const onReply = canComment
            ? () => setReplyingTo({ rootId: comment.id, prefill: "" })
            : undefined;
          const onChanged = (updated: CommentDto) =>
            setItems((prev) => replaceIn(prev, updated));
          return drawer ? (
            <CommentRow
              projectId={projectId}
              key={comment.id}
              comment={comment}
              variant={variant}
              onReply={onReply}
              onChanged={onChanged}
              onDeleted={remove}
              footer={renderReplies(comment)}
            />
          ) : (
            <div key={comment.id} className="flex flex-col gap-3">
              <CommentRow
                projectId={projectId}
                comment={comment}
                variant={variant}
                onReply={onReply}
                onChanged={onChanged}
                onDeleted={remove}
              />
              {renderReplies(comment)}
            </div>
          );
        })}

        {items.length > 0 && (
          <div
            className={cn(
              "mt-2 flex flex-wrap items-center gap-2 border-t border-border text-muted-foreground",
              drawer
                ? "justify-center pt-4 text-control"
                : "justify-between pt-3.5 text-meta",
            )}
          >
            <span>
              Showing {items.length} of {shownTotal}{" "}
              {shownTotal === 1 ? "thread" : "threads"}
            </span>
            {nextCursor && (
              <>
                {drawer && <span aria-hidden>·</span>}
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  aria-busy={loadingMore || undefined}
                  className="flex items-center gap-1 rounded-sm font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"
                >
                  <span>Show older comments</span>
                  {drawer ? (
                    <MaterialSymbol name={ms.expand_more} size={16} />
                  ) : (
                    <span aria-hidden>▾</span>
                  )}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
