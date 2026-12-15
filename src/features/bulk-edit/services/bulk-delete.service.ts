import type { Actor } from "@/shared/types/actor";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { IssueService } from "@/features/issues/services/issue.service";
import { ConflictError, ForbiddenError, NotFoundError } from "@/shared/lib/errors";
import type { BulkDeleteInput } from "@/features/bulk-edit/validation/bulk-edit.schemas";
import type {
  BulkDeleteFailureReason,
  BulkDeleteResultDto,
  BulkDeleteResultItemDto,
} from "@/features/bulk-edit/types/bulk-edit.types";

// Bulk delete (23_bulk_edit BR-15). Deliberately the single-issue delete in a
// loop on the SERVER: permission, the archived refusal and the hierarchy rules
// (epic children detach, subtasks go with their parent) then cannot differ
// between deleting one issue and deleting ten.

const MESSAGES: Record<BulkDeleteFailureReason, string> = {
  not_found: "This issue no longer exists.",
  forbidden: "Only a project lead or the issue's reporter or assignee can delete it.",
  archived: "This issue is in an archived project, which is read-only.",
};

function reasonOf(error: unknown): BulkDeleteFailureReason | null {
  if (error instanceof NotFoundError) return "not_found";
  if (error instanceof ForbiddenError) return "forbidden";
  if (error instanceof ConflictError) return "archived";
  return null;
}

export const BulkDeleteService = {
  async apply(actor: Actor, input: BulkDeleteInput): Promise<BulkDeleteResultDto> {
    // Read every row BEFORE deleting any: a subtask whose parent is deleted
    // first is gone by the time its own turn comes, and only this earlier read
    // can tell "went with its parent" from "never existed". Sequential, so a
    // 100-issue selection never asks the pool for 100 connections at once.
    const before = new Map<string, { key: string; parentId: string | null }>();
    for (const id of input.issueIds) {
      const row = await IssueRepository.findDetail(id);
      if (row) before.set(id, { key: row.key, parentId: row.parentId });
    }

    const deleted = new Set<string>();
    const results: BulkDeleteResultItemDto[] = [];
    for (const issueId of input.issueIds) {
      const known = before.get(issueId);
      try {
        await IssueService.delete(actor, issueId);
        deleted.add(issueId);
        results.push({ issueId, key: known?.key ?? null, outcome: "deleted" });
      } catch (error) {
        const reason = reasonOf(error);
        if (!reason) throw error;
        if (reason === "not_found" && known?.parentId && deleted.has(known.parentId)) {
          deleted.add(issueId);
          results.push({ issueId, key: known.key, outcome: "deleted" });
          continue;
        }
        // A not-found key is withheld: the id may belong to another
        // organisation, and its key would confirm it exists (F-1).
        results.push({
          issueId,
          key: reason === "not_found" ? null : (known?.key ?? null),
          outcome: "failed",
          reason,
          message: MESSAGES[reason],
        });
      }
    }
    const failed = results.filter((r) => r.outcome === "failed").length;
    return { deleted: results.length - failed, failed, results };
  },
};
