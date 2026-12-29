// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/features/issues/hooks/use-epic-search", () => ({
  useEpicSearch: (_projectId: string, query: string) => ({
    status: "ready",
    settledQuery: query,
    epics: [],
    firstPage: [],
    retry: () => {},
  }),
}));

const { EpicSelect } = await import("@/features/issues/components/epic-select");

afterEach(cleanup);

const searchBox = () => screen.getByLabelText("Search epics") as HTMLInputElement;

// UPG-1 moved the reset-on-close from an effect into render.
describe("EpicSelect", () => {
  it("forgets the search when it closes", () => {
    render(<EpicSelect projectId="p1" value={null} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "No epic" }));
    fireEvent.change(searchBox(), { target: { value: "billing" } });
    fireEvent.keyDown(searchBox(), { key: "Escape" });
    expect(screen.queryByLabelText("Search epics")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "No epic" }));
    expect(searchBox().value).toBe("");
  });
});
