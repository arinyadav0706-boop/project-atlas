// Why a sign-in was refused, and what the person reads about it
// (01_authentication.md, UI). The code travels in `/sign-in?error=`.

const MESSAGES = {
  CredentialsSignin:
    "Invalid email or password. After too many tries, sign-in pauses for 15 minutes.",
  AccountDeactivated: "This account has been deactivated. Contact your EAGLES admin.",
  DomainNotAllowed: "This email can’t be used here. Sign in with your company account.",
  NoAccount:
    "There is no EAGLES account for this email. Ask your EAGLES admin to invite you.",
  AccessDenied:
    "Sign-in was refused. Contact your EAGLES admin if you think this is a mistake.",
  Default: "Sign-in failed. Please try again.",
} as const;

export type SignInError = keyof typeof MESSAGES;

/**
 * The text comes from the list above and never from the address bar, so a link
 * can't put words on the sign-in page. Auth.js has codes of its own: anything
 * not listed still says that sign-in failed.
 */
export function signInErrorMessage(code: string | undefined): string | null {
  if (!code) return null;
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code as SignInError] : MESSAGES.Default;
}

export function signInErrorPath(code: SignInError): string {
  return `/sign-in?error=${code}`;
}
