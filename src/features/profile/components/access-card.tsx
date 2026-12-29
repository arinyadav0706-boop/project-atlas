"use client";

import { useState } from "react";
import Link from "next/link";
import { ProfileCard } from "@/features/profile/components/profile-card";
import type { ProfileDto } from "@/features/profile/types/profile.types";
import type { ProjectRoleDto } from "@/features/projects/types/project.types";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { DataPagination } from "@/shared/components/ui/data-pagination";
import { stableColour } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";

const PAGE_SIZE = 25;

/** What you can reach, and as what. Read-only: an administrator decides (BR-3). */
export function AccessCard({ profile }: { profile: ProfileDto }) {
  const { memberships } = profile;
  const [page, setPage] = useState(1);
  const shown = memberships.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <ProfileCard
      title="Access"
      icon={<MaterialSymbol name={ms.shield_fill1} size={20} />}
      tone="violet"
      order={2}
      action={
        <span className="rounded-full bg-border px-3 py-1 text-xs font-semibold leading-[18px] text-chip-ink">
          {profile.orgRole === "ADMIN" ? "Organization admin" : "Member"}
        </span>
      }
    >
      <p className="m-0 text-[13px] text-muted-foreground">
        Your role and project access are managed by an administrator.
      </p>
      {memberships.length === 0 ? (
        <p className="rounded-[10px] bg-surface-sunken px-4 py-6 text-center text-[13px] text-muted-foreground">
          You’re not a member of any projects yet.
        </p>
      ) : (
        <div className="overflow-hidden rounded-[10px] border border-border">
          <table className="w-full table-fixed text-left">
            <thead className="bg-surface-sunken text-xs font-semibold uppercase leading-[18px] text-muted-foreground">
              <tr className="h-10 border-b border-border">
                <th scope="col" className="px-4 font-semibold">
                  Project
                </th>
                {/* Stitch's 140px column sits inside the row's 16px padding,
                    so with our cell padding the column is 172px. */}
                <th scope="col" className="w-[172px] px-4 font-semibold">
                  Role
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((membership) => (
                // H-19: the project cell is the link, edge to edge; the row
                // no longer lights up as if the role were clickable too.
                <tr key={membership.projectId} className="h-12">
                  <td className="px-4">
                    <Link
                      href={`/projects/${membership.projectId}/issues`}
                      className="-mx-2 flex h-9 items-center gap-2.5 rounded-md px-2 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sunken hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      {/* 27: a 24px square in the project's colour, the dark shade (UI-48). */}
                      <span
                        className={cn(
                          "flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-1 text-[11px] font-semibold text-white",
                          stableColour(membership.projectKey),
                        )}
                      >
                        {membership.projectKey}
                      </span>
                      <span className="truncate" title={membership.projectName}>
                        {membership.projectName}
                      </span>
                    </Link>
                  </td>
                  <td className="px-4">
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-[3px] text-xs font-semibold leading-[18px]",
                        ROLE_PILL[membership.role],
                      )}
                    >
                      {ROLE_LABEL[membership.role]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {memberships.length > PAGE_SIZE && (
            <DataPagination
              mode="numbered"
              page={page}
              pageSize={PAGE_SIZE}
              total={memberships.length}
              onPageChange={setPage}
              itemLabel="projects"
            />
          )}
        </div>
      )}
    </ProfileCard>
  );
}

// Stitch 27's role pills, which differ from the Projects page's (05).
const ROLE_PILL: Record<ProjectRoleDto, string> = {
  // The -ink words, as Stitch's bright ones were under 4.5:1 (UI-48).
  LEAD: "bg-cat-violet-tint text-cat-violet-ink",
  MEMBER: "bg-accent-tint text-accent",
  VIEWER: "bg-border text-muted-foreground",
};
const ROLE_LABEL: Record<ProjectRoleDto, string> = {
  LEAD: "Lead",
  MEMBER: "Member",
  VIEWER: "Viewer",
};
