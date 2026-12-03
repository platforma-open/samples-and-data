import type { HapticEffect } from "@platforma-sdk/ui-vue";

/** Plays `effect` on entering a key, and not again until another key is entered or this one is left. */
export function hapticOnEnter(effect: HapticEffect) {
  let current: string | undefined;
  return {
    enter(key: string) {
      if (key !== current) {
        navigator.playHaptics?.(effect);
      }
      current = key;
    },
    leave() {
      current = undefined;
    },
  };
}
