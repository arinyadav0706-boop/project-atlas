import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// Pickers over lists too long to read whole (FILT-29): the Label filter
// (17_labels BR-9) and the Issues workspace's saved views (22_saved_views
// BR-16a) read a first page, and find the rest by typing. Everything made
// here is deleted again, so the shared e2e organization doesn't grow.

async function made(page: Page, url: string, data: unknown): Promise<{ id: string }> {
  const res = await page.request.post(url, { data });
  expect(res.ok(), `POST ${url}: ${res.status()}`).toBe(true);
  return res.json();
}

test("the Label filter past its first page searches the server and names its chip", async ({ page }) => {
  test.setTimeout(120_000);
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, `Labels page ${Date.now()}`);
  const tag = Date.now().toString(36);
  // 51 of ours guarantees the organization has more labels than one page.
  const ids: string[] = [];
  try {
    for (let i = 0; i < 51; i++) {
      ids.push((await made(page, "/api/labels", { name: `zz-${tag}-${String(i).padStart(2, "0")}`, color: "#2563EB" })).id);
    }
    await page.goto(`/projects/${projectId}/board`);
    await page.getByRole("button", { name: "Filter", exact: true }).click();
    await page.getByRole("menuitem", { name: "Labels" }).click();
    await expect(page.getByText("Type to find more")).toBeVisible({ timeout: 15000 });

    const last = `zz-${tag}-50`;
    await page.getByRole("textbox", { name: "Find a label" }).fill(last);
    await page.getByRole("menuitemcheckbox", { name: last }).click();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/labelIds=/);
    // The page read the filter's label by id, so the chip names it.
    await expect(page.getByText(last).first()).toBeVisible({ timeout: 15000 });
  } finally {
    for (const id of ids) await page.request.delete(`/api/labels/${id}`);
  }
});

test("the view panel counts every view, and View all finds them", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAs(page, DEMO_USERS.lead);
  const tag = Date.now().toString(36);
  const ids: string[] = [];
  try {
    // Nine more than any panel shows (8) whatever the person had already.
    for (let i = 0; i < 9; i++) {
      ids.push((await made(page, "/api/saved-views", { name: `View ${tag} ${i}`, filter: { type: "BUG" } })).id);
    }
    await page.goto("/issues");
    const panel = page.getByRole("complementary", { name: "Views" });
    const viewAll = panel.getByRole("button", { name: /^View all \d+ views →$/ });
    await expect(viewAll).toBeVisible({ timeout: 20000 });
    const total = Number((await viewAll.textContent())?.match(/\d+/)?.[0]);
    expect(total).toBeGreaterThanOrEqual(9);

    await viewAll.click();
    const dialog = page.getByRole("dialog", { name: "All views" });
    // The dialog's own count is every view the person may open, theirs and shared.
    await expect(dialog.getByText(/\d+ views?\./)).toBeVisible({ timeout: 15000 });
    const find = dialog.getByRole("textbox", { name: "Find a view" });
    // A search field only once there are more than a page of views.
    if (await find.isVisible()) await find.fill(`View ${tag} 8`);
    // Exact: each row also has a "Delete View …" button.
    await dialog.getByRole("button", { name: `View ${tag} 8`, exact: true }).click();
    await expect(page.getByRole("heading", { name: `View ${tag} 8` })).toBeVisible({ timeout: 15000 });
  } finally {
    for (const id of ids) await page.request.delete(`/api/saved-views/${id}`);
  }
});

// FILT-32: Settings → Labels pages on the server (17_labels BR-10), the
// automation builder's label menu searches (BR-9), and dashboards' saved-view
// field is a searched picker (25_dashboards, 22_saved_views BR-16a).

test("Settings → Labels reads a page with a count, the next page and a search from the server", async ({ page }) => {
  test.setTimeout(120_000);
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, `Labels table ${Date.now()}`);
  const tag = Date.now().toString(36);
  const ids: string[] = [];
  try {
    for (let i = 0; i < 11; i++) {
      ids.push((await made(page, "/api/labels", { name: `tb-${tag}-${String(i).padStart(2, "0")}`, color: "#2563EB" })).id);
    }
    const main = page.locator("#main");
    // Our 11 alone, through the URL's words: a page of 10 and a count.
    await page.goto(`/projects/${projectId}/settings/labels?q=tb-${tag}`);
    await expect(main.getByText("Showing 1–10 of 11")).toBeVisible({ timeout: 15000 });
    await expect(main.getByRole("link", { name: `tb-${tag}-10`, exact: true })).toHaveCount(0);

    await main.getByRole("navigation", { name: "Labels pages" }).getByRole("button", { name: "Next page" }).click();
    await page.waitForURL(/page=2/);
    await expect(main.getByRole("link", { name: `tb-${tag}-10`, exact: true })).toBeVisible({ timeout: 15000 });
    await expect(main.getByText("Showing 11–11 of 11")).toBeVisible();

    // Typing searches the server after a pause, from the first page.
    await main.getByRole("searchbox", { name: "Filter labels" }).fill(`tb-${tag}-03`);
    await page.waitForURL(new RegExp(`q=tb-${tag}-03`));
    await expect(main.getByRole("link", { name: `tb-${tag}-03`, exact: true })).toBeVisible({ timeout: 15000 });
    await expect(main.getByRole("link", { name: `tb-${tag}-04`, exact: true })).toHaveCount(0);
  } finally {
    for (const id of ids) await page.request.delete(`/api/labels/${id}`);
  }
});

test("the automation builder's Has label menu finds a label past its first page and names it", async ({ page }) => {
  test.setTimeout(120_000);
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, `Rule labels ${Date.now()}`);
  const tag = Date.now().toString(36);
  const ids: string[] = [];
  try {
    // 51 of ours guarantees more labels than one page.
    for (let i = 0; i < 51; i++) {
      ids.push((await made(page, "/api/labels", { name: `zr-${tag}-${String(i).padStart(2, "0")}`, color: "#2563EB" })).id);
    }
    await page.goto(`/projects/${projectId}/settings/automations`);
    const main = page.locator("#main");
    await main.getByRole("button", { name: "+ New rule" }).click();
    const dialog = page.getByRole("dialog", { name: "New rule" });
    await dialog.getByLabel("Rule name").fill(`Label rule ${tag}`);
    await dialog.getByRole("button", { name: "+ Add condition" }).click();
    await dialog.getByRole("combobox", { name: "Condition" }).selectOption("HAS_LABEL");
    await expect(dialog.getByText("Pick at least one value for “Has label”.")).toBeVisible();

    await dialog.getByRole("button", { name: "Add a label" }).click();
    await expect(page.getByText("Type to find more")).toBeVisible({ timeout: 15000 });
    const last = `zr-${tag}-50`;
    await page.getByRole("textbox", { name: "Find a label" }).fill(last);
    await page.getByRole("menuitemcheckbox", { name: last, exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(dialog.getByRole("button", { name: `Remove ${last}`, exact: true })).toBeVisible();

    await dialog.getByRole("button", { name: "Create rule" }).click();
    await expect(dialog).toBeHidden();
    // The saved rule's sentence names the label it was given.
    await expect(main.getByRole("list", { name: "Rules" }).getByText(last)).toBeVisible({ timeout: 15000 });
    await page.reload();
    await expect(main.getByRole("list", { name: "Rules" }).getByText(last)).toBeVisible({ timeout: 15000 });
  } finally {
    for (const id of ids) await page.request.delete(`/api/labels/${id}`);
  }
});

test("a dashboard card picks its saved view from a searched list, and edit names it", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const tag = Date.now().toString(36);
  const view = await made(page, "/api/saved-views", { name: `Picker view ${tag}`, filter: { type: "BUG" } });
  const dashboard = await made(page, "/api/dashboards", { name: `Picker board ${tag}` });
  try {
    await page.goto(`/dashboards?d=${dashboard.id}`);
    await page.getByRole("switch", { name: "Edit" }).click();
    await page.getByRole("button", { name: /Add card/ }).first().click();
    const dialog = page.getByRole("dialog", { name: "Add card" });
    await dialog.getByLabel("Title", { exact: true }).fill(`From view ${tag}`);
    await dialog.getByRole("radio", { name: /^Use a saved view/ }).click();

    await dialog.getByRole("button", { name: "Saved view", exact: true }).click();
    await page.getByRole("searchbox", { name: "Search views" }).fill(`Picker view ${tag}`);
    await page.getByRole("listbox", { name: "Saved views" }).getByRole("option", { name: `Picker view ${tag}`, exact: true }).click();
    await expect(dialog.getByRole("button", { name: "Saved view", exact: true })).toHaveText(`Picker view ${tag}`);
    await dialog.getByRole("button", { name: "Add card", exact: true }).click();
    await expect(page.getByText(`saved view: Picker view ${tag}`).first()).toBeVisible({ timeout: 15000 });

    // Reopened, the card's view is named (read by id past any page).
    await page.getByRole("button", { name: `Edit From view ${tag}`, exact: true }).click();
    const edit = page.getByRole("dialog", { name: "Edit card" });
    await expect(edit.getByRole("button", { name: "Saved view", exact: true })).toHaveText(`Picker view ${tag}`, { timeout: 15000 });
  } finally {
    await page.request.delete(`/api/dashboards/${dashboard.id}`);
    await page.request.delete(`/api/saved-views/${view.id}`);
  }
});
