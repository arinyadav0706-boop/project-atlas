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
  await page.getByRole("menuitemcheckbox", { name: "frontend" }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/labelIds=/);
  // By role, which ignores the hidden copy Next keeps while the page streams in.
  await expect(page.getByRole("link", { name: title })).toBeVisible({ timeout: 15000 });
});
