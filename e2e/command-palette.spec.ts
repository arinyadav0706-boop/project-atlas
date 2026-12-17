import { test, expect } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";

// Command palette, Stitch 03/03b/03c (12_search.md BR-6..BR-11, ADR-0077).
// Kavya is LEAD of any project she creates.

test("Control+K finds an issue, previews it, ↵ opens it and it shows under Recent", async ({ page }) => {
  await signInAs(page, "kavya.iyer@consint.ai");

  const stamp = Date.now();
  const key = ("P" + stamp.toString(36).toUpperCase()).slice(0, 10);
  const projectId = await createProject(page, `Palette ${stamp}`, key);

  // A word no other seeded issue carries, so the Issues count is exactly 1.
  const token = `quasar${stamp.toString(36)}`;
  const title = `Calibrate ${token} sensor`;
  const res = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title, priority: "HIGH", description: "Drift appears after **every** restart." },
  });
  expect(res.status(), await res.text()).toBe(201);

  await page.goto("/home");
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search" });
  const input = dialog.getByRole("combobox", { name: /search issues, projects/i });
  await expect(input).toBeFocused();
  await input.fill(token);

  await expect(dialog.getByRole("option", { name: new RegExp(title, "i") })).toBeVisible({ timeout: 15000 });
  await expect(dialog.getByRole("tab", { name: /^Issues\s*1$/ })).toBeVisible();

  // The preview reads the search row: title, priority and the plain-text excerpt.
  await expect(dialog.getByRole("heading", { level: 2, name: title })).toBeVisible();
  await expect(dialog.getByText("Drift appears after every restart.")).toBeVisible();
  await expect(dialog.getByText("High", { exact: true })).toBeVisible();

  await input.press("Enter");
  await page.waitForURL(new RegExp(`/projects/${projectId}/issues/.+`));
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

  // Empty query (03b): the issue just viewed leads Recent, with Quick actions below.
  await page.keyboard.press("Control+k");
  const recent = page.getByRole("dialog", { name: "Search" }).getByRole("group", { name: "Recent" });
  await expect(recent.getByRole("option").first()).toContainText(title, { timeout: 15000 });
  await expect(page.getByRole("group", { name: "Quick Actions" })).toBeVisible();
});

test("a query with no matches shows the 03c message and its two ways on", async ({ page }) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  await page.goto("/home");

  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search" });
  await dialog.getByRole("combobox").fill("xyzq");

  await expect(dialog.getByRole("heading", { name: "No matches for “xyzq”" })).toBeVisible({ timeout: 15000 });
  await expect(dialog.getByRole("option", { name: "Search all issues" })).toBeVisible();
  await expect(dialog.getByRole("option", { name: "Create issue “xyzq”" })).toBeVisible();

  // Esc closes and hands focus back.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// The open palette loads apart from the page (PERF-16); the shortcut does not,
// so the very first press on a fresh page still opens it.
test("the first Control+K on a freshly loaded page opens the palette", async ({ page }) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  await page.goto("/issues");
  await page.getByRole("button", { name: "Search", exact: true }).waitFor();
  await page.keyboard.press("Control+k");
  const input = page
    .getByRole("dialog", { name: "Search" })
    .getByRole("combobox", { name: /search issues, projects/i });
  await expect(input).toBeFocused({ timeout: 15000 });
  await input.press("Escape");
  await expect(page.getByRole("dialog", { name: "Search" })).toBeHidden();
});
