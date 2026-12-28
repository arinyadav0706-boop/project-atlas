import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Dashboards (25_dashboards.md). These pin behaviour, not looks, so they hold
// across a restyle.

async function api(page: Page) {
  return async (method: "post" | "put", url: string, data: unknown) => {
    const res = await page.request[method](url, { data });
    expect(res.ok(), `${method} ${url}: ${res.status()}`).toBe(true);
    return res.json();
  };
}

/** The owner's Edit control: a button before Stitch 17, a switch after. */
function editToggle(page: Page) {
  return page
    .getByRole("button", { name: "Edit", exact: true })
    .or(page.getByRole("switch", { name: "Edit" }));
}

// A widget that follows a saved view must open that view's issues, not every
// issue (BR-4).
test("a saved-view widget opens the issues it counted", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const json = await api(page);
  const stamp = Date.now();
  const view = await json("post", "/api/saved-views", {
    name: `Bugs ${stamp}`,
    filter: { type: "BUG" },
  });
  const dashboard = await json("post", "/api/dashboards", { name: `Board ${stamp}` });
  await json("put", `/api/dashboards/${dashboard.id}/widgets`, {
    widgets: [{ title: "Bug count", type: "STAT", savedViewId: view.id }],
  });

  await page.goto(`/dashboards?d=${dashboard.id}`);
  await expect(page.getByRole("heading", { name: "Bug count" })).toBeVisible({ timeout: 15000 });
  // Stitch 17 moved "Open" into the card's ⋯ menu.
  await page.getByRole("button", { name: "More for Bug count" }).click();
  const open = page.getByRole("menuitem", { name: "Open in Issues" });
  await expect(open).toHaveAttribute("href", "/issues?type=BUG", { timeout: 15000 });
  // And the footer names the view the number came from (BR-4).
  await expect(page.getByText(`saved view: Bugs ${stamp}`).first()).toBeVisible();
  await open.click();
  await page.waitForURL(/\/issues\?.*type=BUG/);
});

test("each card type shows its data, and a list row opens its issue", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const json = await api(page);
  const dashboard = await json("post", "/api/dashboards", { name: `Types ${Date.now()}` });
  await json("put", `/api/dashboards/${dashboard.id}/widgets`, {
    widgets: [
      { title: "All issues", type: "STAT" },
      { title: "By status", type: "BREAKDOWN", width: "MEDIUM", breakdownBy: "STATUS" },
      { title: "Latest", type: "LIST", width: "MEDIUM" },
    ],
  });
  const data = (await (await page.request.get(`/api/dashboards/${dashboard.id}/data`)).json()) as {
    kind: string;
    count?: number;
    items?: { id: string; key: string; title: string }[];
  }[];
  const stat = data.find((d) => d.kind === "stat")!;
  const first = data.find((d) => d.kind === "list")!.items![0]!;

  await page.goto(`/dashboards?d=${dashboard.id}`);
  for (const title of ["All issues", "By status", "Latest"]) {
    await expect(page.getByRole("heading", { name: title })).toBeVisible({ timeout: 15000 });
  }
  await expect(page.getByText(stat.count!.toLocaleString("en-US"), { exact: true }).first()).toBeVisible();

  const row = page.getByRole("link", { name: new RegExp(first.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).first();
  await expect(row).toBeVisible();
  await row.click();
  await page.waitForURL(new RegExp(`/issues/${first.id}`));
});

test("the owner adds, edits and removes a card in edit mode", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const json = await api(page);
  const dashboard = await json("post", "/api/dashboards", { name: `Edit ${Date.now()}` });
  await json("put", `/api/dashboards/${dashboard.id}/widgets`, {
    widgets: [{ title: "Keep me", type: "STAT" }],
  });

  await page.goto(`/dashboards?d=${dashboard.id}`);
  await expect(page.getByRole("heading", { name: "Keep me" })).toBeVisible({ timeout: 15000 });
  // Out of edit mode, a card offers no grip and no pencil.
  await expect(page.getByRole("button", { name: "Edit Keep me" })).toHaveCount(0);

  await editToggle(page).click();
  await expect(page.getByRole("button", { name: "Reorder Keep me" })).toBeVisible();

  // Add a list card.
  await page.getByRole("button", { name: /Add card/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "List" }).or(dialog.getByRole("button", { name: /^List/ })).first().click();
  await dialog.getByLabel("Title", { exact: true }).fill("Fresh list");
  await dialog.getByRole("button", { name: /^(Add|Save) card$/ }).click();
  await expect(page.getByRole("heading", { name: "Fresh list" })).toBeVisible({ timeout: 15000 });

  // Rename it.
  await page.getByRole("button", { name: "Edit Fresh list" }).click();
  await dialog.getByLabel("Title", { exact: true }).fill("Renamed list");
  await dialog.getByRole("button", { name: "Save card" }).click();
  await expect(page.getByRole("heading", { name: "Renamed list" })).toBeVisible({ timeout: 15000 });

  // Remove it, and the removal is saved.
  await page.getByRole("button", { name: "Edit Renamed list" }).click();
  await dialog.getByRole("button", { name: /Remove card/ }).click();
  await expect(page.getByRole("heading", { name: "Renamed list" })).toHaveCount(0);
  await expect
    .poll(async () => {
      const saved = (await (await page.request.get(`/api/dashboards/${dashboard.id}`)).json()) as {
        widgets: { title: string }[];
      };
      return saved.widgets.map((w) => w.title);
    })
    .toEqual(["Keep me"]);
});

test("someone else's shared dashboard is read-only", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const json = await api(page);
  const name = `Shared ${Date.now()}`;
  const dashboard = await json("post", "/api/dashboards", { name, visibility: "SHARED" });
  await json("put", `/api/dashboards/${dashboard.id}/widgets`, {
    widgets: [{ title: "Team count", type: "STAT" }],
  });

  await page.context().clearCookies();
  await signInAs(page, DEMO_USERS.member);
  await page.goto(`/dashboards?d=${dashboard.id}`);
  await expect(page.getByRole("heading", { name: "Team count" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("heading", { name, level: 1 }).or(page.getByRole("heading", { name, level: 2 })).first()).toBeVisible();
  await expect(editToggle(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Add card/ })).toHaveCount(0);
});

test("a dashboard with no cards invites the owner to add one", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const json = await api(page);
  const dashboard = await json("post", "/api/dashboards", { name: `Empty ${Date.now()}` });
  await page.goto(`/dashboards?d=${dashboard.id}`);
  await expect(page.getByText("No cards yet").filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: /Add your first card/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

// BR-13 — a list card with its own filter keeps the order chosen for it.
test("a list card sorts oldest first and says so", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const json = await api(page);
  const dashboard = await json("post", "/api/dashboards", { name: `Sort ${Date.now()}` });
  await json("put", `/api/dashboards/${dashboard.id}/widgets`, {
    widgets: [{ title: "Oldest", type: "LIST", sort: "CREATED_ASC" }],
  });

  await page.goto(`/dashboards?d=${dashboard.id}`);
  await expect(page.getByText("all issues · oldest first", { exact: false }).first()).toBeVisible({
    timeout: 15000,
  });
  const data = (await (await page.request.get(`/api/dashboards/${dashboard.id}/data`)).json()) as {
    items: { createdAt: string }[];
  }[];
  const created = data[0]!.items.map((i) => i.createdAt);
  expect(created).toEqual([...created].sort());

  // The dialog shows the order, and changing it is saved.
  await editToggle(page).click();
  await page.getByRole("button", { name: "Edit Oldest" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Sort")).toContainText("Oldest first");
  await dialog.getByLabel("Sort").click();
  await page.getByRole("option", { name: "Newest first" }).click();
  await dialog.getByRole("button", { name: "Save card" }).click();
  await expect
    .poll(async () => {
      const saved = (await (await page.request.get(`/api/dashboards/${dashboard.id}`)).json()) as {
        widgets: { sort: string | null }[];
      };
      return saved.widgets[0]!.sort;
    })
    .toBe("CREATED_DESC");
});

// Audit A-12…A-14: a bar opens its slice, a list says how much it holds and
// links to the rest — for a reader of someone else's dashboard too.
test("a breakdown bar opens its slice and a list card links to all of it, for a reader too", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const json = await api(page);
  const name = `Slices ${Date.now()}`;
  const dashboard = await json("post", "/api/dashboards", { name, visibility: "SHARED" });
  await json("put", `/api/dashboards/${dashboard.id}/widgets`, {
    widgets: [
      { title: "Open by status", type: "BREAKDOWN", width: "MEDIUM", breakdownBy: "STATUS", filter: { openOnly: true } },
      { title: "By type", type: "BREAKDOWN", width: "MEDIUM", breakdownBy: "TYPE" },
      { title: "Newest", type: "LIST", width: "MEDIUM", sort: "CREATED_DESC" },
    ],
  });
  await page.context().clearCookies();
  await signInAs(page, DEMO_USERS.member);
  // Read as the reader: a shared dashboard counts each viewer's own projects
  // (25_dashboards), so the owner's total is not theirs.
  const data = (await (await page.request.get(`/api/dashboards/${dashboard.id}/data`)).json()) as {
    kind: string;
    total?: number;
    items?: unknown[];
  }[];
  const list = data.find((d) => d.kind === "list")!;
  await page.goto(`/dashboards?d=${dashboard.id}`);

  const byStatus = page.getByRole("region", { name: "Open by status" });
  const todo = byStatus.getByRole("link", { name: /^To do: [\d,]+ — open these issues$/ });
  await expect(todo).toBeVisible({ timeout: 15000 });
  // The slice's value replaces the card's open-only: the specific answer wins.
  const href = new URL((await todo.getAttribute("href"))!, "http://x");
  expect(href.pathname).toBe("/issues");
  expect(href.searchParams.get("status")).toBe("TODO");
  // DSH-3: the list it opens holds the number the bar shows.
  const shown = Number(/^To do: ([\d,]+)/.exec((await todo.getAttribute("aria-label"))!)![1]!.replace(/,/g, ""));
  const query = new URLSearchParams(href.searchParams);
  query.delete("group");
  query.set("take", "1");
  const opened = (await (await page.request.get(`/api/issues?${query.toString()}`)).json()) as { totalCount: number };
  expect(opened.totalCount).toBe(shown);

  // Type labels are words, never the enum (A-13).
  await expect(page.getByRole("region", { name: "By type" }).getByText("SUBTASK", { exact: true })).toHaveCount(0);

  const newest = page.getByRole("region", { name: "Newest" });
  await expect(newest.getByText(`${list.items!.length} of ${list.total!.toLocaleString("en-US")}`)).toBeVisible();
  const all = newest.getByRole("link", { name: "View all" });
  await expect(all).toHaveAttribute("href", /\/issues\?.*sort=CREATED_DESC/);
  await all.click();
  await page.waitForURL(/\/issues\?.*sort=CREATED_DESC/);
});
