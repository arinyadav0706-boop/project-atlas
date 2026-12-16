import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// The Developer page (33_public_api.md §6, ADR-0082, Stitch 26). Seeded: Aditi
// is org ADMIN, Ananya org MEMBER.

/** Past three rows a card grows a filter; narrow to the row under test. */
async function narrow(page: Page, label: string, text: string) {
  const filter = page.locator("#main").getByRole("searchbox", { name: label });
  if (await filter.isVisible()) await filter.fill(text);
}

test("a token's secret is shown once, then it can be revoked", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  await page.goto("/developer");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Developer" })).toBeVisible({ timeout: 15000 });

  const name = `E2E token ${Date.now().toString(36)}`;
  await main.getByRole("button", { name: "+ New token" }).click();
  const dialog = page.getByRole("dialog", { name: "New token" });
  const create = dialog.getByRole("button", { name: "Create token" });
  // Off until there is a name and a scope.
  await expect(create).toBeDisabled();
  await dialog.getByLabel("What is it for?").fill(name);
  await dialog.getByRole("checkbox", { name: /projects:read/ }).check();
  await create.click();

  const secret = page.getByRole("dialog", { name: "Your new token" });
  await expect(secret).toBeVisible();
  await expect(secret.getByText("it will never be shown again", { exact: false })).toBeVisible();
  const plaintext = (await secret.locator("code").innerText()).trim();
  expect(plaintext).toMatch(/^eag_/);
  await secret.getByRole("button", { name: "I've copied it" }).click();
  await expect(secret).toBeHidden();

  // The list shows the token by its hint, never its secret (BR-4).
  await narrow(page, "Filter tokens", name);
  const row = main.getByRole("row", { name: new RegExp(name) });
  await expect(row).toBeVisible();
  await expect(row.getByText("projects:read")).toBeVisible();
  await expect(main.getByText(plaintext)).toHaveCount(0);

  await row.getByRole("button", { name: `Revoke ${name}` }).click();
  await expect(row.getByText("Revoked")).toBeVisible();
  await expect(row.getByRole("button", { name: /Revoke/ })).toHaveCount(0);
});

test("an admin creates a webhook, sees its signing secret once, and opens its deliveries", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.admin);
  await page.goto("/developer");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Webhooks" })).toBeVisible({ timeout: 15000 });

  // `.invalid` never resolves, so no request leaves the machine (RFC 2606).
  const url = `https://e2e-${Date.now().toString(36)}.invalid/eagles`;
  await main.getByRole("button", { name: "+ New webhook" }).click();
  const dialog = page.getByRole("dialog", { name: "New webhook" });
  await dialog.getByLabel("Endpoint URL").fill(url);
  await dialog.getByRole("button", { name: "Create webhook" }).click();

  const created = page.getByRole("dialog", { name: "Webhook created" });
  await expect(created).toBeVisible();
  await expect(created.getByText("Check that a request is from us")).toBeVisible();
  await expect(created.getByText("X-Eagles-Signature", { exact: false })).toBeVisible();
  await created.getByRole("button", { name: "I've copied it" }).click();

  try {
    await narrow(page, "Filter webhooks", url);
    await main.getByRole("button", { name: `Deliveries for ${url}` }).click();
    const deliveries = page.getByRole("dialog", { name: "Deliveries" });
    await expect(deliveries.getByText(url)).toBeVisible();
    await expect(deliveries.getByText("Nothing delivered yet.")).toBeVisible();
    await deliveries.getByRole("button", { name: "Close" }).click();
  } finally {
    // Leave no subscriber behind for the rest of the suite.
    await main.getByRole("button", { name: `Delete ${url}` }).click();
    await expect(main.getByText(url)).toHaveCount(0);
  }
});

test("a member sees tokens only, and the server refuses them a webhook (BR-12)", async ({ page }) => {
  await signInAs(page, DEMO_USERS.member);
  await page.goto("/developer");
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "API tokens" })).toBeVisible({ timeout: 15000 });
  await expect(main.getByText("API tokens for your scripts and integrations.")).toBeVisible();
  await expect(main.getByText("Active tokens")).toBeVisible();

  await expect(main.getByRole("heading", { name: "Webhooks" })).toHaveCount(0);
  await expect(main.getByText("Needs attention")).toHaveCount(0);
  await expect(main.getByRole("button", { name: "+ New webhook" })).toHaveCount(0);

  const refused = await page.request.post("/api/developer/webhooks", {
    data: { url: "https://member.invalid/eagles", events: ["issue.created"] },
  });
  expect(refused.status()).toBe(403);
});
