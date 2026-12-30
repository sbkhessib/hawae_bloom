import { useSyncExternalStore } from "react";

/** The garden may hide the tab bar while she walks in it. Always given back when she leaves. */
let immersed = false;
const listeners = new Set<() => void>();

export function setImmersed(value: boolean) {
  if (immersed === value) return;
  immersed = value;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useImmersed = () =>
  useSyncExternalStore(
    subscribe,
    () => immersed,
    () => false,
  );
