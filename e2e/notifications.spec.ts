import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";

// Notifications end-to-end (10_notifications.md, ADR-0019). Two browser
// contexts: Kavya (LEAD) assigns an issue to Aditi; Aditi sees the bell light
// up, opens it, and clicking the notification navigates to the issue.
// Seeded users share the password Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

test("assigning an issue notifies the assignee via the bell", async ({ browser }) => {
  const stamp = Date.now();
  // --- Kavya sets everything up. ---
  const kavyaCtx = await browser.newContext();
  const kavya = await kavyaCtx.newPage();
  await signIn(kavya, "kavya.iyer@consint.ai");

  const key = ("N" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(kavya, `Notify ${stamp}`, key);

  // Add Aditi as a project member (she's a seeded user).
  await kavya.goto(`/projects/${projectId}/settings`);
  await kavya.getByRole("button", { name: /add member/i }).click();
  await kavya.locator("#member-email").fill("aditi.sharma@consint.ai");
  await kavya.getByRole("dialog").getByRole("button", { name: /add member/i }).click();
  await expect(kavya.getByText(/member added/i)).toBeVisible({ timeout: 15000 });

  // Create an issue and assign it to Aditi via Edit.
  await kavya.goto(`/projects/${projectId}/issues`);
  const title = `Assign to Aditi ${stamp}`;
  await kavya.getByRole("button", { name: "Create issue" }).first().click();
  await kavya.getByLabel("Title").fill(title);
  await kavya.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();
  await expect(kavya.getByText(/-\d+ created/i)).toBeVisible({ timeout: 15000 });
  await kavya.getByRole("link", { name: title }).click();
  await kavya.waitForURL(/\/issues\/.+/);

  await kavya.getByRole("button", { name: /edit issue/i }).click();
  await kavya.locator("#edit-assignee").click();
  await kavya.getByRole("option", { name: /Aditi Sharma/i }).click();
  await kavya.getByRole("dialog").getByRole("button", { name: /save changes/i }).click();
  await expect(kavya.getByRole("dialog")).toHaveCount(0, { timeout: 15000 });

  // --- Aditi sees the notification. ---
  const aditiCtx = await browser.newContext();
  const aditi = await aditiCtx.newPage();
  await signIn(aditi, "aditi.sharma@consint.ai");
  await aditi.goto("/home");

  // Bell shows an unread badge.
  const bell = aditi.getByRole("button", { name: /notifications \(\d+ unread\)/i });
  await expect(bell).toBeVisible({ timeout: 15000 });

  // Open it and click the assignment notification → navigates to the issue.
  await bell.click();
  // Matched on the full title: Aditi may still have notifications from earlier runs.
  const notification = aditi.getByText(new RegExp(`You were assigned .*${title}`, "i"));
  await expect(notification).toBeVisible({ timeout: 15000 });
  await notification.click();
  await aditi.waitForURL(/\/issues\/.+/, { timeout: 15000 });

  await kavyaCtx.close();
  await aditiCtx.close();
});
