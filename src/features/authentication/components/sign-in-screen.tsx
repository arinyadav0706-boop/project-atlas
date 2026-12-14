import { CircleAlert } from "lucide-react";
import { BrandPanel } from "@/features/authentication/components/brand-panel";
import { AskAdmin, SignInForm } from "@/features/authentication/components/sign-in-form";
import { LogoMark } from "@/shared/components/brand/logo";
import { ThemeToggle } from "@/shared/components/theme-toggle";

/** Screen 01 (docs/05_UI/stitch/01-sign-in). */
export function SignInScreen({ errorMessage }: { errorMessage: string | null }) {
  return (
    <div className="flex min-h-screen bg-background">
      <BrandPanel />
      <main className="relative flex min-h-screen min-w-0 flex-1 flex-col items-center justify-center px-5 py-20 sm:px-10 lg:py-12">
        <ThemeToggle className="absolute right-5 top-4" />
        <div className="w-full max-w-[440px] motion-safe:duration-300 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4">
          <div className="rounded-[28px] border border-border bg-surface p-6 shadow-card sm:p-8">
            <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-brand">
              <LogoMark className="w-[30px] text-white" />
            </span>
            <h1 className="text-[26px] font-semibold leading-8 tracking-tight text-foreground">
              Sign in to EAGLES
            </h1>
            <p className="mb-5 mt-1 text-body text-muted-foreground">Use your company account.</p>
            {errorMessage && (
              <p
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-card bg-danger-tint px-4 py-3 text-control text-danger-ink"
              >
                <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
                {errorMessage}
              </p>
            )}
            <SignInForm refused={errorMessage !== null} />
          </div>
          <AskAdmin />
        </div>
      </main>
    </div>
  );
}
