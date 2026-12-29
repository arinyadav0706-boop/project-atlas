"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Link as LinkIcon, Paperclip } from "lucide-react";
import {
  MaterialSymbol,
  type MaterialSymbolName,
} from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { apiRequest } from "@/shared/lib/api-client";
import { ALLOWED_MIME_TYPES } from "@/features/attachments/validation/attachment.rules";
import type { AttachmentDto } from "@/features/attachments/types/attachment.types";
import { PendingFileChip } from "@/features/comments/components/comment-files";
import {
  activeMentionQuery,
  displayToTokens,
  tokensToDisplay,
  type PickedMention,
} from "@/features/comments/lib/mentions";
import {
  MAX_COMMENT_ATTACHMENTS,
  type CommentViewerDto,
  type CommentsVariant,
  type MentionableListDto,
  type MentionableUserDto,
} from "@/features/comments/types/comment.types";

// A comment box with `@` autocomplete (ADR-0038 §1, amended), Markdown
// shortcuts and files (BR-10, ADR-0062). Stitch 11 and 10b.
//
// The box shows `@Amelia Nair`. It never shows an id.
//
// The first cut kept raw `@[Name](user:id)` tokens in the textarea and called
// that an acceptable trade against a contenteditable editor. It was not — no
// tool puts an internal id in front of a person mid-sentence. Storage stays
// id-based, which was the part worth keeping; the draft is display text, and
// `displayToTokens` reattaches ids on submit from the picks actually made.
//
// Still a plain textarea, so none of contenteditable's selection/paste/IME
// problems apply. The B / I / <> / link buttons only type Markdown around the
// selection — the body is Markdown either way, so there is no second format.

// Jira and ClickUp both show roughly this many in a scrollable menu and rely on
// typing to narrow. Showing all 150 would be a directory, not an autocomplete.
const MENU_LIMIT = 10;

const ACCEPT = Array.from(ALLOWED_MIME_TYPES).join(",");

type Format = "bold" | "italic" | "code" | "link";

// Stitch 11 draws B, I and <> as type and the link as a lucide icon; 10b draws
// all four as Material Symbols.
const TOOLS: {
  format: Format;
  label: string;
  symbol: MaterialSymbolName;
  glyph?: string;
  glyphClass?: string;
}[] = [
  { format: "bold", label: "Bold", symbol: ms.format_bold, glyph: "B", glyphClass: "font-bold" },
  { format: "italic", label: "Italic", symbol: ms.format_italic, glyph: "I", glyphClass: "italic" },
  { format: "code", label: "Code", symbol: ms.code, glyph: "<>", glyphClass: "font-mono" },
  { format: "link", label: "Link", symbol: ms.link },
];

// A chip in the composer. `id` is null until the upload lands.
type PendingFile = {
  key: string;
  fileName: string;
  sizeBytes: number;
  id: string | null;
};

function tierOf(user: MentionableUserDto): string {
  return user.isParticipant
    ? "On this issue"
    : user.isProjectMember
      ? "Project members"
      : "Others in the organisation";
}

const styles = {
  page: {
    row: "gap-3.5",
    card: "rounded-xl",
    text: "text-control",
    bar: "rounded-b-[11px] border-border bg-surface-sunken",
    tools: "gap-1.5",
    tool: "p-1 text-control",
    submit:
      "rounded-lg bg-action-stitch-diagonal px-4 py-1.5 text-control hover:opacity-95",
    cancel: "rounded-lg px-3 py-1.5 text-control",
  },
  drawer: {
    row: "gap-3",
    card: "rounded-[10px]",
    text: "text-body leading-normal",
    bar: "rounded-b-[9px] border-border-subtle bg-background",
    tools: "gap-1",
    tool: "flex size-7 items-center justify-center",
    // #2F7EDA (Stitch) gives white text 4.1:1; eagle is the same blue, darker.
    submit:
      "h-[30px] rounded-full bg-eagle px-3.5 text-meta shadow-sm shadow-brand/25 hover:bg-eagle-hover",
    cancel: "h-[30px] rounded-md px-2.5 text-meta",
  },
} as const;

export function CommentComposer({
  issueId,
  placeholder = "Add a comment… use @ to mention",
  label = "Add a comment",
  submitLabel = "Comment",
  autoFocus = false,
  initialValue = "",
  busy = false,
  variant = "page",
  viewer,
  maxUploadBytes,
  onSubmit,
  onCancel,
}: {
  issueId: string;
  placeholder?: string;
  /** The textarea's accessible name. */
  label?: string;
  submitLabel?: string;
  autoFocus?: boolean;
  initialValue?: string;
  busy?: boolean;
  variant?: CommentsVariant;
  /** Shows the signed-in person's avatar beside the box (Stitch); omit on replies. */
  viewer?: CommentViewerDto;
  /** For an instant size check; the server enforces it regardless. */
  maxUploadBytes?: number;
  /**
   * Gets the storage-form body and the uploaded files' ids. Return `false` when
   * the post failed, so the draft and its files are kept for a retry.
   */
  onSubmit: (
    body: string,
    attachmentIds: string[],
  ) => boolean | void | Promise<boolean | void>;
  onCancel?: () => void;
}) {
  const s = styles[variant];
  const initial = tokensToDisplay(initialValue);
  const [value, setValue] = useState(initial.text);
  // Names the user chose, with the id each resolved to. The only source for
  // turning display text back into tokens — so a name that was never picked
  // can never become a mention.
  const [picked, setPicked] = useState<PickedMention[]>(initial.picked);
  const [candidates, setCandidates] = useState<MentionableUserDto[]>([]);
  // Total matches, not just the page shown — a menu capped at 8 out of 150
  // people otherwise looks like the whole directory.
  const [totalMatches, setTotalMatches] = useState(0);
  const [highlighted, setHighlighted] = useState(0);
  const [trigger, setTrigger] = useState<{ query: string; from: number } | null>(null);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [overLimit, setOverLimit] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Guards against an older, slower search overwriting a newer one.
  const requestSeq = useRef(0);
  // Chips removed while their upload was still in flight: the upload is
  // deleted as soon as it lands, so a removed file never stays attached.
  const removedWhileUploading = useRef(new Set<string>());
  // Uploads not yet posted, for the unmount below.
  const held = useRef<PendingFile[]>([]);
  const alive = useRef(true);
  useEffect(() => {
    held.current = files;
  }, [files]);
  // A reply box closed or a page left without posting: its uploads would
  // otherwise stay on the issue as files nobody chose to keep (ADR-0062 §5).
  // keepalive, because the request outlives the component.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const file of held.current) {
        if (file.id) {
          void fetch(`/api/attachments/${file.id}`, {
            method: "DELETE",
            keepalive: true,
          });
        }
      }
    };
  }, []);

  const uploading = files.some((f) => f.id === null);
  const atLimit = files.length >= MAX_COMMENT_ATTACHMENTS;

  const closeMenu = useCallback(() => {
    setTrigger(null);
    setCandidates([]);
    setTotalMatches(0);
    setHighlighted(0);
  }, []);

  // Fetch candidates for the active `@…` run, debounced.
  useEffect(() => {
    if (!trigger) return;
    const seq = ++requestSeq.current;
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<MentionableListDto>(
          `/api/issues/${issueId}/mentionable?q=${encodeURIComponent(trigger.query)}`,
        );
        if (seq !== requestSeq.current) return;
        setCandidates(res.items.slice(0, MENU_LIMIT));
        setTotalMatches(res.totalMatches);
        setHighlighted(0);
      } catch {
        // A failed lookup closes the menu rather than surfacing a toast — the
        // user is mid-sentence, and an error banner over the composer would be
        // more disruptive than the missing suggestion.
        if (seq === requestSeq.current) setCandidates([]);
      }
    }, 140);
    return () => clearTimeout(timer);
  }, [trigger, issueId]);

  function syncTrigger(text: string, caret: number) {
    const next = activeMentionQuery(text, caret);
    if (!next) {
      closeMenu();
      return;
    }
    // Only re-fetch when the query text actually changes; moving the caret
    // inside the same run should not re-open a request.
    setTrigger((prev) =>
      prev && prev.query === next.query && prev.from === next.from ? prev : next,
    );
  }

  function choose(user: MentionableUserDto) {
    const el = textareaRef.current;
    if (!el || !trigger) return;
    const caretNow = el.selectionStart;
    const rest = value.slice(caretNow);
    const mention = `@${user.name}`;
    const insert = /^\s/.test(rest) ? mention : `${mention} `;
    const text = value.slice(0, trigger.from) + insert + rest;
    const caret = trigger.from + insert.length;

    setValue(text);
    setPicked((prev) =>
      prev.some((p) => p.userId === user.id && p.name === user.name)
        ? prev
        : [...prev, { name: user.name, userId: user.id }],
    );
    closeMenu();
    // Restore the caret after React commits the new value.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }

  function applyFormat(format: Format) {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end);
    let insert: string;
    let selectFrom: number;
    let selectTo: number;
    if (format === "link") {
      const text = selected || "link text";
      insert = `[${text}](https://)`;
      // With text chosen, the next thing to type is the address; without, the text.
      selectFrom = selected ? start + text.length + 3 : start + 1;
      selectTo = selected ? start + insert.length - 1 : start + 1 + text.length;
    } else {
      const marker = format === "bold" ? "**" : format === "italic" ? "_" : "`";
      const text = selected || (format === "code" ? "code" : `${format} text`);
      insert = `${marker}${text}${marker}`;
      selectFrom = start + marker.length;
      selectTo = selectFrom + text.length;
    }
    setValue(value.slice(0, start) + insert + value.slice(end));
    closeMenu();
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(selectFrom, selectTo);
    });
  }

  async function deleteUpload(id: string, fileName: string) {
    try {
      await apiRequest(`/api/attachments/${id}`, { method: "DELETE" });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : `Couldn't remove ${fileName}.`,
      );
    }
  }

  async function attach(list: FileList) {
    const chosen = Array.from(list);
    if (fileInputRef.current) fileInputRef.current.value = "";
    const room = Math.max(MAX_COMMENT_ATTACHMENTS - files.length, 0);
    setOverLimit(Math.max(chosen.length - room, 0));

    const queue: { key: string; file: File }[] = [];
    for (const file of chosen.slice(0, room)) {
      // Both checks are repeated by the server; these only spare a doomed upload.
      if (maxUploadBytes !== undefined && file.size > maxUploadBytes) {
        toast.error(
          `${file.name} is too large — the limit is ${Math.floor(maxUploadBytes / 1_000_000)} MB.`,
        );
        continue;
      }
      const type = file.type || "application/octet-stream";
      if (!ALLOWED_MIME_TYPES.has(type)) {
        toast.error(`${file.name}: files of type "${type}" aren't allowed.`);
        continue;
      }
      queue.push({ key: crypto.randomUUID(), file });
    }
    if (queue.length === 0) return;
    setFiles((prev) => [
      ...prev,
      ...queue.map(({ key, file }) => ({
        key,
        fileName: file.name,
        sizeBytes: file.size,
        id: null,
      })),
    ]);

    // One at a time, as the Attachments section does (ADR-0017 §5).
    for (const { key, file } of queue) {
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch(`/api/issues/${issueId}/attachments`, {
          method: "POST",
          body: form,
        });
        if (!res.ok) {
          const message = await res
            .json()
            .then((b: { message?: string }) => b.message)
            .catch(() => undefined);
          throw new Error(message ?? `Couldn't upload ${file.name}.`);
        }
        const created = (await res.json()) as AttachmentDto;
        if (removedWhileUploading.current.delete(key) || !alive.current) {
          void deleteUpload(created.id, created.fileName);
        } else {
          setFiles((prev) =>
            prev.map((f) => (f.key === key ? { ...f, id: created.id } : f)),
          );
        }
      } catch (error) {
        removedWhileUploading.current.delete(key);
        setFiles((prev) => prev.filter((f) => f.key !== key));
        toast.error(
          error instanceof Error ? error.message : `Couldn't upload ${file.name}.`,
        );
      }
    }
  }

  function removeFile(file: PendingFile) {
    setFiles((prev) => prev.filter((f) => f.key !== file.key));
    setOverLimit(0);
    // Removing before posting deletes the upload (ADR-0062 §5).
    if (file.id) void deleteUpload(file.id, file.fileName);
    else removedWhileUploading.current.add(file.key);
  }

  function cancel() {
    for (const file of files) removeFile(file);
    onCancel?.();
  }

  const menuOpen = trigger !== null && candidates.length > 0;

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (menuOpen) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlighted((h) => (h + 1) % candidates.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlighted((h) => (h - 1 + candidates.length) % candidates.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        const candidate = candidates[highlighted];
        if (candidate) choose(candidate);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu();
        return;
      }
    }
    // Submit shortcut, only when the menu is not capturing Enter.
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  }

  const canSubmit = value.trim().length > 0 && !busy && !uploading;

  async function submit() {
    if (!canSubmit) return;
    // Posted files belong to the comment now: a reply box closes as its post
    // succeeds, and the unmount cleanup must not delete them. Put back if the
    // post fails, since the draft and its files stay for a retry.
    const posting = held.current;
    held.current = [];
    // Display → storage happens here, once, at the boundary.
    const result = await onSubmit(
      displayToTokens(value.trim(), picked),
      files.flatMap((f) => (f.id ? [f.id] : [])),
    );
    if (result === false) {
      held.current = posting;
      return;
    }
    setValue("");
    setPicked([]);
    setFiles([]);
    setOverLimit(0);
    closeMenu();
  }

  const toolClass = cn(
    s.tool,
    "rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-40",
  );

  return (
    <div className={cn("flex items-start", s.row)}>
      {viewer && (
        <UserAvatar
          name={viewer.name}
          src={viewer.avatarUrl}
          own
          // Stitch 10b: 11px bold initials and a soft blue lift.
          className={
            variant === "drawer"
              ? "size-8 text-micro shadow-[0_1px_3px_rgba(39,110,202,0.2)] [&>span]:font-bold"
              : "size-8 text-meta"
          }
        />
      )}

      <div
        className={cn(
          "min-w-0 flex-1 border border-border bg-background transition-shadow focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand/[0.12]",
          s.card,
        )}
      >
        <div className="relative">
          <textarea
            ref={textareaRef}
            aria-label={label}
            placeholder={placeholder}
            value={value}
            autoFocus={autoFocus}
            onChange={(e) => {
              setValue(e.target.value);
              syncTrigger(e.target.value, e.target.selectionStart);
            }}
            onKeyUp={(e) =>
              syncTrigger(e.currentTarget.value, e.currentTarget.selectionStart)
            }
            onClick={(e) =>
              syncTrigger(e.currentTarget.value, e.currentTarget.selectionStart)
            }
            onKeyDown={onKeyDown}
            onBlur={() => {
              // Delayed so a click on a menu row lands before the menu unmounts.
              setTimeout(closeMenu, 120);
            }}
            // Grows with the text where the browser supports it, from Stitch's 72px.
            className={cn(
              "block max-h-80 min-h-[72px] w-full resize-none border-none bg-transparent px-3.5 py-3 text-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground",
              s.text,
            )}
          />

          {menuOpen && (
            <ul
              role="listbox"
              aria-label="Mention a teammate"
              className="absolute left-3 top-full z-20 -mt-2 max-h-72 w-[260px] max-w-[calc(100%-1.5rem)] overflow-auto rounded-[10px] border border-border bg-popover p-1 shadow-pop"
            >
              {candidates.map((user, i) => {
                // Section headers, the way Jira/ClickUp/Asana group the same
                // menu: the label sits on the first row of each tier rather
                // than as a per-row tag, so the ranking reads as structure.
                const tier = tierOf(user);
                const prev = candidates[i - 1];
                const active = i === highlighted;
                return (
                  <li key={user.id}>
                    {(!prev || tierOf(prev) !== tier) && (
                      <div className="px-2.5 pb-1 pt-1.5 text-micro font-semibold uppercase tracking-wider text-muted-foreground">
                        {tier}
                      </div>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(user)}
                      onMouseEnter={() => setHighlighted(i)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-2.5 py-[7px] text-left",
                        active && "bg-accent-tint",
                      )}
                    >
                      <UserAvatar
                        name={user.name}
                        src={user.avatarUrl}
                        className="size-6 text-micro"
                      />
                      {/* The email is the disambiguator. Two people really are
                          both called "Aditya Jones", and picking the wrong one
                          notifies the wrong person silently. */}
                      {active ? (
                        <span className="flex min-w-0 flex-1 items-center gap-1">
                          <span className="shrink-0 text-meta font-semibold text-foreground">
                            {user.name}
                          </span>
                          <span className="truncate font-mono text-micro text-accent">
                            · {user.email}
                          </span>
                        </span>
                      ) : (
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-meta font-medium text-foreground-soft">
                            {user.name}
                          </span>
                          <span className="truncate font-mono text-micro text-muted-foreground">
                            {user.email}
                          </span>
                        </span>
                      )}
                      {active && (
                        <MaterialSymbol name={ms.keyboard_return} size={14} className="text-eagle" />
                      )}
                    </button>
                  </li>
                );
              })}
              {totalMatches > candidates.length && (
                <li className="mt-1 border-t border-border px-2.5 py-1.5 text-micro text-muted-foreground">
                  Showing {candidates.length} of {totalMatches} — keep typing to narrow
                </li>
              )}
            </ul>
          )}
        </div>

        {(files.length > 0 || overLimit > 0) && (
          <div className="flex flex-col gap-1.5 px-3.5 pb-2.5">
            {files.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label="Files to post">
                {files.map((file) => (
                  <li key={file.key} className="min-w-0 max-w-full">
                    <PendingFileChip
                      fileName={file.fileName}
                      sizeBytes={file.sizeBytes}
                      uploading={file.id === null}
                      onRemove={() => removeFile(file)}
                    />
                  </li>
                ))}
              </ul>
            )}
            {(overLimit > 0 || atLimit) && (
              <p role="status" className="text-meta text-muted-foreground">
                A comment can carry up to {MAX_COMMENT_ATTACHMENTS} files
                {overLimit > 0 &&
                  ` — ${overLimit} ${overLimit === 1 ? "wasn't" : "weren't"} added`}
                .
              </p>
            )}
          </div>
        )}

        <div
          className={cn(
            "flex items-center justify-between gap-2 border-t px-3 py-2",
            s.bar,
          )}
        >
          <div className={cn("flex items-center", s.tools)}>
            {TOOLS.map(({ format, label, symbol, glyph, glyphClass }) => (
              <button
                key={format}
                type="button"
                aria-label={label}
                title={label}
                // Keeps the selection: the format wraps what is selected.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat(format)}
                className={cn(toolClass, variant === "page" && glyphClass)}
              >
                {variant === "page" ? (
                  (glyph ?? <LinkIcon className="size-3.5" aria-hidden />)
                ) : (
                  <MaterialSymbol name={symbol} size={17} />
                )}
              </button>
            ))}
            <button
              type="button"
              aria-label="Attach files"
              title={
                atLimit
                  ? `Up to ${MAX_COMMENT_ATTACHMENTS} files per comment`
                  : "Attach files"
              }
              disabled={atLimit}
              onClick={() => fileInputRef.current?.click()}
              className={toolClass}
            >
              {variant === "page" ? (
                <Paperclip className="size-3.5" aria-hidden />
              ) : (
                <MaterialSymbol name={ms.attach_file} size={17} />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPT}
              tabIndex={-1}
              aria-hidden
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void attach(e.target.files);
              }}
            />
          </div>

          <div className="flex items-center gap-2">
            {onCancel && (
              <button
                type="button"
                onClick={cancel}
                disabled={busy}
                className={cn(
                  s.cancel,
                  "font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-40",
                )}
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!canSubmit}
              aria-busy={busy || undefined}
              className={cn(
                s.submit,
                "font-semibold text-white transition-[opacity,background-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40",
              )}
            >
              {submitLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
