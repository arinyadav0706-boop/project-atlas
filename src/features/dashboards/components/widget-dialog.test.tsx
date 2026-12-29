// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WidgetDialog } from "@/features/dashboards/components/widget-dialog";
import type { DashboardWidgetDto } from "@/features/dashboards/types/dashboard.types";

vi.mock("@/shared/lib/api-client", () => ({ apiRequest: vi.fn() }));

afterEach(cleanup);

const widget = {
  id: "w1",
  title: "Open bugs",
  type: "STAT",
  width: "SMALL",
  filter: {},
  savedViewId: null,
  breakdownBy: null,
  sort: null,
  options: null,
} as unknown as DashboardWidgetDto;

const base = {
  onOpenChange: () => {},
  cardCount: 1,
  projects: [],
  currentUserId: "u1",
  savedViews: [],
  filterableFields: [],
  deliveryChoices: { projects: [], teams: [] },
  onSave: () => {},
};
const title = () => screen.getByLabelText("Title") as HTMLInputElement;

// UPG-1 moved the seeding from an effect into render; these pin what it does.
describe("WidgetDialog seeding", () => {
  it("shows the card's own title when it mounts already open", () => {
    render(<WidgetDialog {...base} open widget={widget} />);
    expect(title().value).toBe("Open bugs");
  });

  it("drops an abandoned edit when it is closed and reopened", () => {
    const { rerender } = render(<WidgetDialog {...base} open widget={widget} />);
    fireEvent.change(title(), { target: { value: "Half-typed" } });
    rerender(<WidgetDialog {...base} open={false} widget={widget} />);
    rerender(<WidgetDialog {...base} open widget={widget} />);
    expect(title().value).toBe("Open bugs");
  });

  it("starts blank when it reopens to add a card", () => {
    const { rerender } = render(<WidgetDialog {...base} open widget={widget} />);
    rerender(<WidgetDialog {...base} open={false} widget={widget} />);
    rerender(<WidgetDialog {...base} open widget={null} />);
    expect(title().value).toBe("");
  });
});
