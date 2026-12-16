import type { ProjectRoleDto } from "@/features/projects/types/project.types";
import { cn } from "@/shared/lib/utils";

const LABELS: Record<ProjectRoleDto, string> = {
  LEAD: "Lead",
  MEMBER: "Member",
  VIEWER: "Viewer",
};

// Stitch 05's pills. A lead is blue; a member and a viewer are grey. Only the
// card's pill is inline-block, as in Stitch: a row's stays inline, 18px tall.
const PILL = "rounded-full px-2 py-0.5 font-medium";
const PILL_SIZE = { card: "inline-block text-[10px]", row: "text-[11px]" } as const;
const PILL_TONE: Record<ProjectRoleDto, string> = {
  LEAD: "bg-accent-tint text-accent",
  MEMBER: "bg-muted text-foreground-soft",
  VIEWER: "bg-muted text-foreground-soft",
};

/**
 * The reader's own role. An organization admin can manage projects without being
 * in them, so that is said instead of calling them a lead (03_projects.md, UI).
 */
export function MyRoleBadge({
  memberRole,
  canManage,
  size,
  className,
}: {
  memberRole: ProjectRoleDto | null;
  canManage: boolean;
  size: keyof typeof PILL_SIZE;
  className?: string;
}) {
  if (memberRole) {
    return (
      <span className={cn(PILL, PILL_SIZE[size], PILL_TONE[memberRole], className)}>
        {LABELS[memberRole]}
      </span>
    );
  }
  if (canManage) {
    return (
      <span
        title="You can manage this project as an organization admin"
        className={cn(
          PILL,
          PILL_SIZE[size],
          "bg-cat-violet-tint text-cat-violet-ink",
          className,
        )}
      >
        Admin
      </span>
    );
  }
  return (
    <span className={cn(PILL_SIZE[size], "text-muted-foreground", className)}>
      Not a member
    </span>
  );
}
