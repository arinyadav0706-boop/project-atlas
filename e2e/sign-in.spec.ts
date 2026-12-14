import { test, expect, type Page } from "@playwright/test";
import { DEMO_PASSWORD, DEMO_USERS, sessionFile, signInAs } from "./support/session";

// Sign in (01_authentication.md). The happy path runs before every other spec,
// in auth.setup.ts; these are the ways in which it is refused.
//
// Sign-in allows 8 tries per email in 15 minutes, so each test uses at most one.

const submit = (page: Page) => page.getByRole("button", { name: "Sign in", exact: true }).click();
// Next.js has an alert region of its own on every page.
const reason = (page: Page) => page.getByRole("main").getByRole("alert");

test("a mistake in the form is explained there, and nothing is sent", async ({ page }) => {
  await page.goto("/sign-in");
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") posts.push(r.url());
  });

  const email = page.getByLabel("Work email");
  const password = page.getByLabel("Password", { exact: true });
  await email.fill("kavya");
  await password.fill("short");
  await submit(page);
  await expect(page.getByText("Enter a valid work email")).toBeVisible();
  await expect(page.getByText("Passwords have at least 8 characters.")).toBeVisible();
  await expect(email).toBeFocused();

  // Each message goes as soon as its own field is being corrected.
  await email.fill(DEMO_USERS.lead);
  await expect(page.getByText("Enter a valid work email")).toHaveCount(0);
  await submit(page);
  await expect(password).toBeFocused();
  expect(posts).toEqual([]);
});

test("a wrong password says so and keeps the email", async ({ page }) => {
  await page.goto("/sign-in");
  // Nobody's address: the message must not tell the two apart.
  const email = `nobody.${Date.now().toString(36)}@consint.ai`;
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await submit(page);
  await expect(reason(page)).toContainText("Invalid email or password.", { timeout: 15000 });
  await expect(page.getByLabel("Work email")).toHaveValue(email);
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");

  // A second try with another address: the page is already showing this error.
  const second = `x.${email}`;
  await page.getByLabel("Work email").fill(second);
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await submit(page);
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("", { timeout: 15000 });
  await expect(reason(page)).toContainText("Invalid email or password.");
  await expect(page.getByLabel("Work email")).toHaveValue(second);
});

test("a refusal from Auth.js comes back to this page, in our own words", async ({ page }) => {
  await page.goto("/api/auth/error?error=AccessDenied");
  await expect(page).toHaveURL(/\/sign-in\?error=AccessDenied/);
  await expect(reason(page)).toContainText("Sign-in was refused.");

  // Text from the address bar never reaches the page.
  await page.goto("/sign-in?error=Call%20555-0100");
  await expect(reason(page)).toHaveText("Sign-in failed. Please try again.");
});

test("a deactivated person is told why, mid-session and when signing in", async ({ browser }) => {
  const adminContext = await browser.newContext({ storageState: sessionFile(DEMO_USERS.admin) });
  const personContext = await browser.newContext({
    storageState: sessionFile(DEMO_USERS.outsider),
  });
  const admin = adminContext.request;
  const person = await personContext.newPage();
  const me = (await (await personContext.request.get("/api/users/me")).json()) as { id: string };
  const setActive = async (isActive: boolean) => {
    const res = await admin.patch(`/api/admin/users/${me.id}`, { data: { isActive } });
    expect(res.ok()).toBe(true);
  };

  await setActive(false);
  try {
    // Their session still looks fine to the browser, but the server refuses it.
    await person.goto("/home");
    await expect(person).toHaveURL(/\/sign-in/);
    await expect(reason(person)).toContainText("This account has been deactivated.");

    await personContext.clearCookies();
    await person.goto("/sign-in");
    await expect(reason(person)).toHaveCount(0);
    await person.getByLabel("Work email").fill(DEMO_USERS.outsider);
    await person.getByLabel("Password", { exact: true }).fill(DEMO_PASSWORD);
    await submit(person);
    await expect(person).toHaveURL(/error=AccountDeactivated/, { timeout: 15000 });
    await expect(reason(person)).toContainText("This account has been deactivated.");
  } finally {
    await setActive(true);
    await adminContext.close();
    await personContext.close();
  }
});

test("signing out comes back here without an error", async ({ page }) => {
  await signInAs(page, DEMO_USERS.member);
  await page.getByRole("button", { name: /^Account, / }).click();
  await page.getByRole("menuitem", { name: /sign out/i }).click();
  await expect(page).toHaveURL(/\/sign-in$/, { timeout: 15000 });
  await expect(reason(page)).toHaveCount(0);
});
