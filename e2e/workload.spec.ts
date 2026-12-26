import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Workload (21_workload.md). The seed has no teams, so each test builds one
// through the admin API. These pin behaviour, not looks, so they hold across
// the Stitch 18–19 restyle.

async function userId(page: Page, email: string): Promise<string> {
  const res = await page.request.get(`/api/admin/users?q=${encodeURIComponent(email)}`);
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { data: { id: string; email: string }[] };
  const found = body.data.find((u) => u.email === email);
  expect(found, email).toBeTruthy();
  return found!.id;
}

/** A team holding the lead and the member, as the admin. */
async function makeTeam(page: Page): Promise<{ id: string; name: string; leadId: string; memberId: string }> {
  const name = `Squad ${Date.now()}`;
  const res = await page.request.post("/api/admin/teams", { data: { name } });
  expect(res.ok(), `create team: ${res.status()}`).toBe(true);
  const team = (await res.json()) as { id: string };
  const leadId = await userId(page, DEMO_USERS.lead);
  const memberId = await userId(page, DEMO_USERS.member);
  for (const id of [leadId, memberId]) {
    const add = await page.request.post(`/api/admin/teams/${team.id}/members`, { data: { userId: id } });
    expect(add.ok(), `add member: ${add.status()}`).toBe(true);
  }
  return { id: team.id, name, leadId, memberId };
}

test("the overview shows the chosen team's people and switches to By week", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  const team = await makeTeam(page);
  const api = (await (await page.request.get(`/api/workload?teamId=${team.id}`)).json()) as {
    totals: { people: number; openIssues: number; unestimated: number };
  };
  expect(api.totals.people).toBe(2);

  await page.goto(`/workload?teamId=${team.id}`);
  await expect(page.getByRole("heading", { name: "Workload", level: 1 })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(`${team.name} · 2 people`).first()).toBeVisible();
  await expect(page.getByText("People", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(String(api.totals.openIssues), { exact: true }).first()).toBeVisible();
  // "View unestimated" must open this team's issues, not the whole org's (ADR-0073 §1).
  if (api.totals.unestimated > 0) {
    await expect(page.getByRole("link", { name: /View unestimated/ })).toHaveAttribute(
      "href",
      new RegExp(`teamId=${team.id}&hasEstimate=false&openOnly=true`),
    );
  }

  await page.getByRole("radio", { name: "By week" }).click();
  await expect(page.getByRole("heading", { name: "Demand by week" })).toBeVisible();
  await expect(page.getByRole("table").first()).toBeVisible();
});

test("Project balance lists the team's projects as a table", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  const team = await makeTeam(page);
  const api = (await (await page.request.get(`/api/workload?teamId=${team.id}`)).json()) as {
    projects: { key: string }[];
  };

  await page.goto(`/workload/projects?teamId=${team.id}`);
  await expect(page.getByRole("heading", { name: "Project balance", level: 1 })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(`${team.name} · 2 people`).first()).toBeVisible();
  if (api.projects.length > 0) {
    const table = page.getByRole("table", { name: "Project balance" });
    await expect(table.getByText(api.projects[0]!.key, { exact: true })).toBeVisible();
  } else {
    await expect(page.getByText("Nobody on this team has an open issue in any project.")).toBeVisible();
  }
});

test("All people lists every member and a person's link opens their row", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  const team = await makeTeam(page);

  await page.goto(`/workload/people?teamId=${team.id}&person=${team.memberId}`);
  await expect(page.getByRole("heading", { name: "All people" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Kavya Iyer").first()).toBeVisible();
  await expect(page.getByText("Ananya Reddy").first()).toBeVisible();
  // The deep-linked person is open: their issues load, or they have none.
  await expect(
    page.getByText("No open issues.").or(page.locator('a[href*="/issues/"]')).first(),
  ).toBeVisible({ timeout: 15000 });
});

test("someone who manages no team and leads no project is told so", async ({ page }) => {
  // The outsider: other specs create projects as the member, which makes them
  // a lead with a project view (BR-17), so the member is not "nobody" here.
  await signInAs(page, DEMO_USERS.outsider);
  const api = (await (await page.request.get("/api/workload")).json()) as {
    teams: unknown[];
    ledProjects: unknown[];
  };
  expect(api.teams).toHaveLength(0);
  expect(api.ledProjects).toHaveLength(0);
  await page.goto("/workload");
  // Scoped to #main: during streaming a second copy can briefly sit outside it.
  await expect(
    page.locator("#main").getByText("You don't manage a team or lead a project yet"),
  ).toBeVisible({ timeout: 15000 });
});

// 21_workload BR-17: a project lead without a team gets their project's view.
test("a project lead with no team sees their project's workload, labelled as that project's", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const api = (await (await page.request.get("/api/workload")).json()) as {
    teams: unknown[];
    ledProjects: { id: string; name: string }[];
    selectedProjectId: string | null;
  };
  test.skip(api.teams.length > 0, "the lead manages a team in this database");
  expect(api.ledProjects.length).toBeGreaterThan(0);
  // Other specs create projects as the lead; the default is the largest led
  // project (BR-17), so name whichever was selected.
  const selected = api.ledProjects.find((p) => p.id === api.selectedProjectId);
  expect(selected).toBeDefined();

  await page.goto("/workload");
  await expect(
    page.locator("#main").getByText("Open work in this project only; their total across projects may be higher."),
  ).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(`${selected!.name} (project)`).first()).toBeVisible();
  // Their own sidebar now offers the page.
  await expect(page.getByRole("link", { name: "Workload" }).first()).toBeVisible();
});

// 21_workload BR-18: the work filter narrows to active sprints and says so.
test("the Active sprints filter narrows the page and says so", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  const team = await makeTeam(page);
  const res = await page.request.get(`/api/workload?teamId=${team.id}&sprint=active`);
  expect(res.ok()).toBe(true);
  expect(((await res.json()) as { sprint: string | null }).sprint).toBe("active");
  expect((await page.request.get(`/api/workload?teamId=${team.id}&projectId=x`)).status()).toBe(422);

  await page.goto(`/workload?teamId=${team.id}&sprint=active`);
  await expect(page.getByRole("heading", { name: "Workload", level: 1 })).toBeVisible({ timeout: 15000 });
  // Scoped to #main: during streaming a second copy can briefly sit outside it.
  await expect(
    page.locator("#main").getByText("Counting only work in active sprints.", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Work: Active sprints" })).toBeVisible();
});

// Audit A-15: a project row opens what it counts — the team's open work there.
test("a Project balance row opens the team's open issues in that project", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  const team = await makeTeam(page);
  const api = (await (await page.request.get(`/api/workload?teamId=${team.id}`)).json()) as {
    projects: { projectId: string; name: string }[];
  };
  test.skip(api.projects.length === 0, "the team carries no open work in the seed");
  const first = api.projects[0]!;

  await page.goto(`/workload/projects?teamId=${team.id}`);
  const link = page.getByRole("table", { name: "Project balance" }).getByRole("link", { name: new RegExp(first.name) }).first();
  await expect(link).toHaveAttribute(
    "href",
    `/projects/${first.projectId}/issues?openOnly=true&teamId=${team.id}&group=none`,
    { timeout: 15000 },
  );
  await link.click();
  await page.waitForURL(new RegExp(`/projects/${first.projectId}/issues\\?openOnly=true&teamId=${team.id}`));
});
