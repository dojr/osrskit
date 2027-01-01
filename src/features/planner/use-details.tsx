import { useId } from "react";
import { OptionSelect } from "../../shared/shell";
import { fmt } from "../storage/storage";
import type { ItemQuestion } from "./planner";
import { NumberField } from "./number-field";
import { takesFor, type Takes, type Use } from "./uses";

export const listed = new Intl.ListFormat("en");
export const some = (quantity: number, name: string) =>
  quantity === 1 ? name : `${fmt(quantity)} × ${name}`;

/** As exact as an estimate is shown: to the minute, half an hour or an hour. */
export const roundHours = (hours: number) =>
  hours < 1
    ? Math.max(1, Math.round(hours * 60)) / 60
    : hours < 10
      ? Math.round(hours * 2) / 2
      : Math.round(hours);

export function timeText(hours: number) {
  const rounded = roundHours(hours);
  if (rounded < 1) {
    const minutes = Math.round(rounded * 60);
    return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  }
  return `${fmt(rounded)} ${rounded === 1 ? "hour" : "hours"}`;
}

/** Growing is known to the minute. */
const growText = (minutes: number) =>
  minutes < 120
    ? `${minutes} minutes`
    : minutes < 2880
      ? `${fmt(Math.round(minutes / 60))} hours`
      : `${(minutes / 1440).toFixed(1).replace(/\.0$/, "")} days`;

/** What one way to use something up takes and gives, a sentence each. */
export function linesFor(use: Use, quantity: number, takes: Takes) {
  const { makes, experience, hours, runs, missing, locked, uses } = use;
  const { brings = [], wears = [], tip } = use;
  const gives = [
    ...(makes
      ? [(makes.atLeast ? "at least " : "") + some(makes.quantity, makes.name)]
      : []),
    ...experience.map(({ skill, amount }) => `${fmt(amount)} ${skill} XP`),
  ];
  const left = quantity - uses;
  return [
    ...(locked.length
      ? [`You can't yet: it needs ${listed.format(locked)}.`]
      : []),
    `Gives ${listed.format(gives)}. ` +
      (takes.own
        ? `You said it takes ${timeText(takes.hours)}.`
        : hours === undefined
          ? "How long it takes isn't known."
          : `Takes about ${timeText(hours)}.`),
    ...(brings.length
      ? [`Bring your ${listed.format(brings.map(({ name }) => name))}.`]
      : []),
    ...(wears.length
      ? [`Wear your ${listed.format(wears.map(({ name }) => name))}.`]
      : []),
    ...(tip ? [tip] : []),
    ...(runs && runs.patches > 0
      ? [
          `${fmt(runs.count)} ${runs.count === 1 ? "run" : "runs"} of ${runs.patches} ${runs.patches === 1 ? "patch" : "patches"}, ${runs.patches === 1 ? "which grows" : "which grow"} for ${growText(runs.growMinutes)}.`,
        ]
      : []),
    ...(missing.length
      ? [
          `You still need ${listed.format(
            missing.map(
              ({ name, quantity, coins }) =>
                some(quantity, name) +
                (coins ? ` (${fmt(coins)} gp each in a shop)` : ""),
            ),
          )}.`,
          ...(takes.own
            ? []
            : [
                ...missing.flatMap(({ name, quantity, getting }) =>
                  getting
                    ? [
                        `Getting ${some(quantity, name)} takes about ${timeText(getting.hours)} more, with ${getting.how}.`,
                      ]
                    : [],
                ),
                ...(missing.some(({ coins, getting }) => !coins && !getting)
                  ? ["How long it takes to get those isn't known."]
                  : []),
              ]),
        ]
      : []),
    ...(left > 0 ? [`${fmt(left)} would be left over.`] : []),
  ];
}

const estimateText = ({ hours, open }: Takes) =>
  open
    ? "Not known"
    : String(hours < 1 ? Math.round(hours * 100) / 100 : roundHours(hours));

/** Asks how an item is used up, and says what that takes. */
export function UseDetails({
  question: { name, uses, using, takes, stacks },
  how,
  setHow,
  hours,
  setHours,
}: {
  question: ItemQuestion;
  how?: string;
  setHow: (how?: string) => void;
  /** How long the player said it takes. */
  hours?: number;
  setHours: (hours?: number) => void;
}) {
  const id = useId();
  if (!uses.length) return;
  const total = stacks.reduce((sum, { quantity }) => sum + quantity, 0);
  return (
    <div className="planner-use">
      {uses.length > 1 ? (
        <OptionSelect
          label={"How to use up " + name}
          options={[
            { value: "", label: "How?", muted: true },
            ...uses.map(({ id, name, locked }) => ({
              value: id,
              label: name,
              group: locked.length ? "Not unlocked yet" : undefined,
            })),
          ]}
          value={uses.some(({ id }) => id === how) ? how! : ""}
          onChange={(next) => setHow(next || undefined)}
        />
      ) : (
        <p>{uses[0].name}.</p>
      )}
      {using && takes && (
        <>
          {linesFor(using, total, takes).map((line) => (
            <p key={line}>{line}</p>
          ))}
          {!using.locked.length && (
            <div className="planner-hours">
              <label htmlFor={id}>
                How many hours will all of it take you?
              </label>
              <NumberField
                id={id}
                value={hours}
                placeholder={estimateText(takesFor(using, undefined))}
                min={0}
                onChange={setHours}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
