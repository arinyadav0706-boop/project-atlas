import { test, expect } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// Project settings, Stitch 22–22i (ADR-0078): every section at its own URL,
// `/settings` is General, the read-only view for non-leads (22g), and the Add
// member (22h) and Delete (22i) dialogs. Kavya leads the projects she creates.

const SECTIONS = [
  { link: /^General/, path: "general", heading: "General" },
  { link: /^Members/, path: "members", heading: "Members" },
  { link: /^Statuses & workflow/, path: "statuses", heading: "Statuses" },
  { link: /^Labels/, path: "labels", heading: "Labels" },
  { link: /^Components/, path: "components", heading: "Components" },
  { link: /^Custom fields/, path: "fields", heading: "Custom fields" },
] as const;

test("the section list opens each section at its own URL; /settings is General", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, `Settings ${Date.now()}`);

  await page.goto(`/projects/${projectId}/settings`);
  const main = page.locator("#main");
  const nav = main.getByRole("navigation", { name: "Settings sections" });
  await expect(main.getByRole("heading", { name: "General", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: /^General/ })).toHaveAttribute("aria-current", "page");
  await expect(main.getByLabel("Key")).toBeVisible();

  for (const section of SECTIONS) {
    await nav.getByRole("link", { name: section.link }).click();
    await expect(page).toHaveURL(new RegExp(`/settings/${section.path}$`));
    await expect(main.getByRole("heading", { name: section.heading, exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: section.link })).toHaveAttribute("aria-current", "page");
  }

  // The lead's Danger zone, and Stitch 22i's dialog — opened, never confirmed.
  await nav.getByRole("link", { name: /^General/ }).click();
  await expect(main.getByRole("heading", { name: "Danger zone" })).toBeVisible();
  await main.getByRole("button", { name: "Delete project" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /^Delete .+\?$/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  // An unknown section is Not found, not General.
  await page.goto(`/projects/${projectId}/settings/nope`);
  await expect(page.getByText("Not found", { exact: true })).toBeVisible();
});

test("a lead opens Add a member (22h)", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, `Members ${Date.now()}`);

  await page.goto(`/projects/${projectId}/settings/members`);
  const main = page.locator("#main");
  await main.getByRole("button", { name: /add member/i }).click();
  const dialog = page.getByRole("dialog", { name: "Add a member" });
  // People are listed as the dialog opens, before anything is typed (ADR-0101).
  await expect(dialog.getByRole("combobox", { name: "Search people to add" })).toBeFocused();
  await expect(dialog.getByRole("option").first()).toBeVisible({ timeout: 15000 });
  // The lead who just created the project is already in it.
  await dialog.getByRole("combobox", { name: "Search people to add" }).fill("kavya.iyer");
  await expect(dialog.getByRole("option", { name: /Kavya Iyer.*Already a member · Lead/ })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  // The role is three radio cards; Member is the default.
  await expect(dialog.getByRole("radio", { name: /^Member/ })).toBeChecked();
  await dialog.getByText("Viewer — read-only").click();
  await expect(dialog.getByRole("radio", { name: /^Viewer/ })).toBeChecked();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});

test("a lead adds a person picked from the list (22h, ADR-0101)", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, `Picker ${Date.now()}`);

  await page.goto(`/projects/${projectId}/settings/members`);
  const main = page.locator("#main");
  await main.getByRole("button", { name: /add member/i }).click();
  const dialog = page.getByRole("dialog", { name: "Add a member" });
  const search = dialog.getByRole("combobox", { name: "Search people to add" });

  // Listed without typing; no fixed count, since other specs add people.
  await expect(dialog.getByRole("listbox", { name: "People" })).toBeVisible({ timeout: 15000 });
  await expect(dialog.getByRole("option").first()).toBeVisible();

  // Search by name, then pick with the keyboard.
  await search.fill("Ananya Reddy");
  const ananya = dialog.getByRole("option", { name: /Ananya Reddy/ });
  await expect(ananya).toBeVisible({ timeout: 15000 });
  await expect(dialog.getByRole("status").filter({ hasText: /match.*Ananya Reddy/ })).toBeAttached();
  await search.press("Enter");
  await expect(ananya).toHaveAttribute("aria-selected", "true");
  await expect(dialog.getByRole("button", { name: "Remove Ananya Reddy" })).toBeVisible();

  // Enter on text that matches no one must not submit the dialog with Ananya picked.
  await search.fill("zzqx no such person");
  await expect(dialog.getByRole("status").filter({ hasText: /No one matches.*zzqx/ })).toBeAttached({ timeout: 15000 });
  await search.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Remove Ananya Reddy" })).toBeVisible();
  await search.fill("");

  await dialog.getByText("Viewer — read-only").click();
  await dialog.getByRole("button", { name: "Add member" }).click();
  await expect(page.getByText("Member added")).toBeVisible({ timeout: 15000 });
  await expect(dialog).toBeHidden();

  const row = main.getByRole("row", { name: /Ananya Reddy/ });
  await expect(row).toBeVisible();
  await expect(row.getByRole("combobox", { name: "Role of Ananya Reddy" })).toHaveValue("VIEWER");

  // Opened again, she is listed but can't be picked twice.
  await main.getByRole("button", { name: /add member/i }).click();
  await dialog.getByRole("combobox", { name: "Search people to add" }).fill("Ananya Reddy");
  await expect(dialog.getByRole("option", { name: /Ananya Reddy.*Already a member · Viewer/ })).toHaveAttribute(
    "aria-disabled",
    "true",
    { timeout: 15000 },
  );

  // A full address that matches no one gets the account guidance.
  await dialog.getByRole("combobox", { name: "Search people to add" }).fill("nobody.here@example.com");
  await expect(dialog.getByText("They must already have an EAGLES account", { exact: false })).toBeVisible({
    timeout: 15000,
  });
});

test("a member sees the read-only settings (22g)", async ({ browser }) => {
  const leadCtx = await browser.newContext();
  const lead = await leadCtx.newPage();
  await signInAs(lead, DEMO_USERS.lead);
  const projectId = await createProject(lead, `Read only ${Date.now()}`);
  const added = await lead.request.post(`/api/projects/${projectId}/members`, {
    data: { email: DEMO_USERS.member, role: "MEMBER" },
  });
  expect(added.status(), await added.text()).toBe(201);
  await leadCtx.close();

  const memberCtx = await browser.newContext();
  const member = await memberCtx.newPage();
  await signInAs(member, DEMO_USERS.member);
  await member.goto(`/projects/${projectId}/settings/members`);
  const main = member.locator("#main");

  await expect(
    main.getByText(
      "You're viewing this project's settings as a member. Only a project lead can make changes here.",
    ),
  ).toBeVisible();
  await expect(main.getByRole("heading", { name: "Members", exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: /add member/i })).toHaveCount(0);
  await expect(main.getByRole("combobox", { name: /^Role of/ })).toHaveCount(0);
  await expect(main.getByRole("button", { name: /^Remove / })).toHaveCount(0);

  // General: fields locked, no Save, no Danger zone.
  await main.getByRole("link", { name: /^General/ }).click();
  await expect(main.getByLabel("Name")).toBeDisabled();
  await expect(main.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expect(main.getByRole("heading", { name: "Danger zone" })).toHaveCount(0);
  await memberCtx.close();
});
