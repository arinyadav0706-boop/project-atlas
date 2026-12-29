// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType } from "react";

// PERF-19: the plain bell the page draws first must hand over to the Radix
// popover without losing focus, the unread dot or a click made before its
// code came, and the open popover still fetches its list.

const api = vi.hoisted(() => ({ calls: [] as string[] }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/shared/lib/api-client", () => ({
  apiRequest: async (url: string) => {
    api.calls.push(url);
    if (url.startsWith("/api/notifications/unread-count")) return { count: 3 };
    return { items: [], unreadCount: 3 };
  },
}));

let release: () => void;
let NotificationBell: ComponentType;

beforeEach(async () => {
  api.calls = [];
  // Fresh modules each time (the unread store included), with the popover's
  // chunk held back until the test lets it arrive.
  vi.resetModules();
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.doMock("./notification-bell-popover", async (importOriginal) => {
    await ready;
    return importOriginal();
  });
  ({ NotificationBell } = await import("./notification-bell"));
});

afterEach(cleanup);

function bell() {
  return screen.getByRole("button", { name: /^Notifications/ });
}

async function swapped() {
  await waitFor(() => expect(bell().dataset.state).toBe("closed"));
}

describe("NotificationBell", () => {
  it("draws the unread count and popup semantics on the plain bell", async () => {
    render(<NotificationBell />);
    await waitFor(() => expect(bell().getAttribute("aria-label")).toBe("Notifications (3 unread)"));
    expect(bell().getAttribute("aria-haspopup")).toBe("dialog");
    expect(bell().getAttribute("aria-expanded")).toBe("false");
    expect(bell().dataset.state).toBeUndefined();
    expect(bell().querySelector(".bg-brand")).not.toBeNull();
  });

  it("keeps focus and the unread count across the swap", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);
    await waitFor(() => expect(bell().getAttribute("aria-label")).toBe("Notifications (3 unread)"));
    await user.tab();
    expect(document.activeElement).toBe(bell());

    release();
    await swapped();
    expect(document.activeElement).toBe(bell());
    expect(bell().getAttribute("aria-label")).toBe("Notifications (3 unread)");
    expect(bell().getAttribute("aria-haspopup")).toBe("dialog");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens once loaded, with its list, when clicked before the code arrived", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);
    await user.click(bell());
    expect(bell().dataset.state).toBeUndefined();
    expect(screen.queryByRole("dialog")).toBeNull();

    release();
    const popover = await screen.findByRole("dialog", { name: "Notifications" });
    expect(await screen.findByText("You're all caught up.")).toBeTruthy();
    expect(popover).toBeTruthy();
    expect(api.calls).toContain("/api/notifications?take=6&view=all");
    expect(bell().getAttribute("aria-expanded")).toBe("true");
  });

  it("opens on Enter pressed before the code arrived, and closing returns focus to the bell", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(bell().dataset.state).toBeUndefined();

    release();
    expect(await screen.findByRole("dialog", { name: "Notifications" })).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(bell());
  });

  it("does not open when only hovered before the code arrived", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);
    await user.hover(bell());
    release();
    await swapped();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.calls.some((u) => u.startsWith("/api/notifications?"))).toBe(false);
  });
});
