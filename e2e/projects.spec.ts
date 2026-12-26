import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// The Projects page (03_projects.md, UI and Acceptance Criteria). Each test makes
// its own projects and deletes them, so the order the files run in doesn't matter.

const stamp = () => Date.now().toString(36).slice(-6).toUpperCase();

async function addProject(request: APIRequestContext, name: string, key: string) {
  const response = await request.post("/api/projects", { data: { key, name } });
  expect(response.status(), `create ${key}`).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

const filter = (page: Page) => page.getByRole("textbox", { name: "Filter projects" });
const table = (page: Page) => page.getByRole("main").getByRole("table");
// Each row's name link; the row's open-issue count is a link too (audit S-8).
const nameLinks = (page: Page) => table(page).getByRole("link").filter({ hasNotText: "open issues in" });
const starredCards = (page: Page) => page.getByRole("region", { name: "Starred" });
const showing = (page: Page, status: "Active" | "Archived") =>
  page.getByRole("radio", { name: new RegExp(`^${status}`) });

test("creating a project suggests a key, refuses a taken one and opens the project", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.lead);
  const taken = `T${stamp()}`;
  const ids = [await addProject(page.request, `Taken ${taken}`, taken)];
  try {
    await page.goto("/projects");
    await page.getByRole("heading", { name: "Projects", level: 1 }).waitFor();
    await page.keyboard.press("c");
    const dialog = page.getByRole("dialog", { name: "Create project" });
    const key = dialog.getByLabel("Key");

    await dialog.getByLabel("Name").fill("Design System");
    await expect(key).toHaveValue("DS");

    // Once somebody writes their own key, the name no longer changes it.
    await key.fill("");
    await key.pressSequentially(taken.toLowerCase());
    await expect(key).toHaveValue(taken);
    const name = `Design System ${taken}`;
    await dialog.getByLabel("Name").fill(name);
    await expect(key).toHaveValue(taken);

    await key.press("Enter");
    await expect(dialog.getByText(`${taken} is already used by another project.`)).toBeVisible();
    await expect(key).toBeFocused();
    await expect(dialog.getByLabel("Name")).toHaveValue(name);

    await key.fill(`U${taken.slice(1)}`);
    await dialog.getByRole("button", { name: "Create project" }).click();
    await page.waitForURL(/\/projects\/[^/]+\/issues/);
    ids.push(/projects\/([^/]+)/.exec(page.url())![1]!);
    await expect(page.getByRole("main").getByText(name).first()).toBeVisible();
  } finally {
    for (const id of ids) await page.request.delete(`/api/projects/${id}`);
  }
});

test("a starred project comes first and is still starred after a reload", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const tag = stamp();
  const older = await addProject(page.request, `Older ${tag}`, `O${tag}`);
  const newer = await addProject(page.request, `Newer ${tag}`, `N${tag}`);
  try {
    await page.goto(`/projects?q=${tag}`);
    const names = nameLinks(page);
    await expect(names).toHaveText([`Newer ${tag}`, `Older ${tag}`]);

    const star = table(page).getByRole("button", { name: `Star Older ${tag}` });
    // Opening a project in a new tab leaves this one alone.
    const [tab] = await Promise.all([
      page.context().waitForEvent("page"),
      names.first().click({ modifiers: ["ControlOrMeta"] }),
    ]);
    await tab.waitForURL(`**/projects/${newer}/issues`);
    await tab.close();
    await expect(page).toHaveURL(`/projects?q=${tag}`);

    // Three quick clicks: the last one counts.
    await star.click();
    await star.click();
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(async () => {
        const response = await page.request.get(`/api/projects?q=${tag}&starred=true`);
        return ((await response.json()) as { total: number }).total;
      })
      .toBe(1);

    await page.reload();
    await expect(names).toHaveText([`Older ${tag}`, `Newer ${tag}`]);
    await expect(star).toHaveAttribute("aria-pressed", "true");

    await filter(page).fill("");
    const card = starredCards(page).getByRole("link", { name: `Older ${tag}` });
    await expect(card).toBeVisible();
    await starredCards(page).getByRole("button", { name: `Star Older ${tag}` }).click();
    await expect(card).toHaveCount(0);
  } finally {
    for (const id of [older, newer]) await page.request.delete(`/api/projects/${id}`);
  }
});

test("the filter and the layout are in the address and survive opening a project", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.lead);
  const tag = stamp();
  const id = await addProject(page.request, `Filtered ${tag}`, `F${tag}`);
  try {
    await page.goto("/projects");
    await filter(page).fill(tag);
    await page.getByRole("radio", { name: "Grid" }).click();
    await expect(page).toHaveURL(`/projects?q=${tag}&view=grid`);
    await expect(page.getByText("Showing 1 of 1")).toBeVisible();

    await page.getByRole("main").getByRole("link", { name: `Filtered ${tag}` }).click();
    await page.waitForURL(`**/projects/${id}/issues`);
    await page.goBack();
    await expect(page).toHaveURL(`/projects?q=${tag}&view=grid`);
    await expect(filter(page)).toHaveValue(tag);
    await expect(page.getByText("Showing 1 of 1")).toBeVisible();

    // The sidebar's own link means the plain page, not the one being looked at.
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Projects", exact: true })
      .click();
    await expect(filter(page)).toHaveValue("");
    await expect(table(page)).toBeVisible();
    await expect(page).toHaveURL("/projects");

    await page.getByRole("radio", { name: "Grid" }).click();
    await filter(page).fill(`${tag} nothing`);
    await expect(page.getByText(`No active projects match “${tag} nothing”`)).toBeVisible();
    await page.getByRole("button", { name: "Clear the filter" }).last().click();
    await expect(filter(page)).toHaveValue("");
    await expect(page).toHaveURL("/projects?view=grid");
  } finally {
    await page.request.delete(`/api/projects/${id}`);
  }
});

test("a row's open-issue count opens exactly those issues (S-8)", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const tag = stamp();
  const id = await addProject(page.request, `Counted ${tag}`, `C${tag}`);
  try {
    for (const title of ["One", "Two"]) {
      const res = await page.request.post(`/api/projects/${id}/issues`, {
        data: { type: "TASK", title, priority: "MEDIUM" },
      });
      expect(res.status()).toBe(201);
    }
    await page.goto(`/projects?q=${tag}`);
    await table(page).getByRole("link", { name: `2 open issues in Counted ${tag}` }).click();
    await page.waitForURL(`**/projects/${id}/issues?openOnly=true&group=none`);
  } finally {
    await page.request.delete(`/api/projects/${id}`);
  }
});

test("a lead archives a project, and can undo it or restore it", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const tag = stamp();
  const name = `Closing ${tag}`;
  const id = await addProject(page.request, name, `C${tag}`);
  const menu = async (item: string) => {
    await table(page).getByRole("button", { name: `More actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };
  try {
    await page.goto(`/projects?q=${tag}`);
    await menu("Archive");
    await expect(page.getByText(`${name} archived`)).toBeVisible();
    // Not here any more, and the page says where it went.
    await expect(page.getByText("1 archived project does.")).toBeVisible();

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(table(page).getByRole("link", { name, exact: true })).toBeVisible();

    await menu("Archive");
    await page.getByRole("button", { name: "Show archived projects" }).click();
    await expect(showing(page, "Archived")).toBeChecked();
    await menu("Restore");
    await expect(page.getByText(`${name} restored`)).toBeVisible();
    await showing(page, "Active").click();
    await expect(table(page).getByRole("link", { name, exact: true })).toBeVisible();
  } finally {
    await page.request.delete(`/api/projects/${id}`);
  }
});

test("a project's Member cannot archive it, in the menu or through the API", async ({ page }) => {
  await signInAs(page, DEMO_USERS.member);
  await page.goto("/projects?q=EAGLES+Demo");
  const link = table(page).getByRole("link", { name: "EAGLES Demo", exact: true });
  const id = /projects\/([^/]+)/.exec((await link.getAttribute("href"))!)![1]!;

  await table(page).getByRole("button", { name: "More actions for EAGLES Demo" }).click();
  await expect(page.getByRole("menuitem", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Archive" })).toHaveCount(0);

  const response = await page.request.patch(`/api/projects/${id}`, {
    data: { status: "ARCHIVED" },
  });
  expect(response.status()).toBe(403);
});

test("paging shows every project once", async ({ page }) => {
  test.setTimeout(90000);
  await signInAs(page, DEMO_USERS.lead);
  const tag = stamp();
  const ids: string[] = [];
  try {
    for (let n = 1; n <= 28; n++) {
      const two = String(n).padStart(2, "0");
      ids.push(await addProject(page.request, `Paged ${tag} ${two}`, `P${tag}${two}`));
    }
    await page.goto(`/projects?q=${tag}`);
    const names = nameLinks(page);
    await expect(names).toHaveCount(25);
    const first = await names.allInnerTexts();

    await page.getByRole("button", { name: "Next page" }).click();
    await expect(names).toHaveCount(3);
    const second = await names.allInnerTexts();
    expect(new Set([...first, ...second]).size).toBe(28);

    await page.getByRole("button", { name: "Previous page" }).click();
    await expect(names).toHaveCount(25);
    expect(await names.allInnerTexts()).toEqual(first);
  } finally {
    for (const id of ids) await page.request.delete(`/api/projects/${id}`);
  }
});

test("a failed load says so and can be tried again", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  await page.goto("/projects");
  await page.route("**/api/projects?*", (route) => route.abort());
  await filter(page).fill("EAGLES");
  await expect(page.getByText("Couldn’t load projects")).toBeVisible();

  await page.unroute("**/api/projects?*");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(table(page).getByRole("link", { name: "EAGLES Demo", exact: true })).toBeVisible();
});
