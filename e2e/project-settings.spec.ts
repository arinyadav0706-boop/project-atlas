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
  await expect(dialog.getByLabel("Email")).toBeVisible();
  // The role is three radio cards; Member is the default.
  await expect(dialog.getByRole("radio", { name: /^Member/ })).toBeChecked();
  await dialog.getByText("Viewer — read-only").click();
  await expect(dialog.getByRole("radio", { name: /^Viewer/ })).toBeChecked();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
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
