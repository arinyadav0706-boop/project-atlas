import { test, expect } from "@playwright/test";
import { signInAs } from "./support/session";

// A widget that follows a saved view must open that view's issues, not every
// issue (25_dashboards.md BR-4).
test("a saved-view widget opens the issues it counted", async ({ page }) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const stamp = Date.now();
  const json = async (method: "post" | "put", url: string, data: unknown) => {
    const res = await page.request[method](url, { data });
    expect(res.ok(), `${method} ${url}: ${res.status()}`).toBe(true);
    return res.json();
  };
  const view = await json("post", "/api/saved-views", {
    name: `Bugs ${stamp}`,
    filter: { type: "BUG" },
  });
  const dashboard = await json("post", "/api/dashboards", { name: `Board ${stamp}` });
  await json("put", `/api/dashboards/${dashboard.id}/widgets`, {
    widgets: [{ title: "Bug count", type: "STAT", savedViewId: view.id }],
  });

  await page.goto(`/dashboards?d=${dashboard.id}`);
  await expect(page.getByRole("heading", { name: "Bug count" })).toBeVisible({ timeout: 15000 });
  const open = page.getByRole("link", { name: "Open", exact: true });
  await expect(open).toHaveAttribute("href", "/issues?type=BUG", { timeout: 15000 });
  await open.click();
  await page.waitForURL(/\/issues\?.*type=BUG/);
});
