import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Home's Team load (02_home BR-28, ADR-0100). Other specs create projects,
// issues and teams as the demo users, so nothing here relies on a count: it
// pins who gets the panel, that it shows Workload's default team, and where
// its links go.

async function userId(page: Page, email: string): Promise<string> {
  const res = await page.request.get(`/api/admin/users?q=${encodeURIComponent(email)}`);
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { data: { id: string; email: string }[] };
  const found = body.data.find((u) => u.email === email);
  expect(found, email).toBeTruthy();
  return found!.id;
}

// Timesheets expects the member to have no team manager, so a team built here
// must not outlive its test (as in my-team.spec.ts).
const madeTeams: string[] = [];
test.afterEach(async ({ page }) => {
  if (madeTeams.length === 0) return;
  await signInAs(page, DEMO_USERS.admin);
  for (const id of madeTeams.splice(0)) {
    const res = await page.request.delete(`/api/admin/teams/${id}`);
    expect(res.ok(), `delete team: ${res.status()}`).toBe(true);
  }
});

/** A team managed by the lead, holding the member and the viewer, as the admin. */
async function makeManagedTeam(page: Page): Promise<string> {
  await signInAs(page, DEMO_USERS.admin);
  const managerId = await userId(page, DEMO_USERS.lead);
  const res = await page.request.post("/api/admin/teams", { data: { name: `Load crew ${Date.now()}`, managerId } });
  expect(res.ok(), `create team: ${res.status()}`).toBe(true);
  const team = (await res.json()) as { id: string };
  madeTeams.push(team.id);
  for (const email of [DEMO_USERS.member, DEMO_USERS.viewer]) {
    const add = await page.request.post(`/api/admin/teams/${team.id}/members`, {
      data: { userId: await userId(page, email) },
    });
    expect(add.ok(), `add member: ${add.status()}`).toBe(true);
  }
  return team.id;
}

async function openHome(page: Page) {
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: /good (morning|afternoon|evening)/i })).toBeVisible({
    timeout: 20000,
  });
}

const teamLoad = (page: Page) => page.getByRole("region", { name: "Team load" });

/** The panel's structure and links, for the team Workload opens by default. */
async function expectPanelFor(page: Page) {
  const api = (await (await page.request.get("/api/workload")).json()) as { selectedTeamId: string | null };
  expect(api.selectedTeamId, "Workload has a default team").toBeTruthy();

  const panel = teamLoad(page);
  const viewAll = panel.getByRole("link", { name: "View workload ›" });
  await expect(viewAll).toBeVisible({ timeout: 20000 });
  // The same team Workload picks by default (21_workload BR-12).
  await expect(viewAll).toHaveAttribute("href", `/workload?teamId=${api.selectedTeamId}`);

  for (const band of ["Overloaded", "Balanced", "Has room"]) {
    await expect(panel.getByRole("group", { name: new RegExp(band) })).toBeVisible();
  }
  // Every name opens that person on Workload, inside the same team.
  const people = panel.locator('a[href^="/workload/people"]');
  const hrefs = await people.evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  for (const href of hrefs) {
    expect(href).toMatch(new RegExp(`^/workload/people\\?teamId=${api.selectedTeamId}(&person=[^&]+)?$`));
  }
  return { teamId: api.selectedTeamId!, viewAll };
}

test("a team manager sees their team's load, and its link opens that team on Workload", async ({ page }) => {
  const teamId = await makeManagedTeam(page);
  await signInAs(page, DEMO_USERS.lead);
  await openHome(page);

  const { teamId: shown, viewAll } = await expectPanelFor(page);
  // The lead manages only the team just built.
  expect(shown).toBe(teamId);
  const member = teamLoad(page).getByRole("link", { name: /Ananya Reddy/ });
  await expect(member).toHaveAttribute("href", new RegExp(`/workload/people\\?teamId=${teamId}&person=`));

  await viewAll.click();
  await expect(page).toHaveURL(new RegExp(`/workload\\?teamId=${teamId}`), { timeout: 20000 });
  await expect(page.getByRole("heading", { name: "Workload", level: 1 })).toBeVisible({ timeout: 15000 });
});

test("an org admin with MANAGE_TEAMS sees it, and Customize offers it", async ({ page }) => {
  await makeManagedTeam(page);
  await openHome(page);
  await expectPanelFor(page);

  await page.getByRole("button", { name: "Customize" }).click();
  const dialog = page.getByRole("dialog", { name: "Customize Home" });
  await expect(dialog.getByRole("checkbox", { name: "Team load" })).toBeChecked();
  await dialog.getByRole("button", { name: "Cancel" }).click();
});

test("a member gets no Team load, and Customize does not offer it", async ({ page }) => {
  await signInAs(page, DEMO_USERS.member);
  await openHome(page);
  await expect(page.getByRole("region", { name: "My work" })).toBeVisible({ timeout: 20000 });
  await expect(teamLoad(page)).toHaveCount(0);

  await page.getByRole("button", { name: "Customize" }).click();
  const dialog = page.getByRole("dialog", { name: "Customize Home" });
  await expect(dialog.getByRole("checkbox", { name: "Workload by status" })).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: "Team load" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
});
