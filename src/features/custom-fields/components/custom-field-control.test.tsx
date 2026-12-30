// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CustomFieldControl } from "./custom-field-control";
import type {
  CustomFieldMemberDto,
  IssueCustomFieldDto,
} from "@/features/custom-fields/types/custom-field.types";

// A USER field on the issue rail (24_custom_fields BR-9a, CF-4): a searchable,
// keyboard-driven picker over the project's members, with a way to clear it.

afterEach(cleanup);

const MEMBERS: CustomFieldMemberDto[] = [
  { userId: "u-asha", name: "Asha Rao", avatarUrl: null, email: "asha@acme.test" },
  { userId: "u-ravi", name: "Ravi Iyer", avatarUrl: null, email: "ravi@acme.test" },
  { userId: "u-meera", name: "Meera Nair", avatarUrl: null, email: "mnair@acme.test" },
];

function userField(over: Partial<IssueCustomFieldDto> = {}): IssueCustomFieldDto {
  return {
    fieldId: "f-reviewer",
    name: "Reviewer",
    type: "USER",
    description: null,
    required: false,
    options: [],
    value: null,
    user: null,
    ...over,
  };
}

function renderField(field: IssueCustomFieldDto, disabled = false) {
  const onCommit = vi.fn();
  render(
    <CustomFieldControl field={field} members={MEMBERS} disabled={disabled} onCommit={onCommit} />,
  );
  return onCommit;
}

// Each option's name, without the avatar's initials in front of it.
const names = () =>
  screen
    .getAllByRole("option")
    .map((o) => (o.querySelector(".truncate")?.textContent ?? o.textContent)?.trim());

// The picker is its own chunk, so the box appears once it has loaded.
const box = () => screen.findByRole("button", { name: "Change Reviewer" });

describe("a USER custom field", () => {
  it("shows the chosen person in the box", async () => {
    renderField(userField({ value: "u-ravi", user: { id: "u-ravi", name: "Ravi Iyer", avatarUrl: null } }));
    expect(within(await box()).getByText("Ravi Iyer")).toBeTruthy();
  });

  it("offers the project's members and nobody else, searching name and email", async () => {
    const user = userEvent.setup();
    renderField(userField());
    await user.click(await box());
    expect(names()).toEqual(["Nobody", "Asha Rao", "Ravi Iyer", "Meera Nair"]);

    await user.type(screen.getByLabelText("Find a member"), "mnair");
    // "Nobody" steps aside while searching, so the top match is first.
    expect(names()).toEqual(["Meera Nair"]);
  });

  it("picks from the keyboard: type, ↓, Enter", async () => {
    const user = userEvent.setup();
    const onCommit = renderField(userField());
    (await box()).focus();
    await user.keyboard("{Enter}");
    await user.type(screen.getByLabelText("Find a member"), "ravi");
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toContain("Ravi Iyer");
    await user.keyboard("{Enter}");
    expect(onCommit).toHaveBeenCalledWith("u-ravi");
    // Picking closes the list.
    expect(screen.queryByLabelText("Find a member")).toBeNull();
  });

  it("clears with Nobody, and doesn't save the person it already names", async () => {
    const user = userEvent.setup();
    const onCommit = renderField(
      userField({ value: "u-asha", user: { id: "u-asha", name: "Asha Rao", avatarUrl: null } }),
    );
    await user.click(await box());
    await user.click(screen.getByRole("option", { name: /Asha Rao/ }));
    expect(onCommit).not.toHaveBeenCalled();

    await user.click(await box());
    await user.click(screen.getByRole("option", { name: "Nobody" }));
    expect(onCommit).toHaveBeenCalledWith(null);
  });

  it("still names someone who has since left the project", async () => {
    renderField(userField({ value: "u-gone", user: { id: "u-gone", name: "Dev Patel", avatarUrl: null } }));
    expect(within(await box()).getByText("Dev Patel")).toBeTruthy();
  });

  it("is a disabled box for a viewer, and Escape closes the list for a member", async () => {
    renderField(userField(), true);
    expect(((await box()) as HTMLButtonElement).disabled).toBe(true);
    cleanup();

    const user = userEvent.setup();
    renderField(userField());
    await user.click(await box());
    fireEvent.keyDown(screen.getByLabelText("Find a member"), { key: "Escape" });
    expect(screen.queryByLabelText("Find a member")).toBeNull();
  });
});
