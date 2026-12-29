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
