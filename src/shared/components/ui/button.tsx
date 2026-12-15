import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";

const PRIMARY =
  "bg-action text-white shadow-card hover:brightness-95 active:brightness-90";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-control font-medium transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: `${PRIMARY} font-semibold`,
        primary: `${PRIMARY} font-semibold`,
        accent: `${PRIMARY} font-semibold`,
        // The pill of the Stitch screens: lighter blue, no bold.
        gradient:
          "bg-action-stitch font-medium text-white shadow-[0_1px_2px_rgba(37,105,201,0.2)] hover:bg-action-stitch-hover",
        outline:
          "border border-border bg-surface text-foreground hover:border-border-strong hover:bg-surface-sunken",
        ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
        destructive:
          "bg-destructive font-semibold text-destructive-foreground shadow-card hover:bg-destructive/90",
        "destructive-outline":
          "border border-destructive/30 bg-surface text-destructive hover:bg-danger-tint",
        // Chosen below, never asked for: a primary button that can't be used yet.
        unavailable:
          "bg-surface-sunken font-semibold text-muted-foreground ring-1 ring-inset ring-border disabled:opacity-100",
      },
      size: {
        default: "h-9 px-4",
        sm: "h-8 px-3.5",
        xs: "h-7 px-3 text-meta",
        lg: "h-10 px-6 text-body",
        icon: "h-9 w-9 p-0",
        "icon-sm": "h-8 w-8 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

const PRIMARY_VARIANTS: unknown[] = [undefined, null, "default", "primary", "accent", "gradient"];

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading, children, ...props }, ref) => {
    if (asChild) {
      return (
        <Slot
          className={cn(buttonVariants({ variant, size, className }))}
          ref={ref}
          {...props}
        >
          {children}
        </Slot>
      );
    }
    // While loading it keeps its blue, so the button doesn't flash grey on click.
    const unavailable = props.disabled && !loading && PRIMARY_VARIANTS.includes(variant);
    return (
      <button
        className={cn(
          buttonVariants({ variant: unavailable ? "unavailable" : variant, size, className }),
        )}
        ref={ref}
        {...props}
        // After the spread: an explicit `disabled={false}` used to override
        // this, so a loading button could be clicked twice.
        disabled={loading || props.disabled}
        aria-busy={loading || undefined}
      >
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden />}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
