import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Time reports and CSV export (docs/02_Modules/36_time_reports.md v2 §6,
// ADR-0085). The demo team has no manager, so the org admin (a
// VIEW_TIME_REPORTS holder) stands in for "someone who sees others"; the
// manager's team + descendants scope is pinned by the integration tests.

test.describe.configure({ mode: "serial", timeout: 120_000 });

function randomPastMonday(): string {
  const weeksAgo = 120 + Math.floor(Math.random() * 600);
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - weeksAgo * 7);
  return d.toISOString().slice(0, 10);
}

function sunday(monday: string): string {
  const d = new Date(`${monday}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().slice(0, 10);
}

/** Logs 2h of Internal meeting on an empty past Monday; returns that Monday. */
async function logFreshWeek(page: Page): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const monday = randomPastMonday();
    await page.goto(`/timesheets?date=${monday}`);
    await expect(page.getByRole("heading", { name: "My timesheet" })).toBeVisible();
    if (!(await page.getByRole("main").getByText("Nothing logged this week yet").isVisible())) continue;
    await page.getByRole("button", { name: "Add activity" }).click();
    await page.getByRole("button", { name: "Internal meeting" }).first().click();
    await page.getByRole("button", { name: "Add row" }).last().click();
    await page.getByRole("button", { name: /^Internal meeting, Mon, .*: empty$/ }).click();
    await page.keyboard.type("2");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Autosaved just now")).toBeVisible();
    return monday;
  }
  throw new Error("Could not find an empty week to test with");
}

let monday = "";

test("a member sees their own time on Reports, and nobody else's", async ({ browser }) => {
  const member = await browser.newPage();
  await signInAs(member, DEMO_USERS.member);
  monday = await logFreshWeek(member);

  // The tab row is there for everyone now (36 v2 §5).
  await member.getByRole("navigation", { name: "Timesheets" }).getByRole("link", { name: "Reports" }).click();
  await expect(member).toHaveURL(/\/timesheets\/reports$/);
  await expect(member.getByText("Your time", { exact: true }).first()).toBeVisible();

  await member.goto(`/timesheets/reports?from=${monday}&to=${sunday(monday)}`);
  const nav = member.getByRole("navigation", { name: "Timesheets" });
  await expect(nav.getByRole("link", { name: "Reports" })).toHaveAttribute("aria-current", "page");
  await expect(member.getByRole("combobox", { name: "Whose time" })).toHaveCount(0);
  await expect(member.getByRole("main").getByText("You can see your own time.", { exact: false })).toBeVisible();
  await expect(member.getByRole("group", { name: "Group by" }).getByRole("button", { name: "Person" })).toHaveCount(0);
  await expect(member.getByRole("button", { name: "Project", pressed: true })).toBeVisible();
  await expect(member.getByRole("main").getByText("No project (activities)")).toBeVisible();
  await expect(member.getByRole("main").getByRole("cell", { name: "2h", exact: true }).first()).toBeVisible();

  // Someone else's report is a 404 (BR-13).
  const res = await member.request.get(`/api/timesheets/reports?scope=everyone`);
  expect(res.status()).toBe(404);
});

test("the admin groups by project, drills into a person and exports a CSV", async ({ browser }) => {
  const admin = await browser.newPage();
  await signInAs(admin, DEMO_USERS.admin);
  await admin.goto(`/timesheets/reports?from=${monday}&to=${sunday(monday)}&scope=everyone`);
  await expect(admin.getByRole("combobox", { name: "Whose time" })).toHaveValue("everyone");

  await admin.getByRole("group", { name: "Group by" }).getByRole("button", { name: "Project" }).click();
  await expect(admin.getByRole("columnheader", { name: "Client" })).toBeVisible();
  await expect(admin.getByRole("main").getByText("No project (activities)")).toBeVisible();
  await expect(admin.getByRole("main").getByText("All projects")).toBeVisible();

  await admin.getByRole("group", { name: "Group by" }).getByRole("button", { name: "Person" }).click();
  await admin.getByRole("main").getByRole("link", { name: "Ananya Reddy" }).click();
  await expect(admin.getByRole("heading", { name: "Ananya Reddy" })).toBeVisible();
  await expect(admin.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "‹ Everyone" })).toBeVisible();
  await expect(admin.getByRole("heading", { name: "Work items" })).toBeVisible();
  await expect(admin.getByRole("main").getByText("Internal meeting").first()).toBeVisible();
  await expect(admin.getByRole("heading", { name: "Weeks in this period" })).toBeVisible();

  await admin.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "‹ Everyone" }).click();
  // Back on Everyone before exporting: a click while the drill-down is still
  // being replaced can land on a button that is about to unmount.
  await expect(admin.getByRole("heading", { name: "Weeks in this period" })).toHaveCount(0, { timeout: 15000 });
  await admin.getByRole("button", { name: "Export CSV" }).click();
  const dialog = admin.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Export time report" })).toBeVisible();
  await expect(dialog.getByText("Each export is recorded in the audit log.", { exact: false })).toBeVisible();
  await dialog.getByRole("radio", { name: /Detailed/ }).click();
  const [download] = await Promise.all([admin.waitForEvent("download"), dialog.getByRole("button", { name: "Download CSV" }).click()]);
  expect(download.suggestedFilename()).toBe(`eagles-time-everyone-${monday}-to-${sunday(monday)}.csv`);
  const text = await readFile((await download.path())!, "utf8");
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.slice(1).split("\r\n");
  expect(lines[0]).toBe("Date,Person,Email,Team,Project,Issue,Issue title,Activity,Category,Client,Hours,Billable,Note,Week status");
  expect(lines.some((l) => l.startsWith(`${monday},Ananya Reddy,`) && l.includes(",Internal meeting,") && l.includes(",2.00,"))).toBe(true);
});

test("the Team tab exports its week as a CSV", async ({ browser }) => {
  const admin = await browser.newPage();
  await signInAs(admin, DEMO_USERS.admin);
  await admin.goto(`/timesheets/team?period=${monday}`);
  await admin.getByRole("button", { name: "Export CSV" }).click();
  const dialog = admin.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Export team week" })).toBeVisible();
  const [download] = await Promise.all([admin.waitForEvent("download"), dialog.getByRole("button", { name: "Download CSV" }).click()]);
  expect(download.suggestedFilename()).toBe(`eagles-team-week-everyone-${monday}.csv`);
  const text = await readFile((await download.path())!, "utf8");
  const lines = text.slice(1).split("\r\n");
  expect(lines[0]).toMatch(/^Person,Email,Team,Status,Late,Overdue,Mon \d{4}-\d{2}-\d{2} \(h\),/);
  expect(lines.some((l) => l.startsWith("Ananya Reddy,ananya.reddy@consint.ai,"))).toBe(true);
});
