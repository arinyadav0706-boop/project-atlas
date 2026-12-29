// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DashboardDialog } from "@/features/dashboards/components/dashboard-dialog";
import type { DashboardDto } from "@/features/dashboards/types/dashboard.types";

vi.mock("@/shared/lib/api-client", () => ({ apiRequest: vi.fn() }));

afterEach(cleanup);

const dashboard = { id: "d1", name: "Team health", visibility: "SHARED" } as DashboardDto;

function nameInput() {
  return screen.getByRole("textbox") as HTMLInputElement;
}

// UPG-1 moved the seeding from an effect into render; these pin what it does.
describe("DashboardDialog seeding", () => {
  it("shows the dashboard's name when it mounts already open", () => {
    render(<DashboardDialog open onOpenChange={() => {}} dashboard={dashboard} onSaved={() => {}} />);
    expect(nameInput().value).toBe("Team health");
  });

  it("drops an abandoned edit when it is closed and reopened", () => {
    const props = { onOpenChange: () => {}, dashboard, onSaved: () => {} };
    const { rerender } = render(<DashboardDialog open {...props} />);
    fireEvent.change(nameInput(), { target: { value: "Half-typed" } });
    expect(nameInput().value).toBe("Half-typed");

    rerender(<DashboardDialog open={false} {...props} />);
    rerender(<DashboardDialog open {...props} />);
    expect(nameInput().value).toBe("Team health");
  });

  it("starts blank when it opens to create", () => {
    const props = { onOpenChange: () => {}, onSaved: () => {} };
    const { rerender } = render(<DashboardDialog open {...props} dashboard={dashboard} />);
    rerender(<DashboardDialog open={false} {...props} dashboard={dashboard} />);
    rerender(<DashboardDialog open {...props} dashboard={null} />);
    expect(nameInput().value).toBe("");
  });

  it("keeps what is typed while it stays open", () => {
    const props = { onOpenChange: () => {}, dashboard, onSaved: () => {} };
    const { rerender } = render(<DashboardDialog open {...props} />);
    fireEvent.change(nameInput(), { target: { value: "Renamed" } });
    rerender(<DashboardDialog open {...props} />);
    expect(nameInput().value).toBe("Renamed");
  });
});
