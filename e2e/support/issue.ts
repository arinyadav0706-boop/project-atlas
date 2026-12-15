import { expect, type Page } from "@playwright/test";

/**
 * From a list, board or backlog: clicking an issue opens the drawer
 * (04_issues BR-15); its "Open full page" goes on to the issue page.
 */
export async function openIssuePage(page: Page, title: string): Promise<void> {
  await page.getByRole("link", { name: title }).first().click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("tab", { name: "Details" })).toBeVisible({
    timeout: 15000,
  });
  await drawer.getByRole("link", { name: "Open full page" }).click();
  await page.waitForURL(/\/issues\/[^/?]+(\?|$)/);
}
