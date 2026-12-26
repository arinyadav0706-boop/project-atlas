import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// My team (20_teams.md). The seed has no teams, so the admin builds one with
// the lead as its manager. These pin behaviour, not looks, so they hold across
// the Stitch 20 restyle.

async function userId(page: Page, email: string): Promise<string> {
  const res = await page.request.get(`/api/admin/users?q=${encodeURIComponent(email)}`);
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { data: { id: string; email: string }[] };
  const found = body.data.find((u) => u.email === email);
  expect(found, email).toBeTruthy();
  return found!.id;
}

// Timesheets expects the member to have no team manager (the org admin
// approves), so the team this spec builds must not outlive it.
const madeTeams: string[] = [];
test.afterEach(async ({ page }) => {
  if (madeTeams.length === 0) return;
  await signInAs(page, DEMO_USERS.admin);
  for (const id of madeTeams.splice(0)) {
    const res = await page.request.delete(`/api/admin/teams/${id}`);
    expect(res.ok(), `delete team: ${res.status()}`).toBe(true);
  }
});

/** A team managed by the lead, holding the member and the viewer. */
async function makeManagedTeam(page: Page): Promise<string> {
  const name = `Crew ${Date.now()}`;
  const managerId = await userId(page, DEMO_USERS.lead);
  const res = await page.request.post("/api/admin/teams", { data: { name, managerId } });
  expect(res.ok(), `create team: ${res.status()}`).toBe(true);
  const team = (await res.json()) as { id: string };
  madeTeams.push(team.id);
  for (const email of [DEMO_USERS.member, DEMO_USERS.viewer]) {
    const add = await page.request.post(`/api/admin/teams/${team.id}/members`, {
      data: { userId: await userId(page, email) },
    });
    expect(add.ok(), `add member: ${add.status()}`).toBe(true);
  }
  return name;
}

test("a manager sees their reports with email and team, and can search them", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  const teamName = await makeManagedTeam(page);

  await signInAs(page, DEMO_USERS.lead);
  await page.goto("/my-team");
  await expect(page.getByRole("heading", { name: "My team", level: 1 })).toBeVisible({ timeout: 15000 });
  const main = page.locator("#main");
  await expect(main.getByText("Ananya Reddy").first()).toBeVisible();
  await expect(main.getByText(DEMO_USERS.member).first()).toBeVisible();
  await expect(main.getByText(DEMO_USERS.viewer).first()).toBeVisible();
  await expect(main.getByText(teamName).first()).toBeVisible();
  // The manager is not their own report.
  await expect(main.getByText(DEMO_USERS.lead)).toHaveCount(0);

  await main.getByPlaceholder("Search reports by name or email…").fill("ananya");
  await expect(main.getByText(DEMO_USERS.member).first()).toBeVisible();
  await expect(main.getByText(DEMO_USERS.viewer)).toHaveCount(0);

  await main.getByPlaceholder("Search reports by name or email…").fill("zzzz-nobody");
  await expect(main.getByText(/No team members match/)).toBeVisible();
});

// ADR-0096 §3: a report's name opens their open work across every project
// they work in, named in the filter rather than "One person".
test("a report's name opens their open work, filtered to them by name", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  await makeManagedTeam(page);

  await signInAs(page, DEMO_USERS.lead);
  await page.goto("/my-team");
  const main = page.locator("#main");
  await main.getByRole("link", { name: "Ananya Reddy" }).click();
  await expect(page).toHaveURL(/\/issues\?assigneeId=[^&]+&openOnly=true/, { timeout: 15000 });
  await expect(page.locator("#main").getByText(/Ananya Reddy/).first()).toBeVisible();
  await expect(page.locator("#main").getByText("One person")).toHaveCount(0);
});

test("someone who manages no team is told so", async ({ page }) => {
  await signInAs(page, DEMO_USERS.member);
  await page.goto("/my-team");
  await expect(page.getByText("You don't manage a team yet")).toBeVisible({ timeout: 15000 });
});
