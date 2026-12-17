import type { ExternalToast } from "sonner";
import { whenToasterReady } from "./toaster-host";

// The app's toasts. Same calls as sonner, with how long each kind stays decided
// here: a success can be glanced at, a problem has to be read, and an Undo has
// to be reachable. Sonner itself loads with the Toaster, apart from the page
// (PERF-16), so a toast is shown as soon as the Toaster is listening.
const SUCCESS_MS = 4_000;
const WITH_ACTION_MS = 8_000;
const PROBLEM_MS = 10_000;

type Sonner = typeof import("sonner").toast;
type Message = Parameters<Sonner["success"]>[0];
type Kind = "success" | "info" | "warning" | "error";

const withDuration = (base: number, options?: ExternalToast): ExternalToast => ({
  duration: options?.action ? Math.max(base, WITH_ACTION_MS) : base,
  ...options,
});

function show(kind: Kind, message: Message, options: ExternalToast) {
  void whenToasterReady()
    .then(() => import("sonner"))
    .then(({ toast: sonner }) => {
      sonner[kind](message, options);
    })
    .catch(() => {
      // Without Sonner there is nowhere to show it; the action itself stands.
    });
}

export const toast = {
  success: (message: Message, options?: ExternalToast) =>
    show("success", message, withDuration(SUCCESS_MS, options)),
  info: (message: Message, options?: ExternalToast) =>
    show("info", message, withDuration(WITH_ACTION_MS, options)),
  warning: (message: Message, options?: ExternalToast) =>
    show("warning", message, withDuration(PROBLEM_MS, options)),
  error: (message: Message, options?: ExternalToast) =>
    show("error", message, withDuration(PROBLEM_MS, options)),
};
