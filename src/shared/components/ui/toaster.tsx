"use client";

import { Toaster as Sonner } from "sonner";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";

// Stitch 27d and 27e: a white card at the bottom right, a 3px coloured left
// edge, the bare icon, the words, and the close button after them. How long
// each stays is set in shared/lib/toast.ts.

export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      closeButton
      gap={10}
      icons={{
        success: (
          <MaterialSymbol
            name="check_circle:fill=1"
            size={18}
            className="text-toast-success"
          />
        ),
        warning: <MaterialSymbol name="warning" size={18} className="text-warning" />,
        error: <MaterialSymbol name="error" size={18} className="text-danger" />,
        info: <MaterialSymbol name="info" size={18} className="text-brand" />,
        close: <MaterialSymbol name="close" size={16} />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-full items-center gap-2.5 rounded-[14px] border border-l-[3px] border-border bg-popover px-4 py-3 font-sans text-[13px] text-foreground shadow-[0_4px_12px_rgba(16,24,40,0.08)]",
          // `!`: Sonner's own sheet sizes the icon box at 16px and floats the
          // close button over the corner.
          icon: "!m-0 flex !size-[18px] shrink-0 items-center",
          content: "min-w-0 flex-1",
          title: "break-words font-medium",
          description:
            "mt-0.5 whitespace-pre-line break-words font-normal text-muted-foreground",
          actionButton:
            "shrink-0 rounded px-1 font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          closeButton:
            "!static order-last !ml-2 flex !size-4 shrink-0 items-center justify-center !rounded !border-0 !bg-transparent !p-0 !text-muted-foreground !transform-none hover:!text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          success: "border-l-toast-success",
          warning: "border-l-warning",
          error: "border-l-danger",
          info: "border-l-brand",
        },
      }}
    />
  );
}
