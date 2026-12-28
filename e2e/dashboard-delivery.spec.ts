import { test, expect } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Delivery cards on dashboards (25_dashboards BR-15, ADR-0097): added from the
// card dialog, drawn from the Delivery report, and showing the Delivery
// page's number for the same weeks.

test("the owner adds a throughput card that shows the Delivery page's number", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const created = await page.request.post("/api/dashboards", { data: { name: `Delivery ${Date.now()}` } });
  expect(created.ok(), await created.text()).toBe(true);
  const dashboard = (await created.json()) as { id: string };

  await page.goto(`/dashboards?d=${dashboard.id}`);
  await page.getByRole("switch", { name: "Edit" }).click();
  await page.getByRole("button", { name: /Add card/ }).first().click();

  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Throughput" }).click();
  // A delivery card has the Delivery page's options, not an issue filter.
  await expect(dialog.getByRole("radio", { name: "12 weeks" })).toHaveAttribute("aria-checked", "true");
  await expect(dialog.getByText("Use a saved view")).toHaveCount(0);
  await dialog.getByLabel("Title", { exact: true }).fill("Org throughput");
  await dialog.getByRole("button", { name: "Add card" }).click();

  const card = page.getByRole("region", { name: "Org throughput" });
  await expect(card).toBeVisible({ timeout: 15000 });
  await expect(card.getByText(/finished per week · last 12 weeks · all \d+ active projects?/)).toBeVisible({ timeout: 15000 });

  // The same figure as the Delivery page for the same 12 weeks.
  const report = (await (await page.request.get("/api/reports/delivery?weeks=12")).json()) as { throughput: { total: number } };
  const total = report.throughput.total.toLocaleString("en-US");
  await expect(card.getByRole("link", { name: `${total} finished in the last 12 weeks — open these issues` })).toBeVisible();
  await expect(card.getByRole("link", { name: "Open the Delivery page with these filters" })).toHaveAttribute(
    "href",
    "/reports/delivery",
  );

  // DSH-3: the chart is one tab stop; the arrow keys walk its weeks and
  // Enter opens the week's finished issues over every active project.
  if (report.throughput.total > 0) {
    const chart = card.locator('[role="img"][tabindex="0"]');
    await chart.focus();
    await chart.press("End");
    await expect(card.getByText(/^Week of .+: [\d,]+ finished/)).toHaveCount(1);
    await chart.press("Enter");
    await page.waitForURL(/\/issues\?.*completedFrom=.*scope=all/);
    await page.goBack();
  }

  // Saved as a THROUGHPUT card with its options in the API's shape.
  const saved = (await (await page.request.get(`/api/dashboards/${dashboard.id}`)).json()) as {
    widgets: { type: string; options: unknown }[];
  };
  expect(saved.widgets).toMatchObject([
    { type: "THROUGHPUT", options: { weeks: 12, projectId: null, teamId: null, groupBy: null } },
  ]);
});
