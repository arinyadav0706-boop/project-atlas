import { test, expect, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// A By week cell opens the issues behind its number (21_workload BR-22,
// WL-5). The seed has no teams, so the test builds one and gives the member
// an estimated issue due inside the grid's horizon.

type GridRow = {
  userId: string;
  name: string;
  weeks: { minutes: number }[];
};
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

test("a grid cell opens its issues on Enter and closes on Escape, back onto the cell", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  const name = `Cell squad ${Date.now()}`;
  const made = await page.request.post("/api/admin/teams", { data: { name } });
  expect(made.ok(), `create team: ${made.status()}`).toBe(true);
  const team = (await made.json()) as { id: string };
  const memberId = await userId(page, DEMO_USERS.member);
  const add = await page.request.post(`/api/admin/teams/${team.id}/members`, { data: { userId: memberId } });
  expect(add.ok(), `add member: ${add.status()}`).toBe(true);

  // Due nine days out: inside the four week columns whatever today is.
  const due = new Date(Date.now() + 9 * 86_400_000);
  due.setUTCHours(0, 0, 0, 0);
  const title = `Cell drill-in ${Date.now().toString(36)}`;
  const created = await page.request.post("/api/projects/seed-demo-project/issues", {
    data: { type: "TASK", title, assigneeId: memberId, estimateMinutes: 480, dueDate: due.toISOString() },
  });
  expect(created.status(), await created.text()).toBe(201);
  const issue = (await created.json()) as { id: string; key: string };

  const api = (await (await page.request.get(`/api/workload?teamId=${team.id}`)).json()) as Workload;
  const row = api.grid.rows.find((r) => r.userId === memberId)!;
  expect(row).toBeTruthy();
  const filled = row.weeks.findIndex((w) => w.minutes > 0);
  const empty = row.weeks.findIndex((w) => w.minutes === 0);
  expect(filled).toBeGreaterThanOrEqual(0);
  const filledLabel = api.grid.weeks[filled]!.label;

  await page.goto(`/workload?teamId=${team.id}`);
  await expect(page.getByRole("heading", { name: "Workload", level: 1 })).toBeVisible({ timeout: 15000 });
  await page.getByRole("radio", { name: "By week" }).click();
  const grid = page.getByRole("region", { name: "Demand by week" });
  await expect(grid).toBeVisible();

  const cell = grid.getByRole("button", { name: new RegExp(`^${escape(row.name)}, ${escape(filledLabel)}: `) });
  await expect(cell).toHaveCount(1);
  await cell.focus();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog", { name: `${row.name}, ${filledLabel}` });
  await expect(dialog).toBeVisible();
  const list = dialog.getByRole("list", { name: "Issues in this cell" });
  const link = list.getByRole("link", { name: new RegExp(`^${escape(issue.key)} `) });
  await expect(link).toHaveAttribute("href", `/projects/seed-demo-project/issues/${issue.id}`);
  await expect(link).toContainText(title);
  await expect(dialog.getByRole("link", { name: "All their open work →" })).toHaveAttribute(
    "href",
    new RegExp(`/workload/people\\?teamId=${team.id}&person=${memberId}`),
  );

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(cell).toBeFocused();

  // A zero cell has nothing to open.
  if (empty >= 0) {
    const emptyLabel = api.grid.weeks[empty]!.label;
    await expect(
      grid.getByRole("button", { name: new RegExp(`^${escape(row.name)}, ${escape(emptyLabel)}: `) }),
    ).toHaveCount(0);
    await expect(grid.getByText(`${row.name}, ${emptyLabel}: nothing planned`, { exact: true })).toHaveCount(1);
  }
});
