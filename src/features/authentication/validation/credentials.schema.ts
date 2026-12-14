import { z } from "zod";

// Shared between the credentials sign-in form and the Auth.js authorize()
// callback (Coding Standards §3 — one schema per shape).
export const credentialsSchema = z.object({
  email: z.string().email("Enter a valid work email, like name@company.com."),
  password: z.string().min(8, "Passwords have at least 8 characters."),
});

export type CredentialsInput = z.infer<typeof credentialsSchema>;
