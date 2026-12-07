import { useSyncExternalStore } from "react";

let revision = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
function refresh() {
  clearTimeout(timer);
  if (document.visibilityState === "hidden") return;
  timer = setTimeout(() => {
    if (document.visibilityState === "hidden") return;
    revision++;
    listeners.forEach(listener => listener());
  }, 150);
}
const events = ["pereirao:refresh", "focus", "pageshow", "online"] as const;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    events.forEach(event => window.addEventListener(event, refresh));
    document.addEventListener("visibilitychange", refresh);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearTimeout(timer);
      events.forEach(event => window.removeEventListener(event, refresh));
      document.removeEventListener("visibilitychange", refresh);
    }
  };
}
const snapshot = () => revision;
export function useReturnRevision() {
  return useSyncExternalStore(subscribe, snapshot, () => 0);
}
