import { toast as sonner, type ExternalToast } from "sonner";

// The app's toasts. Same calls as sonner, with how long each kind stays decided
// here: a success can be glanced at, a problem has to be read, and an Undo has
// to be reachable.
const SUCCESS_MS = 4_000;
const WITH_ACTION_MS = 8_000;
const PROBLEM_MS = 10_000;

type Message = Parameters<typeof sonner.success>[0];

const withDuration = (base: number, options?: ExternalToast): ExternalToast => ({
  duration: options?.action ? Math.max(base, WITH_ACTION_MS) : base,
  ...options,
});

export const toast = {
  success: (message: Message, options?: ExternalToast) =>
    sonner.success(message, withDuration(SUCCESS_MS, options)),
  info: (message: Message, options?: ExternalToast) =>
    sonner.info(message, withDuration(WITH_ACTION_MS, options)),
  warning: (message: Message, options?: ExternalToast) =>
    sonner.warning(message, withDuration(PROBLEM_MS, options)),
  error: (message: Message, options?: ExternalToast) =>
    sonner.error(message, withDuration(PROBLEM_MS, options)),
};
