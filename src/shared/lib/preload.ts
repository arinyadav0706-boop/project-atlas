// Code split out of the first load (PERF-16) is fetched once the page is idle,
// so a person who reaches for it finds it already there. Safari has no
// requestIdleCallback; a timeout stands in.

type Loader = () => Promise<unknown>;

const started = new WeakMap<Loader, Promise<unknown>>();

/** Starts `load` once and returns the same promise to every later caller. */
export function preload<T>(load: () => Promise<T>): Promise<T> {
  // Only `load` itself ever stores under `load`, so what comes back is its own result.
  let pending = started.get(load) as Promise<T> | undefined;
  if (!pending) {
    // A failed fetch is retried by the next caller rather than remembered.
    pending = load().catch((error: unknown) => {
      started.delete(load);
      throw error;
    });
    started.set(load, pending);
  }
  return pending;
}

/**
 * Runs `load` when the browser is idle after the page has loaded, so it never
 * competes with what the page needs to show. Returns a cancel function.
 */
export function preloadWhenIdle(load: Loader): () => void {
  return whenIdle(() => {
    preload(load).catch(() => {
      // Idle preloading is best effort; opening the thing loads it again.
    });
  });
}

/** Calls `run` once the browser is idle after the page has loaded. Returns a cancel function. */
export function whenIdle(run: () => void): () => void {
  let cancelled = false;
  let cancelIdle = () => {};
  const schedule = () => {
    if (cancelled) return;
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 4000 });
      cancelIdle = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(run, 1500);
      cancelIdle = () => window.clearTimeout(id);
    }
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    cancelled = true;
    cancelIdle();
    window.removeEventListener("load", schedule);
  };
}
