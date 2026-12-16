import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Admin control plane (13_admin.md, ADR-0022/0023). Seeded: Aditi is org ADMIN,
// Kavya is org MEMBER. Password: Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

test("an ADMIN sees the console, all tabs, and can toggle a feature flag", async ({ page }) => {
  await signIn(page, "aditi.sharma@consint.ai");

  await page.goto("/admin");
  // Lands on a section and shows the registry-driven tabs (first dynamic render
  // can cold-compile, so allow headroom).
  await expect(page.getByRole("link", { name: "Organization" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("link", { name: "Feature Flags" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Audit Log" })).toBeVisible();

  // Feature Flags: toggle a UI-neutral flag (search.fuzzyMatching, default off,
  // not consumed by any screen) so this test can't affect other suites via the
  // shared seed DB. Then confirm the change persists and audits.
  await page.getByRole("link", { name: "Feature Flags" }).click();
  await page.waitForURL(/\/admin\/feature-flags/);
  const toggle = page.getByRole("switch", { name: /search\.fuzzyMatching/ });
  await expect(toggle).toBeVisible({ timeout: 15000 });
  // Assert the flip relative to the current state so the test is idempotent on
  // the shared seed DB (the override is cleaned up on the same page below).
  const before = await toggle.getAttribute("aria-checked");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");

  // Reset on the same page (local state already shows the override) so the seed
  // DB returns to a clean default (search.fuzzyMatching defaults off).
  const resetBtn = page.getByRole("button", { name: /reset to default/i }).first();
  await expect(resetBtn).toBeVisible();
  await resetBtn.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  // Both changes are recorded in the audit log.
  await page.getByRole("link", { name: "Audit Log" }).click();
  await page.waitForURL(/\/admin\/audit-log/);
  await expect(page.getByText("FEATURE_FLAG_CHANGED").first()).toBeVisible({ timeout: 15000 });
});

test("a non-admin cannot reach the admin console", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await page.goto("/admin");
  // notFound() → 404; the console header must not render.
  await expect(page.getByRole("link", { name: "Feature Flags" })).toHaveCount(0);
});

// Stitch 24 (ADR-0080): the section nav, the Users tiles and own-row lock,
// the invite dialog, and the Teams panel.
test("the section nav gives every admin area its own URL, and /admin lands on the first", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await page.goto("/admin");
  await page.waitForURL(/\/admin\/organization$/, { timeout: 15000 });
  const nav = page.locator("#main").getByRole("navigation", { name: "Admin sections" });
  await expect(nav.getByRole("link", { name: "Organization" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link")).toHaveText([
    "Organization",
    "Users",
    "Teams",
    "Custom fields",
    "Code",
    "Feature flags",
    "Audit log",
  ]);
  await expect(page.locator("#main").getByText(/^\d+(\.\d+)?h week$/)).toBeVisible();

  await nav.getByRole("link", { name: "Teams" }).click();
  await page.waitForURL(/\/admin\/teams$/);
  await expect(nav.getByRole("link", { name: "Teams" })).toHaveAttribute("aria-current", "page");
});

test("Users: a tile filters, search narrows, invite opens, and your own row is locked", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await page.goto("/admin/users");
  const main = page.locator("#main");

  // The Admins tile sets role=ADMIN and nothing else.
  const admins = main.getByRole("button", { name: /^Admins/ });
  await expect(admins).toBeVisible({ timeout: 15000 });
  await admins.click();
  await page.waitForURL(/role=ADMIN/);
  await expect(admins).toHaveAttribute("aria-pressed", "true");
  await expect(main.getByRole("combobox", { name: "Role" })).toHaveValue("ADMIN");

  // Your own row: a locked pill, no ⋯.
  const me = main.getByRole("row", { name: new RegExp(DEMO_USERS.admin) });
  await expect(me.getByText("You", { exact: true })).toBeVisible();
  await expect(me.getByLabel(/locked$/)).toBeVisible();
  await expect(me.getByRole("button", { name: /^Actions for/ })).toHaveCount(0);

  // …and the server refuses it too (BR-9).
  const self = (await (await page.request.get("/api/users/me")).json()) as { id: string };
  const refused = await page.request.patch(`/api/admin/users/${self.id}`, { data: { orgRole: "MEMBER" } });
  expect(refused.status()).toBe(409);

  // All clears the filter; search narrows by name or email.
  await main.getByRole("button", { name: /^All/ }).click();
  await page.waitForURL((url) => !url.search.includes("role="));
  const search = main.getByRole("textbox", { name: "Search name or email" });
  await search.fill("kavya");
  await search.press("Enter");
  await page.waitForURL(/q=kavya/);
  await expect(main.getByRole("row", { name: /kavya\.iyer@consint\.ai/ })).toBeVisible();
  await expect(main.getByRole("row", { name: /ananya\.reddy@consint\.ai/ })).toHaveCount(0);

  await main.getByRole("button", { name: "Invite user" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Invite user" })).toBeVisible();
  await expect(dialog.getByLabel("Org role")).toHaveValue("MEMBER");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
});

test("Teams: the edit panel opens with the team, and delete says what happens", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  const name = `E2E Panel ${Date.now().toString(36)}`;
  const created = await page.request.post("/api/admin/teams", { data: { name } });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };
  try {
    await page.goto("/admin/teams");
    const main = page.locator("#main");
    await main.getByRole("textbox", { name: "Search teams" }).fill(name);
    await main.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Edit team" }).click();

    const panel = page.getByRole("dialog", { name: "Edit team" });
    await expect(panel.getByLabel("Name")).toHaveValue(name);
    await expect(panel.getByText(`${name} and the teams under it can't be picked.`)).toBeVisible();
    await expect(panel.getByRole("option", { name })).toHaveCount(0);
    await expect(panel.getByText("No members yet. Search above to add someone.")).toBeVisible();

    await panel.getByRole("button", { name: "Delete team" }).click();
    const confirm = page.getByRole("dialog", { name: `Delete ${name}?` });
    await expect(confirm.getByText("It has no members.")).toBeVisible();
    await confirm.getByRole("button", { name: "Cancel" }).click();
  } finally {
    await page.request.delete(`/api/admin/teams/${id}`);
  }
});
