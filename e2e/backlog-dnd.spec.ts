import { test, expect, type Locator, type Page, type Request } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// TEST-5: the Backlog's own list, end to end (06_backlog BR-5, BR-10). The
// rank write has unit and integration tests; what only a browser shows is the
// dnd-kit single-list wiring (the neighbours a drop computes), that a viewer's
// rows carry no drag, and the paging footer. Sprint drags are TEST-6's
// (`sprint-drag.spec.ts`). Each test makes its own project.

function stamp(prefix: string): string {
  return (prefix + Date.now().toString(36).toUpperCase()).slice(0, 10);
}

async function seedIssues(page: Page, projectId: string, titles: string[]): Promise<void> {
  // One at a time: a new issue goes to the bottom of the backlog, so the
  // creation order is the rank order the tests read back.
  for (const title of titles) {
    const res = await page.request.post(`/api/projects/${projectId}/issues`, {
      data: { type: "TASK", title, priority: "MEDIUM" },
    });
    expect(res.status(), await res.text()).toBe(201);
  }
}

function backlog(page: Page): Locator {
  return page.getByRole("region", { name: "Backlog", exact: true });
}

/** The Backlog's draggable rows; scoped, because the sidebar has list items too. */
function rows(page: Page): Locator {
  return backlog(page).getByRole("listitem");
}

/** A row's title links, top to bottom. */
function titles(page: Page): Locator {
  return backlog(page).locator('a[href*="issue="]');
}

// The PointerSensor needs 5px of travel before a drag starts, so `dragTo()`
// never activates it: press, pass the threshold, walk to the target in small
// steps, and let the collision settle before letting go.
async function pointerDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 10, { steps: 5 });
  await page.waitForTimeout(60);
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(
      from.x + ((to.x - from.x) * i) / 12,
      from.y + ((to.y - from.y) * i) / 12,
      { steps: 2 },
    );
  }
  await page.waitForTimeout(140);
  await page.mouse.up();
  await page.waitForTimeout(80);
}

/**
 * Where to press on a row: its key. The status, priority, assignee and due
 * cells edit in place and a press there must not drag (FILT-15), and the
 * title is a link; the key is plain row body.
 */
async function grabPoint(page: Page, issueKey: string): Promise<{ x: number; y: number }> {
  const box = await backlog(page).getByText(issueKey, { exact: true }).boundingBox();
  if (!box) throw new Error(`${issueKey} is not on screen`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function watchWrites(page: Page): Request[] {
  const writes: Request[] = [];
  page.on("request", (r) => {
    if (/\/api\/issues\/[^/]+\/(rank|sprint)$/.test(r.url()) && r.method() !== "GET") writes.push(r);
  });
  return writes;
}

test("a row dragged to the top of the backlog keeps that place after a reload", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const key = stamp("BO");
  const projectId = await createProject(page, `Backlog order ${key}`, key);
  const [a, b, c] = [`${key} alpha`, `${key} bravo`, `${key} charlie`];
  await seedIssues(page, projectId, [a, b, c]);

  await page.goto(`/projects/${projectId}/backlog`);
  await expect(titles(page)).toHaveText([a, b, c], { timeout: 20000 });
  await expect(rows(page)).toHaveCount(3);

  // Charlie (KEY-3) onto alpha's row: moving up, it lands before alpha.
  const target = await rows(page).filter({ hasText: a }).boundingBox();
  if (!target) throw new Error("drop target is not on screen");
  const saved = page.waitForResponse(
    (r) => r.url().includes("/rank") && r.request().method() === "PATCH",
  );
  await pointerDrag(page, await grabPoint(page, `${key}-3`), {
    x: target.x + target.width / 2,
    y: target.y + target.height / 4,
  });
  await expect(titles(page)).toHaveText([c, a, b], { timeout: 15000 });
  const response = await saved;
  expect(response.ok(), await response.text()).toBeTruthy();
  // The backlog's own order: nothing before charlie, alpha after it.
  expect(response.request().postDataJSON()).toMatchObject({ scope: "backlog", beforeId: null });
  // The drop's click is swallowed, so the row didn't open its issue.
  await expect(page).not.toHaveURL(/issue=/);

  await page.reload();
  await expect(titles(page)).toHaveText([c, a, b], { timeout: 20000 });
});

test("a viewer's backlog rows have no drag: a real drag moves nothing and sends nothing", async ({
  browser,
}) => {
  const leadCtx = await browser.newContext();
  const lead = await leadCtx.newPage();
  await signInAs(lead, DEMO_USERS.lead);
  const key = stamp("BV");
  const projectId = await createProject(lead, `Backlog viewer ${key}`, key);
  const [a, b] = [`${key} alpha`, `${key} bravo`];
  await seedIssues(lead, projectId, [a, b]);
  const added = await lead.request.post(`/api/projects/${projectId}/members`, {
    data: { email: DEMO_USERS.viewer, role: "VIEWER" },
  });
  expect(added.status(), await added.text()).toBe(201);

  // The control: the lead's rows on this same backlog ARE draggable, so the
  // viewer's missing ones below can't pass just because none ever exist.
  await lead.goto(`/projects/${projectId}/backlog`);
  await expect(rows(lead)).toHaveCount(2, { timeout: 20000 });
  await expect(rows(lead).first()).toHaveAttribute("aria-roledescription", "Draggable issue");
  await leadCtx.close();

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInAs(page, DEMO_USERS.viewer);
  await page.goto(`/projects/${projectId}/backlog`);
  await expect(titles(page)).toHaveText([a, b], { timeout: 20000 });
  await expect(page.getByRole("main").getByText(`You have view access to Backlog viewer ${key}`)).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await expect(backlog(page).locator("[aria-roledescription]")).toHaveCount(0);
  // No selection either: the bulk bar is how a writer moves rows without a drag.
  await expect(backlog(page).getByRole("checkbox")).toHaveCount(0);

  const writes = watchWrites(page);
  const target = (await backlog(page).getByText(`${key}-1`, { exact: true }).boundingBox())!;
  await pointerDrag(page, await grabPoint(page, `${key}-2`), {
    x: target.x + target.width / 2,
    y: target.y,
  });
  await page.waitForTimeout(500);
  expect(writes).toHaveLength(0);
  await page.reload();
  await expect(titles(page)).toHaveText([a, b], { timeout: 20000 });
  await ctx.close();
});

test("the backlog pages: Next page replaces the rows, Show more appends them", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const key = stamp("BP");
  const projectId = await createProject(page, `Backlog paging ${key}`, key);
  // Two past the first page (25, Stitch 08), so the footer has a second page.
  const all = Array.from({ length: 27 }, (_, i) => `${key} n${String(i + 1).padStart(2, "0")}`);
  await seedIssues(page, projectId, all);

  await page.goto(`/projects/${projectId}/backlog`);
  const list = backlog(page);
  await expect(list.getByText("27 issues", { exact: true })).toBeVisible({ timeout: 20000 });
  await expect(rows(page)).toHaveCount(25);
  await expect(list.getByText("Showing 1–25 of 27")).toBeVisible();
  await expect(titles(page).last()).toHaveText(all[24]!);

  // Keyset paging (06_backlog BR-10): page 2 is the next 2, in rank order.
  await list.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(titles(page)).toHaveText(all.slice(25), { timeout: 15000 });
  await expect(list.getByText("Showing 26–27 of 27")).toBeVisible();
  await list.getByRole("button", { name: "Previous page", exact: true }).click();
  await expect(rows(page)).toHaveCount(25, { timeout: 15000 });
  await expect(titles(page).first()).toHaveText(all[0]!);

  await list.getByRole("button", { name: "Show 2 more", exact: true }).click();
  await expect(rows(page)).toHaveCount(27, { timeout: 15000 });
  // Appended in rank order, no repeats: the whole list, as created.
  await expect(titles(page)).toHaveText(all);
  // Everything is on screen, so the footer goes, as it does for a list that
  // fits one page (`footerShown`).
  await expect(list.getByText(/^Showing /)).toHaveCount(0);
  await expect(list.getByRole("button", { name: /^Show \d+ more$/ })).toHaveCount(0);
});
