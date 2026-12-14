import { describe, expect, it } from "vitest";
import { signInErrorMessage, signInErrorPath } from "./sign-in-errors";

describe("signInErrorMessage", () => {
  it("says nothing when there was no error", () => {
    expect(signInErrorMessage(undefined)).toBeNull();
    expect(signInErrorMessage("")).toBeNull();
  });

  it("gives each refusal its own message", () => {
    const codes = [
      "CredentialsSignin",
      "AccountDeactivated",
      "DomainNotAllowed",
      "NoAccount",
      "AccessDenied",
      "Default",
    ];
    expect(new Set(codes.map(signInErrorMessage)).size).toBe(codes.length);
  });

  // It used to say nothing at all for a code it did not know, so a failed
  // Google sign-in came back to a page with no explanation.
  it("says that sign-in failed for a code it does not know", () => {
    expect(signInErrorMessage("OAuthCallbackError")).toBe(signInErrorMessage("Default"));
  });

  it("never shows text from the address bar", () => {
    for (const code of ["<b>Call 555-0100</b>", "constructor", "toString"]) {
      expect(signInErrorMessage(code)).toBe(signInErrorMessage("Default"));
    }
  });

  it("builds the address the person is sent to", () => {
    expect(signInErrorPath("NoAccount")).toBe("/sign-in?error=NoAccount");
  });
});
