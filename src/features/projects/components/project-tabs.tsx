"use client";

import {
  CalendarDays,
  ChartGantt,
  ChartLine,
  CircleCheck,
  Columns3,
  Layers,
  Settings,
} from "lucide-react";
import { TabNav } from "@/shared/components/ui/tab-nav";

// Project-scoped sub-navigation, on the shared `TabNav` so it is the same
// control as the admin console's — same underline, weight and rhythm.
//
// Icons added to match: the admin tabs already had them, these did not, and two
// tab strips in the same screen position looking different is exactly the
// inconsistency this pass exists to remove.
//
// Client component for the same reason as AdminConsoleNav: the icons are
// component references, and the project layout that renders this is a server
// component. Passing them across that boundary throws.
export function ProjectTabs({
  projectId,
  className,
}: {
  projectId: string;
  className?: string;
}) {
  const base = `/projects/${projectId}`;
  return (
    <TabNav
      className={className}
      items={[
        { href: `${base}/issues`, label: "Issues", icon: CircleCheck },
        { href: `${base}/board`, label: "Board", icon: Columns3 },
        { href: `${base}/backlog`, label: "Backlog", icon: Layers },
        // Beside Backlog, not next to Reports: planning is what it is for
        // (ADR-0047), and it reads the same dates the backlog schedules.
        { href: `${base}/timeline`, label: "Timeline", icon: ChartGantt },
        // Next to Timeline: the same two dates, asked two different questions
        // (ADR-0048). Timeline is "how does the plan lay out"; Calendar is
        // "what lands this week", which is what most people open a tool for.
        { href: `${base}/calendar`, label: "Calendar", icon: CalendarDays },
        { href: `${base}/reports`, label: "Reports", icon: ChartLine },
        { href: `${base}/settings`, label: "Settings", icon: Settings },
      ]}
    />
  );
}
