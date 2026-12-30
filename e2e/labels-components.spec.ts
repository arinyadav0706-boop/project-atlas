import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";
import { openIssuePage } from "./support/issue";

// Labels & Components on the issue detail + Project Settings (ADR-0018).
// Kavya is LEAD of any project she creates. Seeded password: Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

test("manage a component + label, then classify an issue (auto-assign)", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  const projectId = await createProject(page, `Classify ${Date.now()}`);

  // --- Settings: create a component with Kavya as lead, and a label. Each
  // section has its own URL (ADR-0078). ---
  await page.goto(`/projects/${projectId}/settings/components`);
  const main = page.locator("#main");
  await main.getByLabel("New component name").fill("Payments");
  // Stitch 22e's owner picker is a native select.
  await main.getByRole("combobox", { name: /owner/i }).selectOption({ label: "Kavya Iyer" });
  await main.getByRole("button", { name: /add component/i }).click();
  await expect(main.getByRole("cell", { name: "Payments", exact: true })).toBeVisible({ timeout: 15000 });

  await main.getByRole("link", { name: /^Labels/ }).click();
  await expect(page).toHaveURL(/\/settings\/labels$/);
  await main.getByLabel("New label name").fill("frontend");
  await main.getByRole("button", { name: /add label/i }).click();
  await expect(main.getByText("frontend")).toBeVisible({ timeout: 15000 });

  // --- Create an unassigned issue and open it. ---
  await page.goto(`/projects/${projectId}/issues`);
  await page.getByRole("button", { name: "Create issue" }).first().click();
  const title = `Classify me ${Date.now()}`;
  await page.getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();
  await expect(page.getByText(/-\d+ created/i)).toBeVisible({ timeout: 15000 });
  await openIssuePage(page, title);

  // Reporter is Kavya; assignee is empty → exactly one "Kavya Iyer" in the
  // Details card (the meta card below it names the reporter too).
  const names = page.getByRole("region", { name: "Details" }).getByText("Kavya Iyer");
  await expect(names).toHaveCount(1, { timeout: 15000 });

  // --- Apply the label via the picker. ---
  // Labels read as plain chips (Stitch 10/11); the value opens the editor.
  await page.getByRole("button", { name: /\. Edit labels$/ }).first().click();
  await page.getByPlaceholder(/filter or create/i).fill("front");
  await page.getByRole("menuitem", { name: /frontend/i }).click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: /^Labels: .*frontend.*\. Edit labels$/ }).first(),
  ).toBeVisible({ timeout: 15000 });

  // --- Apply the component → it auto-assigns the unassigned issue to its lead. ---
  await page.getByRole("button", { name: /\. Edit components$/ }).first().click();
  await page.getByRole("menuitem", { name: /Payments/i }).click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: /^Components: .*Payments.*\. Edit components$/ }).first(),
  ).toBeVisible({ timeout: 15000 });

  // Now Kavya is both reporter and (auto-assigned) assignee → two occurrences.
  await expect(names).toHaveCount(2, { timeout: 15000 });

  // --- Board: the card shows the label + component chips, and the label
  // filter narrows to it. ---
  await page.goto(`/projects/${projectId}/board`);
  // The card carries the component + label chips (only this card has them).
  await expect(page.getByText("Payments").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("frontend").first()).toBeVisible();

  // The label filter control narrows the board; the labeled card stays.
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await page.getByRole("menuitem", { name: "Labels" }).click();
  // Past a first page of the organization's labels the menu searches (17_labels BR-9).
  const findLabel = page.getByRole("textbox", { name: "Find a label" });
  if (await findLabel.isVisible()) await findLabel.fill("frontend");
  await page.getByRole("menuitemcheckbox", { name: "frontend" }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/labelIds=/);
  // By role, which ignores the hidden copy Next keeps while the page streams in.
  await expect(page.getByRole("link", { name: title })).toBeVisible({ timeout: 15000 });
});

test("a label or component opens its issues, and deleting one asks first (S-2, S-4)", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  const projectId = await createProject(page, `Settings links ${Date.now()}`);
  const main = page.locator("#main");

  await page.goto(`/projects/${projectId}/settings/labels`);
  const label = `lbl-${Date.now().toString(36)}`;
  await main.getByLabel("New label name").fill(label);
  await main.getByRole("button", { name: /add label/i }).click();
  await main.getByRole("link", { name: label }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/issues\\?labelIds=[^&]+&group=none`));

  // The table pages on the server (17_labels BR-10): the label's own words
  // put it on the page, however many labels the organization has.
  await page.goto(`/projects/${projectId}/settings/labels?q=${label}`);
  await main.getByRole("button", { name: `Delete ${label}` }).click();
  const confirmLabel = page.getByRole("dialog", { name: `Delete the label “${label}”?` });
  await expect(confirmLabel.getByText("in every project")).toBeVisible();
  await confirmLabel.getByRole("button", { name: "Cancel" }).click();
  await expect(main.getByRole("link", { name: label })).toBeVisible();
  await main.getByRole("button", { name: `Delete ${label}` }).click();
  await confirmLabel.getByRole("button", { name: "Delete label" }).click();
  await expect(main.getByRole("link", { name: label })).toHaveCount(0);

  await page.goto(`/projects/${projectId}/settings/components`);
  await main.getByLabel("New component name").fill("Billing");
  await main.getByRole("button", { name: /add component/i }).click();
  await main.getByRole("link", { name: "Billing", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/issues\\?componentIds=[^&]+&group=none`));

  await page.goto(`/projects/${projectId}/settings/components`);
  await main.getByRole("button", { name: "Delete Billing" }).click();
  await page
    .getByRole("dialog", { name: "Delete the component “Billing”?" })
    .getByRole("button", { name: "Delete component" })
    .click();
  await expect(main.getByRole("link", { name: "Billing", exact: true })).toHaveCount(0);
});
