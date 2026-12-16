import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Home — the first screen after sign-in, and the second page migrated to V2.
//
// Covered here because it was not covered anywhere: `shell-navigation.spec.ts`
// asserts the route renders, which passes on an empty shell. These assert the
// panels, the honest counts, and that every "View all" lands somewhere useful —
// the link on "My work" used to be labelled "View all issues" and went to the
// project list.

async function openHome(page: Page) {
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: /good (morning|afternoon|evening)/i })).toBeVisible(
    { timeout: 20000 },
  );
}

function panel(page: Page, name: string | RegExp) {
  return page.getByRole("region", { name });
}

// The panels stream in after the greeting. A read that does not wait sees an
// empty panel, and "no projects yet" looks the same as "not loaded yet" — so
// wait for the header link, which the loaded panel always has.
async function projectStrip(page: Page) {
  const strip = panel(page, "Projects");
  await expect(strip.getByRole("link", { name: "View all" })).toBeVisible({ timeout: 20000 });
  return strip;
}

test("every panel renders, including the ones that are empty", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openHome(page);

  // The Stitch 02 panel set for everyone (ADR-0067). An empty panel says so
  // rather than leaving a hole in the grid.
  for (const name of [
    "Summary",
    /burn-up/,
    "My week",
    "My work",
    "Needs your attention",
    "Workload by status",
    "Projects",
    "Upcoming · 14 days",
    "Recent activity",
  ]) {
    await expect(page.getByRole("region", { name })).toBeVisible({ timeout: 20000 });
  }
});

test("the team panels are built only for the people allowed them", async ({ browser }) => {
  // BR-22: a member gets neither; an org admin with MANAGE_TEAMS gets
  // Completed by assignee; Team timesheets is for team managers, and the demo
  // team has none, so nobody here gets it.
  const member = await browser.newPage();
  await signInAs(member, DEMO_USERS.member);
  await openHome(member);
  await expect(panel(member, "Workload by status")).toBeVisible({ timeout: 20000 });
  await expect(panel(member, "Completed by assignee")).toHaveCount(0);
  await expect(panel(member, "Team timesheets")).toHaveCount(0);

  const admin = await browser.newPage();
  await signInAs(admin, DEMO_USERS.admin);
  await openHome(admin);
  await expect(panel(admin, "Completed by assignee")).toBeVisible({ timeout: 20000 });
  await expect(panel(admin, "Team timesheets")).toHaveCount(0);
});

test("'View all' on My work lands on this person's open issues", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openHome(page);

  await panel(page, "My work").getByRole("link", { name: /view all/i }).click();

  // The same question, on the page that can answer all of it — not the project
  // list, which is where this link used to go.
  await expect(page).toHaveURL(/\/issues\?/, { timeout: 20000 });
  await expect(page).toHaveURL(/assigneeId=/);
  await expect(page).toHaveURL(/openOnly=true/);
  await expect(page.getByRole("navigation", { name: /pagination/i })).toBeVisible({
    timeout: 20000,
  });
});

test("a My work tab changes the list and keeps the other choices", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await page.goto("/home?activity=comments&period=30d");

  const myWork = panel(page, "My work");
  await myWork.getByRole("link", { name: "Reported by me" }).click();
  await expect(page).toHaveURL(/work=reported/, { timeout: 20000 });
  // Switching one panel must not reset the others.
  await expect(page).toHaveURL(/activity=comments/);
  await expect(page).toHaveURL(/period=30d/);
  await expect(
    panel(page, "My work").getByRole("link", { name: /Reported by me/ }),
  ).toHaveAttribute("aria-current", "page");
  // No "View all" here: there is no list page that answers "reported by me".
  await expect(panel(page, "My work").getByRole("link", { name: /view all/i })).toHaveCount(0);
});

test("the period switch changes the Due card and its link", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openHome(page);
  const summary = page.getByRole("region", { name: "Summary" });

  // BR-18: on This week, Due is 12_Metrics' "Due this week", and the card opens
  // the same filter on the issue list (HOME-10).
  await expect(summary.getByRole("link", { name: /Due this week/ })).toHaveAttribute("href", /due=THIS_WEEK/, {
    timeout: 20000,
  });

  await page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: "30 days" }).click();
  await expect(page).toHaveURL(/period=30d/, { timeout: 20000 });
  await expect(summary.getByRole("link", { name: /Due in 30 days/ })).toHaveAttribute("href", /dueTo=\d{4}-\d{2}-\d{2}/, {
    timeout: 20000,
  });
});

test("a capped list says so rather than reporting the cap as the total", async ({ page }) => {
  // The regression this guards: the count was `items.length` on a capped list,
  // so someone with forty open issues was told they had ten. A number that is
  // quietly a floor is worse than no number.
  await signInAs(page, DEMO_USERS.lead);
  await openHome(page);

  const tab = panel(page, "My work").getByRole("link", { name: /Assigned to me/ });
  await expect(tab).toHaveText(/\d+\+?$/, { timeout: 20000 });
  const claimed = /(\d+)\+?$/.exec(await tab.innerText())![1]!;
  const shown = await panel(page, "My work").locator('a[href*="/issues/"]').count();
  // Whatever the number is, it is the number of rows actually on screen — and
  // if it carries a "+", there are more behind it.
  expect(Number(claimed)).toBe(shown);
});

test("a project tile opens that project", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  // The strip only shows projects opened in the last 30 days (BR-5), so open
  // one first rather than depending on what earlier runs left behind.
  await page.goto("/projects");
  const first = page.locator('main a[href^="/projects/"]').first();
  await expect(first).toBeVisible({ timeout: 20000 });
  const href = await first.getAttribute("href");
  const projectId = /^\/projects\/([^/?#]+)/.exec(href ?? "")![1]!;
  const visit = page.waitForResponse((r) => r.url().endsWith(`/projects/${projectId}/visit`));
  await page.goto(`/projects/${projectId}/issues`);
  expect((await visit).status()).toBe(204);
  await openHome(page);

  const tile = panel(page, "Projects").locator(`a[href="/projects/${projectId}/issues"]`);
  await expect(tile).toBeVisible({ timeout: 20000 });
  await tile.click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/issues`), { timeout: 20000 });
});

test("looking at the Projects page does not count as opening them", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  // A project nobody has opened. The seed has only one, and the test above
  // opens it — with nothing unopened on the page, this could never fail.
  const key = `V${Date.now().toString(36).slice(-7).toUpperCase()}`;
  const name = `Never opened ${key}`;
  const created = await page.request.post("/api/projects", { data: { key, name } });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };

  try {
    const visits: string[] = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/visit")) visits.push(r.url());
    });
    // Next.js loads parts of a project when its link is pointed at. Wait for
    // that to finish: it is the moment a visit used to be recorded by mistake.
    const loadedEarly = page.waitForResponse(
      (r) => r.url().includes(`/projects/${id}`) && r.url().includes("_rsc="),
    );
    await page.goto("/projects");
    await page.getByRole("textbox", { name: "Filter projects" }).fill(name);
    await page.getByRole("main").getByRole("link", { name }).hover();
    await loadedEarly;
    // Next.js drops the rest of an early response, so it never reports as
    // finished. Give the server time to have done whatever it was going to do.
    await page.waitForTimeout(500);

    await openHome(page);
    await expect((await projectStrip(page)).locator(`a[href^="/projects/${id}"]`)).toHaveCount(0);
    expect(visits).toEqual([]);
  } finally {
    await page.request.delete(`/api/projects/${id}`);
  }
});

test("the project list shows at most four projects", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openHome(page);
  const cards = (await projectStrip(page)).locator('a[href^="/projects/"][href$="/issues"]');
  expect(await cards.count()).toBeLessThanOrEqual(4);
});

test("Customize moves a row and hides a panel, keeps it, and resets", async ({ page }) => {
  // ADR-0068 / BR-26. A member, so the dialog must not offer the team panels
  // the server would never build for them.
  await signInAs(page, DEMO_USERS.member);
  await openHome(page);
  try {
    await page.getByRole("button", { name: "Customize" }).click();
    const dialog = page.getByRole("dialog", { name: "Customize Home" });
    await expect(dialog.getByRole("checkbox", { name: "Workload by status" })).toBeVisible();
    await expect(dialog.getByRole("checkbox", { name: "Completed by assignee" })).toHaveCount(0);
    await expect(dialog.getByRole("checkbox", { name: "Team timesheets" })).toHaveCount(0);

    await dialog.getByRole("button", { name: "Move My work and attention up" }).click();
    await dialog.getByRole("checkbox", { name: "My week" }).click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();

    // Saved on the server, not in the tab: a reload shows the same layout.
    await page.reload();
    await expect(panel(page, "My work")).toBeVisible({ timeout: 20000 });
    await expect(panel(page, "My week")).toHaveCount(0);
    const workTop = (await panel(page, "My work").boundingBox())?.y ?? 0;
    const burnUpTop = (await panel(page, /burn-up/).boundingBox())?.y ?? 0;
    expect(workTop).toBeLessThan(burnUpTop);

    await page.getByRole("button", { name: "Customize" }).click();
    await dialog.getByRole("button", { name: "Reset to default" }).click();
    await expect(dialog).toBeHidden();
    await expect(panel(page, "My week")).toBeVisible({ timeout: 20000 });
  } finally {
    // Later specs sign in as this member and expect the default Home.
    await page.request.delete("/api/home/layout");
  }
});

test("a panel's ⋯ hides it, and Customize brings it back", async ({ page }) => {
  // Stitch 02's "⋯" (02_home UI): one action, through the same saved layout.
  await signInAs(page, DEMO_USERS.member);
  await openHome(page);
  try {
    await expect(panel(page, "Upcoming · 14 days")).toBeVisible({ timeout: 20000 });
    await page.getByRole("button", { name: "Upcoming · 14 days options" }).first().click();
    await page.getByRole("menuitem", { name: "Hide panel" }).click();
    await expect(panel(page, "Upcoming · 14 days")).toHaveCount(0, { timeout: 15000 });

    await page.reload();
    await expect(panel(page, "My work")).toBeVisible({ timeout: 20000 });
    await expect(panel(page, "Upcoming · 14 days")).toHaveCount(0);

    await page.getByRole("button", { name: "Customize" }).click();
    const dialog = page.getByRole("dialog", { name: "Customize Home" });
    await expect(dialog.getByRole("checkbox", { name: "Upcoming · 14 days" })).not.toBeChecked();
    await dialog.getByRole("checkbox", { name: "Upcoming · 14 days" }).click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(panel(page, "Upcoming · 14 days")).toBeVisible({ timeout: 20000 });
  } finally {
    await page.request.delete("/api/home/layout");
  }
});
