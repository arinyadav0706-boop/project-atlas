import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";
import { openIssuePage } from "./support/issue";

// Epic hierarchy UX (ADR-0026): create an Epic, associate a Story via the
// searchable selector, and see the hierarchy on both detail views. Kavya is
// LEAD of any project she creates. Password: Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

async function createIssue(page: Page, title: string, type: "Epic" | "Story", epicTitle?: string) {
  await page.getByRole("button", { name: "Create issue" }).first().click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("radio", { name: type, exact: true }).click();
  if (epicTitle) {
    // The searchable Epic selector appears for non-epic types.
    await page.locator("#ci-epic").click();
    await page.getByRole("textbox", { name: "Find an epic" }).fill(epicTitle);
    await page.getByRole("option", { name: new RegExp(epicTitle, "i") }).click();
  }
  await page.getByRole("dialog", { name: "Create issue" }).getByRole("button", { name: /create issue/i }).click();
  await expect(page.getByText(/-\d+ created/i)).toBeVisible({ timeout: 15000 });
}

test("create an epic, link a story to it, and see the hierarchy both ways", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");

  const stamp = Date.now().toString(36);
  const key = ("H" + stamp.toUpperCase()).slice(0, 8);
  await createProject(page, `Hierarchy ${stamp}`, key);

  const epicTitle = `Platform epic ${stamp}`;
  const storyTitle = `Login story ${stamp}`;
  await createIssue(page, epicTitle, "Epic");
  await createIssue(page, storyTitle, "Story", epicTitle);

  // Open the story → its Details show the parent epic (the breadcrumb names
  // it too, so the check is scoped to the card).
  await openIssuePage(page, storyTitle);
  const details = page.getByRole("region", { name: "Details" });
  // For an editor the epic chip opens the epic menu (Stitch 10/11 draw no
  // separate chevron); "Open epic" is its first item.
  const epicChip = details.getByRole("button", { name: new RegExp(`^Epic: ${epicTitle}`, "i") });
  await expect(epicChip).toBeVisible({ timeout: 15000 });

  // Navigate to the epic → it lists the story as a child.
  await epicChip.click();
  await page.getByRole("menuitem", { name: "Open epic" }).click();
  await page.waitForURL(/\/issues\/.+/);
  await expect(page.getByText("Child issues")).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("link", { name: new RegExp(storyTitle, "i") })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "0 of 1 child issues done" })).toBeVisible();

  // "Add child issue" opens Create with this epic already chosen (audit I-10).
  const childTitle = `Child from epic ${stamp}`;
  await page.getByRole("button", { name: "Add child issue" }).click();
  const dialog = page.getByRole("dialog", { name: "Create issue" });
  await dialog.getByLabel("Title").fill(childTitle);
  await expect(dialog.locator("#ci-epic")).toContainText(epicTitle);
  await dialog.getByRole("button", { name: /create issue/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15000 });
  await expect(page.getByRole("link", { name: new RegExp(childTitle, "i") })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByRole("progressbar", { name: "0 of 2 child issues done" })).toBeVisible();
});
