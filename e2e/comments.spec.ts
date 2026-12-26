import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";
import { openIssuePage } from "./support/issue";

// Comments on the issue detail page. Kavya is LEAD of any project she creates.
// Each test uses its own project (isolation). Seeded password: Passw0rd!.

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

// Create an issue and open its detail page.
async function openNewIssue(page: Page, title: string) {
  await page.getByRole("button", { name: "Create issue" }).first().click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();
  await expect(page.getByText(/-\d+ created/i)).toBeVisible({ timeout: 15000 });
  await openIssuePage(page, title);
}

test("post, edit, and delete a comment; body is escaped", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Comments ${Date.now()}`);
  await openNewIssue(page, `Talk ${Date.now()}`);

  // Scope everything to the Comments section (the issue panel has its own
  // Edit/Delete controls above it).
  const comments = page.locator("section").filter({ hasText: "Comments" });
  const composer = comments.getByLabel("Add a comment");
  await expect(composer).toBeVisible({ timeout: 15000 });

  // Post.
  await composer.fill("Hello world");
  await comments.getByRole("button", { name: /^comment$/i }).click();
  await expect(comments.getByText("Hello world")).toBeVisible({ timeout: 15000 });

  // Edit.
  await comments.getByRole("button", { name: /^edit$/i }).first().click();
  await comments.getByLabel("Edit comment").fill("Hello edited");
  await comments.getByRole("button", { name: /^save$/i }).click();
  await expect(comments.getByText("Hello edited")).toBeVisible({ timeout: 15000 });
  await expect(comments.getByText(/\(edited\)/).first()).toBeVisible();

  // XSS boundary: a script-looking comment renders as literal text, not markup.
  await composer.fill("<script>alert(1)</script>");
  await comments.getByRole("button", { name: /^comment$/i }).click();
  await expect(comments.getByText("<script>alert(1)</script>")).toBeVisible({ timeout: 15000 });

  // Delete the first comment.
  await comments.getByRole("button", { name: /^delete$/i }).first().click();
  await expect(comments.getByText("Hello edited")).toHaveCount(0, { timeout: 15000 });
});

test("a long thread opens at the newest comments and loads earlier ones above", async ({ page }) => {
  test.setTimeout(90000);
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Thread ${Date.now()}`);
  await openNewIssue(page, `Long talk ${Date.now()}`);
  const issueId = page.url().split("/issues/")[1]!.split(/[?#/]/)[0]!;
  // One more than a page (50).
  for (let n = 1; n <= 51; n++) {
    const res = await page.request.post(`/api/issues/${issueId}/comments`, {
      data: { body: `note ${n} of 51` },
    });
    expect(res.status()).toBe(201);
  }
  await page.reload();

  // Scoped to main: right after a load, Next keeps a hidden copy of the streamed
  // page outside it for a moment, and every comment would match twice.
  const comments = page.getByRole("main").locator("section").filter({ hasText: "Comments" });
  await expect(comments.getByText("note 51 of 51")).toBeVisible({ timeout: 15000 });
  await expect(comments.getByText("note 1 of 51")).toHaveCount(0);

  await comments.getByRole("button", { name: "Show older comments" }).click();
  const first = comments.getByText("note 1 of 51");
  await expect(first).toBeVisible({ timeout: 15000 });
  await expect(comments.getByRole("button", { name: "Show older comments" })).toHaveCount(0);
  const top = async (text: string) => (await comments.getByText(text).boundingBox())!.y;
  expect(await top("note 1 of 51")).toBeLessThan(await top("note 2 of 51"));
  expect(await top("note 2 of 51")).toBeLessThan(await top("note 51 of 51"));
});

test("the Comments tab counts replies and updates on post and delete; each comment has a link (I-4, I-13)", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Count ${Date.now()}`);
  await openNewIssue(page, `Counted ${Date.now()}`);

  const tab = page.getByRole("tab", { name: /^Comments/ });
  const comments = page.locator("section").filter({ hasText: "Comments" });
  const composer = comments.getByLabel("Add a comment");
  await expect(composer).toBeVisible({ timeout: 15000 });

  await composer.fill("First thought");
  await comments.getByRole("button", { name: /^comment$/i }).click();
  await expect(tab).toHaveAccessibleName(/^Comments\s*1$/, { timeout: 15000 });

  await comments.getByRole("button", { name: /^reply$/i }).first().click();
  await comments.getByLabel(/^Reply to /).fill("A reply");
  await comments.getByRole("button", { name: /^reply$/i }).last().click();
  await expect(comments.getByText("A reply")).toBeVisible({ timeout: 15000 });
  // Replies count: two comments, one thread.
  await expect(tab).toHaveAccessibleName(/^Comments\s*2$/, { timeout: 15000 });

  // The timestamp is the comment's permalink to its thread.
  const stamp = comments.locator("article").first().locator("a:has(time)");
  await expect(stamp).toHaveAttribute("href", /\/comments\/[^/#]+$/);
  await expect(comments.getByRole("button", { name: "Copy link" }).first()).toBeVisible();

  await comments.getByRole("button", { name: /^delete$/i }).last().click();
  await expect(comments.getByText("A reply")).toHaveCount(0, { timeout: 15000 });
  await expect(tab).toHaveAccessibleName(/^Comments\s*1$/, { timeout: 15000 });
});
