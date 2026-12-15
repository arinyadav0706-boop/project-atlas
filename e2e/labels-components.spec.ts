import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";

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

  // --- Settings: create a component with Kavya as lead, and a label. ---
  // Cards above Components load their own data and push it down the page, which
  // can leave a menu opened too early outside the window.
  await page.goto(`/projects/${projectId}/settings`, { waitUntil: "networkidle" });

  const componentsCard = page.locator("section").filter({ hasText: "Components" });
  await componentsCard.getByLabel("New component name").fill("Payments");
  await componentsCard.getByRole("combobox", { name: /owner/i }).click();
  await page.getByRole("option", { name: /Kavya Iyer/i }).click();
  await componentsCard.getByRole("button", { name: /add component/i }).click();
  await expect(componentsCard.getByText("Payments")).toBeVisible({ timeout: 15000 });

  const labelsCard = page.locator("section").filter({ hasText: "Labels" });
  await labelsCard.getByLabel("New label name").fill("frontend");
  await labelsCard.getByRole("button", { name: /add label/i }).click();
  await expect(labelsCard.getByText("frontend")).toBeVisible({ timeout: 15000 });

  // --- Create an unassigned issue and open it. ---
  await page.goto(`/projects/${projectId}/issues`);
  await page.getByRole("button", { name: "Create issue" }).first().click();
  const title = `Classify me ${Date.now()}`;
  await page.getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();
  await expect(page.getByText(/-\d+ created/i)).toBeVisible({ timeout: 15000 });
  await page.getByRole("link", { name: title }).click();
  await page.waitForURL(/\/issues\/.+/);

  // Reporter is Kavya; assignee is empty → exactly one "Kavya Iyer" in
  // the page body (the top bar and sidebar also show the signed-in name, and
  // the project header shows "Lead: Kavya Iyer").
  const names = page.getByRole("main").getByText("Kavya Iyer").filter({ hasNotText: "Lead:" });
  await expect(names).toHaveCount(1, { timeout: 15000 });

  // --- Apply the label via the picker. ---
  await page.getByRole("button", { name: "Add label" }).click();
  await page.getByPlaceholder(/filter or create/i).fill("front");
  await page.getByRole("menuitem", { name: /frontend/i }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Remove label frontend")).toBeVisible({ timeout: 15000 });

  // --- Apply the component → it auto-assigns the unassigned issue to its lead. ---
  await page.getByRole("button", { name: "Add component" }).click();
  await page.getByRole("menuitem", { name: /Payments/i }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Remove component Payments")).toBeVisible({ timeout: 15000 });

  // Now Kavya is both reporter and (auto-assigned) assignee → two occurrences.
  await expect(names).toHaveCount(2, { timeout: 15000 });

  // --- Board: the card shows the label + component chips, and the label
  // filter narrows to it. ---
  await page.goto(`/projects/${projectId}/board`);
  // The card carries the component + label chips (only this card has them).
  await expect(page.getByText("Payments").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("frontend").first()).toBeVisible();

  // The label filter control narrows the board; the labeled card stays.
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "frontend", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText(title)).toBeVisible({ timeout: 15000 });
});
