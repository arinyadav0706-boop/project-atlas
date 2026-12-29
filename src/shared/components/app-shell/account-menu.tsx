"use client";

import Link from "next/link";
import { useCallback, useLayoutEffect, useRef } from "react";
import { signOut } from "next-auth/react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import type { OpenIntent } from "@/shared/hooks/use-deferred-trigger";
import { AccountButton } from "./account-button";

// The account menu with its Radix code, loaded apart from the page and
// swapped in for the plain button (`LazyAccountMenu`, PERF-19).
export function AccountMenu({
  name,
  image,
  focusTrigger,
  openOn,
}: {
  name: string;
  image?: string | null;
  focusTrigger: boolean;
  openOn: OpenIntent | null;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const focusedFirst = useRef(false);

  // Before the menu's own focus handling, so a replayed open still has the
  // trigger to hand focus back to when it closes.
  useLayoutEffect(() => {
    if (focusTrigger) triggerRef.current?.focus();
  }, [focusTrigger]);

  // Radix puts focus on the first item only when it saw the key itself; the
  // key that opened this one landed on the plain button.
  const contentRef = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el || openOn !== "keyboard" || focusedFirst.current) return;
      focusedFirst.current = true;
      el.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    },
    [openOn],
  );

  return (
    <DropdownMenu defaultOpen={openOn !== null}>
      <DropdownMenuTrigger ref={triggerRef} asChild>
        <AccountButton name={name} image={image} />
      </DropdownMenuTrigger>
      <DropdownMenuContent ref={contentRef} align="end">
        <div className="px-2.5 py-1.5 text-meta font-medium text-foreground">{name}</div>
        <DropdownMenuItem asChild>
          <Link href="/profile">Profile</Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => signOut({ redirectTo: "/sign-in" })}>Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
