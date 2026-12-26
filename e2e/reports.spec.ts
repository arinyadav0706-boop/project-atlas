import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";

// Reports tab (11_reports v3.0, Stitch 16/16b, ADR-0066). Kavya is LEAD of
// any project she creates. Seeded password: Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

async function createIssue(page: Page, title: string) {
  await page.getByRole("button", { name: "Create issue" }).first().click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15000 });
}

test("a new project's Reports: KPI strip, Work flow and the 16b empty states", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  const stamp = Date.now();
  const key = ("R" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `Reports ${stamp}`, key);
  await createIssue(page, `Report seed ${stamp}`);

  // A planned sprint with dates: the burndown names it and its start (16b).
  const created = await page.request.post(`/api/projects/${projectId}/sprints`, { data: { name: "Sprint 1" } });
  expect(created.status(), await created.text()).toBe(201);
  const { id: sprintId } = (await created.json()) as { id: string };
  const dated = await page.request.patch(`/api/sprints/${sprintId}`, {
    data: { startDate: "2030-12-02T00:00:00.000Z", endDate: "2030-12-13T00:00:00.000Z" },
  });
  expect(dated.ok(), await dated.text()).toBe(true);

  await page.getByRole("link", { name: /^Reports$/ }).click();
  await page.waitForURL(/\/reports/);

  await expect(page.getByText("Sprint 1 · planned · starts Mon Dec 2")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Sprint 1 hasn't started")).toBeVisible();
  await expect(page.getByText(/The burndown begins on the sprint's start date, Mon Dec 2/)).toBeVisible();
  await expect(page.getByText("Starts Mon Dec 2", { exact: true })).toBeVisible();
  await expect(page.getByText("No completed sprints yet")).toBeVisible();
  await expect(page.getByText("Not enough data")).toBeVisible();

  // Status breakdown and the Open issues tile count the issue we created.
  const status = page.getByRole("region", { name: "Status breakdown" });
  await expect(status.getByRole("listitem").filter({ hasText: "To do" })).toContainText("1100%");
  await expect(page.getByText("of 1 · 0 done")).toBeVisible();

  // Work flow: one task, never started, in To do — the same numbers as a table.
  const flow = page.getByRole("region", { name: "Work flow" });
  await expect(flow.getByText("1 live issues, Done included")).toBeVisible();
  await flow.getByRole("button", { name: "View as table" }).click();
  const table = flow.getByRole("table", { name: /Work flow by type/ });
  const task = table.getByRole("row", { name: /^Task/ });
  await expect(task.getByRole("cell")).toHaveText(["1", "1", "0", "0", "1", "0", "0", "0"]);
  await flow.getByRole("button", { name: "View as chart" }).click();

  // Each card's ⋯ opens the Issues list on the card's question (11_reports UI).
  await page.getByRole("button", { name: "Sprint burndown options" }).click();
  await expect(page.getByRole("menuitem", { name: "Open sprint in Issues" })).toHaveAttribute(
    "href",
    `/projects/${projectId}/issues?sprintId=${sprintId}`,
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Cycle time options" }).click();
  // Exactly the window's finished issues: the last 30 UTC days, today included (RP-5).
  const utcDay = (offset: number) => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset)).toISOString().slice(0, 10);
  };
  await expect(page.getByRole("menuitem", { name: "Open the 0 issues done in the last 30 days" })).toHaveAttribute(
    "href",
    `/projects/${projectId}/issues?completedFrom=${utcDay(-29)}&completedTo=${utcDay(0)}&sort=UPDATED_DESC&group=none`,
  );
  await page.keyboard.press("Escape");

  // A stage node opens the issue list filtered to that stage.
  await flow.getByRole("link", { name: /^To do: 1 issues/ }).click();
  await page.waitForURL(/\/issues\?status=TODO/);
});

test("velocity, status and cycle time open the issues they count (A-9, A-10, A-11, A-18)", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  const stamp = Date.now();
  const key = ("V" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `Velocity ${stamp}`, key);

  // One sprint, run and completed with one issue Done in it — straight from
  // To do, so cycle time has a done issue it cannot measure.
  const sprint = await page.request.post(`/api/projects/${projectId}/sprints`, { data: { name: "Sprint V" } });
  const { id: sprintId } = (await sprint.json()) as { id: string };
  const today = new Date();
  const day = (d: number) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + d)).toISOString();
  expect((await page.request.patch(`/api/sprints/${sprintId}`, { data: { startDate: day(-7), endDate: day(7) } })).ok()).toBe(true);
  const created = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title: `Velocity issue ${stamp}`, priority: "MEDIUM", sprintId },
  });
  expect(created.status(), await created.text()).toBe(201);
  const issue = (await created.json()) as { id: string; version: number };
  const workflow = (await (await page.request.get(`/api/projects/${projectId}/statuses`)).json()) as {
    statuses: { id: string; category: string }[];
  };
  const done = workflow.statuses.find((s) => s.category === "DONE")!;
  const moved = await page.request.post(`/api/issues/${issue.id}/transition`, {
    data: { statusId: done.id, expectedVersion: issue.version },
  });
  expect(moved.ok(), await moved.text()).toBe(true);
  expect((await page.request.post(`/api/sprints/${sprintId}/start`)).ok()).toBe(true);
  const completed = await page.request.post(`/api/sprints/${sprintId}/complete`, { data: {} });
  expect(completed.ok(), await completed.text()).toBe(true);

  await page.goto(`/projects/${projectId}/reports`);
  const doneInSprint = `/projects/${projectId}/issues?sprintId=${sprintId}&status=DONE&group=none`;

  // The ⋯ lists each sprint's done issues — not every done issue (A-9).
  await page.getByRole("button", { name: "Velocity options" }).click({ timeout: 15000 });
  await expect(page.getByRole("menuitem", { name: "Sprint V · done issues" })).toHaveAttribute("href", doneInSprint);
  await page.keyboard.press("Escape");

  // A click in the bar's column opens the same list (A-17).
  const chart = page.getByRole("region", { name: "Velocity" }).locator("canvas");
  await expect(chart).toBeVisible();
  const box = (await chart.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.6);
  await page.waitForURL((url) => url.pathname.endsWith("/issues") && url.searchParams.get("sprintId") === sprintId);
  expect(new URL(page.url()).searchParams.get("status")).toBe("DONE");
  await page.goBack();

  // Cycle time says why it has no number (A-10), and its ⋯ opens that issue.
  await expect(page.getByText(/1 issue reached Done in the last 30 days, but none has a recorded move into In Progress/)).toBeVisible({
    timeout: 15000,
  });
  await page.getByRole("button", { name: "Cycle time options" }).click();
  await expect(page.getByRole("menuitem", { name: "Open the 1 issue done in the last 30 days (0 measured)" })).toBeVisible();
  await page.keyboard.press("Escape");

  // A status legend row opens that status (A-11).
  const status = page.getByRole("region", { name: "Status breakdown" });
  await expect(status.getByRole("link", { name: /^Done: 1 issues/ })).toHaveAttribute(
    "href",
    `/projects/${projectId}/issues?status=DONE&group=none`,
  );

  // A Work flow type node takes a real pointer click (A-18).
  await page.getByRole("region", { name: "Work flow" }).getByRole("link", { name: /^Task: 1 issues/ }).click();
  await page.waitForURL(/\/issues\?.*type=TASK/);
});

test("a completed sprint shows what it committed and what carried over (ADR-0091)", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  const stamp = Date.now();
  const key = ("C" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `Carry ${stamp}`, key);

  const sprint = await page.request.post(`/api/projects/${projectId}/sprints`, { data: { name: "Sprint C" } });
  const { id: sprintId } = (await sprint.json()) as { id: string };
  const today = new Date();
  const day = (d: number) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + d)).toISOString();
  expect((await page.request.patch(`/api/sprints/${sprintId}`, { data: { startDate: day(-3), endDate: day(7) } })).ok()).toBe(true);
  const create = async (title: string, storyPoints: number) => {
    const res = await page.request.post(`/api/projects/${projectId}/issues`, {
      data: { type: "TASK", title, priority: "MEDIUM", sprintId, storyPoints },
    });
    expect(res.status(), await res.text()).toBe(201);
    return (await res.json()) as { id: string; version: number };
  };
  const finished = await create(`Finished ${stamp}`, 3);
  await create(`Unfinished ${stamp}`, 10);
  expect((await page.request.post(`/api/sprints/${sprintId}/start`)).ok()).toBe(true);
  const workflow = (await (await page.request.get(`/api/projects/${projectId}/statuses`)).json()) as {
    statuses: { id: string; category: string }[];
  };
  const done = workflow.statuses.find((s) => s.category === "DONE")!;
  const moved = await page.request.post(`/api/issues/${finished.id}/transition`, {
    data: { statusId: done.id, expectedVersion: finished.version },
  });
  expect(moved.ok(), await moved.text()).toBe(true);
  expect((await page.request.post(`/api/sprints/${sprintId}/complete`, { data: {} })).ok()).toBe(true);

  // The API: 13 committed, 3 completed, 10 carried over — not "3 pts, burned to 0".
  const velocity = (await (await page.request.get(`/api/projects/${projectId}/reports/velocity`)).json()) as {
    data: { sprints: Record<string, unknown>[] };
  };
  expect(velocity.data.sprints[0]).toMatchObject({
    points: 3,
    committedPoints: 13,
    carriedOverPoints: 10,
  });

  await page.goto(`/projects/${projectId}/reports`);
  const burndown = page.getByRole("region", { name: "Sprint burndown" });
  await expect(burndown.getByText(/13 pts committed · 10 pts carried over/)).toBeVisible({ timeout: 15000 });
  await expect(burndown.getByText(/Starts from the scope committed at sprint start/)).toBeVisible();
  const velocityCard = page.getByRole("region", { name: "Velocity" });
  await expect(velocityCard.getByText(/outlined = committed: 3 of 13 pts done, 10 carried over/)).toBeVisible();
});
