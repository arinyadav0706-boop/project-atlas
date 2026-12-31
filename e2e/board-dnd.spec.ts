import { test, expect, type Locator, type Page, type Request } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// TEST-4: the board's drag, end to end (05_board BR-9..BR-12). The data path
// has unit and integration tests; what only a browser shows is dnd-kit's
// wiring: which neighbours a drop computes, the workflow veil, and a viewer's
// cards having no drag at all. Each test makes its own project, so none
// depends on what another left behind, or on the demo project's cards.

function stamp(prefix: string): string {
  return (prefix + Date.now().toString(36).toUpperCase()).slice(0, 10);
}

async function seedIssues(page: Page, projectId: string, titles: string[]): Promise<void> {
  // One at a time: rank is the creation order, which the tests read back.
  for (const title of titles) {
    const res = await page.request.post(`/api/projects/${projectId}/issues`, {
      data: { type: "TASK", title, priority: "MEDIUM" },
    });
    expect(res.status(), await res.text()).toBe(201);
  }
}

function column(page: Page, name: string): Locator {
  return page.getByRole("region", { name: `${name} column`, exact: true });
}

/** A column's card titles, top to bottom (the title link opens the drawer). */
function titles(col: Locator): Locator {
  return col.locator('a[href*="issue="]:not([href*="#"])');
}

/** The card itself: the element dnd-kit listens on. */
function card(col: Locator, title: string): Locator {
  return col.locator("[aria-roledescription]").filter({ hasText: title });
}

// The PointerSensor needs 5px of travel before a drag starts, so `dragTo()`
// never activates it: press, pass the threshold, then walk to the target in
// small steps and let the collision settle before letting go.
async function pointerDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 10, { steps: 5 });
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

async function grabPoint(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox();
  if (!box) throw new Error("drag source is not on screen");
  // The card's top strip (type icon, key): not the title link.
  return { x: box.x + box.width / 2, y: box.y + 12 };
}

/** Records board writes, so a refused drop can be shown to have sent none. */
function watchWrites(page: Page): Request[] {
  const writes: Request[] = [];
  page.on("request", (r) => {
    if (/\/api\/issues\/[^/]+\/(rank|transition)$/.test(r.url()) && r.method() !== "GET") {
      writes.push(r);
    }
  });
  return writes;
}

async function statusOf(page: Page, projectId: string, title: string): Promise<string | undefined> {
  const res = await page.request.get(
    `/api/projects/${projectId}/issues?search=${encodeURIComponent(title)}`,
  );
  expect(res.ok(), await res.text()).toBeTruthy();
  const body = (await res.json()) as {
    items: { title: string; workflowStatus?: { name: string } | null }[];
  };
  return body.items.find((i) => i.title === title)?.workflowStatus?.name;
}

test("a card dragged above another in its column keeps that order after a reload", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.lead);
  const key = stamp("BR");
  const projectId = await createProject(page, `Board order ${key}`, key);
  const [a, b, c] = [`${key} alpha`, `${key} bravo`, `${key} charlie`];
  await seedIssues(page, projectId, [a, b, c]);

  await page.goto(`/projects/${projectId}/board`);
  const todo = column(page, "To Do");
  await expect(titles(todo)).toHaveText([a, b, c], { timeout: 20000 });

  // Under Rank a drop on a card lands before it (BR-10): charlie onto alpha
  // makes charlie first, and the write names alpha as its new neighbour.
  const target = await card(todo, a).boundingBox();
  if (!target) throw new Error("drop target is not on screen");
  const saved = page.waitForResponse(
    (r) => r.url().includes("/rank") && r.request().method() === "PATCH",
  );
  await pointerDrag(page, await grabPoint(card(todo, c)), {
    x: target.x + target.width / 2,
    y: target.y + target.height / 3,
  });
  await expect(titles(todo)).toHaveText([c, a, b], { timeout: 15000 });
  const response = await saved;
  expect(response.ok(), await response.text()).toBeTruthy();
  // Same column: a rank write, not a status change.
  expect(response.request().postDataJSON()).not.toHaveProperty("statusId");

  // The optimistic layout is true either way; the reload is what proves the
  // server stored the order.
  await page.reload();
  await expect(titles(column(page, "To Do"))).toHaveText([c, a, b], { timeout: 20000 });
});

test("with an enforced workflow a drop on an allowed column moves the card, and a disallowed one is refused", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.lead);
  const key = stamp("BW");
  const projectId = await createProject(page, `Board workflow ${key}`, key);
  const title = `${key} card`;
  await seedIssues(page, projectId, [title]);

  const workflow = (await (await page.request.get(`/api/projects/${projectId}/statuses`)).json()) as {
    statuses: { id: string; name: string }[];
  };
  const id = (name: string) => workflow.statuses.find((s) => s.name === name)!.id;
  // To Do may only go to In Progress (30_workflow BR-10).
  const put = await page.request.put(`/api/projects/${projectId}/transitions`, {
    data: {
      enforce: true,
      transitions: [{ fromStatusId: id("To Do"), toStatusId: id("In Progress") }],
    },
  });
  expect(put.ok(), await put.text()).toBeTruthy();

  await page.goto(`/projects/${projectId}/board`);
  const writes = watchWrites(page);
  await expect(card(column(page, "To Do"), title)).toBeVisible({ timeout: 20000 });

  // Disallowed: To Do → Done. The veil says why while the card is in the air
  // (BR-12), and the drop sends nothing.
  const from = await grabPoint(card(column(page, "To Do"), title));
  const done = (await column(page, "Done").boundingBox())!;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 10, { steps: 5 });
  await page.mouse.move(done.x + done.width / 2, done.y + 120, { steps: 12 });
  await expect(page.getByText("Can't move To Do → Done")).toBeVisible();
  await expect(page.getByText("Move to In Progress first").first()).toBeVisible();
  await page.waitForTimeout(140);
  await page.mouse.up();
  await expect(card(column(page, "To Do"), title)).toBeVisible();
  await expect(column(page, "Done").getByText(title)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(writes).toHaveLength(0);
  expect(await statusOf(page, projectId, title)).toBe("To Do");

  // Allowed: To Do → In Progress. The card moves and its status is stored.
  const inProgress = (await column(page, "In Progress").boundingBox())!;
  const saved = page.waitForResponse(
    (r) => r.url().includes("/rank") && r.request().method() === "PATCH",
  );
  await pointerDrag(page, await grabPoint(card(column(page, "To Do"), title)), {
    x: inProgress.x + inProgress.width / 2,
    y: inProgress.y + 64,
  });
  await expect(card(column(page, "In Progress"), title)).toBeVisible({ timeout: 15000 });
  const response = await saved;
  expect(response.ok(), await response.text()).toBeTruthy();
  expect(response.request().postDataJSON()).toMatchObject({ statusId: id("In Progress") });
  expect(await statusOf(page, projectId, title)).toBe("In Progress");

  await page.reload();
  await expect(card(column(page, "In Progress"), title)).toBeVisible({ timeout: 20000 });
  await expect(column(page, "To Do").getByText(title)).toHaveCount(0);
});

test("a viewer's cards have no drag: a real drag moves nothing and sends nothing", async ({
  browser,
}) => {
  const leadCtx = await browser.newContext();
  const lead = await leadCtx.newPage();
  await signInAs(lead, DEMO_USERS.lead);
  const key = stamp("BV");
  const projectId = await createProject(lead, `Board viewer ${key}`, key);
  const title = `${key} card`;
  await seedIssues(lead, projectId, [title]);
  const added = await lead.request.post(`/api/projects/${projectId}/members`, {
    data: { email: DEMO_USERS.viewer, role: "VIEWER" },
  });
  expect(added.status(), await added.text()).toBe(201);

  // The control: on the same board the lead's card IS draggable, so the
  // viewer's missing attribute below can't pass just because none exists.
  await lead.goto(`/projects/${projectId}/board`);
  await expect(card(column(lead, "To Do"), title)).toBeVisible({ timeout: 20000 });
  await leadCtx.close();

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInAs(page, DEMO_USERS.viewer);
  await page.goto(`/projects/${projectId}/board`);
  const todo = column(page, "To Do");
  await expect(titles(todo)).toHaveText([title], { timeout: 20000 });
  await expect(page.getByRole("main").getByText(`You have view access to Board viewer ${key}`)).toBeVisible();
  // `useSortable({ disabled })` and no listeners: nothing on the page is a
  // drag source (canWrite comes from the server, 05_board BR-14).
  await expect(page.locator("[aria-roledescription]")).toHaveCount(0);

  // And the gesture itself does nothing: no move, no write.
  const writes = watchWrites(page);
  const box = (await titles(todo).first().boundingBox())!;
  const inProgress = (await column(page, "In Progress").boundingBox())!;
  await pointerDrag(
    page,
    { x: box.x + box.width / 2, y: box.y - 16 },
    { x: inProgress.x + inProgress.width / 2, y: inProgress.y + 64 },
  );
  await page.waitForTimeout(500);
  expect(writes).toHaveLength(0);
  await page.reload();
  await expect(titles(column(page, "To Do"))).toHaveText([title], { timeout: 20000 });
  await expect(column(page, "In Progress").getByText(title)).toHaveCount(0);
  await ctx.close();
});
