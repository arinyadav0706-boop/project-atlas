// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/shared/lib/api-client", () => ({ apiRequest: vi.fn() }));

const { CreateSubtaskDialog } = await import("@/features/issues/components/create-subtask-dialog");

afterEach(cleanup);

const base = { parentId: "i1", parentKey: "ENG-1", members: [], onOpenChange: () => {} };
const title = () => screen.getByLabelText("Title") as HTMLInputElement;
const description = () => screen.getByLabelText(/Description/) as HTMLTextAreaElement;

// UPG-1 moved the seeding from an effect into render; these pin what it does.
describe("CreateSubtaskDialog seeding", () => {
  it("opens with the title carried over from the inline field", () => {
    render(<CreateSubtaskDialog {...base} open initialTitle="Write the migration" />);
    expect(title().value).toBe("Write the migration");
  });

  it("drops a cancelled attempt when it is reopened", () => {
    const { rerender } = render(<CreateSubtaskDialog {...base} open initialTitle="First" />);
    fireEvent.change(title(), { target: { value: "Edited" } });
    fireEvent.change(description(), { target: { value: "Which migration" } });

    rerender(<CreateSubtaskDialog {...base} open={false} initialTitle="First" />);
    rerender(<CreateSubtaskDialog {...base} open initialTitle="Second" />);
    expect(title().value).toBe("Second");
    expect(description().value).toBe("");
  });

  it("keeps what is typed while it stays open", () => {
    const { rerender } = render(<CreateSubtaskDialog {...base} open initialTitle="First" />);
    fireEvent.change(title(), { target: { value: "Edited" } });
    rerender(<CreateSubtaskDialog {...base} open initialTitle="First" />);
    expect(title().value).toBe("Edited");
  });
});
