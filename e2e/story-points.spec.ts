import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";
import { openIssuePage } from "./support/issue";

// Story points are set on the issue page, not in Create (founder decision
// 2026-12-14, 04_issues BR-12), and shown on the issue detail (unblocks
// Velocity). Kavya is LEAD of any project she creates. Password: Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

test("story points are set on the issue page and appear on it", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");

  const key = ("P" + Date.now().toString(36).toUpperCase()).slice(0, 10);
  await createProject(page, `Points ${Date.now()}`, key);

  const title = `Estimate me ${Date.now()}`;
  await page.getByRole("button", { name: "Create issue" }).first().click();
  await page.getByLabel("Title").fill(title);
  // Create has no story points field any more.
  await expect(page.getByRole("dialog").getByLabel(/story points/i)).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();
  await expect(page.getByText(/-\d+ created/i)).toBeVisible({ timeout: 15000 });

  await openIssuePage(page, title);

  // Edit issue still sets them, and the dialog reads them back.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Edit issue" }).click();
  await page.getByRole("dialog").getByLabel(/story points/i).fill("5");
  await page.getByRole("dialog").getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Issue updated")).toBeVisible({ timeout: 15000 });

  await page.reload();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Edit issue" }).click();
  await expect(page.getByRole("dialog").getByLabel(/story points/i)).toHaveValue("5", {
    timeout: 15000,
  });
  await page.keyboard.press("Escape");

  // The Details card shows them and sets them in place (audit I-6).
  const row = page.getByRole("button", { name: "Change story points" });
  await expect(row).toContainText("5 points");
  await row.click();
  await page.getByRole("menuitem", { name: "8 points" }).click();
  await expect(row).toContainText("8 points", { timeout: 15000 });
  await page.reload();
  await expect(page.getByRole("button", { name: "Change story points" })).toContainText("8 points", {
    timeout: 15000,
  });
});
