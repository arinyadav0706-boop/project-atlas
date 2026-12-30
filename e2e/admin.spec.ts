import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Admin control plane (13_admin.md, ADR-0022/0023). Seeded: Aditi is org ADMIN,
// Kavya is org MEMBER. Password: Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

test("an ADMIN sees the console, all tabs, and can toggle a feature flag", async ({ page }) => {
  await signIn(page, "aditi.sharma@consint.ai");

  await page.goto("/admin");
  // Lands on a section and shows the registry-driven tabs (first dynamic render
  // can cold-compile, so allow headroom).
  await expect(page.getByRole("link", { name: "Organization" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("link", { name: "Feature Flags" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Audit Log" })).toBeVisible();

  // Feature Flags: toggle a UI-neutral flag (search.fuzzyMatching, default off,
  // not consumed by any screen) so this test can't affect other suites via the
  // shared seed DB. Then confirm the change persists and audits.
  await page.getByRole("link", { name: "Feature Flags" }).click();
  await page.waitForURL(/\/admin\/feature-flags/);
  const toggle = page.getByRole("switch", { name: /search\.fuzzyMatching/ });
  await expect(toggle).toBeVisible({ timeout: 15000 });
  // Assert the flip relative to the current state so the test is idempotent on
  // the shared seed DB (the override is cleaned up on the same page below).
  const before = await toggle.getAttribute("aria-checked");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");

  // Reset on the same page (local state already shows the override) so the seed
  // DB returns to a clean default (search.fuzzyMatching defaults off).
  const resetBtn = page.getByRole("button", { name: "Reset search.fuzzyMatching to its default" });
  await expect(resetBtn).toBeVisible();
  await resetBtn.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#main").getByText("Default (off)")).toBeVisible();

  // Both changes are recorded in the audit log, as sentences (ADR-0081).
  await page.getByRole("link", { name: "Audit Log" }).click();
  await page.waitForURL(/\/admin\/audit-log/);
  await expect(
    page.locator("#main").getByRole("button", { name: /reset search\.fuzzyMatching to its default/ }).first(),
  ).toBeVisible({ timeout: 15000 });
});

test("a non-admin cannot reach the admin console", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await page.goto("/admin");
  // notFound() → 404; the console header must not render.
  await expect(page.getByRole("link", { name: "Feature Flags" })).toHaveCount(0);
});

// Stitch 24 (ADR-0080): the section nav, the Users tiles and own-row lock,
// the invite dialog, and the Teams panel.
test("the section nav gives every admin area its own URL, and /admin lands on the first", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await page.goto("/admin");
  await page.waitForURL(/\/admin\/organization$/, { timeout: 15000 });
  const nav = page.locator("#main").getByRole("navigation", { name: "Admin sections" });
  await expect(nav.getByRole("link", { name: "Organization" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link")).toHaveText([
    "Organization",
    "Users",
    "Teams",
    "Timesheets",
    "Custom fields",
    "Code",
    "Feature flags",
    "Audit log",
  ]);
  await expect(page.locator("#main").getByText(/^\d+(\.\d+)?h week$/)).toBeVisible();

  await nav.getByRole("link", { name: "Teams" }).click();
  await page.waitForURL(/\/admin\/teams$/);
  await expect(nav.getByRole("link", { name: "Teams" })).toHaveAttribute("aria-current", "page");
});

test("Users: a tile filters, search narrows, invite opens, and your own row is locked", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await page.goto("/admin/users");
  const main = page.locator("#main");

  // The Admins tile sets role=ADMIN and nothing else.
  const admins = main.getByRole("button", { name: /^Admins/ });
  await expect(admins).toBeVisible({ timeout: 15000 });
  await admins.click();
  await page.waitForURL(/role=ADMIN/);
  await expect(admins).toHaveAttribute("aria-pressed", "true");
  await expect(main.getByRole("combobox", { name: "Role" })).toHaveValue("ADMIN");

  // Your own row: a locked pill, no ⋯.
  const me = main.getByRole("row", { name: new RegExp(DEMO_USERS.admin) });
  await expect(me.getByText("You", { exact: true })).toBeVisible();
  await expect(me.getByLabel(/locked$/)).toBeVisible();
  await expect(me.getByRole("button", { name: /^Actions for/ })).toHaveCount(0);

  // …and the server refuses it too (BR-9).
  const self = (await (await page.request.get("/api/users/me")).json()) as { id: string };
  const refused = await page.request.patch(`/api/admin/users/${self.id}`, { data: { orgRole: "MEMBER" } });
  expect(refused.status()).toBe(409);

  // All clears the filter; search narrows by name or email.
  await main.getByRole("button", { name: /^All/ }).click();
  await page.waitForURL((url) => !url.search.includes("role="));
  const search = main.getByRole("textbox", { name: "Search name or email" });
  await search.fill("kavya");
  await search.press("Enter");
  await page.waitForURL(/q=kavya/);
  await expect(main.getByRole("row", { name: /kavya\.iyer@consint\.ai/ })).toBeVisible();
  await expect(main.getByRole("row", { name: /ananya\.reddy@consint\.ai/ })).toHaveCount(0);

  await main.getByRole("button", { name: "Invite user" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Invite user" })).toBeVisible();
  await expect(dialog.getByLabel("Org role")).toHaveValue("MEMBER");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
});

test("Teams: the edit panel opens with the team, and delete says what happens", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  const name = `E2E Panel ${Date.now().toString(36)}`;
  const created = await page.request.post("/api/admin/teams", { data: { name } });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };
  try {
    await page.goto("/admin/teams");
    const main = page.locator("#main");
    await main.getByRole("textbox", { name: "Search teams" }).fill(name);
    await main.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Edit team" }).click();

    const panel = page.getByRole("dialog", { name: "Edit team" });
    await expect(panel.getByLabel("Name")).toHaveValue(name);
    await expect(panel.getByText(`${name} and the teams under it can't be picked.`)).toBeVisible();
    await expect(panel.getByText("No members yet. Use Add member to add someone.")).toBeVisible();
    // The Parent team picker never offers the team itself (BR-4, BR-12).
    await panel.getByRole("button", { name: "Parent team No parent team", exact: true }).click();
    await page.getByRole("searchbox", { name: "Search parent teams" }).fill(name);
    await expect(page.getByText(`No teams match “${name}”.`)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("listbox", { name: "Parent teams" }).getByRole("option", { name, exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");

    await panel.getByRole("button", { name: "Delete team" }).click();
    const confirm = page.getByRole("dialog", { name: `Delete ${name}?` });
    await expect(confirm.getByText("It has no members.")).toBeVisible();
    await confirm.getByRole("button", { name: "Cancel" }).click();
  } finally {
    await page.request.delete(`/api/admin/teams/${id}`);
  }
});

test("Teams: ?team= opens that team, and a parent's name opens the parent (S-16)", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  const tag = Date.now().toString(36);
  const parentRes = await page.request.post("/api/admin/teams", { data: { name: `E2E Parent ${tag}` } });
  const parent = (await parentRes.json()) as { id: string };
  const childRes = await page.request.post("/api/admin/teams", {
    data: { name: `E2E Child ${tag}`, parentTeamId: parent.id },
  });
  const child = (await childRes.json()) as { id: string };
  try {
    // The audit log's Team links land here.
    await page.goto(`/admin/teams?team=${child.id}`);
    const panel = page.getByRole("dialog", { name: "Edit team" });
    await expect(panel.getByLabel("Name")).toHaveValue(`E2E Child ${tag}`);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();

    const main = page.locator("#main");
    await main.getByRole("textbox", { name: "Search teams" }).fill(`E2E Child ${tag}`);
    const row = main.getByRole("row", { name: new RegExp(`E2E Child ${tag}`) });
    await row.getByRole("button", { name: `E2E Parent ${tag}` }).click();
    await expect(panel.getByLabel("Name")).toHaveValue(`E2E Parent ${tag}`);
    await page.keyboard.press("Escape");

    // The member count opens the team, where its members are listed.
    await row.getByRole("button", { name: `0 members of E2E Child ${tag}` }).click();
    await expect(panel.getByText("No members yet. Use Add member to add someone.")).toBeVisible();
  } finally {
    await page.request.delete(`/api/admin/teams/${child.id}`);
    await page.request.delete(`/api/admin/teams/${parent.id}`);
  }
});

test("Teams: the Parent team picker searches the server and never offers the team's own sub-teams (FILT-31)", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  const tag = Date.now().toString(36);
  const root = (await (await page.request.post("/api/admin/teams", { data: { name: `E2E Root ${tag}` } })).json()) as { id: string };
  const leaf = (await (
    await page.request.post("/api/admin/teams", { data: { name: `E2E Leaf ${tag}`, parentTeamId: root.id } })
  ).json()) as { id: string };
  const other = (await (await page.request.post("/api/admin/teams", { data: { name: `E2E Other ${tag}` } })).json()) as { id: string };
  try {
    await page.goto(`/admin/teams?team=${root.id}`);
    const panel = page.getByRole("dialog", { name: "Edit team" });
    await expect(panel.getByLabel("Name")).toHaveValue(`E2E Root ${tag}`);

    await panel.getByRole("button", { name: "Parent team No parent team", exact: true }).click();
    const search = page.getByRole("searchbox", { name: "Search parent teams" });
    const options = page.getByRole("listbox", { name: "Parent teams" });
    // Its sub-team is left out on the server, however long the list is.
    await search.fill(`E2E Leaf ${tag}`);
    await expect(page.getByText(`No teams match “E2E Leaf ${tag}”.`)).toBeVisible({ timeout: 15000 });
    await search.fill(`E2E Other ${tag}`);
    await options.getByRole("option", { name: `E2E Other ${tag}`, exact: true }).click();
    await expect(panel.getByRole("button", { name: `Parent team E2E Other ${tag}`, exact: true })).toBeVisible();
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(panel).toBeHidden();

    // The list, read from the server, shows the new parent on the row.
    const main = page.locator("#main");
    await main.getByRole("textbox", { name: "Search teams" }).fill(`E2E Root ${tag}`);
    const row = main.getByRole("row", { name: new RegExp(`E2E Root ${tag}`) });
    await expect(row.getByRole("button", { name: `E2E Other ${tag}`, exact: true })).toBeVisible({ timeout: 15000 });
  } finally {
    await page.request.delete(`/api/admin/teams/${leaf.id}`);
    await page.request.delete(`/api/admin/teams/${root.id}`);
    await page.request.delete(`/api/admin/teams/${other.id}`);
  }
});

// Stitch 25 (ADR-0081): Custom fields, the Audit log's sentences and filters,
// and Code's one-time secret.
test("Custom fields: the edit dialog locks the type, and delete keeps the values", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  const name = `E2E Field ${Date.now().toString(36)}`;
  const created = await page.request.post("/api/admin/custom-fields", {
    data: { name, type: "SELECT", options: [{ label: "Low" }, { label: "Medium" }, { label: "High" }, { label: "Critical" }] },
  });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };
  try {
    await page.goto("/admin/custom-fields");
    const main = page.locator("#main");
    await expect(main.getByText("Not enabled anywhere")).toBeVisible({ timeout: 15000 });
    const row = main.getByRole("row", { name: new RegExp(name) });
    await expect(row.getByText("+1")).toBeVisible();
    await expect(row.getByText("Not enabled on any projects")).toBeVisible();

    await row.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit field" });
    await expect(dialog.getByLabel("Name")).toHaveValue(name);
    await expect(dialog.getByText("The type can't change: it would reinterpret every stored value.", { exact: false })).toBeVisible();
    await expect(dialog.getByText("Checked when an issue is created; existing issues aren't affected.")).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: /^Option \d$/ })).toHaveCount(4);

    // Alt+↓ moves an option down without a mouse.
    await dialog.getByRole("textbox", { name: "Option 1" }).press("Alt+ArrowDown");
    await expect(dialog.getByRole("textbox", { name: "Option 2" })).toHaveValue("Low");

    await dialog.getByRole("button", { name: "Delete field" }).click();
    const confirm = page.getByRole("dialog", { name: `Delete “${name}”?` });
    await expect(confirm.getByText("The values already stored are kept.", { exact: false })).toBeVisible();
    await confirm.getByRole("button", { name: "Delete field" }).click();
    await expect(row).toHaveCount(0);
  } finally {
    await page.request.delete(`/api/admin/custom-fields/${id}`);
  }
});

test("Audit log: a sentence per row, an Action filter, a row's diff, and days that include the last one", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  const name = `E2E Audit ${Date.now().toString(36)}`;
  const created = await page.request.post("/api/admin/custom-fields", { data: { name, type: "TEXT" } });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };
  try {
    await page.goto("/admin/audit-log");
    const main = page.locator("#main");
    await expect(main.getByText("Read-only")).toBeVisible({ timeout: 15000 });

    await main.getByRole("combobox", { name: "Action" }).selectOption("CUSTOM_FIELD_CREATED");
    await page.waitForURL(/action=CUSTOM_FIELD_CREATED/);
    await expect(main.getByRole("button", { name: "Clear action filter" })).toBeVisible();

    const row = main.getByRole("button", { name: new RegExp(`created the custom field ${name}`) });
    await expect(row).toBeVisible();
    await row.click();
    await expect(row).toHaveAttribute("aria-expanded", "true");
    await expect(main.getByText(`+ "name": "${name}"`)).toBeVisible();

    // The row's subject opens where it lives, and its actor narrows the trail (S-9, S-10).
    const entry = main.getByRole("listitem").filter({
      has: page.getByRole("button", { name: new RegExp(`created the custom field ${name}`) }),
    });
    await expect(entry.getByRole("link", { name: new RegExp(`: ${name}$`) })).toHaveAttribute("href", "/admin/custom-fields");
    await entry.getByRole("button", { name: "Show only entries by Aditi Sharma" }).click();
    await page.waitForURL(/actorId=/);
    await expect(main.getByText("Who: Aditi Sharma")).toBeVisible();
    await expect(main.getByRole("button", { name: new RegExp(`created the custom field ${name}`) })).toBeVisible();
    await main.getByRole("button", { name: "Remove filter Who: Aditi Sharma" }).click();
    await page.waitForURL((url) => !url.search.includes("actorId="));

    // Today to today still has today's row: `to` is a whole day.
    const today = await page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
    await main.getByRole("button", { name: "From – To" }).click();
    await page.getByLabel("From").fill(today);
    await page.getByLabel("To (included)").fill(today);
    await page.getByRole("button", { name: "Apply" }).click();
    await page.waitForURL(new RegExp(`from=${today}.*to=${today}.*tz=`));
    await expect(main.getByRole("button", { name: new RegExp(`created the custom field ${name}`) })).toBeVisible();

    await main.getByRole("button", { name: "Clear date filter" }).click();
    await page.waitForURL((url) => !url.search.includes("from="));
  } finally {
    await page.request.delete(`/api/admin/custom-fields/${id}`);
  }
});

test("Code: a new connection shows its secret once, then a card that waits for its first event", async ({ page }) => {
  await signIn(page, DEMO_USERS.admin);
  await page.goto("/admin/code");
  const main = page.locator("#main");
  await main.getByRole("button", { name: "+ Add connection" }).click({ timeout: 15000 });

  const add = page.getByRole("dialog", { name: "Add a code connection" });
  const name = `E2E Git ${Date.now().toString(36)}`;
  await add.getByLabel("Name").fill(name);
  await add.getByRole("button", { name: "Create" }).click();

  const created = page.getByRole("dialog", { name: "Connection created" });
  await expect(created.getByText("You won't see this secret again — copy it now.")).toBeVisible();
  await expect(created.getByRole("button", { name: "Copy webhook url" })).toBeVisible();
  await created.getByRole("button", { name: "Done" }).click();

  const card = main.getByRole("article", { name });
  await expect(card.getByText("Nothing has arrived yet")).toBeVisible();
  await expect(card.getByText("Do nothing (default)")).toBeVisible();
  await expect(card.getByRole("link", { name: /^Connect / })).toBeVisible();

  await card.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Delete connection" }).click();
  await page.getByRole("dialog", { name: `Delete “${name}”?` }).getByRole("button", { name: "Delete connection" }).click();
  await expect(card).toHaveCount(0);
});
