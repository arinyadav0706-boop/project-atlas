import { test, expect } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// Automations and Recurring work, Stitch 23–23g (ADR-0079): a lead builds a
// rule, toggles it and reads the run log; a member sees the read-only view
// (23f); a lead creates a weekly schedule and sees its next run.

test("a lead creates a rule in the builder, toggles it, and opens the run log", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, `Automations ${Date.now()}`);

  await page.goto(`/projects/${projectId}/settings/automations`);
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "Let the project do its own admin" })).toBeVisible();
  await expect(main.getByText("0 of 20 rules")).toBeVisible();

  await main.getByRole("button", { name: "+ New rule" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "New rule" })).toBeVisible();
  // Incomplete: the footer says what's missing and Create stays off.
  await expect(dialog.getByText("Give the rule a name.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Create rule" })).toBeDisabled();

  await dialog.getByLabel("Rule name").fill("Escalate new bugs");
  await dialog.getByRole("button", { name: "+ Add condition" }).click();
  await expect(dialog.getByText("1 of 10 conditions")).toBeVisible();
  await expect(dialog.getByText("1 of 5 actions")).toBeVisible();
  await expect(
    dialog.getByText("When an issue is created, if type is bug, then set priority to high."),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Create rule" }).click();
  await expect(dialog).toBeHidden();

  const rules = main.getByRole("list", { name: "Rules" });
  await expect(rules.getByText("Escalate new bugs")).toBeVisible();
  await expect(main.getByText("1 of 20 rules")).toBeVisible();

  // A bug trips it, so the log has a row to show.
  const res = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "BUG", title: "Checkout breaks", priority: "LOW" },
  });
  expect(res.status()).toBe(201);
  const issue = (await res.json()) as { key: string };

  const toggle = rules.getByRole("switch", { name: "Escalate new bugs: on" });
  // The switch flips before the save lands (optimistic), so wait for the save
  // itself: a reload any sooner can beat it and read the old state.
  const saved = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && r.url().includes("/automations/"),
  );
  await toggle.click();
  await expect(rules.getByRole("switch", { name: "Escalate new bugs: off" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(
    main.getByRole("list", { name: "Rules" }).getByRole("switch", { name: "Escalate new bugs: off" }),
  ).toBeVisible();

  await main.getByRole("button", { name: "Run log" }).click();
  await expect(main.getByRole("heading", { name: "Run log" })).toBeVisible();
  const runs = main.getByRole("table", { name: "Runs" });
  await expect(runs.getByText("Ran", { exact: true })).toBeVisible();
  const link = runs.getByRole("link", { name: issue.key });
  await expect(link).toHaveAttribute("href", new RegExp(`/projects/${projectId}/issues/`));
  await runs.getByRole("button", { name: "Show details of this run" }).click();
  await expect(runs.getByText(/Took \d+ ms\./)).toBeVisible();

  await main.getByRole("button", { name: "Automations" }).click();
  await expect(main.getByRole("list", { name: "Rules" })).toBeVisible();
});

test("an empty project offers a working example, and a rule's last run opens its runs (S-6, S-7)", async ({
  page,
}) => {
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, `Automation example ${Date.now()}`);
  await page.goto(`/projects/${projectId}/settings/automations`);
  const main = page.locator("#main");

  await main.getByRole("button", { name: "Start from this example" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "New rule" })).toBeVisible();
  await expect(dialog.getByLabel("Rule name")).toHaveValue("Triage new Highest bugs");
  await dialog.getByRole("button", { name: "Create rule" }).click();
  await expect(dialog).toBeHidden();
  const rules = main.getByRole("list", { name: "Rules" });
  await expect(rules.getByText("Triage new Highest bugs")).toBeVisible();
  await expect(rules.getByText("Not run yet")).toBeVisible();

  const res = await page.request.post(`/api/projects/${projectId}/issues`, {
    data: { type: "BUG", title: "Payments down", priority: "HIGHEST" },
  });
  expect(res.status()).toBe(201);
  const issue = (await res.json()) as { key: string };
  await page.reload();

  await main.getByRole("button", { name: /^Runs of Triage new Highest bugs — last: / }).click();
  await expect(main.getByRole("heading", { name: "Run log" })).toBeVisible();
  await expect(main.getByRole("table", { name: "Runs" }).getByRole("link", { name: issue.key })).toBeVisible();
});

test("a member sees automations read-only (23f)", async ({ browser }) => {
  const leadCtx = await browser.newContext();
  const lead = await leadCtx.newPage();
  await signInAs(lead, DEMO_USERS.lead);
  const projectId = await createProject(lead, `Auto read ${Date.now()}`);
  const added = await lead.request.post(`/api/projects/${projectId}/members`, {
    data: { email: DEMO_USERS.member, role: "MEMBER" },
  });
  expect(added.status(), await added.text()).toBe(201);
  const rule = await lead.request.post(`/api/projects/${projectId}/automations`, {
    data: {
      name: "Tell reporter when done",
      trigger: "STATUS_CHANGED",
      enabled: true,
      conditions: [{ kind: "STATUS_CATEGORY_IS", categories: ["DONE"] }],
      actions: [{ kind: "NOTIFY", target: "REPORTER" }],
    },
  });
  expect(rule.status(), await rule.text()).toBe(201);
  await leadCtx.close();

  const memberCtx = await browser.newContext();
  const member = await memberCtx.newPage();
  await signInAs(member, DEMO_USERS.member);
  await member.goto(`/projects/${projectId}/settings/automations`);
  const main = member.locator("#main");

  await expect(
    main.getByText(
      "You're viewing this project's settings as a member. Only a project lead can make changes here.",
    ),
  ).toBeVisible();
  const rules = main.getByRole("list", { name: "Rules" });
  await expect(rules.getByText("Tell reporter when done")).toBeVisible();
  await expect(rules.getByText("status category is done,")).toBeVisible();
  await expect(rules.getByRole("switch", { name: "Tell reporter when done: on" })).toBeDisabled();
  await expect(main.getByRole("button", { name: "+ New rule" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: /^Edit / })).toHaveCount(0);
  await expect(main.getByRole("button", { name: /^Delete / })).toHaveCount(0);

  // The run log stays open to everyone (BR-9).
  await main.getByRole("button", { name: "Run log" }).click();
  await expect(main.getByText("Nothing has run yet.")).toBeVisible();

  // Recurring work is read-only too.
  await main.getByRole("link", { name: /^Recurring work/ }).click();
  // A client navigation: wait for it, not just the 5 s heading assertion.
  await member.waitForURL(/\/settings\/recurring/);
  await expect(main.getByRole("heading", { name: "Stop re-typing the same ticket" })).toBeVisible();
  await expect(main.getByRole("button", { name: "+ New schedule" })).toHaveCount(0);
  await memberCtx.close();
});

test("a lead creates a weekly schedule and sees its next run", async ({ page }) => {
  await signInAs(page, DEMO_USERS.lead);
  const projectId = await createProject(page, `Recurring ${Date.now()}`);

  await page.goto(`/projects/${projectId}/settings/recurring`);
  const main = page.locator("#main");
  await expect(main.getByText("0 of 25 schedules")).toBeVisible();
  await main.getByRole("button", { name: "+ New schedule" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "New schedule" })).toBeVisible();
  await dialog.getByLabel("Schedule name").fill("Monday standup");
  await dialog.getByLabel("Issue title").fill("Monday standup notes");
  // Weekly by default: pick Monday alone.
  const days = dialog.getByRole("group", { name: "On these days" });
  for (const day of ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]) {
    const button = days.getByRole("button", { name: day });
    const pressed = (await button.getAttribute("aria-pressed")) === "true";
    if (pressed !== (day === "Monday")) await button.click();
  }
  const summary = dialog.getByRole("complementary", { name: "Summary" });
  await expect(summary.getByRole("heading", { name: /^Every Monday at 09:00/ })).toBeVisible();
  await expect(summary.getByRole("listitem")).toHaveCount(3);
  await expect(summary.getByRole("listitem").first()).toHaveText(/^Mon [A-Z][a-z]{2} \d{1,2}( \d{4})?, 09:00$/);
  await dialog.getByRole("button", { name: "Create schedule" }).click();
  await expect(dialog).toBeHidden();

  const table = main.getByRole("table", { name: "Schedules" });
  const row = table.getByRole("row").filter({ hasText: "Monday standup" });
  await expect(row.getByText(/^Every Monday at 09:00/)).toBeVisible();
  await expect(row.getByRole("cell").nth(1)).toHaveText(/^Mon [A-Z][a-z]{2} \d{1,2}( \d{4})?, 09:00$/);
  await expect(row.getByText("0 issues")).toBeVisible();
  await expect(main.getByText("1 of 25 schedules")).toBeVisible();

  // Pausing dims it and shows Paused in place of the next run.
  await row.getByRole("switch", { name: "Monday standup: active" }).click();
  await expect(row.getByText("Paused", { exact: true })).toBeVisible();
});
