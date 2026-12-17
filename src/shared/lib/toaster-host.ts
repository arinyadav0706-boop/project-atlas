// Sonner is on every page but shows nothing until something happens, so it
// loads apart from the page (PERF-16). The Toaster mounts when the page is
// idle or when the first toast is asked for, whichever is first; toasts wait
// for it, because Sonner drops a toast no Toaster is listening for.

let wanted = false;
const listeners = new Set<() => void>();
let markReady: () => void = () => {};
const ready = new Promise<void>((resolve) => {
  markReady = resolve;
});

export function requestToaster() {
  if (wanted) return;
  wanted = true;
  listeners.forEach((listener) => listener());
}

export function subscribeToaster(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const isToasterWanted = () => wanted;

/** Called by the Toaster once it is listening. */
export function toasterReady() {
  markReady();
}

/** Resolves once a Toaster is mounted and listening. */
export function whenToasterReady(): Promise<void> {
  requestToaster();
  return ready;
}
