"use client";

import { useState } from "react";
import Link from "next/link";
import { Shield } from "lucide-react";
import { ProfileCard } from "@/features/profile/components/profile-card";
import type { ProfileDto, ProjectRoleDto } from "@/features/profile/types/profile.types";
import { Badge, type BadgeProps } from "@/shared/components/ui/badge";
import { DataPagination } from "@/shared/components/ui/data-pagination";
import { ProjectKeyChip } from "@/shared/components/ui/project-key-chip";

const PAGE_SIZE = 25;

const ROLES: Record<ProjectRoleDto, { label: string; variant: BadgeProps["variant"] }> = {
  LEAD: { label: "Lead", variant: "purple" },
  MEMBER: { label: "Member", variant: "accent" },
  VIEWER: { label: "Viewer", variant: "default" },
};

/** What you can reach, and as what. Read-only: an administrator decides (BR-3). */
export function AccessCard({ profile }: { profile: ProfileDto }) {
  const { memberships } = profile;
  const [page, setPage] = useState(1);
  const shown = memberships.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <ProfileCard
      title="Access"
      icon={<Shield />}
      tone="violet"
      order={2}
      action={
        <Badge shape="round">
          {profile.orgRole === "ADMIN" ? "Organization admin" : "Member"}
        </Badge>
      }
    >
      <p className="text-control text-muted-foreground">
        Your role and project access are managed by an administrator.
      </p>
      {memberships.length === 0 ? (
        <p className="mt-4 rounded-field bg-surface-sunken px-4 py-6 text-center text-control text-muted-foreground">
          You’re not a member of any projects yet.
        </p>
      ) : (
        <div className="mt-4 overflow-hidden rounded-field border border-border">
          <table className="w-full table-fixed text-left">
            <thead className="bg-surface-sunken text-micro font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              <tr>
                <th scope="col" className="h-col-head px-4 font-semibold">
                  Project
                </th>
                <th scope="col" className="h-col-head w-28 px-4 font-semibold sm:w-40">
                  Role
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((membership) => {
                const role = ROLES[membership.role];
                return (
                  <tr
                    key={membership.projectId}
                    className="border-t border-border-subtle transition-colors hover:bg-surface-sunken"
                  >
                    <td className="h-row-comfy px-4">
                      <Link
                        href={`/projects/${membership.projectId}/issues`}
                        className="flex w-fit max-w-full items-center gap-2.5 rounded-chip text-control font-medium text-foreground hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      >
                        <ProjectKeyChip projectKey={membership.projectKey} />
                        <span className="truncate" title={membership.projectName}>
                          {membership.projectName}
                        </span>
                      </Link>
                    </td>
                    <td className="h-row-comfy px-4">
                      <Badge variant={role.variant} shape="round" className="align-middle">
                        {role.label}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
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
