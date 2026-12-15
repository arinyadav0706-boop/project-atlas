"use client";

import { relativeTime } from "@/shared/lib/relative-time";

// Stitch 11's last sidebar card: "Created Nov 3, 10:14 by Priya Sharma" and
// "Updated 2h ago". Formatted in the reader's zone, so the server's render may
// differ by a zone; the client's text wins without a hydration warning.

const CREATED = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function IssueMetaCard({
  createdAt,
  updatedAt,
  reporterName,
}: {
  createdAt: string;
  updatedAt: string;
  reporterName: string | null;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-[14px] border border-border bg-surface px-5 py-4 text-[12px] text-muted-foreground">
      <p>
        Created{" "}
        <span suppressHydrationWarning>{CREATED.format(new Date(createdAt))}</span>
        {reporterName && (
          <>
            {" "}
            by <span className="font-medium text-foreground-soft">{reporterName}</span>
          </>
        )}
      </p>
      <p>
        Updated{" "}
        <span className="font-medium text-foreground-soft" suppressHydrationWarning>
          {relativeTime(updatedAt)}
        </span>
      </p>
    </div>
  );
}
