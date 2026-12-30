"use client";

import * as React from "react";
import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { initialsOf, stableColour } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";

const Avatar = React.forwardRef<
  React.ComponentRef<typeof AvatarPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Root>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Root
    ref={ref}
    className={cn("relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full", className)}
    {...props}
  />
));
Avatar.displayName = AvatarPrimitive.Root.displayName;

const AvatarImage = React.forwardRef<
  React.ComponentRef<typeof AvatarPrimitive.Image>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Image>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Image ref={ref} className={cn("aspect-square h-full w-full", className)} {...props} />
));
AvatarImage.displayName = AvatarPrimitive.Image.displayName;

const AvatarFallback = React.forwardRef<
  React.ComponentRef<typeof AvatarPrimitive.Fallback>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Fallback>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Fallback
    ref={ref}
    className={cn("flex h-full w-full items-center justify-center rounded-full text-control font-semibold", className)}
    {...props}
  />
));
AvatarFallback.displayName = AvatarPrimitive.Fallback.displayName;

/**
 * A person: their photo, or their initials on a colour that is always theirs.
 *
 * `alt` is for an avatar that stands alone. Beside the person's name, leave it
 * out: a screen reader would otherwise say the name twice.
 */
function UserAvatar({
  name,
  src,
  alt,
  className,
  title,
  icon,
  own = false,
}: {
  name: string;
  src?: string | null;
  alt?: string;
  /** Size and text size; 24px by default. */
  className?: string;
  title?: string;
  /** Instead of initials, for an author that isn't a person (an automation). */
  icon?: React.ReactNode;
  /** The signed-in person in the shell: always the same blue (Stitch 05, 06, 08). */
  own?: boolean;
}) {
  return (
    <Avatar
      className={cn("size-6 text-micro", className)}
      title={title}
      {...(alt ? { role: "img", "aria-label": alt } : { "aria-hidden": true })}
    >
      {src && <AvatarImage src={src} alt="" className="object-cover" />}
      <AvatarFallback
        className={cn(
          "text-[length:inherit] leading-none tracking-tight",
          icon
            ? "bg-muted text-muted-foreground"
            : cn(own ? "bg-solid-blue" : stableColour(name), "text-white"),
        )}
      >
        {icon ?? initialsOf(name)}
      </AvatarFallback>
    </Avatar>
  );
}

export { UserAvatar };
