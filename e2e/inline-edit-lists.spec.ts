import { test, expect, type Page } from "@playwright/test";
import { createProject, openDemoProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// FILT-15 (04_issues BR-21): the Backlog's rows (Stitch 08) and the
// cross-project table at /issues (Stitch 13) edit status, priority, assignee
// and due date in place, as the project Issues page does. Each test sets up
// its own projects through the API; the cells are what's under test.

function stampKey(prefix: string): string {
  return (prefix + Date.now().toString(36).toUpperCase()).slice(0, 10);
}

// The Backlog region's rows, not the sidebar's nav items (also list items).
function backlogRows(page: Page) {
  return page.getByRole("region", { name: "Backlog", exact: true }).getByRole("listitem");
}

async function seedIssue(page: Page, projectId: string, data: Record<string, unknown>): Promise<void> {
  const res = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", priority: "MEDIUM", ...data },
  });
  expect(res.status(), await res.text()).toBe(201);
}

test("Backlog rows edit in place from the keyboard, and a press on a cell never drags", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const key = stampKey("BL");
  const projectId = await createProject(page, `Backlog inline ${Date.now()}`, key);
  await seedIssue(page, projectId, { title: `${key} first`, dueDate: "2030-01-15T00:00:00.000Z" });
  await seedIssue(page, projectId, { title: `${key} second` });
  await page.goto(`/projects/${projectId}/backlog`);

  // Priority, from the keyboard: Tab-reachable, Enter opens, a pick saves.
  const priority = page.getByRole("button", { name: `${key}-1 priority: medium`, exact: true });
  await expect(priority).toBeVisible({ timeout: 20000 });
  await priority.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "High", exact: true }).click();
  await expect(page.getByRole("button", { name: `${key}-1 priority: high`, exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/issue=/);

  // A press on the status cell that moves on is the cell's, not a drag: the
  // menu opens and the rows keep their order.
  const status = page.getByRole("button", { name: `${key}-1 status: To Do`, exact: true });
  const box = (await status.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 40, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.getByRole("menuitem", { name: /In Progress/ }).click();
  await expect(page.getByRole("button", { name: `${key}-1 status: In Progress`, exact: true })).toBeVisible();
  await expect(backlogRows(page).first()).toContainText(`${key}-1`);

  // The due date clears with its ×.
  await page.getByRole("button", { name: `${key}-1 due date: 2030-01-15`, exact: true }).hover();
  await page.getByRole("button", { name: `Clear the due date of ${key}-1`, exact: true }).click();
  await expect(page.getByRole("button", { name: `${key}-1 due date: none`, exact: true })).toBeVisible();

  // Saved: a reload reads the same values back, in the same order.
  await page.reload();
  await expect(page.getByRole("button", { name: `${key}-1 priority: high`, exact: true })).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("button", { name: `${key}-1 status: In Progress`, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: `${key}-1 due date: none`, exact: true })).toBeVisible();
  await expect(backlogRows(page).first()).toContainText(`${key}-1`);
});

test("a VIEWER sees Backlog values, not controls", async ({ page }) => {
  await signInAs(page, DEMO_USERS.viewer);
  await openDemoProject(page);
  await page.getByRole("link", { name: /^Backlog$/i }).click();
  await page.waitForURL(/\/backlog/);
  await expect(page.getByRole("region", { name: "Backlog", exact: true })).toBeVisible({ timeout: 20000 });
  // The rows are server-rendered with the card, so they're there to check.
  await expect(page.getByRole("button", { name: / priority: / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: / status: / })).toHaveCount(0);
});

test("/issues rows edit by their own project: a member's edit, a viewer's read", async ({ browser }) => {
  const stamp = Date.now();
  const leadCtx = await browser.newContext();
  const lead = await leadCtx.newPage();
  await signInAs(lead, DEMO_USERS.lead);
  const keyA = stampKey("IA");
  const projectA = await createProject(lead, `Inline A ${stamp}`, keyA);
  const keyB = stampKey("IB");
  const projectB = await createProject(lead, `Inline B ${stamp}`, keyB);
  // The member edits A; in B they only read. The viewer user joins B alone,
  // so A's assignee menu must not offer them.
  for (const [projectId, email, role] of [
    [projectA, DEMO_USERS.member, "MEMBER"],
    [projectB, DEMO_USERS.member, "VIEWER"],
    [projectB, DEMO_USERS.viewer, "MEMBER"],
  ] as const) {
    const res = await lead.request.post(`/api/projects/${projectId}/members`, { data: { email, role } });
    expect(res.status(), await res.text()).toBe(201);
  }
  await seedIssue(lead, projectA, { title: `inl${stamp} alpha` });
  await seedIssue(lead, projectB, { title: `inl${stamp} beta` });
  await leadCtx.close();

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInAs(page, DEMO_USERS.member);
  await page.goto(`/issues?search=inl${stamp}`);
  const priority = page.getByRole("button", { name: `${keyA}-1 priority: medium`, exact: true });
  await expect(priority).toBeVisible({ timeout: 20000 });

  // B's row: values only, and its checkbox says why.
  await expect(page.getByRole("checkbox", { name: `${keyB}-1 is view only`, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`^${keyB}-1 `) })).toHaveCount(0);

  // A's priority, in place, from the keyboard; the row doesn't open.
  await priority.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "High", exact: true }).click();
  await expect(page.getByRole("button", { name: `${keyA}-1 priority: high`, exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/issues\?/);

  // A's assignee menu holds A's people only.
  await page.getByRole("button", { name: `${keyA}-1 assignee: unassigned`, exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /Kavya/ })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("menuitem", { name: /Diya/ })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // A's status runs through the workflow's transition.
  await page.getByRole("button", { name: `${keyA}-1 status: To Do`, exact: true }).click();
  await page.getByRole("menuitem", { name: /In Progress/ }).click();
  await expect(page.getByRole("button", { name: `${keyA}-1 status: In Progress`, exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: `${keyA}-1 priority: high`, exact: true })).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("button", { name: `${keyA}-1 status: In Progress`, exact: true })).toBeVisible();
  await ctx.close();
});
