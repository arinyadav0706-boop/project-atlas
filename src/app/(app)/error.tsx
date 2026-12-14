"use client";

import { ErrorPage } from "@/shared/components/ui/error-page";

// `retry`, not `reset`: reset only re-renders what is already in the browser, so
// a page that failed on the server failed again without being asked.
export default function AppError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <ErrorPage error={error} retry={retry} />;
}
