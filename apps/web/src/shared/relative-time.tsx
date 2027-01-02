import { age, timeLeft, useNow } from "./time";

/** Relative age of a timestamp, updated on its own timer so parent trees do not re-render. */
export function RelativeAge({
  updated,
  prefix,
  suffix,
  fallback,
  nonBreaking,
}: {
  updated: string;
  prefix?: string;
  suffix?: string;
  /** Shown when `updated` cannot be parsed as a timestamp. */
  fallback?: string;
  /** Replaces spaces with non-breaking spaces so narrow screens wrap before the age. */
  nonBreaking?: boolean;
}) {
  const now = useNow();
  const raw = age(updated, now);
  const text = raw
    ? nonBreaking
      ? raw.replaceAll(" ", "\u00a0")
      : raw
    : fallback;
  if (!text) return null;
  return (
    <>
      {prefix}
      {text}
      {suffix}
    </>
  );
}

/** Time remaining until `expires` (ms epoch), updated on its own timer. */
export function TimeLeft({
  expires,
  prefix,
  suffix,
}: {
  expires: number;
  prefix?: string;
  suffix?: string;
}) {
  const now = useNow();
  return (
    <>
      {prefix}
      {timeLeft(expires, now)}
      {suffix}
    </>
  );
}
