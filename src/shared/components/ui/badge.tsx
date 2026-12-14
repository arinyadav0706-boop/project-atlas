import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/shared/lib/utils";

// Words on a tint. Every pair is checked for contrast in design-tokens.test.ts.
const badgeVariants = cva(
  "inline-flex h-[22px] items-center gap-1 whitespace-nowrap px-2 text-micro font-semibold",
  {
    variants: {
      variant: {
        default: "bg-muted text-foreground-soft",
        accent: "bg-accent-tint text-accent",
        primary: "bg-accent-tint text-accent",
        outline: "border border-border text-muted-foreground",
        success: "bg-success-tint text-success-ink",
        warning: "bg-warning-tint text-warning-ink",
        destructive: "bg-danger-tint text-danger-ink",
        info: "bg-accent-tint text-accent",
        purple: "bg-cat-violet-tint text-cat-violet-ink",
        orange: "bg-cat-orange-tint text-cat-orange-ink",
        pink: "bg-cat-pink-tint text-cat-pink-ink",
        cyan: "bg-cat-cyan-tint text-cat-cyan-ink",
      },
      /** Square for a state of the work, round for a role or a count. */
      shape: { square: "rounded-badge", round: "rounded-full" },
    },
    defaultVariants: { variant: "default", shape: "square" },
  }
);

const DOT = {
  default: "bg-neutral",
  accent: "bg-brand",
  primary: "bg-brand",
  outline: "bg-neutral",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-danger",
  info: "bg-brand",
  purple: "bg-cat-violet",
  orange: "bg-cat-orange",
  pink: "bg-cat-pink",
  cyan: "bg-cat-cyan",
} as const;

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
}

function Badge({ className, variant, shape, dot = false, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant, shape }), className)} {...props}>
      {dot && <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT[variant ?? "default"])} />}
      {children}
    </span>
  );
}

export { Badge, badgeVariants };
