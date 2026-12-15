"use client";

import { useState } from "react";
import Link from "next/link";

/**
 * A link to a project that loads ahead on hover or focus.
 *
 * By default Next.js loads every link in view. Each project page reads the
 * database, so a list of 25 would cost 25 reads for one click.
 */
export function ProjectLink({
  projectId,
  className,
  children,
}: {
  projectId: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [intent, setIntent] = useState(false);
  return (
    <Link
      href={`/projects/${projectId}/issues`}
      // `null` is the default behaviour, `false` is never.
      prefetch={intent ? null : false}
      onMouseEnter={() => setIntent(true)}
      onFocus={() => setIntent(true)}
      className={className}
    >
      {children}
    </Link>
  );
}
