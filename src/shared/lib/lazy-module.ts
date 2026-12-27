import { preload, preloadWhenIdle } from "@/shared/lib/preload";

/**
 * A module kept out of a page's first load (PERF-16, PERF-26), most often a
 * zod schema the page needs only when someone saves. `load()` returns the
 * module, starting the fetch if nothing has yet; `whenIdle()` fetches it once
 * the page is idle and returns a cancel function, for a component's effect.
 *
 * `importer` must be a module-level function, so every caller shares one
 * fetch.
 */
export function lazyModule<T>(importer: () => Promise<T>): {
  load: () => Promise<T>;
  whenIdle: () => () => void;
} {
  return {
    // `preload` keeps the promise `importer` returned, so it resolves to T.
    load: () => preload(importer) as Promise<T>,
    whenIdle: () => preloadWhenIdle(importer),
  };
}
