import { useSyncExternalStore } from "react";

export type System = "windows" | "mac" | "other";

interface Device {
  userAgent: string;
  maxTouchPoints: number;
}

export function systemOf({ userAgent, maxTouchPoints }: Device): System {
  if (/Windows NT/i.test(userAgent)) return "windows";
  if (/Macintosh/i.test(userAgent) && maxTouchPoints <= 1) return "mac";
  return "other";
}

const neverChanges = () => () => {};

export function useSystem(): System {
  return useSyncExternalStore(
    neverChanges,
    () => systemOf(navigator),
    () => "windows",
  );
}
