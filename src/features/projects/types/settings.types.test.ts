import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isSettingsSection, SETTINGS_SECTIONS } from "@/features/projects/types/settings.types";

describe("isSettingsSection", () => {
  it("accepts every section the settings nav links to", () => {
    for (const section of SETTINGS_SECTIONS) expect(isSettingsSection(section)).toBe(true);
  });

  it("refuses anything else", () => {
    for (const value of ["", "General", "danger", "settings", "../members"]) {
      expect(isSettingsSection(value)).toBe(false);
    }
  });
});

// Each section is a route of its own (PERF-16); a section the nav links to
// without a folder would fall through to [section] and 404.
describe("settings routes", () => {
  it("has a page for every section", () => {
    const root = join(process.cwd(), "src/app/(app)/projects/[projectId]/settings");
    for (const section of SETTINGS_SECTIONS) {
      expect(existsSync(join(root, section, "page.tsx")), section).toBe(true);
    }
  });
});
