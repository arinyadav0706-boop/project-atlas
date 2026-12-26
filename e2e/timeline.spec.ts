import { test, expect, type Page } from "@playwright/test";
import { signInAs, DEMO_USERS } from "./support/session";
import { createProject } from "./support/project";

// The Timeline (28_timeline.md). Written BEFORE the Stitch 14 restyle (plan
// module 11), so the behaviours that must survive it are pinned first: a
// dated issue is a bar, an undated one waits in Unscheduled, scheduling from
// there draws it, a bar opens its issue, and the zoom switches.
//
// Each test makes its own project, so the rows are known exactly. Assertions
// are on roles and names only; the layout is about to change.

const DAY = 86_400_000;

function isoDay(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * DAY);
  return `${d.toISOString().slice(0, 10)}T00:00:00.000Z`;
}

async function makeIssue(
  page: Page,
  projectId: string,
  title: string,
  dueDate?: string,
): Promise<{ id: string; key: string }> {
  const res = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title, priority: "MEDIUM", ...(dueDate ? { dueDate } : {}) },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string; key: string };
}

async function timelineWith(page: Page, name: string) {
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, name);
  const dated = await makeIssue(page, projectId, `${name} dated`, isoDay(3));
  const undated = await makeIssue(page, projectId, `${name} undated`);
  await page.goto(`/projects/${projectId}/timeline`);
  return { projectId, dated, undated };
}

function bar(page: Page, key: string) {
  return page.getByRole("button", { name: new RegExp(`^${key} `) });
}

test("a dated issue is a bar; an undated one waits in Unscheduled", async ({ page }) => {
  const name = `TL ${Date.now()}`;
  const { dated, undated } = await timelineWith(page, name);

  await expect(bar(page, dated.key)).toBeVisible({ timeout: 20000 });
  await expect(bar(page, undated.key)).toHaveCount(0);
  await expect(page.getByLabel(`Due date for ${undated.key}`)).toBeVisible();
});

test("This week schedules an issue from the tray, and its bar appears", async ({ page }) => {
  const name = `TL week ${Date.now()}`;
  const { undated } = await timelineWith(page, name);
  await expect(page.getByLabel(`Due date for ${undated.key}`)).toBeVisible({ timeout: 20000 });

  const saved = page.waitForResponse(
    (r) => r.url().includes(`/api/issues/${undated.id}/schedule`) && r.request().method() === "PATCH",
  );
  await page
    .getByRole("button", { name: /this week/i })
    .first()
    .click();
  expect((await saved).status()).toBe(200);

  await expect(bar(page, undated.key)).toBeVisible({ timeout: 20000 });
  await expect(page.getByLabel(`Due date for ${undated.key}`)).toHaveCount(0);
});

test("dates typed into the tray schedule the issue", async ({ page }) => {
  const name = `TL typed ${Date.now()}`;
  const { undated } = await timelineWith(page, name);
  await page.getByLabel(`Start date for ${undated.key}`).fill(isoDay(1).slice(0, 10));
  await page.getByLabel(`Due date for ${undated.key}`).fill(isoDay(4).slice(0, 10));
  await page.getByRole("button", { name: "Schedule", exact: true }).first().click();
  await expect(bar(page, undated.key)).toBeVisible({ timeout: 20000 });
});

test("clicking a bar opens its issue in the drawer, and Back closes it (P-15)", async ({ page }) => {
  const name = `TL open ${Date.now()}`;
  const { projectId, dated } = await timelineWith(page, name);
  await bar(page, dated.key).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/timeline\\?.*issue=${dated.key}`), {
    timeout: 20000,
  });
  await expect(page.getByRole("dialog").getByText(`${name} dated`).first()).toBeVisible({
    timeout: 20000,
  });
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 20000 });
  await expect(bar(page, dated.key)).toBeVisible();
});

test("the zoom and filters stay in the address across a reload (P-16)", async ({ page }) => {
  const name = `TL url ${Date.now()}`;
  const { dated } = await timelineWith(page, name);
  await expect(bar(page, dated.key)).toBeVisible({ timeout: 20000 });
  await page.getByRole("radio", { name: "Month" }).click();
  await expect(page).toHaveURL(/zoom=MONTH/);
  await expect(page).toHaveURL(/openOnly=true/);
  await page.reload();
  await expect(page.getByRole("radio", { name: "Month" })).toHaveAttribute("aria-checked", "true", {
    timeout: 20000,
  });
});

test("the zoom switches between Day, Week and Month", async ({ page }) => {
  const name = `TL zoom ${Date.now()}`;
  const { dated } = await timelineWith(page, name);
  await expect(bar(page, dated.key)).toBeVisible({ timeout: 20000 });
  for (const zoom of ["Day", "Month", "Week"]) {
    await page.getByRole("radio", { name: zoom }).click();
    await expect(page.getByRole("radio", { name: zoom })).toHaveAttribute("aria-checked", "true");
    await expect(bar(page, dated.key)).toBeVisible();
  }
});
