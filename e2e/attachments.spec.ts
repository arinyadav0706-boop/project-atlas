import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";
import { openIssuePage } from "./support/issue";

// Attachments on the issue detail page. Kavya is LEAD of any project she creates.
// Each test uses its own project (isolation). Seeded password: Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

async function openNewIssue(page: Page, title: string) {
  await page.getByRole("button", { name: "Create issue" }).first().click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();
  await expect(page.getByText(/-\d+ created/i)).toBeVisible({ timeout: 15000 });
  await openIssuePage(page, title);
}

test("upload, download, and delete an attachment", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Files ${Date.now()}`);
  await openNewIssue(page, `Attach ${Date.now()}`);

  const attachments = page.locator("section").filter({ hasText: "Attachments" });
  await expect(attachments.getByText(/no files attached/i)).toBeVisible({ timeout: 15000 });

  // Upload via the (hidden) file input — setInputFiles doesn't need it visible.
  await attachments.getByLabel("Upload files").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("the actual bytes"),
  });
  await expect(attachments.getByText("notes.txt")).toBeVisible({ timeout: 15000 });

  // Download returns the same bytes through the RBAC-gated proxy route.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    attachments.getByRole("link", { name: /download notes\.txt/i }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("notes.txt");

  // Delete.
  await attachments.getByRole("button", { name: /delete notes\.txt/i }).click();
  await expect(attachments.getByText("notes.txt")).toHaveCount(0, { timeout: 15000 });
});

// A real 1×1 PNG, so the thumbnail and the viewer actually decode it.
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a tile opens the viewer; images inline, others offer Download; delete has Undo", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Preview ${Date.now()}`);
  await openNewIssue(page, `Preview ${Date.now()}`);

  const attachments = page.locator("section").filter({ hasText: "Attachments" });
  await expect(attachments.getByText(/no files attached/i)).toBeVisible({ timeout: 15000 });
  const upload = attachments.getByLabel("Upload files");
  await upload.setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: PNG_1PX });
  await expect(attachments.getByText("shot.png")).toBeVisible({ timeout: 15000 });
  await upload.setInputFiles({
    name: "logo.svg.png",
    mimeType: "image/png",
    // Claims PNG, is SVG with script: must never render inline.
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'),
  });
  await expect(attachments.getByText("logo.svg.png")).toBeVisible({ timeout: 15000 });
  await upload.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
  await expect(attachments.getByText("notes.txt")).toBeVisible({ timeout: 15000 });

  // The image tile shows a thumbnail from the preview route.
  const thumb = attachments.getByRole("button", { name: "Open shot.png" }).locator("img");
  await expect(thumb).toHaveAttribute("src", /\/api\/attachments\/[^/]+\/preview$/);

  // The real PNG goes out inline and sandboxed (the spoofed case is covered
  // at the route level in attachments.integration.test.ts).
  const realSrc = (await thumb.getAttribute("src"))!;
  const real = await page.request.get(realSrc);
  expect(real.headers()["content-disposition"]).toMatch(/^inline;/);
  expect(real.headers()["x-content-type-options"]).toBe("nosniff");
  expect(real.headers()["content-security-policy"]).toContain("sandbox");

  // Open the image: shown inline in the dialog.
  await attachments.getByRole("button", { name: "Open shot.png" }).click();
  const viewer = page.getByRole("dialog");
  await expect(viewer.getByRole("heading", { name: "shot.png" })).toBeVisible();
  await expect(viewer.getByRole("img", { name: "shot.png" })).toBeVisible();
  await expect(viewer.getByText("1 of 3")).toBeVisible();

  // → moves to the spoofed file: the server refuses to inline it, so the
  // viewer falls back to "No preview" with a Download.
  await page.keyboard.press("ArrowRight");
  await expect(viewer.getByRole("heading", { name: "logo.svg.png" })).toBeVisible();
  await expect(viewer.getByText("No preview")).toBeVisible({ timeout: 15000 });

  // Next button → the text file: no preview, Download offered.
  await viewer.getByRole("button", { name: "Next file" }).click();
  await expect(viewer.getByRole("heading", { name: "notes.txt" })).toBeVisible();
  await expect(viewer.getByText(/no preview for this kind of file/i)).toBeVisible();
  await expect(viewer.getByRole("link", { name: /download/i }).first()).toBeVisible();

  // Wraps around, and Esc closes.
  await page.keyboard.press("ArrowRight");
  await expect(viewer.getByRole("heading", { name: "shot.png" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Delete, then Undo: the file comes back and was never deleted.
  await attachments.getByRole("button", { name: /delete notes\.txt/i }).click();
  await expect(attachments.getByText("notes.txt")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(attachments.getByText("notes.txt")).toBeVisible();
  await page.reload();
  await expect(
    page.locator("section").filter({ hasText: "Attachments" }).getByText("notes.txt"),
  ).toBeVisible({ timeout: 15000 });
});
