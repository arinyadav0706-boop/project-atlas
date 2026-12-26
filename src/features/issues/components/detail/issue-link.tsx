"use client";

import Link from "next/link";
import { useIssueDrawerLink } from "@/features/issues/components/drawer/use-issue-drawer-link";
import { useDrawerProject, useIssueSurface } from "./issue-surface";

type Props = {
  projectId: string;
  issueId: string;
  issueKey: string;
  className?: string;
  title?: string;
  children: React.ReactNode;
};

/**
 * A link to another issue from inside an issue's sections. In the drawer, an
 * issue of the same project opens in the drawer, so Back returns to the one
 * you came from (audit I-15); anywhere else, and for another project's issue,
 * it is the issue's page.
 */
export function IssueLink(props: Props) {
  const surface = useIssueSurface();
  const drawerProject = useDrawerProject();
  if (surface === "drawer" && drawerProject === props.projectId) {
    return <DrawerIssueLink {...props} />;
  }
  return (
    <Link
      href={`/projects/${props.projectId}/issues/${props.issueId}`}
      className={props.className}
      title={props.title}
    >
      {props.children}
    </Link>
  );
}

function DrawerIssueLink({ issueKey, className, title, children }: Props) {
  const link = useIssueDrawerLink()(issueKey);
  return (
    <a href={link.href} onClick={link.onClick} className={className} title={title}>
      {children}
    </a>
  );
}
