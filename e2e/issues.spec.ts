import { test, expect, type Page } from "@playwright/test";
import { createProject, openDemoProject } from "./support/project";
import { signInAs } from "./support/session";

// End-to-end flows against a real browser + app + DB. Uses the seeded demo
// project "EAGLES Demo" and its seeded members:
//   Kavya Iyer  (kavya.iyer@consint.ai)  — LEAD   → can create
//   Diya Nair   (diya.nair@consint.ai)   — VIEWER → read-only
// All seeded users share the password Passw0rd!.
//
// The project Issues page is 04_issues BR-10 (Stitch 06, 06b, 06c).

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

// Visible only: Next keeps earlier renders of a route in the page, hidden,
// so a plain CSS match can find the same group twice.
const rows = (page: Page) => page.locator("main .h-\\[44px\\]:visible");
const group = (page: Page, name: string) =>
  page.getByRole("region", { name: new RegExp(`^${name}, \\d`) });

async function seedIssues(page: Page, projectId: string, titles: string[]) {
  for (const title of titles) {
    const res = await page.request.post(`/api/projects/${projectId}/issues`, {
      data: { type: "TASK", title, priority: "MEDIUM" },
    });
    expect(res.status()).toBe(201);
  }
}

test("LEAD can sign in and create an issue end-to-end", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await openDemoProject(page);

  await page.getByRole("button", { name: "Create issue" }).first().click();
  const title = `E2E smoke ${Date.now()}`;
  await page.getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();

  // Success toast confirms the write, then the new issue appears in the list.
  await expect(page.getByText(/created/i)).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(title)).toBeVisible({ timeout: 15000 });
});

test("VIEWER sees the issues list but no create control and no selection", async ({ page }) => {
  await signIn(page, "diya.nair@consint.ai");
  await openDemoProject(page);

  await expect(page.getByRole("heading", { name: "EAGLES Demo", level: 1 })).toBeVisible();
  await expect(rows(page).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Create issue" })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});

test("groups by workflow status, filters through the URL, and clears", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  const projectId = await createProject(page, `Issues list ${Date.now()}`);

  // A brand-new project says so, and offers the first issue.
  await expect(page.locator("#main").getByText("No issues yet")).toBeVisible();

  const tag = `grp${Date.now()}`;
  await seedIssues(page, projectId, [`${tag} one`, `${tag} two`]);
  await page.reload();

  // One group per status of the default workflow; Done starts collapsed.
  await expect(group(page, "To Do")).toContainText(`${tag} one`);
  await expect(group(page, "In Progress")).toBeVisible();
  await expect(group(page, "Done").getByRole("button", { expanded: false })).toBeVisible();

  // A filter is a URL, and shows as a chip.
  // Exact: each row's priority cell is a button too (BR-21).
  await page.getByRole("button", { name: "Priority", exact: true }).click();
  await page.getByRole("menuitem", { name: "Highest" }).click();
  await expect(page).toHaveURL(/priority=HIGHEST/);
  await expect(page.getByText("No issues match these filters")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/priority=/);
  await expect(rows(page)).toHaveCount(2);

  // Search narrows on the server, debounced.
  await page.getByLabel("Search issues").fill(`${tag} two`);
  await expect(page).toHaveURL(/search=/);
  await expect(rows(page)).toHaveCount(1);
});

test("creates into a group, bulk-edits and bulk-deletes", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  const projectId = await createProject(page, `Issues bulk ${Date.now()}`);
  const tag = `blk${Date.now()}`;
  await seedIssues(page, projectId, [`${tag} a`, `${tag} b`]);
  await page.reload();

  // "Create issue" inside In Progress lands the issue there (04_issues BR-11).
  await group(page, "In Progress").getByRole("button", { name: "Create issue" }).click();
  await page.getByLabel("Title").fill(`${tag} c`);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();
  await expect(group(page, "In Progress")).toContainText(`${tag} c`, { timeout: 15000 });

  // Select the two To Do issues; the floating bar counts them.
  const todo = group(page, "To Do");
  await todo.getByRole("checkbox").nth(0).click();
  await todo.getByRole("checkbox").nth(1).click();
  const bar = page.getByRole("toolbar", { name: "Bulk actions" });
  await expect(bar).toContainText("2 selected");

  await bar.getByRole("button", { name: "Set priority" }).click();
  await page.getByRole("menuitem", { name: "Lowest" }).click();
  await expect(page.getByText("2 updated")).toBeVisible();
  await expect(todo.getByText("Lowest")).toHaveCount(2);

  // Delete asks first, then soft-deletes both (23_bulk_edit BR-15).
  await todo.getByRole("checkbox").nth(0).click();
  await todo.getByRole("checkbox").nth(1).click();
  await bar.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete 2 issues" }).click();
  await expect(page.getByText("2 deleted")).toBeVisible();
  await expect(page.getByText(`${tag} a`)).toHaveCount(0);
  await expect(page.getByText(`${tag} c`)).toBeVisible();
});

test("answers due today, by whom, in one click and edits a row in place", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  const projectId = await createProject(page, `Issues daily ${Date.now()}`);
  const tag = `day${Date.now()}`;
  const today = new Date().toISOString().slice(0, 10);
  for (const [title, dueDate, startDate] of [
    [`${tag} due today`, today, today],
    [`${tag} not today`, "2030-01-01", null],
  ] as const) {
    const res = await page.request.post(`/api/projects/${projectId}/issues`, {
      data: {
        type: "TASK",
        title,
        priority: "MEDIUM",
        dueDate: `${dueDate}T00:00:00.000Z`,
        startDate: startDate ? `${startDate}T00:00:00.000Z` : null,
      },
    });
    expect(res.status()).toBe(201);
  }
  await page.reload();

  // 04_issues BR-19: the quick window is a pressed toggle on the `due=` keyword.
  await page.getByRole("button", { name: "Due today", exact: true }).click();
  await expect(page).toHaveURL(/due=TODAY/);
  await expect(page.getByRole("button", { name: "Due today", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page)).toHaveCount(1);

  // One click to "due today, by whom": open work due today, grouped by person.
  await page.getByRole("button", { name: "Due today by assignee" }).click();
  await expect(page).toHaveURL(/group=assignee/);
  await expect(group(page, "Unassigned")).toContainText(`${tag} due today`);

  // BR-20: the Start column is an option of the list, kept in the link.
  await page.getByRole("button", { name: "List options" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Show start date" }).click();
  await expect(page).toHaveURL(/cols=start/);
  await expect(page.locator("main").getByText("Start", { exact: true }).first()).toBeVisible();

  // BR-21: a cell edits in place, from the keyboard, without opening the row.
  const priority = page.getByRole("button", { name: /priority: medium$/ });
  await priority.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "High", exact: true }).click();
  await expect(page.getByRole("button", { name: /priority: high$/ })).toBeVisible();
  await expect(page).not.toHaveURL(/issue=/);
  await page.reload();
  await expect(page.getByRole("button", { name: /priority: high$/ })).toBeVisible();
});

test("VIEWER sees values, not controls, in the list's cells", async ({ page }) => {
  await signIn(page, "diya.nair@consint.ai");
  await openDemoProject(page);
  await expect(rows(page).first()).toBeVisible();
  await expect(page.getByRole("button", { name: / priority: / })).toHaveCount(0);
});
