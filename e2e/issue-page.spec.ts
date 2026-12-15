import { test, expect, type Page } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";

// The issue page (Stitch 11, 04_issues BR-13 to BR-15). Kavya is LEAD of any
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
  await page.getByRole("link", { name: `Walk A ${stamp}` }).click();
  await page.waitForURL(/\/issues\/[^?]+\?.*search=Walk/);
  await expect(
    page.getByRole("heading", { level: 1, name: `Walk A ${stamp}` }),
  ).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText("1 of 3", { exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: "Previous issue" })).toBeDisabled();

  // "Other" is not in the list, so Next skips it.
  await page.getByRole("link", { name: "Next issue" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Walk B ${stamp}` }),
  ).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText("2 of 3", { exact: true })).toBeVisible({ timeout: 15000 });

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
