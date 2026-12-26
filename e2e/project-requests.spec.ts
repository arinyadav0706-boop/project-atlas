import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { DEMO_USERS, signInAs } from "./support/session";

// Who can create projects and project requests (ADR-0090, 03_projects BR-14–
// BR-22). The organization ships set to Everyone and every other spec relies on
// that, so each test here puts it back in `finally`, and cancels any request it
// left pending (requests are never deleted).

const stamp = () => Date.now().toString(36).slice(-5).toUpperCase();

async function open(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signInAs(page, email);
  return page;
}

async function setPolicy(request: APIRequestContext, policy: "EVERYONE" | "RESTRICTED") {
  const current = await request.get("/api/admin/organization");
  expect(current.status()).toBe(200);
  const { name } = (await current.json()) as { name: string };
  const saved = await request.patch("/api/admin/organization", {
    data: { name, projectCreationPolicy: policy },
  });
  expect(saved.status(), await saved.text()).toBe(200);
}

async function cancelPending(request: APIRequestContext) {
  const res = await request.get("/api/project-requests?view=mine&status=PENDING");
  if (!res.ok()) return;
  const { data } = (await res.json()) as { data: { id: string }[] };
  for (const r of data) await request.post(`/api/project-requests/${r.id}/cancel`);
}

test("restricted: a member requests a project and an admin approves it with another key", async ({
  browser,
}) => {
  const admin = await open(browser, DEMO_USERS.admin);
  const member = await open(browser, DEMO_USERS.member);
  const tag = stamp();
  const name = `Requested ${tag}`;
  let projectId: string | null = null;
  try {
    // The admin flips the setting on Admin → Organization.
    await admin.goto("/admin/organization");
    await admin.getByRole("radio", { name: /^Admins and people granted/ }).click();
    await admin.getByRole("button", { name: "Save changes" }).click();
    await expect(admin.getByText("Organization settings saved")).toBeVisible();

    // The member can't create any more (BR-14) …
    const refused = await member.request.post("/api/projects", { data: { key: `R${tag}`, name } });
    expect(refused.status()).toBe(403);

    // … and sees Request a project where New project was (BR-15).
    await member.goto("/projects");
    await member.getByRole("heading", { name: "Projects", level: 1 }).waitFor();
    await expect(member.getByRole("button", { name: "New project" })).toHaveCount(0);
    await member.keyboard.press("c");
    const ask = member.getByRole("dialog", { name: "Request a project" });
    await ask.getByLabel("Name").fill(name);
    await ask.getByLabel("Suggested key (optional)").fill(`Q${tag}`);
    await ask.getByLabel("Why do you need it?").fill("The rebuild starts next sprint.");
    await ask.getByRole("button", { name: "Send request" }).click();
    await expect(member.getByText("Request sent")).toBeVisible();
    // BR-22: the waiting strip.
    await expect(member.getByRole("region", { name: "Your project requests" })).toContainText(
      `Your request for ${name} is waiting`,
    );

    // The admin approves from the requests page, fixing the key (BR-19).
    await admin.goto("/projects/requests");
    const row = admin.getByRole("row").filter({ hasText: name });
    await row.getByRole("button", { name: "Approve" }).click();
    const approve = admin.getByRole("dialog", { name: "Approve request" });
    const key = approve.getByLabel("Key");
    await expect(key).toHaveValue(`Q${tag}`);
    await expect(approve.getByLabel("Name")).toHaveValue(name);
    await key.fill(`A${tag}`);
    await approve.getByRole("button", { name: "Approve and create" }).click();
    await expect(admin.getByText(`${name} created.`)).toBeVisible();
    await expect(admin.getByRole("row").filter({ hasText: name })).toHaveCount(0);

    const approved = await admin.request.get("/api/project-requests?view=review&status=APPROVED");
    const { data } = (await approved.json()) as {
      data: { name: string; project: { id: string; key: string } | null }[];
    };
    const mine = data.find((r) => r.name === name);
    expect(mine?.project?.key).toBe(`A${tag}`);
    projectId = mine?.project?.id ?? null;

    // The requester leads it, and was told.
    const members = await member.request.get(`/api/projects/${projectId}/members`);
    const list = (await members.json()) as { email: string; role: string }[];
    expect(list).toEqual([expect.objectContaining({ email: DEMO_USERS.member, role: "LEAD" })]);
    await member.goto("/notifications");
    await expect(member.getByText(`approved your project request: ${name}`).first()).toBeVisible();
  } finally {
    await setPolicy(admin.request, "EVERYONE");
    await cancelPending(member.request);
    if (projectId) await admin.request.delete(`/api/projects/${projectId}`);
    await admin.context().close();
    await member.context().close();
  }
});

test("restricted: an admin declines with a reason; a member cancels their own request", async ({
  browser,
}) => {
  const admin = await open(browser, DEMO_USERS.admin);
  const member = await open(browser, DEMO_USERS.member);
  const tag = stamp();
  try {
    await setPolicy(admin.request, "RESTRICTED");
    const post = (name: string) =>
      member.request.post("/api/project-requests", { data: { name, key: "", reason: "Needed for Q1." } });
    expect((await post(`Declined ${tag}`)).status()).toBe(201);
    expect((await post(`Cancelled ${tag}`)).status()).toBe(201);

    await admin.goto("/projects/requests");
    await admin.getByRole("row").filter({ hasText: `Declined ${tag}` }).getByRole("button", { name: "Decline" }).click();
    const dialog = admin.getByRole("dialog", { name: /^Decline / });
    await dialog.getByLabel("Reason (optional)").fill("Use the existing Mobile project.");
    await dialog.getByRole("button", { name: "Decline" }).click();
    // While the modal is open the rows are aria-hidden, so wait for it to close
    // (the decline has landed) before reading the list.
    await expect(dialog).toBeHidden();
    await expect(admin.getByRole("row").filter({ hasText: `Declined ${tag}` })).toHaveCount(0);

    // The member sees the reason under Your requests …
    await member.goto("/projects/requests?view=mine");
    const declined = member.getByRole("row").filter({ hasText: `Declined ${tag}` });
    await expect(declined).toContainText("Declined: Use the existing Mobile project.");

    // … and cancels the other from the Projects page strip.
    await member.goto("/projects");
    const strip = member.getByRole("region", { name: "Your project requests" });
    await strip
      .locator("div")
      .filter({ hasText: `Your request for Cancelled ${tag}` })
      .getByRole("button", { name: "Cancel request" })
      .click();
    await member.getByRole("dialog").getByRole("button", { name: "Cancel request" }).click();
    await expect(member.getByText("Request cancelled")).toBeVisible();
    await expect(member.getByText(`Your request for Cancelled ${tag}`)).toHaveCount(0);
  } finally {
    await setPolicy(admin.request, "EVERYONE");
    await cancelPending(member.request);
    await admin.context().close();
    await member.context().close();
  }
});

test("under Everyone, nobody sees the request UI", async ({ page }) => {
  await signInAs(page, DEMO_USERS.member);
  await page.goto("/projects");
  await page.getByRole("heading", { name: "Projects", level: 1 }).waitFor();
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Request a project" })).toHaveCount(0);
  const refused = await page.request.post("/api/project-requests", {
    data: { name: "Not needed", key: "", reason: "Anyone can create." },
  });
  expect(refused.status()).toBe(409);
});
