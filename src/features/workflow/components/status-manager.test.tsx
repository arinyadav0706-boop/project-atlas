// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { WorkflowDto } from "@/features/workflow/types/workflow.types";

const apiRequest = vi.fn();
vi.mock("@/shared/lib/api-client", () => ({ apiRequest: (...args: unknown[]) => apiRequest(...args) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/shared/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { StatusManager } = await import("@/features/workflow/components/status-manager");

afterEach(() => {
  cleanup();
  apiRequest.mockReset();
});

function workflow(overrides: Partial<WorkflowDto> = {}): WorkflowDto {
  return {
    statuses: [
      { id: "s1", name: "To do", category: "TODO", color: "#888888", position: 0, isDefault: true, issueCount: 0 },
      { id: "s2", name: "Done", category: "DONE", color: "#22aa22", position: 1, isDefault: false, issueCount: 0 },
    ],
    transitions: [],
    enforceTransitions: false,
    canManage: true,
    ...overrides,
  };
}

// UPG-1 moved both re-seeds (a status's name, the transition rules) from
// effects into render; the refetch after a save must still replace them.
describe("StatusManager after a save refetches the workflow", () => {
  it("shows the saved name and the refetched rules", async () => {
    const refetched = workflow({ enforceTransitions: true });
    refetched.statuses[0] = { ...refetched.statuses[0]!, name: "Backlog (as saved)" };
    apiRequest.mockImplementation((_url: string, init?: { method?: string }) =>
      Promise.resolve(init?.method === "PATCH" ? {} : refetched),
    );

    render(<StatusManager projectId="p1" initial={workflow()} />);
    const name = screen.getByLabelText("Name of To do") as HTMLInputElement;
    const restrict = screen.getByRole("switch", { name: "Restrict status changes" });
    expect(restrict.getAttribute("aria-checked")).toBe("false");

    fireEvent.change(name, { target: { value: "Backlog" } });
    fireEvent.blur(name);

    await waitFor(() =>
      expect((screen.getByLabelText("Name of Backlog (as saved)") as HTMLInputElement).value).toBe(
        "Backlog (as saved)",
      ),
    );
    expect(screen.getByRole("switch", { name: "Restrict status changes" }).getAttribute("aria-checked")).toBe("true");
    expect(apiRequest).toHaveBeenCalledWith("/api/projects/p1/statuses/s1", {
      method: "PATCH",
      body: { name: "Backlog" },
    });
  });

  it("puts the name back when Escape abandons an edit", () => {
    render(<StatusManager projectId="p1" initial={workflow()} />);
    const name = screen.getByLabelText("Name of To do") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "Something else" } });
    fireEvent.keyDown(name, { key: "Escape" });
    expect(name.value).toBe("To do");
    expect(apiRequest).not.toHaveBeenCalled();
  });
});
