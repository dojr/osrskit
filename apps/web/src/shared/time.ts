import { useEffect, useState } from "react";

const relative = new Intl.RelativeTimeFormat("en");
/** Time since a "YYYY-MM-DD HH:MM UTC" stamp, or "" if it is not one. */
export function age(updated: string, now: number) {
  const time = Date.parse(updated.replace(" UTC", "Z").replace(" ", "T"));
  if (Number.isNaN(time)) return "";
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return relative.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return relative.format(-hours, "hour");
  const days = Math.floor(hours / 24);
  return days < 60
    ? relative.format(-days, "day")
    : relative.format(-Math.floor(days / 30.44), "month");
}

const listeners = new Set<(now: number) => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribeNow(listener: (now: number) => void) {
  if (listeners.size === 0) {
    timer = setInterval(() => {
      const now = Date.now();
      for (const notify of listeners) notify(now);
    }, 20_000);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

/** The current time, kept fresh so that ages count up on an open page. */
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => subscribeNow(setNow), []);
  return now;
}

/** The day it is on the viewer's own calendar, such as "2027-01-24". */
export const localDay = (now: number) =>
  new Date(now).toLocaleDateString("sv-SE");

const inUnits = (count: number, unit: "minute" | "hour") =>
  count.toLocaleString("en", { style: "unit", unit, unitDisplay: "long" });
/** Time until then, such as "30 minutes left". */
export function timeLeft(expires: number, now: number) {
  const minutes = Math.max(1, Math.round((expires - now) / 60_000));
  const time =
    minutes < 100
      ? inUnits(minutes, "minute")
      : inUnits(Math.round(minutes / 60), "hour");
  return time + " left";
}

/** A length of time, such as "24 hours". */
export const duration = (minutes: number) =>
  minutes < 60 ? inUnits(minutes, "minute") : inUnits(minutes / 60, "hour");

// ---------- UTC date/time formatters ----------
// Used for UTC timestamps and for wall-clock stamps (e.g. RuneLite screenshot
// timestamps) that are already in the player's local clock and formatted as-is.

export const utcMediumDateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});
export const utcLongDateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});
export const utcShortDayFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
export const utcShortMonthFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});
export const utcShortMonthYearFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export const utcLongMonthYearFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
export const utcLongDateTimeFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "UTC",
});
export const utcShortDateTimeFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  timeZone: "UTC",
});

/** Parses a wall-clock ISO stamp ("YYYY-MM-DDTHH:MM:SS") as UTC so it formats as-is. */
export const parseWallClock = (stamp: string) => new Date(stamp + "Z");

export const formatUtcMediumDate = (value: Date | number) =>
  utcMediumDateFormat.format(value);
export const formatUtcLongDate = (value: Date | number) =>
  utcLongDateFormat.format(value);
export const formatUtcShortDay = (value: Date | number) =>
  utcShortDayFormat.format(value);
export const formatUtcShortMonth = (value: Date | number) =>
  utcShortMonthFormat.format(value);
export const formatUtcShortMonthYear = (value: Date | number) =>
  utcShortMonthYearFormat.format(value);
export const formatUtcLongMonthYear = (value: Date | number) =>
  utcLongMonthYearFormat.format(value);
export const formatUtcLongDateTime = (value: Date | number) =>
  utcLongDateTimeFormat.format(value);
export const formatUtcShortDateTime = (value: Date | number) =>
  utcShortDateTimeFormat.format(value);

// ---------- Local-clock date/time formatters ----------
// Used for real epoch timestamps that should be displayed in the viewer's timezone.

export const localLongDateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
});
export const localMediumDateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
});
export const localShortTimeFormat = new Intl.DateTimeFormat("en-US", {
  timeStyle: "short",
});

export const formatLocalLongDate = (value: Date | number) =>
  localLongDateFormat.format(value);
export const formatLocalMediumDate = (value: Date | number) =>
  localMediumDateFormat.format(value);
export const formatLocalShortTime = (value: Date | number) =>
  localShortTimeFormat.format(value);
