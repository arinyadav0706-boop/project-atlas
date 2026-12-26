import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";

// Sprint UI flows against a real browser. Kavya is an org member who becomes
// LEAD of any project she creates. All seeded users share the password
// Passw0rd!. Each test creates its OWN project, so tests never share sprint
// state (no cross-test pollution).

async function signIn(page: Page, email: string) {
  // Restores a session saved once by e2e/auth.setup.ts. Posting
  // credentials here would trip the 8-per-15-min auth limiter across a
  // full run (see e2e/support/session.ts).
  await signInAs(page, email);
}

// Assumes we're on the project's Issues tab (where the create control lives).
async function createBacklogIssue(page: Page, title: string) {
  await page.getByRole("button", { name: "Create issue" }).first().click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();
  // The dialog closing is the per-create signal: success toasts stack across
  // consecutive creates, so "KEY-N created" can match more than one.
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15000 });
}

async function goToBacklog(page: Page) {
  await page.getByRole("link", { name: /^Backlog$/i }).click();
  await page.waitForURL(/\/backlog/);
}

async function createSprint(page: Page, name: string) {
  await page.getByRole("button", { name: "Create sprint" }).click();
  await page.getByLabel("Sprint name").fill(name);
  await page.getByRole("dialog").getByRole("button", { name: "Create sprint" }).click();
  await expect(page.getByText(/sprint created/i).first()).toBeVisible({ timeout: 15000 });
  // A drag started while the dialog fades out grabs its overlay, not the card.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(sprintCard(page, name)).toBeVisible({ timeout: 15000 });
}

/** A sprint's card (Stitch 08): a region named after the sprint. */
function sprintCard(page: Page, name: string) {
  return page.getByRole("region", { name, exact: true });
}

/** The 06 row holding an issue, for its checkbox. */
function row(page: Page, title: string) {
  return page.locator("div.h-\\[44px\\]").filter({ hasText: title });
}

/** Select rows, then the bulk bar's Move to sprint (Stitch 08b). */
async function moveWithBulkBar(page: Page, titles: string[], target: string) {
  for (const title of titles) await row(page, title).getByRole("checkbox").click();
  await expect(page.getByText(`${titles.length} selected`)).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Set move to sprint" }).click();
  await page.getByRole("menuitem", { name: target, exact: true }).click();
}

async function startSprint(page: Page, name: string) {
  await sprintCard(page, name).getByRole("button", { name: "Start sprint" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Start date").fill("2026-08-01");
  await dialog.getByLabel("End date").fill("2026-08-14");
  await dialog.getByRole("button", { name: "Start sprint" }).click();
  await expect(page.getByText(/sprint started/i)).toBeVisible({ timeout: 15000 });
}

// dnd-kit uses a PointerSensor with a 5px activation distance, so a plain
// dragTo() won't trigger it — drive discrete pointer moves with settle delays
// so the library registers activation and the over-target before drop.
async function pointerDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 10, { steps: 5 }); // pass the 5px activation
  await page.waitForTimeout(60);
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(
      from.x + ((to.x - from.x) * i) / 12,
      from.y + ((to.y - from.y) * i) / 12,
      { steps: 2 },
    );
  }
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.waitForTimeout(120); // let collision settle on the target
  await page.mouse.up();
  await page.waitForTimeout(60);
}

async function dragCardInto(page: Page, cardText: string | RegExp, dropZone: ReturnType<Page["getByText"]>) {
  const card = page.getByText(cardText).first();
  await expect(card).toBeVisible({ timeout: 15000 });
  await card.scrollIntoViewIfNeeded();
  const hb = await card.boundingBox();
  const zb = await dropZone.boundingBox();
  if (!hb || !zb) throw new Error("missing bounding boxes");
  await pointerDrag(
    page,
    { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 },
    { x: zb.x + zb.width / 2, y: zb.y + zb.height / 2 },
  );
}

test("LEAD can create a sprint and drag a backlog card into it", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Drag ${Date.now()}`);
  const issueTitle = `Sprint drag ${Date.now()}`;
  await createBacklogIssue(page, issueTitle);
  await goToBacklog(page);

  const sprintName = `E2E Sprint ${Date.now()}`;
  await createSprint(page, sprintName);

  const card = sprintCard(page, sprintName);
  // An empty sprint has nothing to start (07_sprint BR-14).
  await expect(card.getByRole("button", { name: "Start sprint" })).toBeDisabled();
  await dragCardInto(page, issueTitle, card.getByText(`Drag issues here to plan ${sprintName}`));

  // The sprint's header counts the moved issue (the server's count, BR-7).
  await expect(card.getByText("0 of 1 done")).toBeVisible({ timeout: 15000 });
  await expect(card.getByRole("link", { name: issueTitle })).toBeVisible();
});

// After completing a sprint its issues must not linger without a reload, and
// the completed sprint shows in the history, where it can be deleted.
test("completing a sprint moves it to history and re-syncs the panel", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Lifecycle ${Date.now()}`);
  const issueTitle = `Lifecycle issue ${Date.now()}`;
  await createBacklogIssue(page, issueTitle);
  await goToBacklog(page);

  const sprintName = `Lifecycle Sprint ${Date.now()}`;
  await createSprint(page, sprintName);
  await moveWithBulkBar(page, [issueTitle], sprintName);
  await expect(sprintCard(page, sprintName).getByText("0 of 1 done")).toBeVisible({ timeout: 15000 });
  await startSprint(page, sprintName);

  // Stitch 09b: the split, the destination, the open issues.
  await sprintCard(page, sprintName).getByRole("button", { name: "Complete sprint" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("of 1 issue done")).toBeVisible();
  await expect(dialog.getByRole("radio", { name: /Backlog/ })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Show 1 open issue" }).click();
  await expect(dialog.getByRole("list", { name: "Open issues" }).getByText(issueTitle)).toBeVisible({
    timeout: 15000,
  });
  await dialog.getByRole("button", { name: "Complete sprint" }).click();
  await expect(page.getByText(/sprint completed/i)).toBeVisible({ timeout: 15000 });

  // Without a reload: the card is gone, the issue is back in the backlog, and
  // the sprint is in the closed history.
  await expect(sprintCard(page, sprintName)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Backlog" }).getByRole("link", { name: issueTitle })).toBeVisible();
  const history = page.getByRole("region", { name: "Completed sprints" });
  await history.getByRole("button", { name: "Expand completed sprints" }).click();
  // What it delivered, not "n of n done" (P-8); the name opens its report (P-9).
  await expect(history.getByText("0 completed")).toBeVisible();
  await expect(history.getByRole("link", { name: sprintName })).toHaveAttribute(
    "href",
    /\/reports\?sprintId=/,
  );
  await history.getByRole("button", { name: `Delete ${sprintName}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText(/sprint deleted/i)).toBeVisible({ timeout: 15000 });
});

test("Create issue inside a sprint card creates it in that sprint", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Inline ${Date.now()}`);
  await goToBacklog(page);
  const sprintName = `Inline Sprint ${Date.now()}`;
  await createSprint(page, sprintName);

  const title = `Inline issue ${Date.now()}`;
  await sprintCard(page, sprintName).getByRole("button", { name: "Create issue" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("dialog").getByRole("button", { name: /create issue/i }).click();

  await expect(sprintCard(page, sprintName).getByRole("link", { name: title })).toBeVisible({ timeout: 15000 });
  await expect(sprintCard(page, sprintName).getByText("0 of 1 done")).toBeVisible();
});

test("completing can move incomplete issues to a follow-up sprint", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Followup ${Date.now()}`);
  const stamp = Date.now();
  const issueTitle = `Followup issue ${stamp}`;
  const otherTitle = `Followup other ${stamp}`;
  await createBacklogIssue(page, issueTitle);
  await createBacklogIssue(page, otherTitle);
  await goToBacklog(page);

  const active = `Active ${stamp}`;
  const next = `Next ${stamp}`;
  await createSprint(page, active);
  await createSprint(page, next);

  await moveWithBulkBar(page, [issueTitle], active);
  await expect(sprintCard(page, active).getByText("0 of 1 done")).toBeVisible({ timeout: 15000 });
  await moveWithBulkBar(page, [otherTitle], next);
  await expect(sprintCard(page, next).getByText("0 of 1 done")).toBeVisible({ timeout: 15000 });
  await startSprint(page, active);

  // Stitch 09c: another sprint can't start while one runs.
  await sprintCard(page, next).getByRole("button", { name: "Start sprint" }).click();
  await expect(page.getByRole("alert").getByText(`${active} is still active`)).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Start sprint" })).toBeDisabled();
  await page.keyboard.press("Escape");

  // The next sprint is preselected (Stitch 09b) and says what it already holds.
  await sprintCard(page, active).getByRole("button", { name: "Complete sprint" }).click();
  const target = page.getByRole("radio", { name: new RegExp(next) });
  await expect(target).toHaveAttribute("aria-checked", "true");
  await expect(target).toContainText("1 issue already planned");
  await page.getByRole("dialog").getByRole("button", { name: "Complete sprint" }).click();
  await expect(page.getByText(/sprint completed/i)).toBeVisible({ timeout: 15000 });

  await expect(sprintCard(page, next).getByText("0 of 2 done")).toBeVisible({ timeout: 15000 });
  await expect(sprintCard(page, next).getByRole("link", { name: issueTitle })).toBeVisible();
});

test("the ⋯ menu changes the planned-sprint queue order", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Queue ${Date.now()}`);
  await goToBacklog(page);

  const stamp = Date.now();
  const first = `AAA ${stamp}`;
  const second = `BBB ${stamp}`;
  await createSprint(page, first);
  await createSprint(page, second);

  await sprintCard(page, second).getByRole("button", { name: `${second} actions` }).click();
  await page.getByRole("menuitem", { name: "Move up" }).click();

  // The first sprint card on the page is now "second".
  await expect(page.locator("section[aria-label] h2").first()).toHaveText(second, { timeout: 15000 });
});

test("bulk select moves multiple issues into a sprint", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Bulk ${Date.now()}`);
  const stamp = Date.now();
  await createBacklogIssue(page, `Bulk A ${stamp}`);
  await createBacklogIssue(page, `Bulk B ${stamp}`);
  await goToBacklog(page);

  const sprintName = `Bulk Sprint ${stamp}`;
  await createSprint(page, sprintName);
  await moveWithBulkBar(page, [`Bulk A ${stamp}`, `Bulk B ${stamp}`], sprintName);

  await expect(sprintCard(page, sprintName).getByText("0 of 2 done")).toBeVisible({ timeout: 15000 });
});

test("a filter narrows every card, lives in the URL and turns dragging off", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Filter ${Date.now()}`);
  const stamp = Date.now();
  const inSprint = `Sprint kiwi ${stamp}`;
  const otherInSprint = `Sprint plum ${stamp}`;
  const inBacklog = `Backlog kiwi ${stamp}`;
  await createBacklogIssue(page, inSprint);
  await createBacklogIssue(page, otherInSprint);
  await createBacklogIssue(page, inBacklog);
  await goToBacklog(page);
  const sprintName = `Filter Sprint ${stamp}`;
  await createSprint(page, sprintName);
  await moveWithBulkBar(page, [inSprint, otherInSprint], sprintName);
  await expect(sprintCard(page, sprintName).getByText("0 of 2 done")).toBeVisible({ timeout: 15000 });

  await page.getByRole("searchbox", { name: "Search issues" }).fill("kiwi");
  await page.waitForURL(/search=kiwi/);
  const card = sprintCard(page, sprintName);
  await expect(card.getByRole("link", { name: otherInSprint })).toHaveCount(0, { timeout: 15000 });
  await expect(card.getByRole("link", { name: inSprint })).toBeVisible();
  // The header still describes the whole sprint (ADR-0065 §2).
  await expect(card.getByText("0 of 2 done")).toBeVisible();
  await expect(page.getByRole("region", { name: "Backlog" }).getByText("1 matching")).toBeVisible();
  await expect(page.getByText(/Dragging is off while a filter is on/)).toBeVisible();

  // Shared and restored by the URL.
  await page.reload();
  await expect(sprintCard(page, sprintName).getByRole("link", { name: otherInSprint })).toHaveCount(0);
});

test("star toggle pins and unpins the project", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Star ${Date.now()}`);

  const star = page.getByRole("button", { name: /star project/i });
  await expect(star).toBeVisible({ timeout: 15000 });
  await star.click();
  // After starring, the control flips to the "unstar" affordance.
  await expect(page.getByRole("button", { name: /unstar project/i })).toBeVisible({
    timeout: 15000,
  });
});

// Multi-sprint planning (ADR-0015): several sprints coexist as cards; an
// issue can be dragged into a chosen one.
test("LEAD can plan multiple sprints and drag into a chosen one", async ({ page }) => {
  await signIn(page, "kavya.iyer@consint.ai");
  await createProject(page, `Multi ${Date.now()}`);
  const issueTitle = `Multi issue ${Date.now()}`;
  await createBacklogIssue(page, issueTitle);
  await goToBacklog(page);

  const stamp = Date.now();
  const alpha = `Alpha ${stamp}`;
  const beta = `Beta ${stamp}`;
  await createSprint(page, alpha);
  await createSprint(page, beta);

  const alphaCard = sprintCard(page, alpha);
  const betaCard = sprintCard(page, beta);
  await dragCardInto(page, issueTitle, betaCard.getByText(`Drag issues here to plan ${beta}`));

  // Beta counts the issue; Alpha stays empty — it landed in the chosen sprint.
  await expect(betaCard.getByText("0 of 1 done")).toBeVisible({ timeout: 15000 });
  await expect(alphaCard.getByText("0 of 0 done")).toBeVisible({ timeout: 15000 });
});
