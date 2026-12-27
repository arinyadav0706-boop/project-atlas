import { describe, expect, it, vi } from "vitest";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { lazyResolver } from "@/shared/lib/lazy-resolver";

// PERF-26: a form whose schema loads apart still validates with that schema.

const schema = z.object({ name: z.string().trim().min(1, "Name is required.") });
const options = { fields: {}, shouldUseNativeValidation: false } as const;

describe("lazyResolver", () => {
  it("validates with the loaded schema, loading it once", async () => {
    const importer = vi.fn(() => Promise.resolve(zodResolver(schema)));
    const resolver = lazyResolver(importer);

    const bad = await resolver({ name: "  " }, undefined, options);
    expect(bad.errors.name?.message).toBe("Name is required.");

    const good = await resolver({ name: " Kavya " }, undefined, options);
    expect(good.errors).toEqual({});
    expect(good.values).toEqual({ name: "Kavya" });
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it("does not load anything until asked", () => {
    const importer = vi.fn(() => Promise.resolve(zodResolver(schema)));
    lazyResolver(importer);
    expect(importer).not.toHaveBeenCalled();
  });
});
