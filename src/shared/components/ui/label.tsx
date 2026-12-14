import * as React from "react";
import { cn } from "@/shared/lib/utils";

const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn(
      "mb-1.5 block text-control font-medium text-foreground",
      className,
    )}
    {...props}
  />
));
Label.displayName = "Label";

export { Label };
