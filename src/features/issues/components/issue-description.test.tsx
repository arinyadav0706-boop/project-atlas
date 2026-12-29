// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { IssueDetailDto } from "@/features/issues/types/issue.types";

vi.mock("@/shared/lib/api-client", () => ({ apiRequest: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const { IssueDescription } = await import("@/features/issues/components/issue-description");

afterEach(cleanup);

function issue(description: string | null): IssueDetailDto {
  return { id: "i1", version: 1, description, canEdit: true } as IssueDetailDto;
}
const box = () => screen.getByLabelText("Description") as HTMLTextAreaElement;

// UPG-1 moved the re-seed from an effect into render; these pin what it does.
describe("IssueDescription re-seeding", () => {
  it("opens the editor on the latest saved text after someone else's edit lands", () => {
    const { rerender } = render(<IssueDescription issue={issue("Old text")} />);
    rerender(<IssueDescription issue={issue("Their new text")} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit description" }));
    expect(box().value).toBe("Their new text");
  });

  it("does not overwrite what is being typed when a refresh lands", () => {
    const { rerender } = render(<IssueDescription issue={issue("Old text")} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit description" }));
    fireEvent.change(box(), { target: { value: "My draft" } });
    rerender(<IssueDescription issue={issue("Their new text")} />);
    expect(box().value).toBe("My draft");
  });

  it("after cancelling, reopens on the saved text that arrived meanwhile", () => {
    const { rerender } = render(<IssueDescription issue={issue("Old text")} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit description" }));
    fireEvent.change(box(), { target: { value: "My draft" } });
    rerender(<IssueDescription issue={issue("Their new text")} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit description" }));
    expect(box().value).toBe("Their new text");
  });
});
