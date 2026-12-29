// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType, ReactNode } from "react";

// PERF-19: the plain avatar button the page draws first must hand over to
// the Radix menu without losing focus or a click made before its code came.

let release: () => void;
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

type Props = { name: string; image?: string | null };
let LazyAccountMenu: ComponentType<Props>;

beforeEach(async () => {
  // Fresh modules each time, so each test starts with the menu's chunk not
  // loaded, held back until the test lets it arrive.
  vi.resetModules();
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.doMock("./account-menu", async (importOriginal) => {
    await ready;
    return importOriginal();
  });
  ({ LazyAccountMenu } = await import("./lazy-account-menu"));
});

afterEach(cleanup);

// `hidden`: an open menu is modal, so Radix hides the rest of the page from
// the accessibility tree, the trigger included.
function avatar() {
  return screen.getByRole("button", { name: "Account, Asha Rao", hidden: true });
}

// The Radix trigger carries data-state; the plain button doesn't.
function stillPlain() {
  expect(avatar().dataset.state).toBeUndefined();
}

async function swapped() {
  await waitFor(() => expect(avatar()).toHaveProperty("dataset.state", "closed"));
}

describe("LazyAccountMenu", () => {
  it("draws a plain button with the same name and popup semantics before the code arrives", () => {
    render(<LazyAccountMenu name="Asha Rao" />);
    const button = avatar();
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.dataset.state).toBeUndefined();
  });

  it("keeps focus on the button across the swap", async () => {
    const user = userEvent.setup();
    render(<LazyAccountMenu name="Asha Rao" />);
    await user.tab();
    expect(document.activeElement).toBe(avatar());

    stillPlain();
    release();
    await swapped();
    expect(document.activeElement).toBe(avatar());
    expect(avatar().getAttribute("aria-haspopup")).toBe("menu");
    expect(avatar().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens once loaded when clicked before the code arrived", async () => {
    const user = userEvent.setup();
    render(<LazyAccountMenu name="Asha Rao" />);
    await user.click(avatar());
    expect(screen.queryByRole("menu")).toBeNull();

    stillPlain();
    release();
    expect(await screen.findByRole("menu")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeTruthy();
    expect(avatar().getAttribute("aria-expanded")).toBe("true");
  });

  it("opens once when the code lands between press and release", async () => {
    // The open menu sets pointer-events: none on the page, as Radix's modal
    // menus do; a real mouse button still comes up.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<LazyAccountMenu name="Asha Rao" />);
    await user.pointer({ keys: "[MouseLeft>]", target: avatar() });
    stillPlain();
    release();
    expect(await screen.findByRole("menu")).toBeTruthy();
    // The release after the swap must not toggle it shut again.
    await user.pointer({ keys: "[/MouseLeft]", target: avatar() });
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(avatar().getAttribute("aria-expanded")).toBe("true");
  });

  it("opens on ArrowDown pressed before the code arrived, on the first item", async () => {
    const user = userEvent.setup();
    render(<LazyAccountMenu name="Asha Rao" />);
    await user.tab();
    await user.keyboard("{ArrowDown}");

    stillPlain();
    release();
    const profile = await screen.findByRole("menuitem", { name: "Profile" });
    await waitFor(() => expect(document.activeElement).toBe(profile));
  });

  it("opens on Enter pressed before the code arrived", async () => {
    const user = userEvent.setup();
    render(<LazyAccountMenu name="Asha Rao" />);
    await user.tab();
    await user.keyboard("{Enter}");

    stillPlain();
    release();
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it("does not open when nothing asked it to", async () => {
    const user = userEvent.setup();
    render(<LazyAccountMenu name="Asha Rao" />);
    await user.hover(avatar());
    stillPlain();
    release();
    await swapped();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens from the keyboard after the swap, as Radix does", async () => {
    const user = userEvent.setup();
    render(<LazyAccountMenu name="Asha Rao" />);
    stillPlain();
    release();
    await user.tab();
    await swapped();
    expect(document.activeElement).toBe(avatar());

    await user.keyboard("{Enter}");
    expect(await screen.findByRole("menu")).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(avatar());
  });
});
