// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  WorkingWeekDto,
  WorkloadCellIssuesDto,
  WorkloadColumnIssuesDto,
  WorkloadGridCellDto,
  WorkloadGridDto,
} from "@/features/workload/types/workload.types";

// A By week cell opens the issues behind its number (21_workload BR-22):
// a button named for person, week and value; Enter opens, Escape closes and
// focus goes back to the cell; a zero cell has nothing to open.

vi.mock("@/shared/lib/api-client", () => ({ apiRequest: vi.fn() }));

const { apiRequest } = await import("@/shared/lib/api-client");
const { WorkloadGrid } = await import("@/features/workload/components/workload-grid");

const api = vi.mocked(apiRequest);

const cell = (minutes: number, percent: number | null = 40): WorkloadGridCellDto => ({
  minutes,
  percentOfCapacity: minutes === 0 ? 0 : percent,
  overCapacity: false,
  inferred: false,
});

const GRID: WorkloadGridDto = {
  weeks: [
    { start: "2026-12-28T00:00:00.000Z", label: "Dec 28–Jan 1", isCurrent: true, capacityMinutes: 1440 },
    { start: "2027-01-04T00:00:00.000Z", label: "Jan 4–8", isCurrent: false, capacityMinutes: 2400 },
  ],
  rows: [
    {
      userId: "u1",
      name: "Ana Rao",
      avatarUrl: null,
      overdue: cell(0),
      weeks: [cell(960, 67), cell(0)],
      later: cell(0),
      unscheduledMinutes: 90,
      totalMinutes: 1050,
    },
  ],
  hasOverdue: false,
  hasLater: false,
  hasInferred: false,
  weeklyCapacityMinutes: 2400,
};

const WEEK: WorkingWeekDto = { minutesPerDay: 480, daysPerWeek: 5, weeklyMinutes: 2400, label: "8h × 5 days = 40h week" };

const LIST: WorkloadCellIssuesDto = {
  userId: "u1",
  week: "2026-12-28",
  label: "Dec 28–Jan 1",
  minutes: 960,
  issueCount: 2,
  nextCursor: null,
  issues: [
    {
      id: "i1", key: "EAG-12", title: "Fix the login loop", status: "IN_PROGRESS",
      projectId: "p1", projectKey: "EAG", projectName: "EAGLES", minutes: 600, inferred: false, dueDate: null,
    },
    {
      id: "i2", key: "OPS-3", title: "Rotate keys", status: "TODO",
      projectId: "p2", projectKey: "OPS", projectName: "Operations", minutes: 360, inferred: true, dueDate: null,
    },
  ],
};

beforeEach(() => {
  api.mockReset();
  api.mockResolvedValue(LIST as never);
});
afterEach(cleanup);

function renderGrid() {
  render(
    <WorkloadGrid
      grid={GRID}
      workingWeek={WEEK}
      query="teamId=t1"
      personHref={(id) => `/workload/people?teamId=t1&person=${id}`}
    />,
  );
}

const weekCell = () =>
  screen.getByRole("button", { name: "Ana Rao, Dec 28–Jan 1: 16h, 67% of the working days left this week" });

describe("WorkloadGrid cells (BR-22)", () => {
  it("makes a non-zero cell a named button and leaves a zero cell a dash", () => {
    renderGrid();
    expect(weekCell().getAttribute("aria-haspopup")).toBe("dialog");
    expect(screen.getByRole("button", { name: "Ana Rao, unscheduled: 1h 30m" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Jan 4–8/ })).toBeNull();
    expect(screen.getByText("Ana Rao, Jan 4–8: nothing planned")).toBeTruthy();
  });

  it("opens on Enter with the cell's issues, each linking to the issue", async () => {
    const user = userEvent.setup();
    renderGrid();
    weekCell().focus();
    await user.keyboard("{Enter}");

    const dialog = await screen.findByRole("dialog", { name: "Ana Rao, Dec 28–Jan 1" });
    expect(api).toHaveBeenCalledWith("/api/workload/users/u1/issues?teamId=t1&week=2026-12-28");
    const list = await within(dialog).findByRole("list", { name: "Issues in this cell" });
    const links = within(list).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/projects/p1/issues/i1", "/projects/p2/issues/i2"]);
    expect(links.map((a) => a.getAttribute("aria-label"))).toEqual([
      "EAG-12 Fix the login loop, EAGLES, In progress, 10h",
      "OPS-3 Rotate keys, Operations, To do, 6h, placed from sprint dates",
    ]);
    expect(links[0]!.textContent).toContain("EAG-12");
    expect(links[0]!.textContent).toContain("Fix the login loop");
    expect(within(dialog).getByText("16h · 2 issues")).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "All their open work →" }).getAttribute("href")).toBe(
      "/workload/people?teamId=t1&person=u1",
    );
  });

  it("closes on Escape and gives focus back to the cell", async () => {
    const user = userEvent.setup();
    renderGrid();
    weekCell().focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("dialog");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(weekCell());
  });

  it("closes from its close button, back onto the cell", async () => {
    const user = userEvent.setup();
    renderGrid();
    await user.click(screen.getByRole("button", { name: "Ana Rao, unscheduled: 1h 30m" }));
    const dialog = await screen.findByRole("dialog", { name: "Ana Rao, Unscheduled" });
    expect(api).toHaveBeenCalledWith("/api/workload/users/u1/issues?teamId=t1&week=unscheduled");

    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ana Rao, unscheduled: 1h 30m" }));
  });

  it("says so when the cell has emptied since the grid loaded, and shows a failed read", async () => {
    const user = userEvent.setup();
    api.mockResolvedValueOnce({ ...LIST, minutes: 0, issueCount: 0, issues: [] } as never);
    renderGrid();
    await user.click(weekCell());
    expect(await screen.findByText("Nothing planned.")).toBeTruthy();
    await user.keyboard("{Escape}");

    api.mockRejectedValueOnce(new Error("That week is no longer on the grid."));
    await user.click(weekCell());
    expect(await screen.findByText("That week is no longer on the grid.")).toBeTruthy();
  });
});

// The totals open their lists too (BR-23), and every list pages behind
// "Show more" (WL-13).
describe("WorkloadGrid totals and paging (BR-23, WL-13)", () => {
  const ROLLUP: WorkloadColumnIssuesDto = {
    week: "2026-12-28",
    label: "Dec 28–Jan 1",
    minutes: 960,
    issueCount: 2,
    nextCursor: null,
    issues: LIST.issues.map((i, n) => ({ ...i, assigneeId: `u${n + 1}`, assigneeName: n === 0 ? "Ana Rao" : "Bo Chen" })),
  };

  it("opens a person's Total as their list, with their drill-in link", async () => {
    const user = userEvent.setup();
    api.mockResolvedValueOnce({ ...LIST, week: "total", label: "Total", minutes: 1050 } as never);
    renderGrid();
    await user.click(screen.getByRole("button", { name: "Ana Rao, total: 17h 30m" }));
    const dialog = await screen.findByRole("dialog", { name: "Ana Rao, Total" });
    expect(api).toHaveBeenCalledWith("/api/workload/users/u1/issues?teamId=t1&week=total");
    expect(within(dialog).getByRole("link", { name: "All their open work →" })).toBeTruthy();
  });

  it("opens a Total-row figure across people, each row naming its assignee, with no person link", async () => {
    const user = userEvent.setup();
    api.mockResolvedValueOnce(ROLLUP as never);
    renderGrid();
    const total = screen.getByRole("button", { name: "Total, Dec 28–Jan 1: 16h" });
    total.focus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Total, Dec 28–Jan 1" });
    expect(api).toHaveBeenCalledWith("/api/workload/issues?teamId=t1&week=2026-12-28");
    const links = within(within(dialog).getByRole("list", { name: "Issues in this cell" })).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("aria-label"))).toEqual([
      "EAG-12 Fix the login loop, Ana Rao, EAGLES, In progress, 10h",
      "OPS-3 Rotate keys, Bo Chen, Operations, To do, 6h, placed from sprint dates",
    ]);
    expect(within(links[1]!).getByTitle("Bo Chen").textContent).toBe("BC");
    expect(within(dialog).queryByRole("link", { name: "All their open work →" })).toBeNull();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(total);
  });

  it("opens the grand total for everyone, and leaves a zero total a dash", async () => {
    const user = userEvent.setup();
    api.mockResolvedValueOnce({ ...ROLLUP, week: "total", label: "Total", minutes: 1050 } as never);
    renderGrid();
    expect(screen.queryByRole("button", { name: /^Total, Jan 4–8/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Everyone, total: 17h 30m" }));
    await screen.findByRole("dialog", { name: "Everyone, Total" });
    expect(api).toHaveBeenCalledWith("/api/workload/issues?teamId=t1&week=total");
  });

  it("appends the next page on Show more, then hides it on the last page", async () => {
    const user = userEvent.setup();
    const issue = (n: number) => ({ ...LIST.issues[0]!, id: `i${n}`, key: `EAG-${n}`, title: `Task ${n}`, minutes: 10 });
    api
      .mockResolvedValueOnce({ ...LIST, issueCount: 3, minutes: 30, issues: [issue(1), issue(2)], nextCursor: "c2" } as never)
      .mockResolvedValueOnce({ ...LIST, issueCount: 3, minutes: 30, issues: [issue(3)], nextCursor: null } as never);
    renderGrid();
    await user.click(weekCell());
    const dialog = await screen.findByRole("dialog", { name: "Ana Rao, Dec 28–Jan 1" });
    const list = await within(dialog).findByRole("list", { name: "Issues in this cell" });
    expect(within(list).getAllByRole("link")).toHaveLength(2);
    expect(within(dialog).getByText("Showing 2 of 3")).toBeTruthy();

    await user.click(within(dialog).getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(within(list).getAllByRole("link")).toHaveLength(3));
    expect(api).toHaveBeenLastCalledWith("/api/workload/users/u1/issues?teamId=t1&week=2026-12-28&cursor=c2");
    expect(within(list).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/projects/p1/issues/i1",
      "/projects/p1/issues/i2",
      "/projects/p1/issues/i3",
    ]);
    expect(within(dialog).queryByRole("button", { name: "Show more" })).toBeNull();
    expect(within(dialog).queryByText(/^Showing/)).toBeNull();
    expect(within(dialog).getByText("30m · 3 issues")).toBeTruthy();
  });

  it("keeps the rows it has when the next page fails, and says so", async () => {
    const user = userEvent.setup();
    api
      .mockResolvedValueOnce({ ...LIST, issueCount: 3, nextCursor: "c2" } as never)
      .mockRejectedValueOnce(new Error("This list has changed. Close it and open it again."));
    renderGrid();
    await user.click(weekCell());
    const dialog = await screen.findByRole("dialog");
    await user.click(await within(dialog).findByRole("button", { name: "Show more" }));
    expect(await within(dialog).findByText("This list has changed. Close it and open it again.")).toBeTruthy();
    expect(within(within(dialog).getByRole("list")).getAllByRole("link")).toHaveLength(2);
  });
});
