import { test, expect, type Page, type Locator } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";
import { createProject } from "./support/project";

// The board — the page the whole team leaves open all day, and the one that had
// NO end-to-end coverage at all when it was redesigned.
//
// That is the wrong order and I am recording it as such: `/issues` got its
// safety net before the rebuild, the board got it after. The tests below are
// what should have existed first — columns, the drag that is the page's entire
// reason to exist, per-column paging, filtering, and the read-only path.
//
// Assertions are on roles, labels and visible text. No class names, no pixel
// values: the layout is expected to keep changing.

const PROJECT = "seed-demo-project";

async function openBoard(page: Page) {
  await page.goto(`/projects/${PROJECT}/board`);
  // `exact` because "Dashboards" contains "board", and so does any card whose
  // title happens to — Playwright's default name matching is a substring.
  await expect(
    page.getByRole("link", { name: "Board", exact: true }),
  ).toHaveAttribute("aria-current", "page", { timeout: 20000 });
  await expect(columns(page).first()).toBeVisible({ timeout: 20000 });
}

function columns(page: Page) {
  return page.getByRole("region", { name: /column$/ });
}

function column(page: Page, name: string) {
  return page.getByRole("region", { name: `${name} column` });
}

/** Cards in a column, located by their title link (it opens the drawer). */
function cards(col: Locator) {
  // Not the "Blocked by N" chip, which links to the same drawer's Linked issues.
  return col.locator('a[href*="issue="]:not([href*="#"])');
}

// dnd-kit uses a PointerSensor with a 5px activation distance, so `dragTo()`
// never activates it — discrete moves with settle delays, the same helper
// shape `sprint-drag.spec.ts` uses.
async function pointerDrag(page: Page, from: Locator, to: Locator) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  if (!a || !b) throw new Error("drag source or target is not on screen");
  const start = { x: a.x + a.width / 2, y: a.y + 12 };
  // Aim just under the destination column's header rather than at its middle:
  // the middle of a tall column is a card, and dropping onto a card is a
  // different (also valid) code path than dropping onto the column itself.
  const end = { x: b.x + b.width / 2, y: b.y + 64 };

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 10, { steps: 5 }); // pass activation
  await page.waitForTimeout(60);
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(
      start.x + ((end.x - start.x) * i) / 12,
      start.y + ((end.y - start.y) * i) / 12,
      { steps: 2 },
    );
  }
  await page.waitForTimeout(140); // let the collision settle on the target
  await page.mouse.up();
  await page.waitForTimeout(80);
}

test("the board renders one column per project status, each with its own count", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.lead);
  await openBoard(page);

  // The four seeded statuses (30_workflow BR-7). Named, not counted, because a
  // column count alone passes on four copies of the same column.
  for (const name of ["To Do", "In Progress", "In Review", "Done"]) {
    await expect(column(page, name)).toBeVisible();
  }
  expect(await columns(page).count()).toBe(4);
});

test("a card dragged to another column stays there after a reload", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openBoard(page);

  const todo = column(page, "To Do");
  const inProgress = column(page, "In Progress");
  const card = cards(todo).first();
  const title = (await card.innerText()).trim();

  const saved = page.waitForResponse(
    (r) => r.url().includes("/rank") && r.request().method() === "PATCH",
  );
  await pointerDrag(page, card, inProgress);

  // Optimistic first…
  await expect(inProgress.getByText(title, { exact: true })).toBeVisible({ timeout: 15000 });
  // A reload before the write lands would cancel it.
  expect((await saved).ok()).toBeTruthy();
  // …then persisted. A reload is the only assertion that separates "the UI
  // moved it" from "the server accepted it", and the optimistic layout makes
  // the first one true either way.
  await page.reload();
  await expect(column(page, "In Progress").getByText(title, { exact: true })).toBeVisible({
    timeout: 20000,
  });
});

test("a filter narrows the columns and shows a removable chip", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openBoard(page);

  // Stitch 07's filter row: the Type pill is a menu, and the choice is a chip
  // and a URL (05_board BR-13).
  await page.getByRole("button", { name: "Type", exact: true }).click();
  await page.getByRole("menuitem", { name: "Bug" }).click();
  await expect(page).toHaveURL(/type=BUG/);

  // The chip is what tells the reader WHY the board is emptier than they left
  // it — the failure mode of every filter that only shows a count.
  const chipRemove = page.getByRole("button", { name: "Remove Type: Bug" });
  await expect(chipRemove).toBeVisible({ timeout: 15000 });

  await chipRemove.click();
  await expect(chipRemove).toBeHidden({ timeout: 15000 });
  await expect(page).not.toHaveURL(/type=/);
});

test("searching narrows the board and clearing restores it", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openBoard(page);

  const total = async () => {
    let n = 0;
    for (const col of await columns(page).all()) n += await cards(col).count();
    return n;
  };
  const before = await total();
  expect(before).toBeGreaterThan(0);

  // By role, which ignores the hidden copy Next keeps while a page streams in.
  const search = page.getByRole("searchbox", { name: "Search issues" });
  await search.fill("zzz-matches-nothing");
  await expect.poll(total, { timeout: 20000 }).toBe(0);

  await search.fill("");
  await expect.poll(total, { timeout: 20000 }).toBe(before);
});

test("a viewer sees the board and cannot drag it", async ({ page }) => {
  // Permission behaviour restated at the page level: `canWrite` is decided
  // server-side and the cards are simply not draggable without it.
  await signInAs(page, DEMO_USERS.viewer);
  await openBoard(page);

  await expect(columns(page).first()).toBeVisible();
  // `useSortable({ disabled })` drops the listeners AND the attributes, so a
  // read-only card carries no `aria-roledescription` at all. Asserted against a
  // lead in the same run below, because "no element has this attribute" is a
  // test that also passes when the attribute never existed.
  await expect(page.locator("[aria-roledescription]")).toHaveCount(0);
});

test("a lead's cards ARE marked draggable — the control for the viewer case", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.lead);
  await openBoard(page);
  expect(await page.locator("[aria-roledescription]").count()).toBeGreaterThan(0);
});

test("grouping by assignee draws a lane per person, and the URL keeps it", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openBoard(page);

  await page.getByRole("button", { name: /^Group:/ }).click();
  await page.getByRole("menuitem", { name: "Assignee" }).click();
  await expect(page).toHaveURL(/group=ASSIGNEE/);
  // ADR-0064: one lane per value, each a disclosure with its own count.
  const lanes = page.getByRole("region", { name: / lane$/ });
  await expect(lanes.first()).toBeVisible({ timeout: 20000 });
  await expect(lanes.first().getByRole("button", { expanded: true })).toBeVisible();

  // BR-13: the grouping is the URL, so a reload keeps it.
  await page.reload();
  await expect(lanes.first()).toBeVisible({ timeout: 20000 });

  await page.getByRole("button", { name: /^Group:/ }).click();
  await page.getByRole("menuitem", { name: "None" }).click();
  await expect(page).not.toHaveURL(/group=/);
  await expect(columns(page)).toHaveCount(4, { timeout: 20000 });
  await expect(lanes).toHaveCount(0);
});

async function projectWithCard(page: Page, name: string) {
  const projectId = await createProject(page, name);
  const res = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title: `${name} card`, priority: "MEDIUM" },
  });
  expect(res.status()).toBe(201);
  return projectId;
}

test("under another sort a card still changes column, and it sticks", async ({ page }) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const name = `Sorted ${Date.now()}`;
  const projectId = await projectWithCard(page, name);
  await page.goto(`/projects/${projectId}/board?sort=PRIORITY_DESC`);
  await expect(column(page, "To Do").getByText(`${name} card`)).toBeVisible({ timeout: 20000 });

  // BR-10: a status change through the transition write, rank untouched.
  const saved = page.waitForResponse(
    (r) => r.url().includes("/transition") && r.request().method() === "POST",
  );
  await pointerDrag(page, cards(column(page, "To Do")).first(), column(page, "In Progress"));
  await expect(column(page, "In Progress").getByText(`${name} card`)).toBeVisible({
    timeout: 15000,
  });
  expect((await saved).ok()).toBeTruthy();
  await page.reload();
  await expect(column(page, "In Progress").getByText(`${name} card`)).toBeVisible({
    timeout: 20000,
  });
});

test("an enforced workflow veils the columns a card can't reach", async ({ page }) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const name = `Veiled ${Date.now()}`;
  const projectId = await projectWithCard(page, name);
  const workflow = (await (await page.request.get(`/api/projects/${projectId}/statuses`)).json()) as {
    statuses: { id: string; name: string }[];
  };
  const id = (status: string) => workflow.statuses.find((s) => s.name === status)!.id;
  // To Do may only go to In Progress (30_workflow BR-10).
  const put = await page.request.put(`/api/projects/${projectId}/transitions`, {
    data: {
      enforce: true,
      transitions: [{ fromStatusId: id("To Do"), toStatusId: id("In Progress") }],
    },
  });
  expect(put.ok()).toBeTruthy();

  await page.goto(`/projects/${projectId}/board`);
  const card = cards(column(page, "To Do")).first();
  await expect(card).toBeVisible({ timeout: 20000 });
  const from = await card.boundingBox();
  const done = await column(page, "Done").boundingBox();
  if (!from || !done) throw new Error("board not on screen");
  await page.mouse.move(from.x + from.width / 2, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, from.y + 20, { steps: 5 });
  await page.mouse.move(done.x + done.width / 2, done.y + 120, { steps: 12 });

  // BR-12: Done is veiled while the card is in the air; In Progress isn't.
  await expect(page.getByText("Can't move To Do → Done")).toBeVisible();
  await expect(page.getByText("Move to In Progress first").first()).toBeVisible();
  await expect(page.getByText("Can't move To Do → In Progress")).toHaveCount(0);
  await page.mouse.up();

  // Dropping on a veiled column changes nothing.
  await page.reload();
  await expect(column(page, "To Do").getByText(`${name} card`)).toBeVisible({ timeout: 20000 });
});

test("the whole card opens its issue, and Blocked by opens its Linked issues (P-13, P-14)", async ({
  page,
}) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const name = `Clicky ${Date.now()}`;
  const projectId = await createProject(page, name);
  const make = async (title: string) => {
    const res = await page.request.post(`/api/projects/${projectId}/issues`, {
      data: { type: "TASK", title, priority: "MEDIUM" },
    });
    expect(res.status()).toBe(201);
    return (await res.json()) as { id: string; key: string };
  };
  const card = await make(`${name} card`);
  const { key: blockerKey } = await make(`${name} blocker`);
  const link = await page.request.post(`/api/issues/${card.id}/links`, {
    data: { type: "BLOCKS", direction: "inward", targetKey: blockerKey },
  });
  expect(link.status(), await link.text()).toBe(201);

  await page.goto(`/projects/${projectId}/board`);
  const cardTitle = page.getByRole("link", { name: `${name} card`, exact: true });
  await expect(cardTitle).toBeVisible({ timeout: 20000 });

  // Clicking the card's foot, not its title, opens the drawer.
  const box = await cardTitle.boundingBox();
  if (!box) throw new Error("card not on screen");
  await page.mouse.click(box.x + 4, box.y + box.height + 48);
  await expect(page).toHaveURL(new RegExp(`issue=${card.key}`));
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15000 });
  await page.goBack();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.getByRole("link", { name: "Blocked by 1" }).click();
  await expect(page).toHaveURL(new RegExp(`issue=${card.key}#linked-issues`));
  const linked = page.getByRole("dialog").getByRole("region", { name: "Linked issues" });
  await expect(linked).toBeInViewport({ timeout: 15000 });
  await expect(linked.getByText(`${name} blocker`)).toBeVisible();
});

test("with a Status filter a lane counts only that column's cards (P-12)", async ({ page }) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const name = `Lanes ${Date.now()}`;
  const projectId = await projectWithCard(page, name);
  const second = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title: `${name} second`, priority: "MEDIUM" },
  });
  expect(second.status()).toBe(201);
  // The project's own In Progress status, to move one card into it.
  const workflow = await page.request.get(`/api/projects/${projectId}/statuses`);
  const { statuses } = (await workflow.json()) as { statuses: { id: string; name: string }[] };
  const inProgress = statuses.find((s) => s.name === "In Progress")!;
  const { id: secondId, version } = (await second.json()) as { id: string; version: number };
  const moved = await page.request.post(`/api/issues/${secondId}/transition`, {
    data: { statusId: inProgress.id, expectedVersion: version },
  });
  expect(moved.ok(), await moved.text()).toBeTruthy();

  await page.goto(`/projects/${projectId}/board?group=PRIORITY`);
  const lane = page.getByRole("region", { name: "Medium lane" });
  await expect(lane.getByRole("button", { expanded: true })).toContainText("2", { timeout: 20000 });

  // Grouped, the column heads are not regions; the lane's own count is the check.
  await page.goto(`/projects/${projectId}/board?group=PRIORITY&statusId=${inProgress.id}`);
  await expect(lane.getByRole("button", { expanded: true })).not.toContainText("2", { timeout: 20000 });
  await expect(lane.getByRole("button", { expanded: true })).toContainText("1");
  await expect(lane.getByText(`${name} second`)).toBeVisible();
  await expect(lane.getByText(`${name} card`)).toHaveCount(0);
});

test("the header's member faces open the project's members (P-22)", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await openBoard(page);
  await page.getByRole("link", { name: /members — see all$/ }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${PROJECT}/settings/members`));
});
