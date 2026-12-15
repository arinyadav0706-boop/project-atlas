# ADR-0062: Files on comments are issue attachments linked to the comment

**Status:** Accepted
**Date:** 2026-12-15
**Deciders:** Founders
**Related:** ADR-0016 §4 (attachments gain a nullable `commentId`), ADR-0017
(attachment storage), 08_comments BR-10, 09_attachments BR-7, Stitch 10b and 11

## Context

The approved comment composer (Stitch 10b, 11) has a paperclip, and a posted
comment shows its files as chips ("har.log (1.8 MB)"). The same file also
appears in the issue's Attachments section, so a file on a comment is still a
file on the issue.

ADR-0016 already planned for this: the `attachments` table gains a nullable
`commentId` when files on comments ship.

## Decision

Add a nullable **`commentId`** to `attachments` (index on `commentId`). A file
on a comment is an ordinary issue attachment that also points at its comment.

1. **Upload first, then post.** The paperclip uploads through the existing
   `POST /issues/{issueId}/attachments`, with every check it already has
   (size, MIME allow-list, membership). The new comment is then posted with
   `attachmentIds`, and the comment service links them in the same transaction
   that creates the comment, with one conditional update (same issue, same
   uploader, not deleted, no comment yet). If it changes fewer rows than ids
   were sent, another request got there first, so the transaction rolls back
   and the post fails with 422. Two posts racing for one file can't both win.
2. **What may be linked:** at most 10 files per comment; each one must be on
   the same issue, uploaded by the comment's author, not deleted and not
   already on a comment. Otherwise the whole post fails with 422 and nothing
   is linked.
3. **Files are set when the comment is posted.** Editing a comment changes its
   text only. Removing a file is deleting the attachment, with the existing
   rules (09_attachments BR-1).
4. **Deleting a comment leaves its files** on the issue, as they were before
   they were linked: the soft delete clears `commentId` on its files, and on
   its replies' files, in the same transaction. They stay readable to
   everyone who could see them.
5. **Removing a file before posting** deletes the upload. A file uploaded and
   then abandoned (the tab closed before posting) stays as a plain issue
   attachment, visible in the Attachments section. That's the honest result,
   since it was uploaded to the issue.
6. `CommentDto` gains `attachments` (id, file name, size, MIME type), as
   ADR-0016 allowed for.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Upload and post in one multipart request | A second upload path to keep in step with the first; no retry for one failed file |
| A separate `comment_attachments` table | Two tables for one kind of file; the issue's Attachments section would need a union |
| A "pending" state on uploads until a comment claims them | A cleanup job and another column for a rare case |

## Consequences

- Positive: one upload path, one download path, one permission model; the
  issue's Attachments section shows every file without a union.
- Negative / trade-offs accepted: an abandoned upload becomes a plain issue
  attachment.
- Follow-up: none beyond the migration.
