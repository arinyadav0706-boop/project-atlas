"use client";

import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { BAR_BUTTON } from "./issue-actions-menu";
import { useIssueSurface } from "./issue-surface";
import type { IssueWatchersDto } from "@/features/issues/types/issue.types";

// The eye button (ADR-0063, 04_issues BR-15): who hears about this issue's
// status changes and comments, and a switch for the caller. Anyone who can
// see the issue may use it, viewers included, so it ignores the edit lock.
// Stitch 10 draws a plain 32px eye in the drawer's header; Stitch 11 puts
// "Watching · 4" in the top bar, the count in the words. The drawer keeps the
// count in the popover and the accessible name.
const WATCHERS_CHANGED = "eagles:watchers-changed";

/**
 * Posting a comment watches the issue (ADR-0063) without changing its version,
 * so the comment box says so and the button re-reads (audit I-9).
 */
export function announceWatchersChanged(issueId: string): void {
  window.dispatchEvent(new CustomEvent(WATCHERS_CHANGED, { detail: issueId }));
}

export function WatchButton({ issueId, version }: { issueId: string; version: number }) {
  const surface = useIssueSurface();
  // undefined while loading, null when the read failed.
  const [data, setData] = useState<IssueWatchersDto | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [reread, setReread] = useState(0);

  useEffect(() => {
    const onChange = (event: Event) => {
      if ((event as CustomEvent<string>).detail === issueId) setReread((n) => n + 1);
    };
    window.addEventListener(WATCHERS_CHANGED, onChange);
    return () => window.removeEventListener(WATCHERS_CHANGED, onChange);
  }, [issueId]);

  useEffect(() => {
    let cancelled = false;
    apiRequest<IssueWatchersDto>(`/api/issues/${issueId}/watchers`)
      .then((d) => !cancelled && setData(d))
      // Watching is a side feature; the issue still works without the count.
      .catch(() => !cancelled && setData(null));
    return () => {
      cancelled = true;
    };
    // A new assignee bumps the version; a comment announces itself.
  }, [issueId, version, reread]);

  async function toggle() {
    if (!data) return;
    setSaving(true);
    try {
      const next = await apiRequest<IssueWatchersDto>(`/api/issues/${issueId}/watch`, {
        method: data.watching ? "DELETE" : "PUT",
      });
      setData(next);
      toast.success(next.watching ? "You're watching this issue" : "You stopped watching");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't change watching.");
    } finally {
      setSaving(false);
    }
  }

  const watching = data?.watching ?? false;
  const count = data?.count ?? 0;

  return (
    <Popover>
      <PopoverTrigger asChild>
        {surface === "drawer" ? (
          <button
            type="button"
            aria-label={`Watchers: ${count}${watching ? ", you're watching" : ""}`}
            title={watching ? "Watching" : "Watch issue"}
            className={BAR_BUTTON}
          >
            <MaterialSymbol
              name={watching ? ms.visibility_fill1 : ms.visibility}
              size={18}
              className={watching ? "text-primary" : "text-muted-foreground"}
            />
          </button>
        ) : (
          <button
            type="button"
            aria-label={`Watchers: ${count}${watching ? ", you're watching" : ""}`}
            className={cn(BAR_BUTTON, "w-auto gap-1.5 px-3 text-[12px] font-medium")}
          >
            <Eye className="size-3.5 text-muted-foreground" aria-hidden />
            {/* No "Watch · 0" before the count has arrived (I-9). */}
            <span aria-hidden className="tabular-nums">
              {data === undefined ? (
                <span className="inline-block h-3 w-16 animate-pulse rounded bg-muted align-middle" />
              ) : (
                `${watching ? "Watching" : "Watch"} · ${count}`
              )}
            </span>
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
          <span className="text-[13px] font-semibold text-foreground">
            Watching{count > 0 ? ` · ${count}` : ""}
          </span>
          <button
            type="button"
            onClick={toggle}
            disabled={!data || saving}
            className={cn(
              "rounded-md px-2 py-1 text-[12px] font-semibold transition-colors disabled:opacity-50",
              watching
                ? "text-muted-foreground hover:bg-surface-sunken"
                : "bg-primary text-primary-foreground hover:bg-primary/90",
            )}
          >
            {watching ? "Stop watching" : "Watch"}
          </button>
        </div>
        {data && data.watchers.length > 0 ? (
          <ul aria-label="Watchers" className="max-h-64 overflow-y-auto py-1">
            {data.watchers.map((w) => (
              <li key={w.userId} className="flex items-center gap-2 px-3 py-1.5">
                <UserAvatar name={w.name} src={w.avatarUrl} className="size-6 text-[10px]" />
                <span className="truncate text-[13px] text-foreground">{w.name}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-3 text-[13px] text-muted-foreground">
            {data === undefined
              ? "Loading…"
              : data === null
                ? "Couldn't load the watchers."
                : "Nobody is watching yet."}
          </p>
        )}
        <p className="border-t border-border px-3 py-2 text-[11px] leading-4 text-muted-foreground">
          Watchers hear about status changes and comments. Mentions always reach you.
        </p>
      </PopoverContent>
    </Popover>
  );
}
