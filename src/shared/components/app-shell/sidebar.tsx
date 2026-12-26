"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { cn } from "@/shared/lib/utils";
import { LogoMark } from "@/shared/components/brand/logo";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { useUnreadCount } from "@/features/notifications/hooks/use-unread-count";
import { ADMIN_ITEM, isActivePath, navItems, type NavItem } from "./nav-items";

// The sidebar: a 64px strip of icons that opens over the page to show the
// labels (DESIGN.md, Layout). It opens for a mouse and for the keyboard, and
// the page under it never moves.
//
// Opening is state rather than CSS `:focus-within`, because a mouse click also
// leaves focus on the link, and the strip would then stay open over the page
// that was just opened.
export function Sidebar({
  isOrgAdmin,
  managesTeam = false,
  hasWorkloadScope = false,
  user,
}: {
  isOrgAdmin: boolean;
  managesTeam?: boolean;
  hasWorkloadScope?: boolean;
  user: { name: string; email: string; image?: string | null };
}) {
  const pathname = usePathname();
  const unread = useUnreadCount();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const open = hovered || focused;

  // Same as the top bar: a name or photo just saved on Profile shows here too.
  const { data: session } = useSession();
  const name = session?.user?.name ?? user.name;
  const image = session?.user ? session.user.image : user.image;

  // Content that appears on hover must be dismissible without moving the mouse
  // (WCAG 1.4.13).
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setHovered(false);
      setFocused(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="relative z-40 w-rail shrink-0">
      <nav
        aria-label="Main"
        data-open={open}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={(event) => {
          if (event.target.matches(":focus-visible")) setFocused(true);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}
        className={cn(
          "absolute inset-y-0 left-0 flex flex-col overflow-hidden border-r border-border bg-surface py-4",
          "motion-safe:transition-[width,box-shadow] motion-safe:duration-200 motion-safe:ease-out",
          // A pointer crossing the strip on its way elsewhere shouldn't open it.
          open ? "w-rail-open shadow-pop delay-75" : "w-rail",
        )}
      >
        <Link
          href="/home"
          aria-label="EAGLES home"
          className="mx-[11.5px] flex h-10 shrink-0 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand shadow-sm">
            <LogoMark className="w-[21px] text-white" />
          </span>
          <Label
            open={open}
            className="text-[15px] font-bold tracking-[-0.02em] text-foreground"
          >
            EAGLES
          </Label>
        </Link>

        {/* 11.5px each side of the 63px strip leaves Stitch's 40px tiles. */}
        <ul className="mt-6 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overflow-x-hidden px-[11.5px]">
          {navItems({ isOrgAdmin, managesTeam, hasWorkloadScope }).map((item) => (
            <li key={item.href}>
              <RailLink
                item={item}
                open={open}
                active={isActivePath(pathname, item.href)}
                badge={item.href === "/notifications" ? unread : 0}
              />
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-3 border-t border-border px-[11.5px] pt-2">
          {isOrgAdmin && (
            <RailLink
              item={ADMIN_ITEM}
              open={open}
              active={isActivePath(pathname, ADMIN_ITEM.href)}
            />
          )}
          <Link
            href="/profile"
            aria-label={`Your profile, ${name}`}
            aria-current={isActivePath(pathname, "/profile") ? "page" : undefined}
            className="flex h-10 items-center gap-3 rounded-xl px-[3px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <UserAvatar
              name={name}
              src={image}
              own
              className="size-[34px] text-xs font-semibold shadow-sm [&>*]:tracking-normal"
            />
            <Label open={open} className="min-w-0 flex-1">
              <span className="block truncate text-control font-medium text-foreground">
                {name}
              </span>
              <span className="block truncate text-micro text-muted-foreground">
                {user.email}
              </span>
            </Label>
          </Link>
        </div>
      </nav>
    </div>
  );
}

function RailLink({
  item,
  open,
  active,
  badge = 0,
}: {
  item: NavItem;
  open: boolean;
  active: boolean;
  /** Stitch 04's count on the Inbox; hidden at 0. */
  badge?: number;
}) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-10 items-center gap-3 rounded-xl px-2.5 text-[13.5px] transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
        active
          ? "bg-accent-tint font-semibold text-accent"
          : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <MaterialSymbol name={active ? item.activeIcon : item.icon} size={20} />
      <Label open={open}>{item.label}</Label>
      {badge > 0 && (
        <span className="absolute left-[27px] top-[-3px] flex h-4 min-w-4 items-center justify-center rounded-full border-[1.5px] border-surface bg-solid-pink px-1 text-[10px] font-bold leading-none text-white">
          {badge > 99 ? "99+" : badge}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </Link>
  );
}

/** Always in the page, so every icon has a name for a screen reader. */
function Label({
  open,
  className,
  children,
}: {
  open: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "whitespace-nowrap motion-safe:transition-opacity motion-safe:duration-150",
        open ? "opacity-100 delay-75" : "opacity-0",
        className,
      )}
    >
      {children}
    </span>
  );
}
