"use client";

import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { UserAvatar } from "@/shared/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { SearchPalette } from "@/features/search/components/search-palette";
import { TopBarCreate } from "@/features/issues/components/top-bar-create";
import { TopBarBreadcrumb } from "./breadcrumb";
import { TopBarSlotTarget } from "./top-bar-slot";

// On every page, as Stitch draws it (05, 06, 08, 12): where you are on the
// left; search, Create, notifications and the account on the right.

export function TopBar({
  userName,
  userImage,
  searchEnabled = true,
}: {
  userName: string;
  userImage?: string | null;
  // Gated by the platform.commandPalette feature flag (ADR-0023), decided
  // server-side in the app layout.
  searchEnabled?: boolean;
}) {
  // Prefer the live client session over the server-rendered props so a profile
  // edit (name/avatar) reflects here immediately after the page calls
  // useSession().update({}) — no re-login, no full navigation (ADR-0027). The
  // props are the SSR fallback for the first paint before the session loads.
  const { data: session } = useSession();
  const name = session?.user?.name ?? userName;
  const image = session?.user ? session.user.image : userImage;

  return (
    <header className="flex h-16 min-h-16 shrink-0 items-center justify-between gap-6 border-b border-border bg-surface px-6">
      <TopBarBreadcrumb />
      {/* The search box gives way first, so a page's breadcrumb stays legible. */}
      <div className="flex min-w-0 items-center gap-3">
        <TopBarSlotTarget />
        {searchEnabled && (
          // Off-screen on a phone anyway; hidden there so the page's own
          // controls and Create stay reachable (backlog UI-55).
          <div className="hidden w-[260px] min-w-[180px] shrink md:block">
            <SearchPalette />
          </div>
        )}
        <TopBarCreate />
        <NotificationBell />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              aria-label={`Account, ${name}`}
              className="rounded-full transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <UserAvatar
                name={name}
                src={image}
                own
                // Stitch 05 sets no tracking on the initials.
                className="size-8 text-xs font-semibold [&>*]:tracking-normal"
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <div className="px-2.5 py-1.5 text-meta font-medium text-foreground">
              {name}
            </div>
            <DropdownMenuItem asChild>
              <Link href="/profile">Profile</Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => signOut({ redirectTo: "/sign-in" })}>
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
