// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  WorkingWeekDto,
  WorkloadCellIssuesDto,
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
