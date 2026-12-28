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

/** The current time, kept fresh so that ages count up on an open page. */
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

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
