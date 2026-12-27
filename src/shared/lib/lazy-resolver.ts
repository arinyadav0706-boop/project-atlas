import type { FieldValues, Resolver } from "react-hook-form";
import { lazyModule } from "@/shared/lib/lazy-module";

/**
 * A react-hook-form resolver whose schema loads apart from the page (PERF-26).
 * zod is about 30 kB gzip, and a form only needs it to check what someone
 * submits, so a page with a form open on load needn't wait for it. The schema
 * is still the one the route validates with (CLAUDE.md rule 7).
 *
 * Call it at module level, and call `whenIdle` from the form's effect so the
 * schema is there before the first submit:
 *
 *   const resolver = lazyResolver(() =>
 *     Promise.all([import("@hookform/resolvers/zod"), import("../validation/x.schemas")])
 *       .then(([{ zodResolver }, { xSchema }]) => zodResolver(xSchema)));
 */
export function lazyResolver<TFieldValues extends FieldValues, TContext, TTransformed>(
  importer: () => Promise<Resolver<TFieldValues, TContext, TTransformed>>,
): Resolver<TFieldValues, TContext, TTransformed> & { whenIdle: () => () => void } {
  const schema = lazyModule(importer);
  const resolver: Resolver<TFieldValues, TContext, TTransformed> = async (values, context, options) =>
    (await schema.load())(values, context, options);
  return Object.assign(resolver, { whenIdle: schema.whenIdle });
}
