"use client";

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { StatePage } from "@/shared/components/ui/state-page";

/**
 * What an error boundary shows. No technical detail and no request id: we don't
 * record one, so there would be nothing to look it up with.
 */
export function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatePage
      art={
        <span className="flex size-14 items-center justify-center rounded-card bg-danger-tint text-danger">
          <TriangleAlert className="size-7" />
        </span>
      }
      title="Something went wrong"
      description="An unexpected error occurred. Your data is safe — try again, and if this keeps happening, tell an admin."
      action={
        <Button size="lg" onClick={retry}>
          Try again
        </Button>
      }
    />
  );
}
