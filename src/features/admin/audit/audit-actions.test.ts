import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ACTION_OPTIONS,
  AUDIT_ENTITY_LABELS,
  AuditAction,
  auditActionLabel,
  auditEntityLabel,
} from "./audit-actions";

const SRC = join(__dirname, "..", "..", "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith(".ts") && !path.endsWith(".test.ts") ? [path] : [];
  });
}

// Strings in an audit writer that look like an action but aren't one: the
// automation triggers issue.service plans, and an approval outcome.
const NOT_ACTIONS = new Set(["ASSIGNEE_CHANGED", "PRIORITY_CHANGED", "STATUS_CHANGED", "SLOT_APPROVED"]);

const ACTION_SHAPE =
  /"([A-Z][A-Z_]+_(?:CHANGED|CREATED|UPDATED|DELETED|ADDED|REMOVED|SET|INVITED|APPROVED|RETURNED|UNLOCKED|SUBMITTED|REOPENED|MOVED|COPIED|DECIDED|UPLOADED|LIMITED|DOMAIN|DEACTIVATED|PROVISIONING))"/g;

describe("the audit action list (ADR-0081 §3)", () => {
  const writers = sourceFiles(join(SRC, "features")).filter((path) =>
    /AuditLogService\.(record|recordMany)\(/.test(readFileSync(path, "utf8")),
  );

  it("finds the audit writers", () => {
    expect(writers.length).toBeGreaterThan(10);
  });

  it("names every action an audit writer can write", () => {
    const missing = new Set<string>();
    for (const path of writers) {
      const text = readFileSync(path, "utf8");
      for (const [, action] of text.matchAll(ACTION_SHAPE)) {
        if (!NOT_ACTIONS.has(action!) && !AUDIT_ACTION_LABELS[action!]) missing.add(action!);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it("names every typed AuditAction", () => {
    for (const action of Object.values(AuditAction)) {
      expect(AUDIT_ACTION_LABELS[action], action).toBeTruthy();
    }
  });

  it("offers the options A→Z by label", () => {
    const labels = AUDIT_ACTION_OPTIONS.map((o) => o.label);
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
    expect(AUDIT_ACTION_OPTIONS).toHaveLength(Object.keys(AUDIT_ACTION_LABELS).length);
  });

  it("labels an unknown action from its words", () => {
    expect(auditActionLabel("USER_ROLE_CHANGED")).toBe("User role changed");
    expect(auditActionLabel("SPRINT_STARTED")).toBe("Sprint started");
  });

  it("labels entity types, and splits an unknown one", () => {
    expect(auditEntityLabel("ProjectMember")).toBe("Project member");
    expect(auditEntityLabel("CustomFieldDefinition")).toBe("Custom field");
    expect(auditEntityLabel("SavedView")).toBe("Saved View");
    expect(Object.keys(AUDIT_ENTITY_LABELS)).toContain("Timesheet");
  });
});
