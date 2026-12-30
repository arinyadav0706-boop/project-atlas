import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// The link row's issue search (27_dependencies §5, BR-14, DEP-3): a typed key
// links as it always did; words search titles across every project the
// viewer can see; arrows and Enter pick; Escape closes the list, then the row.

async function createTask(page: Page, projectId: string, title: string) {
  const res = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title, priority: "MEDIUM" },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string; key: string };
}

function linksPanel(page: Page) {
  return page.getByRole("region", { name: "Linked issues" });
}

test("link by typed key, then by searching a title in another project", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const stamp = Date.now();
  const home = await createProject(page, `Links home ${stamp}`);
  const away = await createProject(page, `Links away ${stamp}`);
  const issue = await createTask(page, home, `Link source ${stamp}`);
  const byKey = await createTask(page, home, `Typed key target ${stamp}`);
  const first = await createTask(page, away, `Zebra ${stamp} auth refresh`);
  const second = await createTask(page, away, `Zebra ${stamp} auth audit`);
  await page.goto(`/projects/${home}/issues/${issue.id}`);

  const panel = linksPanel(page);

  // 1. A key, typed and entered, links at once ("Blocked by" is the default).
  await panel.getByRole("button", { name: "+ Link issue", exact: true }).click();
  const field = panel.getByRole("combobox", { name: "Issue to link", exact: true });
  await field.fill(byKey.key);
  await field.press("Enter");
  await expect(panel.getByRole("link", { name: new RegExp(`${byKey.key}.*Typed key target ${stamp}`) })).toBeVisible({
    timeout: 15000,
  });

  // 2. Words search titles in another project; the issue itself is never offered.
  await panel.getByRole("button", { name: "+ Link issue", exact: true }).click();
  const words = `zebra ${stamp} auth`;
  await field.fill(words);
  const list = panel.getByRole("listbox", { name: "Issues", exact: true });
  await expect(list.getByRole("option", { name: new RegExp(first.key) })).toBeVisible({ timeout: 15000 });
  await expect(list.getByRole("option", { name: new RegExp(second.key) })).toBeVisible();
  await expect(list.getByRole("option", { name: new RegExp(issue.key) })).toHaveCount(0);
  await expect(list.getByRole("option", { name: new RegExp(first.key) })).toContainText(`Links away ${stamp}`);

  // 3. Escape closes the list and keeps the words; the first ↓ reopens it
  // where it was — on the newest match, the second task.
  await field.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(field).toHaveValue(words);
  await field.press("ArrowDown");
  await expect(list.getByRole("option", { name: new RegExp(second.key) })).toHaveAttribute("aria-selected", "true");

  // ↓ moves to the first task; Enter links it.
  await field.press("ArrowDown");
  const firstOption = list.getByRole("option", { name: new RegExp(first.key) });
  await expect(firstOption).toHaveAttribute("aria-selected", "true");
  await field.press("Enter");
  await expect(panel.getByRole("link", { name: new RegExp(`${first.key}.*Zebra ${stamp} auth refresh`) })).toBeVisible({
    timeout: 15000,
  });

  // 4. Already linked that way: offered, but disabled with the reason.
  await panel.getByRole("button", { name: "+ Link issue", exact: true }).click();
  await field.fill(words);
  const linked = list.getByRole("option", { name: new RegExp(first.key) });
  await expect(linked).toHaveAttribute("aria-disabled", "true", { timeout: 15000 });
  await expect(linked).toContainText("Already linked this way");

  // A second Escape after the list closes the row.
  await field.press("Escape");
  await field.press("Escape");
  await expect(field).toHaveCount(0);
});
