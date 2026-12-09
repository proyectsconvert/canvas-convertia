import { useSyncExternalStore } from "react";

/** The campaign the person is working on ("" = all their campaigns). Persisted per browser. */
const KEY = "campus.activeCampaign";
const listeners = new Set<() => void>();

function read() {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(KEY) ?? "";
}

export function setActiveCampaign(id: string) {
  if (id) window.localStorage.setItem(KEY, id);
  else window.localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

export function useActiveCampaign() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "",
  );
}

/** True when a row tied to `campaignId` belongs to the active selection. Global rows (null) always match. */
export function matchesCampaign(active: string, campaignId: string | null | undefined) {
  return !active || !campaignId || campaignId === active;
}
