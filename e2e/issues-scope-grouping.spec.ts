import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// RP-21 (ADR-0098): a Delivery number opens a list holding exactly that
// number, for someone who is a member of none of the projects counted.
// FILT-12 (ADR-0099): Home's "Due today by assignee" opens the Issues
// workspace grouped by person, and a saved view keeps the grouping.

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function switchUser(page: Page, email: string) {
  await page.context().clearCookies();
  await signInAs(page, email);
}

test("a non-member's Delivery number opens a list of exactly that many issues, read-only", async ({ page }) => {
  // Kavya makes a project the outsider is not in, with one open issue.
  await signInAs(page, DEMO_USERS.lead);
  const stamp = Date.now();
  const key = ("S" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `Scope ${stamp}`, key);
  const created = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title: `Counted ${stamp}`, priority: "MEDIUM" },
  });
  expect(created.status(), await created.text()).toBe(201);
  const issue = (await created.json()) as { id: string; version: number };

  await switchUser(page, DEMO_USERS.outsider);
  await page.goto("/reports/delivery");
  // No "list may be shorter" note any more.
  await expect(page.getByRole("note")).toHaveCount(0);
  // "Open now" — the tile's number is its link; the rollup's Open total shares it.
  const open = page.locator('a[href="/issues?openOnly=true&scope=all"]').first();
  await expect(open).toBeVisible({ timeout: 20000 });
  await open.click();
  await page.waitForURL(/scope=all/);

  await expect(page.getByText("All active projects", { exact: true })).toBeVisible();
  const row = page.getByRole("row", { name: new RegExp(`Counted ${stamp}`) });
  await page.getByRole("searchbox", { name: "Search by title or key" }).fill(`Counted ${stamp}`);
  await expect(row).toBeVisible({ timeout: 15000 });
  // Read, not edit: the outsider isn't a member of Kavya's project.
  await expect(row.getByRole("checkbox", { name: /is view only/ })).toBeDisabled();

  // The number and the list agree (other specs may add issues meanwhile, so
  // both are read together until they settle).
  await expect
    .poll(async () => {
      const [delivery, list] = await Promise.all([
        page.request.get("/api/reports/delivery").then((r) => r.json() as Promise<{ totals: { open: number } }>),
        page.request.get("/api/issues?openOnly=true&scope=all&take=1").then((r) => r.json() as Promise<{ totalCount: number }>),
      ]);
      return list.totalCount - delivery.totals.open;
    }, { timeout: 15000 })
    .toBe(0);

  // Membership still governs writes: the server refuses the edit.
  const refused = await page.request.patch(`/api/issues/${issue.id}`, {
    data: { priority: "HIGH", expectedVersion: issue.version },
  });
  expect(refused.status()).toBe(403);

  // Clearing the chip returns to the outsider's own projects.
  await page.getByRole("button", { name: "Remove All active projects" }).click();
  await expect(page).not.toHaveURL(/scope=all/);
  await expect(row).toHaveCount(0);
});

test("Home's Due today by assignee opens the Issues list grouped by person, and a view keeps the grouping", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const stamp = Date.now();
  const key = ("G" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `Grouped ${stamp}`, key);
  const me = (await (await page.request.get("/api/users/me")).json()) as { id: string; name: string };
  for (const assigneeId of [me.id, null]) {
    const res = await page.request.post(`/api/projects/${projectId}/issues`, {
      data: { type: "TASK", title: `Due ${stamp} ${assigneeId ? "mine" : "nobody"}`, priority: "MEDIUM", dueDate: `${today()}T00:00:00.000Z`, assigneeId },
    });
    expect(res.status(), await res.text()).toBe(201);
  }

  await page.goto("/home");
  const upcoming = page.getByRole("region", { name: "Upcoming · 14 days" });
  const link = upcoming.getByRole("link", { name: "Due today by assignee" });
  await expect(link).toHaveAttribute("href", "/issues?due=TODAY&openOnly=true&group=assignee");
  await link.click();
  await page.waitForURL(/group=assignee/);

  await expect(page.getByRole("button", { name: /Group: Assignee/ })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search by title or key" }).fill(`Due ${stamp}`);
  await expect(page.getByRole("rowgroup", { name: new RegExp(`^${me.name}, \\d+ issues?$`) })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("rowgroup", { name: /^Unassigned, \d+ issues?$/ })).toBeVisible();

  // Save it; reopening the view restores the grouping.
  const name = `By whom ${stamp}`;
  let viewId: string | null = null;
  try {
    await page.getByRole("button", { name: "Save view" }).click();
    const dialog = page.getByRole("dialog", { name: "Save as new view" });
    await expect(dialog.getByText("Grouped by assignee")).toBeVisible();
    await dialog.getByLabel(/^Name/).fill(name);
    await dialog.getByRole("button", { name: "Save view" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    viewId = new URL(page.url()).searchParams.get("view");
    expect(viewId).toBeTruthy();

    await page.goto("/issues");
    await expect(page.getByRole("button", { name: /Group: None/ })).toBeVisible({ timeout: 20000 });
    await page.goto(`/issues?view=${viewId}`);
    await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("button", { name: /Group: Assignee/ })).toBeVisible();
    await expect(page).toHaveURL(/group=assignee/);
  } finally {
    if (viewId) await page.request.delete(`/api/saved-views/${viewId}`);
  }
});

// FILT-14: "Show more groups" reads the next batch after the groups on screen,
// in the same order, on both Issues pages. Priority has five groups, so an
// offset of three leaves the last two.
test("the next batch of groups starts after the ones shown, in the same order", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const stamp = Date.now();
  const key = ("B" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `Batches ${stamp}`, key);
  for (const priority of ["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"]) {
    const res = await page.request.post(`/api/projects/${projectId}/issues`, {
      data: { type: "TASK", title: `Batch ${stamp} ${priority}`, priority },
    });
    expect(res.status(), await res.text()).toBe(201);
  }
  type Batch = { groups: { key: string | null; total: number }[]; more: number };

  const project = (await (await page.request.get(`/api/projects/${projectId}/issues/groups?group=priority&groupOffset=3`)).json()) as Batch & { total: number };
  expect(project.groups.map((g) => g.key)).toEqual(["LOW", "LOWEST"]);
  expect(project).toMatchObject({ more: 0, total: 5 });

  const workspace = (await (
    await page.request.get(`/api/issues/groups?by=priority&projectIds=${projectId}&groupOffset=3`)
  ).json()) as Batch;
  expect(workspace.groups.map((g) => [g.key, g.total])).toEqual([
    ["LOW", 1],
    ["LOWEST", 1],
  ]);
  expect(workspace.more).toBe(0);
});

// FILT-30: with a search on, the workspace reads its groups ten at a time;
// under ten groups that is one batch holding exactly the groups, totals and
// rows of the matching issues. PERF-28: under the count cap the project count
// is still read.
test("a grouped search returns the matching issues' groups in one batch, with the project count", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const stamp = Date.now();
  const key = ("G" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `Grouped search ${stamp}`, key);
  for (const [title, priority] of [
    [`Needle ${stamp} a`, "HIGH"],
    [`Needle ${stamp} b`, "HIGH"],
    [`Needle ${stamp} c`, "LOW"],
    [`Hay ${stamp}`, "HIGHEST"],
  ]) {
    const res = await page.request.post(`/api/projects/${projectId}/issues`, { data: { type: "TASK", title, priority } });
    expect(res.status(), await res.text()).toBe(201);
  }
  type Grouped = { groups: { key: string | null; total: number; items: unknown[] }[]; more: number; projectsMatched: number | null; totalCount: number };
  const res = await page.request.get(`/api/issues/groups?by=priority&projectIds=${projectId}&search=${encodeURIComponent(`Needle ${stamp}`)}`);
  expect(res.status(), await res.text()).toBe(200);
  const grouped = (await res.json()) as Grouped;
  expect(grouped.groups.map((g) => [g.key, g.total, g.items.length])).toEqual([
    ["HIGH", 2, 2],
    ["LOW", 1, 1],
  ]);
  expect(grouped).toMatchObject({ more: 0, totalCount: 3, projectsMatched: 1 });
});
