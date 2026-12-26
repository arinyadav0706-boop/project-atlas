import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";
import { openIssuePage } from "./support/issue";

// The issue page and drawer (Stitch 10, 11, 04_issues BR-13 to BR-15). Kavya is LEAD of any
// project she creates.

async function seed(page: Page, projectId: string, titles: string[]) {
  for (const title of titles) {
    const res = await page.request.post(`/api/projects/${projectId}/issues`, {
      data: { type: "TASK", title, priority: "MEDIUM" },
    });
    expect(res.status()).toBe(201);
  }
}

test("the arrows walk the list it was opened from; an edit shows in Activity", async ({
  page,
}) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const stamp = Date.now();
  const projectId = await createProject(page, `Walk ${stamp}`);
  await seed(page, projectId, [
    `Walk A ${stamp}`,
    `Other ${stamp}`,
    `Walk B ${stamp}`,
    `Walk C ${stamp}`,
  ]);

  // BR-14: opened from a filtered, sorted list, the arrows walk that list.
  await page.goto(`/projects/${projectId}/issues?search=Walk&group=none&sort=KEY_ASC`);
  // Through the drawer, whose "Open full page" takes the list's query along.
  await openIssuePage(page, `Walk A ${stamp}`);
  await page.waitForURL(/\/issues\/[^?]+\?.*search=Walk/);
  await expect(
    page.getByRole("heading", { level: 1, name: `Walk A ${stamp}` }),
  ).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByRole("link", { name: /^1 of 3 in / })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: "Previous issue" })).toBeDisabled();

  // "Other" is not in the list, so Next skips it.
  await page.getByRole("link", { name: "Next issue" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Walk B ${stamp}` }),
  ).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByRole("link", { name: /^2 of 3 in / })).toBeVisible({ timeout: 15000 });

  // A Details edit saves on its own and is recorded (BR-13).
  const details = page.getByRole("region", { name: "Details" });
  await details.getByRole("button", { name: "Change priority" }).click();
  await page.getByRole("menuitem", { name: "Highest" }).click();
  await expect(details.getByText("Highest")).toBeVisible({ timeout: 15000 });

  await page.getByRole("tab", { name: "Activity" }).click();
  await expect(page.getByText(/changed the priority from/)).toBeVisible({
    timeout: 15000,
  });

  // The sidebar's "+ Log time" opens the Time tab.
  await page
    .getByRole("region", { name: "Time tracking" })
    .getByRole("button", { name: "Log time" })
    .click();
  await expect(page.getByRole("tab", { name: "Time" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("tabpanel", { name: "Time" }).getByText("Work log"),
  ).toBeVisible({
    timeout: 15000,
  });
});

test("the drawer opens from the list, saves an edit, closes with Esc and reopens on reload", async ({
  page,
}) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const stamp = Date.now();
  const projectId = await createProject(page, `Drawer ${stamp}`);
  await seed(page, projectId, [`Drawer A ${stamp}`]);

  await page.goto(`/projects/${projectId}/issues`);
  await page.getByRole("link", { name: `Drawer A ${stamp}` }).click();
  await page.waitForURL(/\/issues\?.*issue=/);
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: `Drawer A ${stamp}` })).toBeVisible({
    timeout: 15000,
  });

  // The pill row edits the issue; the drawer and the list behind both update.
  await drawer.getByRole("button", { name: "Change priority" }).click();
  await page.getByRole("menuitem", { name: "Highest" }).click();
  await expect(drawer.getByRole("button", { name: "Change priority" })).toHaveText(
    /Highest/,
    { timeout: 15000 },
  );

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(page).not.toHaveURL(/issue=/);

  // Esc went Back, so the drawer's URL is the next history entry: Forward
  // reopens it, and so does a reload.
  await page.goForward();
  await expect(
    page.getByRole("dialog").getByRole("tab", { name: "Details" }),
  ).toBeVisible({
    timeout: 15000,
  });
  await page.reload();
  await expect(
    page.getByRole("dialog").getByRole("tab", { name: "Details" }),
  ).toBeVisible({
    timeout: 15000,
  });
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Change priority" }),
  ).toHaveText(/Highest/);
});

test("the reporter watches by default and can stop, and it sticks (ADR-0063)", async ({
  page,
}) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const stamp = Date.now();
  const projectId = await createProject(page, `Watch ${stamp}`);
  await seed(page, projectId, [`Watch me ${stamp}`]);
  await page.goto(`/projects/${projectId}/issues`);
  await openIssuePage(page, `Watch me ${stamp}`);

  const eye = page.getByRole("button", { name: /^Watchers:/ });
  await expect(eye).toHaveAccessibleName("Watchers: 1, you're watching", { timeout: 15000 });
  await eye.click();
  const popover = page.getByRole("dialog");
  await expect(popover.getByRole("list", { name: "Watchers" })).toContainText("Kavya");
  await popover.getByRole("button", { name: "Stop watching" }).click();
  await expect(eye).toHaveAccessibleName("Watchers: 0");

  // Stored, not just local state.
  await page.reload();
  await expect(eye).toHaveAccessibleName("Watchers: 0", { timeout: 15000 });
  await eye.click();
  await page.getByRole("dialog").getByRole("button", { name: "Watch", exact: true }).click();
  await expect(eye).toHaveAccessibleName("Watchers: 1, you're watching");
});

test("a lead changes the reporter from Details and the drawer; a member sees text (BR-16)", async ({
  browser,
}) => {
  const leadCtx = await browser.newContext();
  const page = await leadCtx.newPage();
  await signInAs(page, DEMO_USERS.lead);
  const stamp = Date.now();
  const projectId = await createProject(page, `Reporter ${stamp}`);
  const added = await page.request.post(`/api/projects/${projectId}/members`, {
    data: { email: DEMO_USERS.member, role: "MEMBER" },
  });
  expect(added.status(), await added.text()).toBe(201);
  const created = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "TASK", title: `Reported ${stamp}`, priority: "MEDIUM" },
  });
  expect(created.status()).toBe(201);
  const { id: issueId } = (await created.json()) as { id: string };

  await page.goto(`/projects/${projectId}/issues/${issueId}`);
  const details = page.getByRole("region", { name: "Details" });
  await details.getByRole("button", { name: "Change reporter" }).click();
  // Every issue has a reporter, so there is no "Unassigned" choice.
  await expect(page.getByRole("menuitem", { name: "Unassigned" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Ananya Reddy" }).click();
  await expect(
    details.getByRole("button", { name: "Change reporter" }),
  ).toHaveText(/Ananya Reddy/, { timeout: 15000 });

  await page.getByRole("tab", { name: "Activity" }).click();
  await expect(
    page.getByRole("tabpanel", { name: "Activity" }).getByText(/changed the reporter from/),
  ).toBeVisible({ timeout: 15000 });

  // The drawer's meta column offers the same picker.
  await page.goto(`/projects/${projectId}/issues`);
  await page.getByRole("link", { name: `Reported ${stamp}` }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { name: "Change reporter" }).click();
  await page.getByRole("menuitem", { name: "Kavya Iyer" }).click();
  await expect(drawer.getByRole("button", { name: "Change reporter" })).toHaveText(
    /Kavya Iyer/,
    { timeout: 15000 },
  );
  await leadCtx.close();

  // A member can edit the issue but not its reporter: plain text, no picker.
  const memberCtx = await browser.newContext();
  const member = await memberCtx.newPage();
  await signInAs(member, DEMO_USERS.member);
  await member.goto(`/projects/${projectId}/issues/${issueId}`);
  const memberDetails = member.getByRole("region", { name: "Details" });
  await expect(memberDetails.getByRole("button", { name: "Change priority" })).toBeVisible({
    timeout: 15000,
  });
  await expect(memberDetails.getByRole("button", { name: "Change reporter" })).toHaveCount(0);
  await expect(memberDetails.getByText("Kavya Iyer", { exact: true }).first()).toBeVisible();
  await memberCtx.close();
});
