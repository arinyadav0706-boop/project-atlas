import { test, expect } from "@playwright/test";
import { createProject } from "./support/project";
import { DEMO_USERS, signInAs } from "./support/session";

// A USER custom field is set from the issue page and the drawer with the
// project's member picker (24_custom_fields BR-9a, CF-4): searchable, from the
// keyboard, clearable, and only the project's members are offered.

test("a USER field picks a project member from the keyboard, and clears (CF-4)", async ({ page }) => {
  await signInAs(page, DEMO_USERS.admin);
  const stamp = Date.now().toString(36);
  const fieldName = `Reviewer ${stamp}`;
  const created = await page.request.post("/api/admin/custom-fields", {
    data: { name: fieldName, type: "USER" },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const { id: fieldId } = (await created.json()) as { id: string };
  try {
    const projectId = await createProject(page, `User field ${stamp}`);
    const added = await page.request.post(`/api/projects/${projectId}/members`, {
      data: { email: DEMO_USERS.lead, role: "MEMBER" },
    });
    expect(added.status(), await added.text()).toBe(201);
    const enabled = await page.request.put(`/api/projects/${projectId}/custom-fields`, {
      data: { fieldIds: [fieldId] },
    });
    expect(enabled.ok(), await enabled.text()).toBe(true);
    const issueRes = await page.request.post(`/api/projects/${projectId}/issues`, {
      data: { type: "TASK", title: `User field ${stamp} issue`, priority: "MEDIUM" },
    });
    expect(issueRes.status(), await issueRes.text()).toBe(201);
    const issue = (await issueRes.json()) as { id: string; key: string };

    // The issue page: open, search, ↓, Enter.
    await page.goto(`/projects/${projectId}/issues/${issue.id}`);
    const box = page.locator("main").getByRole("button", { name: `Change ${fieldName}`, exact: true });
    await expect(box).toBeVisible({ timeout: 15000 });
    await box.focus();
    await page.keyboard.press("Enter");
    const search = page.getByRole("textbox", { name: "Find a member", exact: true });
    await search.fill("Kavya");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(box).toContainText("Kavya Iyer");
    await page.reload();
    await expect(box).toContainText("Kavya Iyer", { timeout: 15000 });

    // Someone in the organization but not in the project is not offered.
    await box.click();
    await search.fill("Meera");
    await expect(page.getByText("No member matches", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    // The drawer: the same picker; Nobody clears it.
    await page.goto(`/projects/${projectId}/issues?issue=${issue.key}`);
    const drawerBox = page.getByRole("dialog").getByRole("button", { name: `Change ${fieldName}`, exact: true });
    await expect(drawerBox).toContainText("Kavya Iyer", { timeout: 15000 });
    await drawerBox.click();
    await page.getByRole("option", { name: "Nobody", exact: true }).click();
    await expect(drawerBox).not.toContainText("Kavya Iyer");
    await page.goto(`/projects/${projectId}/issues/${issue.id}`);
    await expect(box).toContainText("—", { timeout: 15000 });
  } finally {
    await page.request.delete(`/api/admin/custom-fields/${fieldId}`);
  }
});
