import { UserAvatar } from "@/shared/components/ui/avatar";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type { KeyedGrouping } from "@/features/issues/lib/issue-grouping";
import { PriorityMark } from "./issue-list-parts";

// An assignee or priority group's header (04_issues BR-19), shared by the
// project Issues page and the cross-project workspace (ADR-0099).

export interface HeadingPerson {
  name: string;
  avatarUrl: string | null;
}

/**
 * The person's name comes from `people` (the project's members, or the people
 * the workspace offers), else from the group's own rows, for someone who has
 * since left.
 */
export function groupHeading(
  by: KeyedGrouping,
  group: { key?: string | null; items: readonly Pick<IssueListItemDto, "assignee">[] },
  people: ReadonlyMap<string, HeadingPerson>,
): { label: string; node: React.ReactNode } {
  if (by === "priority") {
    const priority = (group.key ?? "MEDIUM") as IssueListItemDto["priority"];
    return { label: `${priority.charAt(0)}${priority.slice(1).toLowerCase()} priority`, node: <PriorityMark priority={priority} /> };
  }
  if (!group.key) {
    return {
      label: "Unassigned",
      node: (
        <span className="flex items-center gap-2 text-xs font-medium text-foreground-soft">
          <span aria-hidden className="size-5 rounded-full border border-dashed border-control-off" />
          Unassigned
        </span>
      ),
    };
  }
  const known = people.get(group.key);
  const person = known
    ? { name: known.name, avatarUrl: known.avatarUrl }
    : (group.items.find((i) => i.assignee?.id === group.key)?.assignee ?? { name: "Former member", avatarUrl: null });
  return {
    label: person.name,
    node: (
      <span className="flex items-center gap-2 text-xs font-medium text-foreground">
        <UserAvatar name={person.name} src={person.avatarUrl} className="size-5 text-[9px]" />
        {person.name}
      </span>
    ),
  };
}
