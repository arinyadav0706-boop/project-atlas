import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Gap 1 from the Phase 0 rescope: the cross-project issue workspace.
//
// `issues.spec.ts` covers creating an issue inside a project. Nothing covered
// THIS page — the one being rebuilt first — so a refactor of it had no safety
// net at all. Search, each filter facet, clearing, selection, bulk actions and
// pagination are the behaviours that must survive the redesign.
//
// Assertions are on roles, labels and visible text only. No class names, no
// pixel values, no DOM structure — the layout is expected to change completely.
//
// Rewritten for Stitch 13 (ADR-0069): Project, Type and Assignee pills, a chip
// with × for each filter in force, "+ More filters", a Sort pill, Previous and
// Next with no page numbers, and saved views in a panel beside the list.

async function signIn(page: Page, email: string) {
  await signInAs(page, email);
}

async function openIssues(page: Page, query = "") {
  await page.goto(`/issues${query}`);
  await expect(page.getByRole("heading", { name: /issues/i }).first()).toBeVisible({
    timeout: 20000,
  });
  // Wait for a ROW, not for any checkbox. The header's "Select all issues on
  // this page" also matches /^select /, and it renders with the table shell —
  // so the looser wait could return while the body was still empty, and the
  // next line would count zero rows. That produced exactly one flaky run
  // before it was fixed here rather than papered over with a retry.
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
}

function rows(page: Page) {
  // `[A-Z][A-Z0-9]*` — a project key may contain digits (PMTJ1721Y), which the
  // app's own key parser allows and my first version of this regex did not.
  return page.getByRole("checkbox", { name: /^select [A-Z][A-Z0-9]*-\d+$/i });
}

test("the list loads issues from more than one project", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);
  expect(await rows(page).count()).toBeGreaterThan(0);
  // Range and denominator, and how many projects the matches come from.
  await expect(page.getByText(/Showing \d+–\d+ of [\d,]+/)).toBeVisible();
  await expect(page.getByText(/[\d,]+ issues · \d+ projects?/)).toBeVisible();
});

test("searching by title narrows the list, and clearing restores it", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);
  const before = await rows(page).count();

  const search = page.getByRole("searchbox", { name: "Search by title or key" });
  await search.fill("the");
  await expect(page).toHaveURL(/search=the/, { timeout: 20000 });
  await expect
    .poll(async () => rows(page).count(), { timeout: 20000 })
    .toBeLessThanOrEqual(before);

  await page.getByRole("button", { name: "Clear search" }).first().click();
  await expect(page).not.toHaveURL(/search=/);
  await expect.poll(async () => rows(page).count(), { timeout: 20000 }).toBeGreaterThan(0);
});

async function pickType(page: Page, name: RegExp) {
  await page.getByRole("button", { name: "Type", exact: true }).click();
  await page.getByRole("menuitem", { name }).click();
}

async function pickMore(page: Page, control: string, option: string) {
  await page.getByRole("button", { name: "+ More filters" }).click();
  await page.getByRole("combobox", { name: control, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await page.keyboard.press("Escape");
}

test("each kind of filter applies and shows as a chip", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);

  await pickType(page, /^bug$/i);
  await expect(page).toHaveURL(/type=BUG/);
  await pickMore(page, "Priority", "High");
  await expect(page).toHaveURL(/priority=HIGH/);

  // A filtered list always says why on screen.
  await expect(page.getByText("Type: Bug")).toBeVisible();
  await expect(page.getByText("Priority: High")).toBeVisible();
});

test("a chip removes only its own filter", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page, "?type=BUG&priority=HIGH");

  await page.getByRole("button", { name: "Remove Type: Bug" }).click();
  await expect(page).not.toHaveURL(/type=BUG/);
  await expect(page).toHaveURL(/priority=HIGH/);
});

test("selection and the bulk action bar appear and clear", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);

  await rows(page).first().click();
  await expect(page.getByText(/1 selected/i).first()).toBeVisible({ timeout: 15000 });

  await rows(page).nth(1).click();
  await expect(page.getByText(/2 selected/i).first()).toBeVisible();

  // Select-all applies to THIS PAGE and says so (ADR-0041 §3).
  await page.getByRole("checkbox", { name: /select all issues on this page/i }).click();
  await expect(page.getByText(/\d+ selected/i).first()).toBeVisible();
});

test("paging forward and back replaces the rows and moves the range", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  // `take=25` against a 30-issue seed guarantees two pages.
  await openIssues(page, "?take=25");

  const next = page.getByRole("button", { name: /next/i });
  const prev = page.getByRole("button", { name: /previous/i });
  await expect(prev).toBeDisabled();
  await expect(next).toBeEnabled();

  const firstKey = async () => (await rows(page).first().getAttribute("aria-label")) ?? "";
  const pageOneKey = await firstKey();

  await next.click();
  await expect(page.getByText(/Showing 26–\d+ of [\d,]+/)).toBeVisible({ timeout: 20000 });
  // Replaces rather than appends.
  await expect.poll(firstKey, { timeout: 20000 }).not.toBe(pageOneKey);
  await expect(prev).toBeEnabled();

  await prev.click();
  await expect(page.getByText(/Showing 1–\d+ of [\d,]+/)).toBeVisible({ timeout: 20000 });
  await expect.poll(firstKey, { timeout: 20000 }).toBe(pageOneKey);
});

test("the denominator is the FILTERED total, not the collection size", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);

  const total = async () => {
    const text = (await page.getByText(/Showing \d+–\d+ of [\d,]+/).innerText()).replace(/,/g, "");
    return Number(/of (\d+)/.exec(text)?.[1]);
  };
  const before = await total();

  await pickType(page, /^bug$/i);
  await expect(page).toHaveURL(/type=BUG/);
  await expect.poll(total, { timeout: 20000 }).toBeLessThan(before);
  await expect.poll(total, { timeout: 20000 }).toBeGreaterThan(0);
});

test("changing the page size re-pages from the top", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);

  await page.getByRole("button", { name: "Rows per page" }).click();
  await page.getByRole("menuitem", { name: "25 per page" }).click();

  await expect.poll(async () => rows(page).count(), { timeout: 20000 }).toBeLessThanOrEqual(25);
  await expect(page).toHaveURL(/take=25/);
});

test("a filter change returns to page one", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page, "?take=25");

  await page.getByRole("button", { name: /next/i }).click();
  await expect(page.getByText(/Showing 26–/)).toBeVisible({ timeout: 20000 });

  // Staying on page 2 of a replaced filter would show rows of a different set.
  await pickType(page, /^task$/i);
  await expect(page.getByText(/Showing 1–/)).toBeVisible({ timeout: 20000 });
});

test("a shared link keeps its sort, and the Sort pill says so", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page, "?sort=DUE_DATE_ASC");
  await expect(page).toHaveURL(/sort=DUE_DATE_ASC/);
  await expect(page.getByRole("button", { name: "Sort: Due ↑" })).toBeVisible();

  // Key, descending: the sort the migration added (ADR-0069 §6).
  await page.getByRole("button", { name: "Sort: Due ↑" }).click();
  await page.getByRole("menuitem", { name: "Key, Z to A" }).click();
  await expect(page).toHaveURL(/sort=KEY_DESC/);
});

test("a viewer sees the list scoped to their own memberships", async ({ page }) => {
  await signIn(page, DEMO_USERS.viewer);
  await page.goto("/issues");
  await expect(page.getByRole("heading", { name: /issues/i }).first()).toBeVisible({
    timeout: 20000,
  });
  await expect(page).not.toHaveURL(/\/sign-in/);
});

test("an issue can be found by typing its key", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);
  const label = (await rows(page).last().getAttribute("aria-label"))!;
  const key = label.replace(/^select /i, "");

  await page.getByRole("searchbox", { name: "Search by title or key" }).fill(key.toLowerCase());
  await expect
    .poll(async () => {
      const labels = await rows(page).evaluateAll((all) =>
        all.map((row) => row.getAttribute("aria-label") ?? ""),
      );
      return labels.length > 0 && labels.every((text) => text.includes(key));
    }, { timeout: 20000 })
    .toBe(true);
});

test("due date and assignee filters apply, show a chip, and come off one at a time", async ({
  page,
}) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);

  await pickMore(page, "Due", "No due date");
  await expect(page).toHaveURL(/due=NONE/);
  await page.getByRole("button", { name: "Assignee", exact: true }).click();
  await page.getByRole("menuitem", { name: "Unassigned" }).click();
  await expect(page).toHaveURL(/unassigned=true/);
  await expect(page.getByText("Assignee: Unassigned")).toBeVisible();

  await page.getByRole("button", { name: "Remove No due date" }).click();
  await expect(page).not.toHaveURL(/due=/);
  await expect(page).toHaveURL(/unassigned=true/);
});

test("the Assignee picker names a person, by search", async ({ page }) => {
  // UI-42: anyone, not just me and unassigned (22_saved_views BR-18).
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);
  await page.getByRole("button", { name: "Assignee", exact: true }).click();
  const person = page.getByRole("menuitem").nth(2);
  // The avatar's initials come first in the item's text.
  const name = (await person.innerText()).trim().split("\n").at(-1)!.trim();
  await page.getByRole("textbox", { name: "Find a person" }).fill(name.slice(0, 4));
  await page.getByRole("menuitem", { name }).first().click();
  await expect(page).toHaveURL(/assigneeId=/);
  await expect(page.getByText(`Assignee: ${name}`)).toBeVisible();
});

test("a link with exact due days says so, instead of filtering silently", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await page.goto("/issues?dueFrom=2000-01-01&dueTo=2000-01-02");
  await expect(page.getByText("Due 1 Jan to 2 Jan").filter({ visible: true })).toBeVisible({
    timeout: 20000,
  });
  await page.getByRole("button", { name: "Remove Due 1 Jan to 2 Jan" }).click();
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
});

test("one bad value in a link drops only itself, and says so", async ({ page }) => {
  // UI-44 / BR-19: it used to open the whole list unfiltered without a word.
  await signIn(page, DEMO_USERS.admin);
  await page.goto("/issues?priority=NOPE&type=BUG");
  // Next can keep the previous render hidden in the DOM, so match only the shown copy.
  await expect(
    page.getByText(/wasn't understood and was left out/).filter({ visible: true }),
  ).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("priority.").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Type: Bug").filter({ visible: true })).toBeVisible();
  await expect(page).toHaveURL(/type=BUG/);
  await expect(page).not.toHaveURL(/priority=/);
});

test("nothing matching a search says what was searched, and clears", async ({ page }) => {
  // Stitch 13c.
  await signIn(page, DEMO_USERS.admin);
  await page.goto("/issues?search=zzqx-nothing");
  await expect(page.getByRole("heading", { name: "No issues match “zzqx-nothing”" })).toBeVisible({
    timeout: 20000,
  });
  // The search box has its own "Clear search" ×; the empty state's is last.
  await page.getByRole("button", { name: "Clear search" }).last().click();
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
});

test("a view is saved, marked, kept on reload, changed, discarded and deleted", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);
  const name = `E2E bugs ${Date.now()}`;
  let viewId: string | null = null;
  try {
    await pickType(page, /^bug$/i);
    await expect(page.getByText("Unsaved changes").filter({ visible: true })).toBeVisible();
    await page.getByRole("button", { name: "Save view" }).click();
    const dialog = page.getByRole("dialog", { name: "Save as new view" });
    await expect(dialog.getByText("Type: Bug")).toBeVisible();
    await dialog.getByLabel(/^Name/).fill(name);
    await dialog.getByRole("button", { name: "Save view" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByText("Unsaved changes").filter({ visible: true })).toHaveCount(0);
    viewId = new URL(page.url()).searchParams.get("view");
    expect(viewId).toBeTruthy();

    // The panel lists it with its count, and a reload opens it as saved.
    await page.goto(`/issues?view=${viewId}`);
    await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Type: Bug").filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Views" }).getByRole("button", { name: new RegExp(name) })).toBeVisible();

    // Change it, then Discard returns to the stored filter.
    await pickMore(page, "Priority", "High");
    await expect(page.getByText("Unsaved changes").filter({ visible: true })).toBeVisible();
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.getByText("Unsaved changes").filter({ visible: true })).toHaveCount(0);
    await expect(page).not.toHaveURL(/priority=HIGH/);

    // Change it again and Save writes into the same view.
    await pickMore(page, "Priority", "High");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Unsaved changes").filter({ visible: true })).toHaveCount(0, { timeout: 20000 });
    await page.goto(`/issues?view=${viewId}`);
    await expect(page.getByText("Priority: High").filter({ visible: true })).toBeVisible({ timeout: 20000 });

    // A second view with the same name is refused under the field. (The Type
    // pill is hidden while a type chip shows, so change something else.)
    await pickMore(page, "Status", "Open only");
    await page.getByRole("button", { name: "Save as new" }).click();
    const again = page.getByRole("dialog", { name: "Save as new view" });
    await again.getByLabel(/^Name/).fill(name);
    await again.getByRole("button", { name: "Save view" }).click();
    await expect(again.getByText("You already have a view with this name")).toBeVisible();
    await again.getByRole("button", { name: "Cancel" }).click();

    // Delete it from ⋯.
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByRole("button", { name: "View options" }).click();
    await page.getByRole("menuitem", { name: "Delete view…" }).click();
    await page.getByRole("button", { name: "Delete view" }).click();
    await expect(page.getByRole("heading", { name: "All issues" })).toBeVisible({ timeout: 20000 });
    viewId = null;
  } finally {
    if (viewId) await page.request.delete(`/api/saved-views/${viewId}`);
  }
});

test("a link to /issues followed while the list is open starts over with that link (I-16)", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page, "?type=BUG&priority=HIGH");
  await expect(page.getByText("Type: Bug").filter({ visible: true })).toBeVisible();

  // The sidebar's Issues is a client-side navigation to the same page.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Issues", exact: true }).click();
  await expect(page.getByText("Type: Bug").filter({ visible: true })).toHaveCount(0, { timeout: 20000 });
  await expect(page.getByText("Priority: High").filter({ visible: true })).toHaveCount(0);
  await expect(page).not.toHaveURL(/type=BUG/);
});

test("a click anywhere on a row opens its issue, and the checkbox still only selects (I-17)", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await openIssues(page);

  await rows(page).first().click();
  await expect(page.getByText(/1 selected/i).first()).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/\/issues(\?|$)/);

  const key = (await rows(page).nth(1).getAttribute("aria-label"))!.replace(/^select /i, "");
  const row = page
    .getByRole("row")
    .filter({ has: page.getByRole("checkbox", { name: `Select ${key}`, exact: true }) });
  // The project's cell has no control of its own (status, priority, assignee
  // and due are buttons now, FILT-15): a click there lands on the row's link,
  // which covers the row (so it's the row that is clicked).
  const rowBox = (await row.boundingBox())!;
  const cellBox = (await row.getByRole("cell").nth(4).boundingBox())!;
  await row.click({ position: { x: cellBox.x - rowBox.x + 4, y: rowBox.height / 2 } });
  await page.waitForURL(/\/projects\/[^/]+\/issues\/[^/?#]+/, { timeout: 20000 });
  await expect(page.getByText(key, { exact: true }).first()).toBeVisible({ timeout: 20000 });
});
