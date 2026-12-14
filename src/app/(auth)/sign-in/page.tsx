import type { Metadata } from "next";
import { SignInScreen } from "@/features/authentication/components/sign-in-screen";
import { isSessionDeactivated } from "@/features/authentication/services/actor.service";
import { signInErrorMessage } from "@/features/authentication/types/sign-in-errors";

export const metadata: Metadata = { title: "Sign in · EAGLES" };

export default async function SignInPage(props: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await props.searchParams;
  const code = Array.isArray(error) ? error[0] : error;
  // Somebody deactivated mid-session is sent here without a code.
  const reason = code ?? ((await isSessionDeactivated()) ? "AccountDeactivated" : undefined);
  return <SignInScreen errorMessage={signInErrorMessage(reason)} />;
}
