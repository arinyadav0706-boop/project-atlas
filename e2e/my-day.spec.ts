import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";
import { createProject } from "./support/project";

// My Day (40_my_day, ADR-0093): a private, ordered plan for today on Home.
// Each test cleans its own plan through the API, so later specs see an empty
// My Day.

interface Day {
  date: string;
  items: { id: string; done: boolean; issue: { id: string; key: string; title: string } }[];
  done: number;
  total: number;
}

async function issue(page: Page, projectId: string, title: string): Promise<{ id: string; key: string }> {
  const res = await page.request.post(`/api/projects/${projectId}/issues`, { data: { type: "TASK", title } });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string; key: string };
}

async function clearPlan(page: Page): Promise<void> {
  const day = (await (await page.request.get("/api/my-day/today")).json()) as Day;
  for (const item of day.items) await page.request.delete(`/api/my-day/today/items/${item.id}`);
}

function myDay(page: Page) {
  return page.getByRole("region", { name: "My Day" });
}

test("an issue added from its page shows on Home, ticks and leaves", async ({ page }) => {
  await signInAs(page, DEMO_USERS.member);
  await clearPlan(page);
  const stamp = Date.now().toString(36);
  const projectId = await createProject(page, `My Day ${stamp}`, ("D" + stamp.toUpperCase()).slice(0, 10));
  const { id, key } = await issue(page, projectId, `Plan me ${stamp}`);
  try {
    await page.goto(`/projects/${projectId}/issues/${id}`);
    const add = page.getByRole("button", { name: "Add to My Day" });
    await expect(add).toBeEnabled({ timeout: 20000 });
    await add.click();
    await expect(page.getByRole("button", { name: /In My Day/ })).toHaveAttribute("aria-pressed", "true");

    await page.goto("/home");
    const panel = myDay(page);
    await expect(panel.getByRole("link", { name: new RegExp(`Plan me ${stamp}`) })).toBeVisible({ timeout: 20000 });
    await expect(panel.getByText("0 of 1 done")).toBeVisible();

    await panel.getByRole("checkbox", { name: `Mark ${key} done` }).click();
    await expect(panel.getByText("1 of 1 done")).toBeVisible();
    // The workflow move is offered, never made (BR-7).
    await expect(page.getByText(`Move ${key} to Done?`)).toBeVisible();
    // Accepted, the issue is done: the tick can't be cleared now (BR-6), so
    // it is disabled rather than offering an untick the server refuses.
    await page.getByRole("button", { name: "Move to Done" }).click();
    await expect(panel.getByRole("checkbox", { name: `${key} is done in its project (Done)` })).toBeDisabled({
      timeout: 15000,
    });

    await panel.getByRole("button", { name: `Remove ${key} from My Day` }).click();
    await expect(panel.getByText("Plan your day")).toBeVisible();
  } finally {
    await clearPlan(page);
  }
});

test("items reorder by keyboard, and the order survives a reload", async ({ page }) => {
  await signInAs(page, DEMO_USERS.member);
  await clearPlan(page);
  const stamp = Date.now().toString(36);
  const projectId = await createProject(page, `Order ${stamp}`, ("O" + stamp.toUpperCase()).slice(0, 10));
  const first = await issue(page, projectId, `First ${stamp}`);
  const second = await issue(page, projectId, `Second ${stamp}`);
  try {
    for (const i of [first, second]) {
      expect((await page.request.post("/api/my-day/today/items", { data: { issueId: i.id } })).status()).toBe(201);
    }
    await page.goto("/home");
    const panel = myDay(page);
    const handle = panel.getByRole("button", { name: `Reorder ${second.key}` });
    await expect(handle).toBeVisible({ timeout: 20000 });
    await handle.focus();
    // The panel writes to the day it shows: /api/my-day/<date>/order.
    const saved = page.waitForResponse((r) => r.url().includes("/api/my-day/") && r.url().endsWith("/order"));
    // Each key waits for dnd-kit's announcement: an arrow pressed before the
    // list is measured does nothing, and the item drops back where it was.
    const said = page.getByRole("status").filter({ hasText: second.key });
    await page.keyboard.press("Space");
    // "Picked up" is replaced by the first "is at position" almost at once.
    await expect(said).toContainText(new RegExp(`Picked up ${second.key}|${second.key} is at position 2 of 2`));
    // dnd-kit measures the droppables asynchronously after pick-up, so the
    // first arrow can land before they exist; press again as a person would.
    await expect(async () => {
      await page.keyboard.press("ArrowUp");
      await expect(said).toContainText(`${second.key} is at position 1 of 2`, { timeout: 1000 });
    }).toPass({ timeout: 10000 });
    await page.keyboard.press("Space");
    expect((await saved).status()).toBe(200);

    await page.reload();
    const titles = myDay(page).getByRole("list", { name: "Today's plan" }).getByRole("link");
    await expect(titles.first()).toContainText(`Second ${stamp}`, { timeout: 20000 });
  } finally {
    await clearPlan(page);
  }
});

test("a plan is private: nobody else can read or change it", async ({ browser }) => {
  const owner = await browser.newPage();
  await signInAs(owner, DEMO_USERS.member);
  await clearPlan(owner);
  const stamp = Date.now().toString(36);
  const projectId = await createProject(owner, `Private ${stamp}`, ("V" + stamp.toUpperCase()).slice(0, 10));
  const { id } = await issue(owner, projectId, `Secret plan ${stamp}`);
  const added = (await (await owner.request.post("/api/my-day/today/items", { data: { issueId: id } })).json()) as Day;
  const itemId = added.items[0]!.id;

  const admin = await browser.newPage();
  await signInAs(admin, DEMO_USERS.admin);
  try {
    const theirs = (await (await admin.request.get("/api/my-day/today")).json()) as Day;
    expect(JSON.stringify(theirs)).not.toContain(`Secret plan ${stamp}`);
    expect((await admin.request.patch(`/api/my-day/today/items/${itemId}`, { data: { done: true } })).status()).toBe(404);
    expect((await admin.request.delete(`/api/my-day/today/items/${itemId}`)).status()).toBe(404);
  } finally {
    await clearPlan(owner);
    await owner.close();
    await admin.close();
  }
});

test("My Day works on a phone-width screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, DEMO_USERS.member);
  await page.goto("/home");
  const panel = myDay(page);
  await expect(panel).toBeVisible({ timeout: 20000 });
  await expect(panel.getByRole("searchbox", { name: "Search issues to add to today" })).toBeVisible();
});
