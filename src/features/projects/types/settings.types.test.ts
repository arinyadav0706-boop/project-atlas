import { describe, expect, it } from "vitest";
import { isSettingsSection, SETTINGS_SECTIONS } from "@/features/projects/types/settings.types";

describe("isSettingsSection", () => {
  it("accepts every section the settings nav links to", () => {
    for (const section of SETTINGS_SECTIONS) expect(isSettingsSection(section)).toBe(true);
  });

  it("refuses anything else, so the page can 404 it", () => {
    for (const value of ["", "General", "danger", "settings", "../members"]) {
      expect(isSettingsSection(value)).toBe(false);
    }
  });
});
