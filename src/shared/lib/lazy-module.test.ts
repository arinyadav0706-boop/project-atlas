import { describe, expect, it, vi } from "vitest";
import { lazyModule } from "@/shared/lib/lazy-module";

// PERF-26: a schema split out of a page loads once, however many callers ask.

describe("lazyModule", () => {
  it("imports once and hands every caller the same module", async () => {
    const mod = { value: 1 };
    const importer = vi.fn(() => Promise.resolve(mod));
    const lazy = lazyModule(importer);
    const [a, b] = await Promise.all([lazy.load(), lazy.load()]);
    expect(a).toBe(mod);
    expect(b).toBe(mod);
    expect(await lazy.load()).toBe(mod);
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failed import", async () => {
    const importer = vi
      .fn<() => Promise<{ value: number }>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ value: 2 });
    const lazy = lazyModule(importer);
    await expect(lazy.load()).rejects.toThrow("offline");
    await expect(lazy.load()).resolves.toEqual({ value: 2 });
    expect(importer).toHaveBeenCalledTimes(2);
  });
});
