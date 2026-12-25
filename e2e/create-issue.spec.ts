import { test, expect } from "@playwright/test";
import { createProject } from "./support/project";
import { signInAs } from "./support/session";
import { openIssuePage } from "./support/issue";

// The Create dialog (Stitch 12, 12b, 12c; 04_issues BR-12). Kavya leads any
// project she creates. Sprint, components and the all-or-nothing write are
// covered by the integration tests; this proves the dialog end to end.

test("top bar Create: a new label inline, Create another, then the error summary", async ({
  page,
}) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  const projectId = await createProject(page, `Create ${Date.now()}`);
  const tag = Date.now().toString(36);

  await page.getByRole("button", { name: "Create", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Create issue" });
  // Opened on a project page, it starts in that project.
  await expect(dialog.getByText(/Creates in/)).toBeVisible({ timeout: 15000 });

  await dialog.getByRole("radio", { name: "Bug" }).click();
  await dialog.getByLabel("Title").fill(`First ${tag}`);
  await dialog.getByRole("button", { name: /More fields/ }).click();
  await dialog.getByLabel("Labels").fill(`lbl-${tag}`);
  await page.getByRole("button", { name: `+ Create label "lbl-${tag}"` }).click();
  await expect(dialog.getByRole("button", { name: `Remove lbl-${tag}` })).toBeVisible();
  await expect(dialog.getByText("1 set")).toBeVisible();
  // With other labels in the org the list stays open for another pick and
  // covers the switch below; with none it closes. Escape would close the whole
  // dialog in the second case (it only reached the list while its closing
  // animation still ran), so click the dialog's own heading: that dismisses
  // an open list and is harmless otherwise.
  await dialog.getByRole("heading", { name: "Create issue" }).click();
  await expect(page.locator("[data-label-option]")).toHaveCount(0);
  await expect(dialog).toBeVisible();

  await dialog.getByRole("switch").click();
  await dialog.getByRole("button", { name: "Create issue" }).click();
  await expect(page.getByText(/-1 created/)).toBeVisible({ timeout: 15000 });
  // 12c: still open, title cleared, everything else kept.
  await expect(dialog.getByText(/Kept from .*-1/)).toBeVisible();
  await expect(dialog.getByLabel("Title")).toHaveValue("");
  await expect(dialog.getByRole("radio", { name: "Bug" })).toHaveAttribute("aria-checked", "true");

  await dialog.getByLabel("Title").fill(`Second ${tag}`);
  await dialog.getByLabel("Title").press("ControlOrMeta+Enter");
  await expect(page.getByText(/-2 created/)).toBeVisible({ timeout: 15000 });

  // 12b: nothing to create, so the summary lists what to fix.
  await dialog.getByLabel("Title").press("ControlOrMeta+Enter");
  await expect(dialog.getByRole("alert")).toContainText("Fix 1 field to create this issue");
  await expect(dialog.getByRole("alert")).toContainText("Title is required");
  await expect(dialog.getByRole("button", { name: "Create issue" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Close dialog" }).click();

  // Both issues carry the label that was made in the dialog.
  await page.goto(`/projects/${projectId}/issues`);
  await openIssuePage(page, `Second ${tag}`);
  await expect(
    page.getByRole("button", { name: new RegExp(`^Labels: .*lbl-${tag}.*\\. Edit labels$`) }).first(),
  ).toBeVisible({ timeout: 15000 });
});

// The dialog's code loads apart from the page (PERF-16); `C` and the button
// don't, so the first press opens it, and closing goes back to the button.
test("C opens Create issue on a freshly loaded page, and Escape returns to the button", async ({
  page,
}) => {
  await signInAs(page, "kavya.iyer@consint.ai");
  await page.goto("/home");
  const create = page.getByRole("button", { name: "Create", exact: true });
  await create.waitFor();
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: "Create issue" });
  await expect(dialog.getByLabel("Title")).toBeFocused({ timeout: 15000 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(create).toBeFocused();
});
