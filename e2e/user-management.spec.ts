import { test, expect, type Page } from "@playwright/test";
import { signInAs } from "./support/session";

// User Management (14_user_management.md). Aditi is org ADMIN, Kavya is MEMBER.
// Password: Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

test("an ADMIN can invite a user and deactivate them", async ({ page }) => {
  await signIn(page, "aditi.sharma@consint.ai");

  await page.goto("/admin/users");
  await expect(page.getByRole("link", { name: "Users" })).toBeVisible({ timeout: 15000 });

  // Invite a uniquely-named user.
  const stamp = Date.now().toString(36);
  const email = `invitee.${stamp}@consint.ai`;
  await page.locator("#main").getByRole("button", { name: /invite user/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(`Invitee ${stamp}`);
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("button", { name: /send invite/i }).click();

  // The new user appears with an "Invited" badge.
  const row = page.locator("#main").getByRole("row", { name: new RegExp(email, "i") });
  await expect(row).toBeVisible({ timeout: 15000 });
  await expect(row.getByText("Invited")).toBeVisible();

  // Audit S-15: the Status filter has the rows the Invited pill marks. (The
  // search keeps the list to this run's invitee, whatever earlier runs left.)
  await page.goto(`/admin/users?${new URLSearchParams({ q: email }).toString()}`);
  await page.locator("#main").getByRole("combobox", { name: "Status" }).selectOption("invited");
  await page.waitForURL(/status=invited/);
  await expect(row).toBeVisible({ timeout: 15000 });

  // Deactivate them from the row's ⋯ (Stitch 24b), confirming first (S-14);
  // they leave the Invited list, which holds active people only.
  await row.getByRole("button", { name: /^Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Deactivate" }).click();
  const confirm = page.getByRole("dialog", { name: /^Deactivate / });
  await confirm.getByRole("button", { name: "Deactivate" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(row).toHaveCount(0, { timeout: 15000 });
  await page.locator("#main").getByRole("combobox", { name: "Status" }).selectOption("inactive");
  await expect(row.getByText("Deactivated")).toBeVisible({ timeout: 15000 });
});

test("a non-admin cannot reach the Users tab", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await page.goto("/admin/users");
  await expect(page.getByRole("button", { name: /invite user/i })).toHaveCount(0);
});
