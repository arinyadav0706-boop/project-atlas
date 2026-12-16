import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";

// Reports tab (11_reports v3.0, Stitch 16/16b, ADR-0066). Kavya is LEAD of
// any project she creates. Seeded password: Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

async function createIssue(page: Page, title: string) {
  await page.getByRole("button", { name: "Create issue" }).first().click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15000 });
}

test("a new project's Reports: KPI strip, Work flow and the 16b empty states", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  const stamp = Date.now();
  const key = ("R" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `Reports ${stamp}`, key);
  await createIssue(page, `Report seed ${stamp}`);

  // A planned sprint with dates: the burndown names it and its start (16b).
  const created = await page.request.post(`/api/projects/${projectId}/sprints`, { data: { name: "Sprint 1" } });
  expect(created.status(), await created.text()).toBe(201);
  const { id: sprintId } = (await created.json()) as { id: string };
  const dated = await page.request.patch(`/api/sprints/${sprintId}`, {
    data: { startDate: "2030-12-02T00:00:00.000Z", endDate: "2030-12-13T00:00:00.000Z" },
  });
  expect(dated.ok(), await dated.text()).toBe(true);

  await page.getByRole("link", { name: /^Reports$/ }).click();
  await page.waitForURL(/\/reports/);

  await expect(page.getByText("Sprint 1 · planned · starts Mon Dec 2")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Sprint 1 hasn't started")).toBeVisible();
  await expect(page.getByText(/The burndown begins on the sprint's start date, Mon Dec 2/)).toBeVisible();
  await expect(page.getByText("Starts Mon Dec 2", { exact: true })).toBeVisible();
  await expect(page.getByText("No completed sprints yet")).toBeVisible();
  await expect(page.getByText("Not enough data")).toBeVisible();

  // Status breakdown and the Open issues tile count the issue we created.
  const status = page.getByRole("region", { name: "Status breakdown" });
  await expect(status.getByRole("listitem").filter({ hasText: "To do" })).toContainText("1100%");
  await expect(page.getByText("of 1 · 0 done")).toBeVisible();

  // Work flow: one task, never started, in To do — the same numbers as a table.
  const flow = page.getByRole("region", { name: "Work flow" });
  await expect(flow.getByText("1 live issues, Done included")).toBeVisible();
  await flow.getByRole("button", { name: "View as table" }).click();
  const table = flow.getByRole("table", { name: /Work flow by type/ });
  const task = table.getByRole("row", { name: /^Task/ });
  await expect(task.getByRole("cell")).toHaveText(["1", "1", "0", "0", "1", "0", "0", "0"]);
  await flow.getByRole("button", { name: "View as chart" }).click();

  // Each card's ⋯ opens the Issues list on the card's question (11_reports UI).
  await page.getByRole("button", { name: "Sprint burndown options" }).click();
  await expect(page.getByRole("menuitem", { name: "Open sprint in Issues" })).toHaveAttribute(
    "href",
    `/projects/${projectId}/issues?sprintId=${sprintId}`,
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Cycle time options" }).click();
  await expect(page.getByRole("menuitem", { name: "Open done issues" })).toHaveAttribute(
    "href",
    `/projects/${projectId}/issues?status=DONE`,
  );
  await page.keyboard.press("Escape");

  // A stage node opens the issue list filtered to that stage.
  await flow.getByRole("link", { name: /^To do: 1 issues/ }).click();
  await page.waitForURL(/\/issues\?status=TODO/);
});
