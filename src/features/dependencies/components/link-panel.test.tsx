// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { LinkCandidateDto, LinkCandidatesDto } from "@/features/dependencies/types/dependency.types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/shared/lib/api-client", () => ({ apiRequest: vi.fn() }));
vi.mock("@/shared/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { apiRequest } = await import("@/shared/lib/api-client");
const { LinkPanel } = await import("@/features/dependencies/components/link-panel");

// The link row's search (27_dependencies §5, BR-14, DEP-3): a typed key links
// as it always did, words search on the server, and the keyboard picks.

const api = vi.mocked(apiRequest);

function candidate(id: string, key: string, title: string, over: Partial<LinkCandidateDto> = {}): LinkCandidateDto {
  return {
    id,
    key,
    title,
    type: "TASK",
    projectId: "p2",
    projectKey: key.split("-")[0]!,
    projectName: "Operations",
    workflowStatus: { name: "In review", color: "violet" },
    linked: [],
    ...over,
  };
}

const AUTH = [
  candidate("i-7", "OPS-7", "Auth token refresh fails"),
  candidate("i-9", "OPS-9", "Auth audit log", { linked: ["IS_BLOCKED_BY"] }),
  candidate("i-3", "VWP-3", "Auth screen copy"),
];

const posts: unknown[] = [];

beforeEach(() => {
  posts.length = 0;
  api.mockReset();
  api.mockImplementation(async (url: string, init?: { method?: string; body?: unknown }) => {
    if (init?.method === "POST") {
      posts.push(init.body);
      return {} as never;
    }
    const q = new URL(url, "http://x").searchParams.get("q") ?? "";
    const page: LinkCandidatesDto = q.toLowerCase().startsWith("auth")
      ? { items: AUTH, hasMore: true }
      : { items: [], hasMore: false };
    return page as never;
  });
});
afterEach(cleanup);

function openRow() {
  render(<LinkPanel issueId="i-1" links={[]} canEdit />);
  fireEvent.click(screen.getByRole("button", { name: "+ Link issue" }));
  return screen.getByRole("combobox", { name: "Issue to link" }) as HTMLInputElement;
}

describe("LinkPanel's issue search", () => {
  it("links a typed key on Enter at once, as the key field did", async () => {
    const field = openRow();
    fireEvent.change(field, { target: { value: "vwp-42" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(posts).toHaveLength(1));
    // "Blocked by" is the default relation: this issue is the target.
    expect(posts[0]).toEqual({ type: "BLOCKS", direction: "inward", targetKey: "vwp-42" });
  });

  it("searches titles and shows key, title, project and status", async () => {
    const field = openRow();
    fireEvent.change(field, { target: { value: "auth" } });
    const list = await screen.findByRole("listbox", { name: "Issues" });
    const options = await within(list).findAllByRole("option");
    expect(options).toHaveLength(3);
    expect(options[0]!.textContent).toContain("OPS-7");
    expect(options[0]!.textContent).toContain("Auth token refresh fails");
    expect(options[0]!.textContent).toContain("Operations");
    expect(options[0]!.textContent).toContain("In review");
    expect(screen.getByText("Type to find more")).toBeTruthy();
    expect(api).toHaveBeenCalledWith("/api/issues/i-1/links/candidates?q=auth");

    // Already "Blocked by" this one: refused for that relation, with the reason.
    expect(options[1]!.getAttribute("aria-disabled")).toBe("true");
    expect(options[1]!.textContent).toContain("Already linked this way");

    fireEvent.click(options[2]!);
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ type: "BLOCKS", direction: "inward", targetId: "i-3" });
  });

  it("moves with the arrows past a disabled row and links on Enter", async () => {
    const field = openRow();
    fireEvent.change(field, { target: { value: "auth" } });
    await screen.findAllByRole("option");
    // A new answer highlights the first match.
    await waitFor(() => expect(field.getAttribute("aria-activedescendant")).toMatch(/opt-i-7$/));
    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(field.getAttribute("aria-activedescendant")).toMatch(/opt-i-3$/);
    fireEvent.keyDown(field, { key: "ArrowUp" });
    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ type: "BLOCKS", direction: "inward", targetId: "i-3" });
  });

  it("does not link words before their answer is in", async () => {
    vi.useFakeTimers();
    try {
      const field = openRow();
      fireEvent.change(field, { target: { value: "auth" } });
      fireEvent.keyDown(field, { key: "Enter" });
      await act(async () => {});
      expect(posts).toHaveLength(0);
      expect((screen.getByRole("button", { name: "Link" }) as HTMLButtonElement).disabled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("links the highlighted row from the Link button, and nothing from a closed list", async () => {
    const field = openRow();
    fireEvent.change(field, { target: { value: "auth" } });
    await screen.findAllByRole("option");
    await waitFor(() => expect(field.getAttribute("aria-activedescendant")).toMatch(/opt-i-7$/));

    fireEvent.keyDown(field, { key: "Escape" });
    fireEvent.keyDown(field, { key: "Enter" });
    await act(async () => {});
    expect(posts).toHaveLength(0);

    // The first ↓ only reopens it, on the row it was on.
    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(field.getAttribute("aria-activedescendant")).toMatch(/opt-i-7$/);
    fireEvent.mouseDown(screen.getByRole("button", { name: "Link" }));
    fireEvent.click(screen.getByRole("button", { name: "Link" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ type: "BLOCKS", direction: "inward", targetId: "i-7" });
  });

  it("closes the list on Escape, then the row", async () => {
    const field = openRow();
    fireEvent.change(field, { target: { value: "auth" } });
    await screen.findByRole("listbox");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(field.value).toBe("auth");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByRole("button", { name: "+ Link issue" })).toBeTruthy();
  });
});
