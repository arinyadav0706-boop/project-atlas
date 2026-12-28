import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// Checklists inside an issue (41_checklists.md §5–§6, ADR-0094). Kavya is LEAD
// of any project she creates; Diya joins it as a VIEWER.

async function createTask(page: Page, projectId: string, title: string, type = "TASK") {
  const res = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type, title, priority: "MEDIUM" },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string; key: string };
}

function checklist(page: Page) {
  return page.getByRole("region", { name: "Checklist" });
}

test("add with Enter, tick, edit, reorder, delete with Undo, and progress on the card", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.lead);
  const stamp = Date.now();
  const projectId = await createProject(page, `Checklist ${stamp}`);
  const issue = await createTask(page, projectId, `Checklist task ${stamp}`);
  await page.goto(`/projects/${projectId}/issues/${issue.id}`);

  const section = checklist(page);
  await section.getByRole("button", { name: "Add checklist item" }).click();
  const field = section.getByLabel("New checklist item");
  // Enter adds and keeps the field open for the next one.
  for (const text of ["Write tests", "Update runbook", "Ping security"]) {
    await field.fill(text);
    await field.press("Enter");
    await expect(section.getByRole("button", { name: text, exact: true })).toBeVisible({
      timeout: 15000,
    });
  }
  await expect(field).toBeFocused();
  await field.press("Escape");

  // Tick: progress shows on the section and the title row.
  await section.getByRole("checkbox", { name: "Write tests" }).click();
  await expect(section.getByText("1/3")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTitle("Checklist: 1 of 3 done").first()).toBeVisible();

  // Edit in place.
  await section.getByRole("button", { name: "Update runbook", exact: true }).click();
  const edit = section.getByLabel("Checklist item text");
  await edit.fill("Update the runbook");
  await edit.press("Enter");
  await expect(section.getByRole("button", { name: "Update the runbook", exact: true })).toBeVisible({
    timeout: 15000,
  });

  // Keyboard reorder: the handle's ↑ moves "Ping security" above the runbook.
  // The order shows at once (optimistic); reload only after the move is saved.
  const moved = page.waitForResponse((r) => r.url().endsWith("/move") && r.request().method() === "POST");
  await section.getByRole("button", { name: /^Reorder "Ping security"/ }).press("ArrowUp");
  const rows = section.getByRole("list", { name: "Checklist items" }).getByRole("listitem");
  await expect(rows.nth(1)).toContainText("Ping security", { timeout: 15000 });
  expect((await moved).ok()).toBe(true);
  await page.reload();
  await expect(
    checklist(page).getByRole("list", { name: "Checklist items" }).getByRole("listitem").nth(1),
  ).toContainText("Ping security", { timeout: 15000 });

  // Delete, then Undo puts it back.
  await checklist(page).getByRole("button", { name: 'Actions for "Ping security"' }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(checklist(page).getByRole("button", { name: "Ping security", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(checklist(page).getByRole("button", { name: "Ping security", exact: true })).toBeVisible({
    timeout: 15000,
  });

  // Hide checked items, per browser.
  await checklist(page).getByRole("button", { name: "Hide checked items" }).click();
  await expect(checklist(page).getByRole("checkbox", { name: "Write tests" })).toHaveCount(0);
  await checklist(page).getByRole("button", { name: "Show 1 checked item" }).click();
  await expect(checklist(page).getByRole("checkbox", { name: "Write tests" })).toBeVisible();

  // Activity records the tick.
  await page.getByRole("tab", { name: "Activity" }).click();
  await expect(page.getByText(/checked\s+Write tests/)).toBeVisible({ timeout: 15000 });

  // The board card shows the count.
  await page.goto(`/projects/${projectId}/board`);
  await expect(page.getByTitle("Checklist: 1 of 3 done").first()).toBeVisible({ timeout: 15000 });
});

// SUB-11: a paste of several lines is one item per non-empty line.
test("pasting several lines adds one item per line, in order", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const stamp = Date.now();
  const projectId = await createProject(page, `Checklist paste ${stamp}`);
  const issue = await createTask(page, projectId, `Paste task ${stamp}`);
  await page.goto(`/projects/${projectId}/issues/${issue.id}`);

  const section = checklist(page);
  await section.getByRole("button", { name: "Add checklist item" }).click();
  const field = section.getByLabel("New checklist item");
  const added = page.waitForResponse(
    (r) => r.url().endsWith(`/api/issues/${issue.id}/checklist`) && r.request().method() === "POST",
  );
  await field.evaluate((el, text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, "Write tests\r\nUpdate runbook\n\n  Ping security  \n");
  expect((await added).status()).toBe(201);
  const rows = section.getByRole("list", { name: "Checklist items" }).getByRole("listitem");
  await expect(rows).toHaveCount(3, { timeout: 15000 });
  await expect(rows.nth(0)).toContainText("Write tests");
  await expect(rows.nth(1)).toContainText("Update runbook");
  await expect(rows.nth(2)).toContainText("Ping security");
  await expect(section.getByText("0/3")).toBeVisible();
  // The field is empty and still open for the next item.
  await expect(field).toHaveValue("");
});

test("an item becomes a subtask", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const stamp = Date.now();
  const projectId = await createProject(page, `Convert ${stamp}`);
  const story = await createTask(page, projectId, `Story ${stamp}`, "STORY");
  const added = await page.request.post(`/api/issues/${story.id}/checklist`, {
    data: { text: `Write the migration ${stamp}` },
  });
  expect(added.status()).toBe(201);

  await page.goto(`/projects/${projectId}/issues/${story.id}`);
  await checklist(page)
    .getByRole("button", { name: `Actions for "Write the migration ${stamp}"` })
    .click();
  await page.getByRole("menuitem", { name: "Convert to subtask" }).click();
  await expect(page.getByText(/Created subtask/)).toBeVisible({ timeout: 15000 });
  await expect(
    page.getByRole("region", { name: "Checklist" }).getByText(`Write the migration ${stamp}`),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: `Write the migration ${stamp}` })).toBeVisible({
    timeout: 15000,
  });
});

test("a viewer sees the checklist read-only", async ({ browser }) => {
  const leadCtx = await browser.newContext();
  const lead = await leadCtx.newPage();
  await signInAs(lead, DEMO_USERS.lead);
  const stamp = Date.now();
  const projectId = await createProject(lead, `Viewer checklist ${stamp}`);
  const issue = await createTask(lead, projectId, `Viewer task ${stamp}`);
  const joined = await lead.request.post(`/api/projects/${projectId}/members`, {
    data: { email: DEMO_USERS.viewer, role: "VIEWER" },
  });
  expect(joined.status(), await joined.text()).toBe(201);
  await lead.request.post(`/api/issues/${issue.id}/checklist`, { data: { text: "Read me" } });
  await leadCtx.close();

  const viewerCtx = await browser.newContext();
  const viewer = await viewerCtx.newPage();
  await signInAs(viewer, DEMO_USERS.viewer);
  await viewer.goto(`/projects/${projectId}/issues/${issue.id}`);
  const section = checklist(viewer);
  await expect(section.getByText("Read me")).toBeVisible({ timeout: 15000 });
  await expect(section.getByRole("checkbox", { name: "Read me" })).toBeDisabled();
  await expect(section.getByRole("button", { name: "Add checklist item" })).toHaveCount(0);
  await expect(section.getByRole("button", { name: /^Actions for/ })).toHaveCount(0);

  // The server refuses whatever the UI doesn't offer.
  const refused = await viewer.request.post(`/api/issues/${issue.id}/checklist`, {
    data: { text: "Sneaky" },
  });
  expect(refused.status()).toBe(403);
  await viewerCtx.close();
});
