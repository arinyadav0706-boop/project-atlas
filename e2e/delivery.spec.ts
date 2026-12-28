import { test, expect } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// The Delivery page (11_reports BR-10, ADR-0092): every member, every active
// project; each number opens the list it counts. Kavya is LEAD of any project
// she creates.

function utcMonday(offsetWeeks = 0): string {
  const now = new Date();
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monday = new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * 86_400_000 + offsetWeeks * 7 * 86_400_000);
  return monday.toISOString().slice(0, 10);
}

test("a finished issue shows on Delivery and opens its list", async ({ page }) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const stamp = Date.now();
  const key = ("D" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `Delivery ${stamp}`, key);

  // One issue straight to Done, one left open.
  const created = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title: `Delivered ${stamp}`, priority: "MEDIUM" },
  });
  expect(created.status(), await created.text()).toBe(201);
  const issue = (await created.json()) as { id: string; version: number };
  const open = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title: `Still open ${stamp}`, priority: "MEDIUM" },
  });
  expect(open.status(), await open.text()).toBe(201);
  const workflow = (await (await page.request.get(`/api/projects/${projectId}/statuses`)).json()) as {
    statuses: { id: string; category: string }[];
  };
  const done = workflow.statuses.find((s) => s.category === "DONE")!;
  const moved = await page.request.post(`/api/issues/${issue.id}/transition`, {
    data: { statusId: done.id, expectedVersion: issue.version },
  });
  expect(moved.ok(), await moved.text()).toBe(true);

  // The API answers for the same scope, and refuses a range it doesn't offer.
  const api = await page.request.get(`/api/reports/delivery?projectId=${projectId}`);
  expect(api.ok(), await api.text()).toBe(true);
  const body = (await api.json()) as { throughput: { total: number }; totals: { open: number; done: number } };
  expect(body.throughput.total).toBe(1);
  expect(body.totals).toMatchObject({ open: 1, done: 1 });
  expect((await page.request.get("/api/reports/delivery?weeks=52")).status()).toBe(422);

  // Everyone has the sidebar link.
  await page.goto("/home");
  const sidebar = page.getByRole("navigation", { name: "Main" });
  await sidebar.getByRole("link", { name: "Delivery", exact: true }).click();
  await page.waitForURL(/\/reports\/delivery/);
  await expect(page.getByRole("heading", { level: 1, name: "Delivery" })).toBeVisible();

  await page.goto(`/reports/delivery?projectId=${projectId}`);
  // A mouse left over the sidebar widens it over the page's left edge; park it
  // on the content, as a person reaching for a figure would.
  await page.mouse.move(900, 500);
  const finished = page.getByRole("link", { name: "1", exact: true }).first();
  const from = utcMonday(-11);
  const to = new Date(new Date(`${utcMonday()}T00:00:00Z`).getTime() + 6 * 86_400_000).toISOString().slice(0, 10);
  await expect(finished).toHaveAttribute(
    "href",
    `/projects/${projectId}/issues?completedFrom=${from}&completedTo=${to}&group=none`,
  );

  // The rollup's project row: one open To do, one done.
  const rollup = page.getByRole("region", { name: "Status rollup" });
  const row = rollup.getByRole("row", { name: new RegExp(key) });
  await expect(row.getByRole("link", { name: "1", exact: true }).first()).toHaveAttribute("href", `/projects/${projectId}/issues?status=TODO`);

  // The week table carries the same link for the keyboard.
  // By keyboard, as this table is for keyboard users; a pointer click can land
  // on the sidebar, which widens under a mouse left over it.
  await page.getByRole("button", { name: "Show the weeks as a table" }).press("Enter");
  const thisWeek = page.getByRole("table", { name: "Throughput and cycle time per week" }).getByRole("row").nth(1);
  await expect(thisWeek.getByRole("link", { name: "1", exact: true })).toHaveAttribute(
    "href",
    `/projects/${projectId}/issues?completedFrom=${utcMonday()}&completedTo=${to}&group=none`,
  );

  // The list it opens holds the finished issue, and its header says 1 too.
  const header = page.locator('h2:text-is("Issues") + span');
  await finished.click();
  await page.waitForURL(/completedFrom=/);
  await expect(page.getByText(`Delivered ${stamp}`)).toBeVisible({ timeout: 15000 });
  await expect(header).toHaveText("1");

  // The rollup's To do 1 opens a list that adds up to 1: no Done group, no
  // header counting the finished issue (04_issues BR-10).
  await page.goto(`/reports/delivery?projectId=${projectId}`);
  await page.mouse.move(900, 500);
  await page
    .getByRole("region", { name: "Status rollup" })
    .getByRole("row", { name: new RegExp(key) })
    .getByRole("link", { name: "1", exact: true })
    .first()
    .press("Enter");
  await page.waitForURL(/status=TODO/);
  await expect(page.getByText(`Still open ${stamp}`)).toBeVisible({ timeout: 15000 });
  await expect(header).toHaveText("1");
  await expect(page.getByText(`Delivered ${stamp}`)).toHaveCount(0);

  // The flat list under Open / Done: the header and the pager are the rows'.
  for (const [query, title] of [
    ["openOnly=true&group=none", `Still open ${stamp}`],
    ["status=DONE&group=none", `Delivered ${stamp}`],
  ] as const) {
    await page.goto(`/projects/${projectId}/issues?${query}`);
    // Exactly one row once the page settles: a streamed render can show the
    // row twice for an instant, and a lasting duplicate must still fail here.
    await expect(page.getByText(title)).toHaveCount(1, { timeout: 15000 });
    await expect(header).toHaveText("1");
    // Every row is on screen, so there is no "Showing 1–1 of 2" pager.
    await expect(page.getByText(/^Showing \d/)).toHaveCount(0);
  }
});

test("the range and team filters live in the URL", async ({ page }) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  await page.goto("/reports/delivery");
  await page.getByRole("radio", { name: "4 weeks" }).click();
  await page.waitForURL(/weeks=4/);
  await expect(page.getByText("Finished · last 4 weeks")).toBeVisible();
});

// RP-22: the rollup's No team row opens the list it counts. Teams are built
// by other specs, so the assignee is whoever the directory says is in none.
test("the No team row opens its own list", async ({ page }) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const stamp = Date.now();
  const key = ("N" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `No team ${stamp}`, key);

  const people = (await (await page.request.get("/api/people?limit=50")).json()) as {
    items: { id: string; email: string; team: { id: string } | null }[];
  };
  const loner = people.items.find((p) => p.team === null);
  expect(loner, "someone in no team").toBeTruthy();
  const added = await page.request.post(`/api/projects/${projectId}/members`, {
    data: { email: loner!.email, role: "MEMBER" },
  });
  expect([201, 409]).toContain(added.status());
  const created = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title: `Nobody's team ${stamp}`, priority: "MEDIUM", assigneeId: loner!.id },
  });
  expect(created.status(), await created.text()).toBe(201);

  await page.goto(`/reports/delivery?projectId=${projectId}`);
  await page.mouse.move(900, 500);
  const rollup = page.getByRole("region", { name: "Status rollup" });
  await rollup.getByRole("radio", { name: "By team" }).click();
  const row = rollup.getByRole("row", { name: /No team/ });
  const openLink = row.getByRole("link", { name: "1", exact: true }).last();
  await expect(openLink).toHaveAttribute("href", `/projects/${projectId}/issues?openOnly=true&noTeam=true`);
  await openLink.press("Enter");
  await page.waitForURL(/noTeam=true/);
  await expect(page.getByText(`Nobody's team ${stamp}`)).toHaveCount(1, { timeout: 15000 });
  await expect(page.locator('h2:text-is("Issues") + span')).toHaveText("1");
  await expect(page.getByRole("button", { name: "Remove Team: No team" })).toBeVisible();
});

// FILT-25: Delivery's team row inside one project opens the project's Issues
// page filtered by team; the filter shows as a chip naming the team, and
// clearing it drops the team from the URL.
test("a team filter on a project's Issues page shows as a clearable chip", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  const stamp = Date.now();
  const name = `Chip team ${stamp}`;
  const res = await page.request.post("/api/admin/teams", { data: { name } });
  expect(res.ok(), `create team: ${res.status()}`).toBe(true);
  const team = (await res.json()) as { id: string };
  const projectId = await createProject(page, `Team chip ${stamp}`, ("T" + stamp.toString(36).toUpperCase()).slice(0, 10));

  await page.goto(`/projects/${projectId}/issues?teamId=${team.id}`);
  const remove = page.getByRole("button", { name: `Remove Team: ${name}` });
  await expect(remove).toBeVisible();
  await remove.click();
  await page.waitForURL((url) => !url.searchParams.has("teamId"));
  await expect(page.getByRole("button", { name: `Remove Team: ${name}` })).toHaveCount(0);
});
