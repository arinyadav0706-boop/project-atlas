import { expect, type Page } from "@playwright/test";

/**
 * Creates a project and opens its Issues page. Returns its id.
 *
 * Through the API, not the dialog: `projects.spec` covers the dialog, and
 * every other spec only needs a project. Going through the Projects list and
 * the dialog cost a full page render and a redirect per test, and on a slow
 * second run it passed 30 seconds (E2E-3).
 */
export async function createProject(
  page: Page,
  name: string,
  key = ("E" + Date.now().toString(36).toUpperCase()).slice(0, 10),
): Promise<string> {
  const res = await page.request.post("/api/projects", { data: { name, key } });
  expect(res.status(), await res.text()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  await page.goto(`/projects/${id}/issues`);
  return id;
}

/** Opens the seeded demo project from the Projects page. */
export async function openDemoProject(page: Page): Promise<void> {
  // Filtered, because other specs add projects and only 25 show at a time.
  await page.goto("/projects?q=EAGLES+Demo");
  await page.getByRole("main").getByRole("link", { name: "EAGLES Demo" }).first().click();
  await page.waitForURL(/\/projects\/.+\/issues/);
}
