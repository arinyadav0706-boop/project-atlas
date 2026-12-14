import type { Page } from "@playwright/test";

/**
 * Creates a project through the UI, lands on its Issues page and returns its id.
 *
 * Finds the new project by searching for its full name. The Projects page shows
 * twelve per page, oldest first, so on a full run the newest project is often
 * on page two, where a plain click on its link times out.
 */
export async function createProject(
  page: Page,
  name: string,
  key = ("E" + Date.now().toString(36).toUpperCase()).slice(0, 10),
): Promise<string> {
  await page.goto("/projects");
  await page.getByRole("button", { name: /new project/i }).click();
  await page.locator("#new-project-key").fill(key);
  await page.locator("#new-project-name").fill(name);
  await page.getByRole("button", { name: /create project/i }).click();
  await page.locator("#new-project-name").waitFor({ state: "hidden" });
  await page.getByRole("textbox", { name: /search projects/i }).fill(name);
  await page.getByRole("link", { name: new RegExp(name, "i") }).first().click();
  await page.waitForURL(/\/projects\/.+\/issues/);
  return page.url().match(/projects\/([^/]+)/)![1]!;
}
