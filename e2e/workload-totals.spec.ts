import { test, expect, type Locator, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// The By week grid's totals open their issues (21_workload BR-23, WL-12): a
// person's Total lists their queue, a Total-row figure lists its column across
// the team with each row's assignee, and the grand total lists everyone's.
// The seed has no teams, so the test builds one and gives the member two
// estimated issues due inside the grid's horizon. Paging (WL-13) is pinned by
// the component and integration tests: 51 issues is a lot of e2e setup.

type GridRow = { userId: string; name: string; weeks: { minutes: number }[]; totalMinutes: number };
type Workload = { grid: { weeks: { start: string; label: string }[]; rows: GridRow[] } };

async function userId(page: Page, email: string): Promise<string> {
  const res = await page.request.get(`/api/admin/users?q=${encodeURIComponent(email)}`);
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { data: { id: string; email: string }[] };
  const found = body.data.find((u) => u.email === email);
  expect(found, email).toBeTruthy();
  return found!.id;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("the Total column, a Total-row figure and the grand total open their issues", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  const stamp = Date.now().toString(36);
  const made = await page.request.post("/api/admin/teams", { data: { name: `Totals squad ${stamp}` } });
  expect(made.ok(), `create team: ${made.status()}`).toBe(true);
  const team = (await made.json()) as { id: string };
  const memberId = await userId(page, DEMO_USERS.member);
  const add = await page.request.post(`/api/admin/teams/${team.id}/members`, { data: { userId: memberId } });
  expect(add.ok(), `add member: ${add.status()}`).toBe(true);

  // Due nine days out: inside the four week columns whatever today is.
  const due = new Date(Date.now() + 9 * 86_400_000);
  due.setUTCHours(0, 0, 0, 0);
  const issues: { id: string; key: string; title: string }[] = [];
  for (const [n, estimateMinutes] of [[1, 480], [2, 240]] as const) {
    const title = `Totals ${n} ${stamp}`;
    const created = await page.request.post("/api/projects/seed-demo-project/issues", {
      data: { type: "TASK", title, assigneeId: memberId, estimateMinutes, dueDate: due.toISOString() },
    });
    expect(created.status(), await created.text()).toBe(201);
    issues.push({ ...((await created.json()) as { id: string; key: string }), title });
  }

  const api = (await (await page.request.get(`/api/workload?teamId=${team.id}`)).json()) as Workload;
  const row = api.grid.rows.find((r) => r.userId === memberId)!;
  expect(row).toBeTruthy();
  const filled = row.weeks.findIndex((w) => w.minutes > 0);
  expect(filled).toBeGreaterThanOrEqual(0);
  const filledLabel = api.grid.weeks[filled]!.label;

  await page.goto(`/workload?teamId=${team.id}`);
  await expect(page.getByRole("heading", { name: "Workload", level: 1 })).toBeVisible({ timeout: 15000 });
  await page.getByRole("radio", { name: "By week" }).click();
  const grid = page.getByRole("region", { name: "Demand by week" });
  await expect(grid).toBeVisible();

  const issueLink = (dialog: Locator, issue: (typeof issues)[number], assignee?: string) =>
    dialog
      .getByRole("list", { name: "Issues in this cell" })
      .getByRole("link", {
        name: new RegExp(`^${escape(issue.key)} ${escape(issue.title)}, ${assignee ? `${escape(assignee)}, ` : ""}`),
      });

  // A person's Total: their whole queue, with their drill-in link.
  const personTotal = grid.getByRole("button", { name: new RegExp(`^${escape(row.name)}, total: `) });
  await expect(personTotal).toHaveCount(1);
  await personTotal.focus();
  await page.keyboard.press("Enter");
  const personDialog = page.getByRole("dialog", { name: `${row.name}, Total` });
  await expect(personDialog).toBeVisible();
  for (const issue of issues) {
    await expect(issueLink(personDialog, issue)).toHaveAttribute("href", `/projects/seed-demo-project/issues/${issue.id}`);
  }
  await expect(personDialog.getByRole("link", { name: "All their open work →" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(personDialog).toBeHidden();
  await expect(personTotal).toBeFocused();

  // A Total-row figure: that week across the team, each row naming whose.
  const columnTotal = grid.getByRole("button", { name: new RegExp(`^Total, ${escape(filledLabel)}: `) });
  await expect(columnTotal).toHaveCount(1);
  await columnTotal.click();
  const columnDialog = page.getByRole("dialog", { name: `Total, ${filledLabel}` });
  await expect(columnDialog).toBeVisible();
  for (const issue of issues) {
    await expect(issueLink(columnDialog, issue, row.name)).toHaveCount(1);
  }
  await expect(columnDialog.getByRole("link", { name: "All their open work →" })).toHaveCount(0);
  await columnDialog.getByRole("button", { name: "Close" }).click();
  await expect(columnDialog).toBeHidden();
  await expect(columnTotal).toBeFocused();

  // The grand total: every column, everyone.
  const grand = grid.getByRole("button", { name: /^Everyone, total: / });
  await expect(grand).toHaveCount(1);
  await grand.click();
  const grandDialog = page.getByRole("dialog", { name: "Everyone, Total" });
  await expect(grandDialog).toBeVisible();
  for (const issue of issues) {
    await expect(issueLink(grandDialog, issue, row.name)).toHaveCount(1);
  }
  await page.keyboard.press("Escape");
  await expect(grandDialog).toBeHidden();
});
