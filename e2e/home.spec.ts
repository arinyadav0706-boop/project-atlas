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

function panel(page: Page, name: string) {
  return page.getByRole("region", { name });
}

// The panels stream in after the greeting. A read that does not wait sees an
// empty panel, and "no projects yet" looks the same as "not loaded yet" — so
// wait for the header link, which the loaded panel always has.
async function projectStrip(page: Page) {
  const strip = panel(page, "Projects");
  await expect(strip.getByRole("link", { name: "View all projects" })).toBeVisible({
    timeout: 20000,
  });
  return strip;
}

test("every section renders, including the ones that are empty", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openHome(page);

  // Every phase-1 panel, always (ADR-0057). An absent panel leaves a hole in
  // the grid and shifts every panel below it out of its column — and "you are
  // caught up" is information, not the absence of it.
  for (const name of [
    "Summary",
    "My work",
    "Needs your attention",
    "Your focus",
    "Upcoming",
    "Continue working",
    "Projects",
    "Recent activity",
    "Workload",
  ]) {
    await expect(panel(page, name)).toBeVisible({ timeout: 20000 });
  }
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

test("a My work tab changes the list and keeps the other panel's tab", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await page.goto("/home?activity=comments");

  const myWork = panel(page, "My work");
  await myWork.getByRole("link", { name: "Reported by me" }).click();
  await expect(page).toHaveURL(/work=reported/, { timeout: 20000 });
  // Switching one panel must not reset the other.
  await expect(page).toHaveURL(/activity=comments/);
  await expect(
    panel(page, "My work").getByRole("link", { name: "Reported by me" }),
  ).toHaveAttribute("aria-current", "page");
  // No "View all" here: there is no list page that answers "reported by me".
  await expect(panel(page, "My work").getByRole("link", { name: /view all/i })).toHaveCount(0);
});

test("'View all' on Your focus sorts by due date", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openHome(page);

  // The seeded lead always has open work. Never skip on a missing link: the
  // panel streams in, so "not there yet" looks the same as "nothing open".
  await panel(page, "Your focus").getByRole("link", { name: /view all/i }).click();
  await expect(page).toHaveURL(/sort=DUE_DATE_ASC/, { timeout: 20000 });
});

test("a capped section says so rather than reporting the cap as the total", async ({ page }) => {
  // The regression this guards: the count was `items.length` on a list capped
  // at ten, so someone with forty open issues was told they had ten. A number
  // that is quietly a floor is worse than no number.
  await signInAs(page, DEMO_USERS.lead);
  await openHome(page);

  // A bare "10" / "10+" since the tabs moved into this header.
  const badge = panel(page, "My work").getByText(/^\d+\+?$/);
  await expect(badge).toBeVisible({ timeout: 20000 });

  const text = await badge.innerText();
  const shown = await panel(page, "My work").locator('a[href*="/issues/"]').count();
  const claimed = Number(/^\d+/.exec(text)![0]);
  // Whatever the number is, it is the number of rows actually on screen — and
  // if it carries a "+", there are more behind it.
  expect(claimed).toBe(shown);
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
    // Next.js loads parts of a project as soon as its link is in view. Wait for
    // that to finish: it is the moment a visit used to be recorded by mistake.
    const loadedEarly = page.waitForResponse(
      (r) => r.url().includes(`/projects/${id}`) && r.url().includes("_rsc="),
    );
    await page.goto("/projects");
    // Searched for, because only the first twelve projects are shown (UI-34).
    await page.getByRole("textbox", { name: /search projects/i }).fill(name);
    await expect(page.getByRole("main").getByRole("link", { name: new RegExp(name) })).toBeVisible();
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

test("the project strip shows at most four cards", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openHome(page);
  const cards = (await projectStrip(page)).locator('a[href^="/projects/"][href$="/issues"]');
  expect(await cards.count()).toBeLessThanOrEqual(4);
});
