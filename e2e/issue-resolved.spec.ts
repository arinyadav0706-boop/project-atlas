import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// The resolution date, shown (04_issues BR-17a, FILT-3): "Resolved <day>" on
// the issue page and in the drawer, the Issues page's optional Resolved column,
// and the Recently resolved sort.

// "Resolved Dec 30", or "Resolved Dec 30, 2025" outside this year. The day is
// the organization's, which this spec doesn't pin, so the shape is checked.
const RESOLVED_DAY = /^[A-Z][a-z]{2} \d{1,2}(, \d{4})?$/;
const RESOLVED_LINE = /^Resolved [A-Z][a-z]{2} \d{1,2}(, \d{4})?$/;

async function issue(page: Page, projectId: string, title: string) {
  const res = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title, priority: "MEDIUM" },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string; key: string; version: number };
}

async function finish(page: Page, projectId: string, created: { id: string; version: number }) {
  const workflow = await page.request.get(`/api/projects/${projectId}/statuses`);
  const { statuses } = (await workflow.json()) as { statuses: { id: string; name: string }[] };
  const done = statuses.find((s) => s.name === "Done")!;
  const moved = await page.request.post(`/api/issues/${created.id}/transition`, {
    data: { statusId: done.id, expectedVersion: created.version },
  });
  expect(moved.ok(), await moved.text()).toBeTruthy();
}

test("a finished issue says when, on the page, in the drawer and in the list (FILT-3)", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const name = `Resolved ${Date.now()}`;
  const projectId = await createProject(page, name);
  const open = await issue(page, projectId, `${name} open`);
  const finished = await issue(page, projectId, `${name} finished`);
  await finish(page, projectId, finished);

  // The issue page's created/updated card.
  await page.goto(`/projects/${projectId}/issues/${finished.id}`);
  await expect(page.locator("main").getByText(RESOLVED_LINE)).toBeVisible({ timeout: 15000 });

  // An open issue has no resolution to show.
  await page.goto(`/projects/${projectId}/issues/${open.id}`);
  await expect(page.locator("main").getByText("Updated", { exact: false }).first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator("main").getByText(RESOLVED_LINE)).toHaveCount(0);

  // The drawer's Details.
  await page.goto(`/projects/${projectId}/issues?issue=${finished.key}`);
  const drawer = page.getByRole("dialog");
  const details = drawer.getByRole("complementary", { name: "Details" });
  await expect(details.getByText("Resolved", { exact: true })).toBeVisible({ timeout: 15000 });
  await expect(details.getByText(RESOLVED_DAY)).toBeVisible();
  await page.keyboard.press("Escape");

  // The list: an optional column, kept in the link, and a sort that puts the
  // finished issue first and the open one after it.
  await page.goto(`/projects/${projectId}/issues?group=none`);
  await page.getByRole("button", { name: "List options" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Show resolved date" }).click();
  await expect(page).toHaveURL(/cols=resolved/);
  await expect(page.locator("main").getByText("Resolved", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: /^Sort:/ }).click();
  await page.getByRole("menuitem", { name: "Recently resolved", exact: true }).click();
  await expect(page).toHaveURL(/sort=RESOLVED_DESC/);
  const titles = page.locator("main").getByRole("link", { name: new RegExp(`^${name} `) });
  await expect(titles).toHaveText([`${name} finished`, `${name} open`]);
});
