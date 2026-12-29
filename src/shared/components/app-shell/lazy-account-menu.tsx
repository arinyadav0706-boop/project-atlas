"use client";

import { useDeferredTrigger } from "@/shared/hooks/use-deferred-trigger";
import { AccountButton } from "./account-button";

// Radix Menu, Popper and FocusScope load apart from every page (PERF-19):
// a plain avatar button first, the real menu once its code is here.
const loadAccountMenu = () => import("./account-menu");

export function LazyAccountMenu({ name, image }: { name: string; image?: string | null }) {
  const { swapped, plainProps } = useDeferredTrigger(loadAccountMenu, "menu");
  if (swapped) {
    return (
      <swapped.module.AccountMenu name={name} image={image} focusTrigger={swapped.focus} openOn={swapped.open} />
    );
  }
  return <AccountButton {...plainProps} aria-haspopup="menu" name={name} image={image} />;
}
