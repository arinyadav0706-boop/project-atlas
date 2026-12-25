import { expect, test, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Admin → Timesheets (docs/02_Modules/39_timesheet_admin.md §6, ADR-0084):
// the activity catalogue reaching the row picker, clients on rows, and a
// scheduled policy change. Whatever this file creates it archives or cancels
// again, because an active client turns "client required" on for everyone
// (39 BR-17).

test.describe.configure({ mode: "serial", timeout: 120_000 });

const stamp = Date.now().toString(36);
const ACTIVITY = `Vendor review ${stamp}`;
const CLIENT = `Wingtip Toys ${stamp}`;

function randomPastMonday(): string {
  const weeksAgo = 120 + Math.floor(Math.random() * 600);
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - weeksAgo * 7);
  return d.toISOString().slice(0, 10);
}

async function openActivityPicker(page: Page) {
  await page.goto(`/timesheets?date=${randomPastMonday()}`);
  await expect(page.getByRole("heading", { name: "My timesheet" })).toBeVisible();
  await page.getByRole("button", { name: "Add activity" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Add an activity" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Internal meeting" }).first()).toBeVisible();
  return dialog;
}

test("an admin's new activity reaches the row picker, and leaves it when archived", async ({ browser }) => {
  const admin = await browser.newPage();
  await signInAs(admin, DEMO_USERS.admin);
  await admin.goto("/admin/timesheets");
  await expect(admin).toHaveURL(/\/admin\/timesheets\/activities$/);
  await expect(admin.getByRole("navigation", { name: "Admin sections" }).getByRole("link", { name: "Timesheets" })).toHaveAttribute("aria-current", "page");

  await admin.getByRole("button", { name: "+ New activity" }).click();
  const panel = admin.getByRole("dialog");
  await expect(panel.getByRole("heading", { name: "New activity" })).toBeVisible();
  await panel.getByLabel("Name").fill(ACTIVITY);
  await panel.getByRole("button", { name: "Create activity" }).click();
  await expect(admin.getByRole("cell", { name: ACTIVITY, exact: true })).toBeVisible();

  const member = await browser.newPage();
  await signInAs(member, DEMO_USERS.member);
  let picker = await openActivityPicker(member);
  await expect(picker.getByRole("button", { name: ACTIVITY, exact: true })).toBeVisible();
  await member.keyboard.press("Escape");

  await admin.getByRole("button", { name: `Actions for ${ACTIVITY}` }).click();
  await admin.getByRole("menuitem", { name: "Archive" }).click();
  const confirm = admin.getByRole("dialog");
  await expect(confirm.getByRole("heading", { name: `Archive ${ACTIVITY}?` })).toBeVisible();
  await confirm.getByRole("button", { name: "Archive activity" }).click();
  await expect(admin.getByRole("cell", { name: ACTIVITY, exact: true })).toHaveCount(0);

  picker = await openActivityPicker(member);
  await expect(picker.getByRole("button", { name: ACTIVITY, exact: true })).toHaveCount(0);
});

test("a client an admin adds can tag a client-required row", async ({ browser }) => {
  const admin = await browser.newPage();
  await signInAs(admin, DEMO_USERS.admin);
  await admin.goto("/admin/timesheets/clients");
  await admin.getByRole("button", { name: "+ New client" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Name").fill(CLIENT);
  await dialog.getByRole("button", { name: "Create client" }).click();
  await expect(admin.getByRole("cell", { name: CLIENT, exact: true })).toBeVisible();

  try {
    const member = await browser.newPage();
    await signInAs(member, DEMO_USERS.member);
    const picker = await openActivityPicker(member);
    await picker.getByRole("button", { name: "Client meeting" }).first().click();
    await expect(picker.getByText("Required")).toBeVisible();
    await expect(picker.getByRole("button", { name: "Add row" })).toBeDisabled();
    await picker.getByLabel("Client", { exact: true }).click();
    await member.getByRole("option", { name: CLIENT }).click();
    await picker.getByRole("button", { name: "Add row" }).click();
    await expect(member.getByRole("main").getByText(CLIENT)).toBeVisible();
  } finally {
    // An active client switches "client required" on for every week (39 BR-17).
    await admin.getByRole("button", { name: `Actions for ${CLIENT}` }).click();
    await admin.getByRole("menuitem", { name: "Archive" }).click();
    await expect(admin.getByRole("cell", { name: CLIENT, exact: true })).toHaveCount(0);
  }
});

test("an admin schedules a policy change, sees the banner, and cancels it", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  await page.goto("/admin/timesheets/policy");
  await expect(page.getByRole("main").getByText(/^In force since /)).toBeVisible();
  await page.getByRole("button", { name: /Schedule a change|Edit scheduled change/ }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText(/^Takes effect /)).toBeVisible();
  const lock = panel.getByRole("switch", { name: "Lock weeks older than" });
  await lock.click();
  await panel.getByRole("button", { name: "Save change" }).click();

  const banner = page.getByRole("region", { name: "Scheduled change" });
  await expect(banner).toBeVisible();
  await expect(banner.getByText("Lock weeks older than")).toBeVisible();
  await banner.getByRole("button", { name: "Cancel change" }).click();
  await expect(banner).toHaveCount(0);

  await page.getByRole("link", { name: "View history" }).click();
  await expect(page.getByRole("heading", { name: "Policy history" })).toBeVisible();
  await expect(page.getByRole("main").getByText("Cancelled").first()).toBeVisible();
});

test("a member can't reach Admin → Timesheets", async ({ page }) => {
  await signInAs(page, DEMO_USERS.member);
  await page.goto("/admin/timesheets/activities");
  await expect(page.getByRole("heading", { name: "Timesheets" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "+ New activity" })).toHaveCount(0);
});
