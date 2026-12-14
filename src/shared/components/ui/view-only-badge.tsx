"use client";

import { Eye } from "lucide-react";
import { badgeVariants } from "@/shared/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { cn } from "@/shared/lib/utils";

/**
 * Tells a project Viewer why there is nothing to click, and who can change it.
 * A button, so the explanation is reachable by keyboard and touch.
 */
export function ViewOnlyBadge({ className }: { className?: string }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className={cn(
              badgeVariants({ shape: "round" }),
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              className,
            )}
          >
            <Eye className="size-3" aria-hidden />
            View only
          </button>
        </TooltipTrigger>
        <TooltipContent>
          View only. Ask a project lead for Member access to make changes.
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
