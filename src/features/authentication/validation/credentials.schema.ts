// zod/mini, not the classic API: this is the only schema the Sign in page ships,
// and classic zod 4 alone would put the page over its First Load JS budget
// (05_Performance_and_Scalability §Performance budgets, SEC-6).
import * as z from "zod/mini";

// Shared between the credentials sign-in form and the Auth.js authorize()
// callback (Coding Standards §3 — one schema per shape).
export const credentialsSchema = z.object({
  email: z.string().check(z.trim(), z.email("Enter a valid work email, like name@company.com.")),
  password: z.string().check(z.minLength(8, "Passwords have at least 8 characters.")),
});

export type CredentialsInput = z.infer<typeof credentialsSchema>;
