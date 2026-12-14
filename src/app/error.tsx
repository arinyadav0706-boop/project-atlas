"use client";

import { ErrorPage } from "@/shared/components/ui/error-page";

// Catches what (app)/error.tsx can't: a failure in the signed-in layout itself,
// where there is no sidebar to stay on screen.
export default function RootError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main className="px-6">
      <ErrorPage error={error} retry={retry} />
    </main>
  );
}
