// The sections of a project's settings, each at /projects/:id/settings/:section
// (ADR-0078). `/settings` alone is General.
export const SETTINGS_SECTIONS = [
  "general",
  "members",
  "statuses",
  "labels",
  "components",
  "fields",
  "automations",
  "recurring",
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function isSettingsSection(value: string): value is SettingsSection {
  return (SETTINGS_SECTIONS as readonly string[]).includes(value);
}
