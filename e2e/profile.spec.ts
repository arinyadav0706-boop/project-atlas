import { test, expect, type Page } from "@playwright/test";
import { signInAs } from "./support/session";

// Profile (16_profile.md): a user edits their own name + in-app notifications
// toggle and uploads an avatar; changes persist and the top bar refreshes.
// Kavya signs in with the shared password.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

// While a page streams in, Next.js keeps a hidden second copy of it for a moment.
// A lookup by role skips that copy; one by label or CSS finds both.
const identity = (page: Page) => page.getByRole("region", { name: "Identity" });

// A 1x1 transparent PNG.
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

// Other specs look for "Kavya Iyer", so put the name back even when a test fails.
test.afterEach(async ({ page }) => {
  const res = await page.request.patch("/api/users/me", { data: { name: "Kavya Iyer" } });
  expect(res.ok()).toBe(true);
});

test("save name via button and flip notifications instantly; both persist", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await page.goto("/profile");

  // Email is read-only.
  await expect(identity(page).getByLabel("Email")).toBeDisabled();

  // Name is saved via the "Save changes" button.
  const stamp = Date.now().toString(36);
  const newName = `Kavya ${stamp}`;
  await identity(page).getByLabel("Name", { exact: true }).fill(newName);
  await page.getByRole("button", { name: /save changes/i }).click();
  await expect(page.getByText(/name updated/i)).toBeVisible({ timeout: 15000 });
  // The top bar follows without a reload (ADR-0027).
  await expect(page.getByRole("button", { name: `Account, ${newName}` })).toBeVisible({
    timeout: 15000,
  });

  // The notifications switch is its own save — flipping it persists immediately,
  // no button press.
  const toggle = page.getByRole("switch", { name: /in-app notifications/i });
  const before = await toggle.getAttribute("aria-checked");
  await toggle.click();
  await expect(page.getByText(/notifications (on|off)/i)).toBeVisible({ timeout: 15000 });
  const after = await toggle.getAttribute("aria-checked");
  expect(after).not.toBe(before);

  // Reload → both changes stuck.
  await page.reload();
  await expect(identity(page).getByLabel("Name", { exact: true })).toHaveValue(newName);
  await expect(page.getByRole("switch", { name: /in-app notifications/i })).toHaveAttribute(
    "aria-checked",
    after!,
  );
});

test("upload and remove an avatar", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await page.goto("/profile");

  await identity(page).locator('input[type="file"]').setInputFiles({
    name: "avatar.png",
    mimeType: "image/png",
    buffer: PNG_1PX,
  });
  await expect(page.getByText(/avatar updated/i)).toBeVisible({ timeout: 15000 });

  // The avatar image now renders (the proxy URL) on the page…
  await expect(page.locator('img[src*="/avatar"]').first()).toBeVisible({ timeout: 15000 });
  // …and the top-bar avatar updates live via the session refresh (ADR-0027).
  await expect(page.locator('header img[src*="/avatar"]')).toBeVisible({ timeout: 15000 });

  // Remove it.
  await page.getByRole("button", { name: /remove avatar/i }).click();
  await expect(page.getByText(/avatar removed/i)).toBeVisible({ timeout: 15000 });
  // The button that was pressed is gone; the keyboard carries on from the next one.
  await expect(page.getByRole("button", { name: "Upload" })).toBeFocused();
  await expect(page.locator('header img[src*="/avatar"]')).toHaveCount(0, { timeout: 15000 });
});

test("a bad name or photo is refused with a reason, and Enter saves a good one", async ({
  page,
}) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await page.goto("/profile");
  const name = identity(page).getByLabel("Name", { exact: true });
  const save = page.getByRole("button", { name: /save changes/i });
  await expect(save).toBeDisabled();

  await name.fill("   ");
  await expect(page.getByText("Name must be 1–100 characters.")).toBeVisible();
  await expect(save).toBeDisabled();

  // AC-4: refused before it is sent, and the avatar stays as it was.
  await identity(page).locator('input[type="file"]').setInputFiles({
    name: "huge.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(2_500_000),
  });
  await expect(page.getByText("Image is too large — the limit is 2 MB.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload", exact: true })).toBeVisible();

  const newName = `Kavya ${Date.now().toString(36)}`;
  await name.fill(newName);
  await name.press("Enter");
  await expect(page.getByText(/name updated/i)).toBeVisible({ timeout: 15000 });
  await expect(save).toBeDisabled();
});

test("Access lists the projects, the role in each, and links to them", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await page.goto("/profile");
  const access = page.getByRole("region", { name: "Access" });
  // Her role in the organization, which is not her role in a project.
  await expect(access.getByText("Member", { exact: true }).first()).toBeVisible();

  // The list pages 25 at a time by name, and other specs' projects can push the
  // demo project past the first page: step through until it's there.
  const row = access.getByRole("row", { name: /EAGLES Demo/ });
  const next = access.getByRole("button", { name: "Next page" });
  for (let i = 0; i < 20 && !(await row.isVisible()) && (await next.isVisible()) && (await next.isEnabled()); i++) {
    await next.click();
  }
  await expect(row.getByText("Lead", { exact: true })).toBeVisible();
  await row.getByRole("link").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/issues/, { timeout: 15000 });
});

test("what you do while a save is under way is kept", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await page.goto("/profile");
  // Slow enough to type and click again before the first answer.
  const sent: unknown[] = [];
  await page.route("**/api/users/me", async (route) => {
    if (route.request().method() === "PATCH") {
      sent.push(route.request().postDataJSON());
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    await route.continue();
  });

  const name = identity(page).getByLabel("Name", { exact: true });
  const save = page.getByRole("button", { name: /save changes/i });
  await name.fill("Kavya I");
  await name.press("Enter");
  await expect(save).toHaveAttribute("aria-busy", "true");
  await name.press("End");
  await name.pressSequentially("yer 2");
  await expect(page.getByText(/name updated/i)).toBeVisible({ timeout: 15000 });
  await expect(name).toHaveValue("Kavya Iyer 2");
  await expect(save).toBeEnabled();

  // Flipped twice in a row: the second one counts, and is sent second.
  const toggle = page.getByRole("switch", { name: /in-app notifications/i });
  const before = (await toggle.getAttribute("aria-checked")) === "true";
  sent.length = 0;
  await toggle.click();
  await toggle.click();
  await expect(page.getByText(before ? "Notifications on." : "Notifications off.")).toBeVisible({
    timeout: 15000,
  });
  expect(sent).toEqual([{ notificationsEnabled: !before }, { notificationsEnabled: before }]);
  await expect(toggle).toHaveAttribute("aria-checked", String(before));
});
