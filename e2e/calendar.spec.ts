import { test, expect, type Page } from "@playwright/test";
import { signInAs, DEMO_USERS } from "./support/session";
import { createProject } from "./support/project";

// The Calendar (29_calendar.md). Written BEFORE the Stitch 15 restyle (plan
// module 12), so the behaviours that must survive it are pinned first: a dated
// issue is a bar on its day, an undated one waits in Unscheduled, a due date
// picked there draws it, a bar opens its issue, and the header navigates.
//
// Each test makes its own project, so the rows are known exactly. Assertions
// are on roles and names only; the layout is about to change.

// The organization's today (ADR-0095). The e2e organization has the default
// UTC timesheet policy, so that is the UTC date — whatever the browser's zone.
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function makeIssue(
  page: Page,
  projectId: string,
  title: string,
  dueDate?: string,
): Promise<{ id: string; key: string }> {
  const res = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: {
      type: "TASK",
      title,
      priority: "MEDIUM",
      ...(dueDate ? { dueDate: `${dueDate}T00:00:00.000Z` } : {}),
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string; key: string };
}

async function calendarWith(page: Page, name: string) {
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, name);
  // Due today, so it is in the month the calendar opens on whatever the date.
  const dated = await makeIssue(page, projectId, `${name} dated`, today());
  const undated = await makeIssue(page, projectId, `${name} undated`);
  await page.goto(`/projects/${projectId}/calendar`);
  return { projectId, dated, undated };
}

function bar(page: Page, key: string) {
  return page.getByRole("button", { name: new RegExp(`^${key} `) });
}

/** The panel's due-date input — behind a toggle before the restyle. */
async function dueInput(page: Page, key: string) {
  const toggle = page.getByRole("button", { name: `Schedule ${key}` });
  if ((await toggle.count()) > 0) await toggle.click();
  return page.getByLabel(`Due date for ${key}`);
}

test("a dated issue is a bar; an undated one waits in Unscheduled", async ({ page }) => {
  const name = `CAL ${Date.now()}`;
  const { dated, undated } = await calendarWith(page, name);

  await expect(bar(page, dated.key)).toBeVisible({ timeout: 20000 });
  await expect(bar(page, undated.key)).toHaveCount(0);
  await expect(page.getByText(undated.key, { exact: true }).filter({ visible: true })).toBeVisible();
});

test("a due date picked in Unscheduled draws the issue", async ({ page }) => {
  const name = `CAL pick ${Date.now()}`;
  const { undated } = await calendarWith(page, name);
  await expect(page.getByText(undated.key, { exact: true }).filter({ visible: true })).toBeVisible({
    timeout: 20000,
  });

  const saved = page.waitForResponse(
    (r) => r.url().includes(`/api/issues/${undated.id}/schedule`) && r.request().method() === "PATCH",
  );
  await (await dueInput(page, undated.key)).fill(today());
  const schedule = page.getByRole("button", { name: "Schedule", exact: true });
  if ((await schedule.count()) > 0) await schedule.first().click();
  expect((await saved).status()).toBe(200);

  await expect(bar(page, undated.key)).toBeVisible({ timeout: 20000 });
});

test("clicking a bar opens its issue in the drawer; Enter does too (P-3, P-15)", async ({ page }) => {
  const name = `CAL open ${Date.now()}`;
  const { projectId, dated } = await calendarWith(page, name);
  await bar(page, dated.key).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/calendar\\?.*issue=${dated.key}`), {
    timeout: 20000,
  });
  await expect(page.getByRole("dialog").getByText(`${name} dated`).first()).toBeVisible({
    timeout: 20000,
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 20000 });

  await bar(page, dated.key).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`issue=${dated.key}`), { timeout: 20000 });
});

test("a bar names its assignee, or says it is unassigned (BR-22)", async ({ page }) => {
  const name = `CAL who ${Date.now()}`;
  const { projectId, dated } = await calendarWith(page, name);
  await expect(bar(page, dated.key)).toHaveAccessibleName(/, unassigned$/, { timeout: 20000 });

  const me = (await (await page.request.get("/api/users/me")).json()) as { id: string; name: string };
  const assigned = await makeIssue(page, projectId, `${name} mine`, today());
  const current = (await (await page.request.get(`/api/issues/${assigned.id}`)).json()) as { version: number };
  const res = await page.request.patch(`/api/issues/${assigned.id}`, {
    data: { assigneeId: me.id, expectedVersion: current.version },
  });
  expect(res.status(), await res.text()).toBe(200);
  await page.reload();
  await expect(bar(page, assigned.key)).toHaveAccessibleName(new RegExp(`, assigned to ${me.name}$`), {
    timeout: 20000,
  });
  await expect(bar(page, assigned.key)).toHaveAttribute("title", new RegExp(`· ${me.name}$`));
});

test("Next, Previous and Today move between months", async ({ page }) => {
  const name = `CAL nav ${Date.now()}`;
  const { dated } = await calendarWith(page, name);
  await expect(bar(page, dated.key)).toBeVisible({ timeout: 20000 });

  const thisMonth = new Date().toLocaleDateString("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const title = page.getByRole("heading", { name: thisMonth });
  await expect(title).toBeVisible();

  // Two months ahead: next month's grid can open with this month's last days
  // (Monday 28 December is on January 2027's first row), so today's bar may
  // rightly still show one month on.
  await page.getByRole("button", { name: "Next" }).click();
  await expect(title).toHaveCount(0);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(bar(page, dated.key)).toHaveCount(0);

  await page.getByRole("button", { name: "Previous" }).click();
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(title).toBeVisible();

  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Today" }).click();
  await expect(title).toBeVisible();
  await expect(bar(page, dated.key)).toBeVisible();
});

test("Week shows the issue due today, and Month comes back", async ({ page }) => {
  const name = `CAL week ${Date.now()}`;
  const { dated } = await calendarWith(page, name);
  await expect(bar(page, dated.key)).toBeVisible({ timeout: 20000 });

  for (const mode of ["Week", "Month"]) {
    await page.getByRole("radio", { name: mode }).click();
    await expect(page.getByRole("radio", { name: mode })).toHaveAttribute("aria-checked", "true");
    await expect(bar(page, dated.key)).toBeVisible();
  }
});

// ADR-0095: "today" is the organization's day, not the browser's. A browser
// 14 hours ahead of UTC is on tomorrow for most of the day (and on next week
// late every Sunday); the week the calendar opens on must still hold the issue
// due on the organization's today.
test.describe("in a browser far from the organization's zone", () => {
  test.use({ timezoneId: "Pacific/Kiritimati" });

  test("Week opens on the organization's week", async ({ page }) => {
    const name = `CAL tz ${Date.now()}`;
    const { dated } = await calendarWith(page, name);
    await page.getByRole("radio", { name: "Week" }).click();
    await expect(bar(page, dated.key)).toBeVisible({ timeout: 20000 });
  });
});
