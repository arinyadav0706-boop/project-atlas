import { expect, test, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// The approvals inbox, Team timesheets and the VIEW_TIME_REPORTS grant
// (docs/02_Modules/38_timesheet_approvals.md §6, ADR-0083). The demo team has
// no manager, so the org admin holds the approval slot (ADR-0059 Q5); a
// manager's descendant-team scope is covered by the integration tests.

test.describe.configure({ mode: "serial", timeout: 120_000 });

function randomPastMonday(): string {
  const weeksAgo = 120 + Math.floor(Math.random() * 600);
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - weeksAgo * 7);
  return d.toISOString().slice(0, 10);
}

async function submitFreshWeek(page: Page): Promise<string> {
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
    await page.getByRole("button", { name: "Submit timesheet" }).click();
    await expect(page.getByText("Submitted", { exact: true }).first()).toBeVisible();
    return monday;
  }
  throw new Error("Could not find an empty week to test with");
}

test("the approver bulk-approves from the inbox after confirming", async ({ browser }) => {
  const member = await browser.newPage();
  await signInAs(member, DEMO_USERS.member);
  const monday = await submitFreshWeek(member);

  const admin = await browser.newPage();
  await signInAs(admin, DEMO_USERS.admin);
  // 38 BR-22: Home's panel leads to the inbox.
  await admin.goto("/home");
  await admin.getByRole("region", { name: "Timesheet approvals" }).getByRole("link", { name: "View all →" }).click();
  await expect(admin).toHaveURL(/\/timesheets\/approvals$/);
  await admin.goto(`/timesheets/approvals?week=${monday}`);
  await expect(admin.getByRole("navigation", { name: "Timesheets" }).getByRole("link", { name: /Approvals/ })).toHaveAttribute("aria-current", "page");

  // 38 BR-9 (audit T-11): the KPI tiles filter by what they count. A week
  // long past, submitted now, is late; it is not a resubmission.
  await admin.getByRole("button", { name: /Resubmitted/ }).click();
  await expect(admin).toHaveURL(/flag=resubmitted/);
  await expect(admin.getByRole("checkbox", { name: "Select Ananya Reddy" })).toHaveCount(0);
  await admin.getByRole("button", { name: /Late/ }).click();
  await expect(admin).toHaveURL(/flag=late/);
  await expect(admin.getByRole("checkbox", { name: "Select Ananya Reddy" })).toBeVisible();
  await admin.getByRole("button", { name: /Waiting for me/ }).click();
  await expect(admin).not.toHaveURL(/flag=/);
  await expect(admin).toHaveURL(new RegExp(`week=${monday}`));
  // T-13: switching to Decided keeps the week.
  await expect(admin.getByRole("tab", { name: "Decided" })).toHaveAttribute("href", `/timesheets/approvals?view=decided&week=${monday}`);

  await admin.getByRole("checkbox", { name: "Select Ananya Reddy" }).check();
  await expect(admin.getByText("1 selected")).toBeVisible();
  await admin.getByRole("button", { name: "Approve selected (1)" }).click();
  const dialog = admin.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Approve 1 timesheet?" })).toBeVisible();
  await dialog.getByRole("button", { name: "Approve 1" }).click();
  await expect(admin.getByText("Approved 1 timesheet")).toBeVisible();

  // Decided lists it; the member's week is approved.
  await admin.goto(`/timesheets/approvals?view=decided&week=${monday}`);
  await expect(admin.getByRole("main").getByRole("link", { name: "Ananya Reddy" }).first()).toBeVisible();
  await member.reload();
  await expect(member.getByText("Approved", { exact: true }).first()).toBeVisible();
});

test("a granted member sees everyone on Team; promotion removes the grant", async ({ browser }) => {
  const admin = await browser.newPage();
  await signInAs(admin, DEMO_USERS.admin);
  const viewer = await browser.newPage();
  await signInAs(viewer, DEMO_USERS.viewer);

  // Before the grant there is no Team tab and the page is a 404.
  await viewer.goto("/timesheets/team");
  await expect(viewer.getByRole("heading", { name: "Timesheets" })).toHaveCount(0);

  await admin.goto("/admin/users?q=diya.nair");
  await admin.getByRole("button", { name: "Actions for Diya Nair" }).click();
  await admin.getByRole("menuitemcheckbox", { name: /Can view time reports/ }).click();
  await expect(admin.getByText("Time reports", { exact: true })).toBeVisible();

  try {
    await viewer.goto("/timesheets/team");
    await expect(viewer.getByRole("navigation", { name: "Timesheets" }).getByRole("link", { name: "Team" })).toBeVisible();
    await expect(viewer.getByRole("navigation", { name: "Timesheets" }).getByRole("link", { name: /Approvals/ })).toHaveCount(0);
    await expect(viewer.getByRole("combobox", { name: "Team" })).toHaveValue("");
    await expect(viewer.getByText("Everyone", { exact: true }).first()).toBeVisible();
    await expect(viewer.getByRole("main").getByRole("table")).toBeVisible();

    // 14 BR-13: making them an admin revokes the grant; demoting restores nothing.
    await admin.getByRole("button", { name: "Actions for Diya Nair" }).click();
    await admin.getByRole("menuitem", { name: "Make admin" }).click();
    await admin.getByRole("dialog", { name: "Make Diya Nair an admin?" }).getByRole("button", { name: "Make admin" }).click();
    await expect(admin.getByRole("main").getByText("Admin", { exact: true }).last()).toBeVisible();
    await admin.getByRole("button", { name: "Actions for Diya Nair" }).click();
    await admin.getByRole("menuitem", { name: "Make member" }).click();
    await admin.getByRole("dialog", { name: "Make Diya Nair a member?" }).getByRole("button", { name: "Make member" }).click();
    await expect(admin.getByRole("main").getByText("Member", { exact: true }).last()).toBeVisible();
    await expect(admin.getByText("Time reports", { exact: true })).toHaveCount(0);
  } finally {
    // Leave the viewer as the seed made them: a member with no grant.
    await admin.request.delete(`/api/admin/users/${await userId(admin, "diya.nair")}/capabilities/VIEW_TIME_REPORTS`).catch(() => undefined);
  }
});

async function userId(page: Page, q: string): Promise<string> {
  const res = await page.request.get(`/api/admin/users?q=${q}`);
  const body = (await res.json()) as { data: { id: string; orgRole: string }[] };
  const user = body.data[0]!;
  if (user.orgRole !== "MEMBER") await page.request.patch(`/api/admin/users/${user.id}`, { data: { orgRole: "MEMBER" } });
  return user.id;
}
