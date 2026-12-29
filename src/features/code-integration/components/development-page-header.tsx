import Link from "next/link";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// The top of "View all development" (Stitch 11b): back to the issue, where this
// is, and what it lists. Server-rendered; nothing here changes after load.

export function DevelopmentPageHeader({
  projectId,
  projectName,
  issueId,
  issueKey,
  issueTitle,
}: {
  projectId: string;
  projectName: string;
  issueId: string;
  issueKey: string;
  issueTitle: string;
}) {
  const issueHref = `/projects/${projectId}/issues/${issueId}`;
  return (
    <>
      <div className="flex items-center gap-4 border-b border-border px-8 py-5">
        <Link
          href={issueHref}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface-sunken px-2.5 py-1.5 text-[13px] font-medium text-accent transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <MaterialSymbol name={ms.arrow_back} size={16} />
          <span>Back to issue</span>
        </Link>
        <div className="h-[18px] w-px shrink-0 bg-border" aria-hidden />
        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
            <li>
              <Link href="/projects" className="hover:text-foreground hover:underline">
                Projects
              </Link>
            </li>
            <Separator />
            <li className="min-w-0">
              <Link
                href={`/projects/${projectId}/issues`}
                className="block truncate hover:text-foreground hover:underline"
              >
                {projectName}
              </Link>
            </li>
            <Separator />
            <li className="min-w-0">
              <Link
                href={issueHref}
                className="flex min-w-0 items-center gap-2 hover:underline"
              >
                <span className="shrink-0 rounded bg-accent-tint px-[7px] py-0.5 font-mono text-xs font-semibold text-accent">
                  {issueKey}
                </span>
                <span className="truncate font-medium text-foreground-soft">
                  {issueTitle}
                </span>
              </Link>
            </li>
            <Separator />
            <li aria-current="page" className="shrink-0 font-semibold text-foreground">
              Development
            </li>
          </ol>
        </nav>
      </div>

      <div className="px-8 pt-8">
        <div className="mb-5">
          <h1 className="mb-1.5 text-2xl font-semibold leading-tight text-foreground">
            Development
          </h1>
          <p className="text-[13px] leading-snug text-muted-foreground">
            Branches, commits and merge requests that mention {issueKey}
          </p>
        </div>
      </div>
    </>
  );
}

// Stitch drew the slash in #A0A6B1 (2.4:1); `control-off` is the darker grey of
// the same hue that reaches 3:1 (UI-48).
function Separator() {
  return (
    <li aria-hidden className="text-[11px] text-control-off">
      /
    </li>
  );
}
