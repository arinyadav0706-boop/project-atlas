// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CommentThreadDto } from "@/features/comments/types/comment.types";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("@/shared/lib/api-client", () => ({ apiRequest: vi.fn() }));
vi.mock("@/features/comments/components/comment-composer", () => ({ CommentComposer: () => null }));
// The row's own delete flow (confirm, API call) is its business; the thread
// view only decides what happens once it reports the deletion.
vi.mock("@/features/comments/components/comment-row", () => ({
  CommentRow: ({ comment, onDeleted }: { comment: { id: string }; onDeleted: (id: string) => void }) => (
    <button type="button" onClick={() => onDeleted(comment.id)}>
      delete {comment.id}
    </button>
  ),
}));

const { CommentThreadView } = await import("@/features/comments/components/comment-thread-view");

afterEach(() => {
  cleanup();
  push.mockReset();
  refresh.mockReset();
});

const thread = {
  issue: { id: "i1", projectId: "p1", key: "ENG-1", title: "An issue" },
  root: { id: "root" },
  replies: [{ id: "r1" }],
  nextCursor: null,
  replyCount: 1,
  canComment: false,
} as unknown as CommentThreadDto;

describe("CommentThreadView", () => {
  it("goes back to the issue and refetches it when the root is deleted (UPG-6)", () => {
    render(<CommentThreadView initial={thread} />);
    fireEvent.click(screen.getByText("delete root"));
    expect(push).toHaveBeenCalledWith("/projects/p1/issues/i1");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(push.mock.invocationCallOrder[0]).toBeLessThan(refresh.mock.invocationCallOrder[0]!);
  });

  it("stays on the thread when a reply is deleted", () => {
    render(<CommentThreadView initial={thread} />);
    fireEvent.click(screen.getByText("delete r1"));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText("No replies yet.")).toBeTruthy();
  });
});
