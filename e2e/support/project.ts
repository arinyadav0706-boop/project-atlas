import type { Page } from "@playwright/test";

/** Creates a project through the UI, which then opens it. Returns its id. */
export async function createProject(
  page: Page,
  name: string,
  key = ("E" + Date.now().toString(36).toUpperCase()).slice(0, 10),
): Promise<string> {
  await page.goto("/projects");
  await page.getByRole("button", { name: "New project" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Key").fill(key);
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.waitForURL(/\/projects\/.+\/issues/);
  return page.url().match(/projects\/([^/]+)/)![1]!;
}

/** Opens the seeded demo project from the Projects page. */
export async function openDemoProject(page: Page): Promise<void> {
  // Filtered, because other specs add projects and only 25 show at a time.
  await page.goto("/projects?q=EAGLES+Demo");
  await page.getByRole("main").getByRole("link", { name: "EAGLES Demo" }).first().click();
  await page.waitForURL(/\/projects\/.+\/issues/);
}
