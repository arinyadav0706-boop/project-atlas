import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";
import { openIssuePage } from "./support/issue";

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
  await kavya.goto(`/projects/${projectId}/settings/members`);
  await kavya.locator("#main").getByRole("button", { name: /add member/i }).click();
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
  await openIssuePage(kavya, title);

  // Assigned from the Details card's picker (Stitch 11).
  await kavya.getByRole("button", { name: "Change assignee" }).click();
  await kavya.getByRole("menuitem", { name: /Aditi Sharma/i }).click();
  await expect(
    kavya.getByRole("region", { name: "Details" }).getByText("Aditi Sharma"),
  ).toBeVisible({ timeout: 15000 });

  // --- Aditi sees the notification. ---
  const aditiCtx = await browser.newContext();
  const aditi = await aditiCtx.newPage();
  await signIn(aditi, "aditi.sharma@consint.ai");
  await aditi.goto("/home");

  // Bell shows an unread badge.
  const bell = aditi.getByRole("button", { name: /notifications \(\d+ unread\)/i });
  await expect(bell).toBeVisible({ timeout: 15000 });

  // Open it: Stitch 04b's popover names who and which issue. Matched on the
  // key, which is new each run; Aditi may still have notifications from earlier runs.
  await bell.click();
  const popover = aditi.getByRole("dialog", { name: "Notifications" });
  const row = popover.getByRole("button", { name: new RegExp(`Kavya Iyer assigned ${key}-1 to you`, "i") });
  await expect(row).toBeVisible({ timeout: 15000 });

  // The Inbox (Stitch 04) shows the same row with the issue's title, and the
  // project filter keeps only this project's notifications.
  await popover.getByRole("link", { name: /View all in Inbox/ }).click();
  await aditi.waitForURL(/\/notifications$/);
  const main = aditi.locator("#main");
  await expect(main.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  await main.getByRole("checkbox", { name: new RegExp(`Notify ${stamp}`) }).check();
  const rows = main.getByRole("region", { name: "Notifications" }).getByRole("listitem");
  await expect(rows).toHaveCount(1, { timeout: 15000 });
  const inboxRow = rows.filter({ hasText: title });
  await expect(inboxRow).toHaveCount(1);

  // Mark read takes the dot away and the unread pill down by one.
  const pill = main.getByText(/^\d+ unread$/);
  const before = Number((await pill.textContent())!.split(" ")[0]);
  await inboxRow.hover();
  await inboxRow.getByRole("button", { name: "Mark read" }).click();
  await expect(pill).toHaveText(`${before - 1} unread`);
  await expect(inboxRow.getByText("Unread:")).toHaveCount(0);

  // Opening it goes to the issue.
  await inboxRow.getByRole("button", { name: new RegExp(`${key}-1`) }).first().click();
  await aditi.waitForURL(/\/issues\/.+/, { timeout: 15000 });

  await kavyaCtx.close();
  await aditiCtx.close();
});
