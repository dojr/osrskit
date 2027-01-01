import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { OptionSelect } from "../../shared/shell";
import type { PlannerSearch } from "../../routes/planner";
import { maxLevel, xpForLevel } from "../character/character";
import { fmt } from "../storage/storage";
import type { AccountFacts } from "./account-facts";
import { DateField } from "./date-field";
import type { ActivityAnswer, AnswerChange, Answers } from "./answers";
import {
  grindNames,
  grinds,
  isGrind,
  type GrindName,
  type Hunt,
  type Training,
} from "./grinds";
import { NumberField } from "./number-field";
import type { DeathbankUse } from "./planner";
import type { Rate } from "./rate";
import { daysUntil, usualHoursADay } from "./schedule";
import { easiestDeathbank } from "./storage-rules";
import { styles, usualReset } from "./supplies";
import { timeText } from "./use-details";

const styleNames = { melee: "Melee", ranged: "Ranged", magic: "Magic" };

function Row({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  /** The control that the label is of, if there is just one that takes it. */
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="planner-row">
      <div>
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <b>{label}</b>}
        {hint && <p>{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/** A choice that can also be left open. */
function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<T, string>;
  value?: T;
  onChange: (value?: T) => void;
}) {
  const keys = Object.keys(options) as T[];
  return (
    <OptionSelect
      label={label}
      options={[
        { value: "", label: "Not answered", muted: true },
        ...keys.map((key) => ({ value: key, label: options[key] })),
      ]}
      value={value ?? ""}
      onChange={(next) => onChange(keys.find((key) => key === next))}
    />
  );
}

function rateHint({ rate }: Hunt, estimate?: Rate) {
  if (!estimate)
    return `The wiki says ${rate.perHour} with ${rate.with}. Pick two styles and your gear to get an estimate for you.`;
  const { onTask, offTask } = estimate;
  return (
    "Estimated for your gear: " +
    (onTask === offTask
      ? `${onTask}.`
      : `${onTask} on a Slayer task and ${offTask} off it.`) +
    " Expect fewer while you learn the fight."
  );
}

type Own = {
  own: ActivityAnswer;
  setOwn: (changes: Partial<ActivityAnswer>) => void;
};

/** What only the player knows about how they kill something. */
function HuntRows({
  grind,
  estimate,
  own,
  setOwn,
}: Own & {
  grind: Hunt;
  /** Nothing if there is none for these answers. */
  estimate?: Rate;
}) {
  const id = useId();
  const { rate, task } = grind;
  const using = own.styles ?? [];
  return (
    <>
      <Row
        label="How many do you kill in an hour?"
        hint={rateHint(grind, estimate)}
        htmlFor={id + "rate"}
      >
        <NumberField
          id={id + "rate"}
          value={own.killsAnHour}
          placeholder={String(estimate?.killsAnHour ?? rate.perHour)}
          min={0.1}
          onChange={(killsAnHour) => setOwn({ killsAnHour })}
        />
      </Row>
      <Row label="How long is a trip, in minutes?" htmlFor={id + "trip"}>
        <NumberField
          id={id + "trip"}
          value={own.tripMinutes}
          placeholder="Not sure"
          min={1}
          onChange={(tripMinutes) => setOwn({ tripMinutes })}
        />
      </Row>
      <Row
        label="How long between trips, in minutes?"
        hint="To the bank and back, with supplies that are ready to take."
        htmlFor={id + "reset"}
      >
        <NumberField
          id={id + "reset"}
          value={own.resetMinutes}
          placeholder={String(usualReset)}
          min={0}
          onChange={(resetMinutes) => setOwn({ resetMinutes })}
        />
      </Row>
      <Row
        label="How long is a restock, in minutes?"
        hint="Such as filling a chugging barrel and cooking fish."
        htmlFor={id + "restock"}
      >
        <NumberField
          id={id + "restock"}
          value={own.restockMinutes}
          placeholder="None"
          min={0}
          onChange={(restockMinutes) => setOwn({ restockMinutes })}
        />
      </Row>
      <Row
        label="How many trips does a restock last?"
        htmlFor={id + "restock-trips"}
      >
        <NumberField
          id={id + "restock-trips"}
          value={own.restockTrips}
          placeholder="Not sure"
          min={1}
          whole
          onChange={(restockTrips) => setOwn({ restockTrips })}
        />
      </Row>
      {task && (
        <Row label={`Are they your Slayer task (${task.name.toLowerCase()})?`}>
          <Choice
            label="Slayer task"
            options={{
              always: "Always",
              sometimes: "Sometimes",
              never: "Never",
            }}
            value={own.onTask}
            onChange={(onTask) => setOwn({ onTask })}
          />
        </Row>
      )}
      <Row
        label="Which styles do you use?"
        hint="The planner brings a boost for each, and prayer potions."
      >
        <div className="planner-choices">
          {styles.map((style) => (
            <Button
              key={style}
              size="sm"
              aria-pressed={using.includes(style)}
              onClick={() => {
                const next = styles.filter((other) =>
                  other === style
                    ? !using.includes(other)
                    : using.includes(other),
                );
                setOwn({ styles: next.length ? next : undefined });
              }}
            >
              {styleNames[style]}
            </Button>
          ))}
        </div>
      </Row>
      <Row
        label="Is a damage prayer on the whole time?"
        hint="Such as Piety. It decides how many prayer potions you need."
      >
        <Choice
          label="Damage prayer"
          options={{ always: "The whole time", partly: "Part of the time" }}
          value={own.damagePrayer}
          onChange={(damagePrayer) => setOwn({ damagePrayer })}
        />
      </Row>
    </>
  );
}

function trainingHint({ rates, skill }: Training, level?: number) {
  const now = rates.findLast(([from]) => from <= (level ?? maxLevel));
  return now
    ? `The wiki says ${fmt(now[1])} from level ${now[0]}. Yours can be very different.`
    : `The wiki doesn't say how fast it is below level ${rates[0][0]} ${skill}.`;
}

/** Whether deathpiles are fine, which only matters for what is not safe. */
function PileRows({
  answers,
  change,
}: {
  answers: Answers;
  change: (...changes: AnswerChange[]) => void;
}) {
  const id = useId();
  const { unsafeDeathpiles, deathpileHours } = answers;
  return (
    <>
      <h2 className="log-title osrs-text-bold">Deathpiles</h2>
      <Row
        label="Can you leave items in a deathpile at unsafe bosses?"
        hint="If you die there, you could lose the pile."
      >
        <Choice
          label="Deathpiles at unsafe bosses"
          options={{ yes: "Yes", no: "No" }}
          value={
            unsafeDeathpiles === undefined
              ? undefined
              : unsafeDeathpiles
                ? "yes"
                : "no"
          }
          onChange={(answer) =>
            change({
              about: "unsafeDeathpiles",
              answer: answer ? answer === "yes" : null,
            })
          }
        />
      </Row>
      <Row
        label="For grinds of up to how many hours?"
        hint="Counts for every deathpile. 0 means never."
        htmlFor={id + "hours"}
      >
        <NumberField
          id={id + "hours"}
          value={deathpileHours}
          placeholder="Any"
          min={0}
          onChange={(hours) =>
            change({ about: "deathpileHours", answer: hours ?? null })
          }
        />
      </Row>
    </>
  );
}

/** Everything else goes there for a safe grind, unless they don't want that. */
function DeathbankRow({
  deathbank,
  setOwn,
}: Pick<Own, "setOwn"> & { deathbank: DeathbankUse }) {
  const { name, needs } = easiestDeathbank;
  const why = deathbank.leave === undefined ? deathbank.why : undefined;
  if (why === "unsafe") return;
  return (
    <Row
      label={`Leave everything else in a deathbank at ${name}?`}
      hint={
        why === "in-use"
          ? "You already have a deathbank, and dying again would lose what's in it. So the plan leaves it as it is."
          : why === "locked"
            ? `You need ${needs.levels.Farming} Farming for it.`
            : "You only take what's under 2. Gear and what you use up first. Do nothing unsafe until you have the rest back."
      }
    >
      {why === "in-use" || why === "locked" ? (
        <span>{why === "in-use" ? "In use" : "Not yet"}</span>
      ) : (
        <OptionSelect
          label={`Deathbank at ${name}`}
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
          value={why ? "no" : "yes"}
          onChange={(next) =>
            setOwn({ deathbank: next === "no" ? false : undefined })
          }
        />
      )}
    </Row>
  );
}

/** What only the player knows about the grind itself. */
export function GoalTab({
  goal,
  today,
  estimate,
  deathbank,
  own,
  setOwn,
  answers,
  change,
  kills,
  level,
  setSearch,
  account,
}: Own & {
  goal: GrindName;
  /** Such as "2027-01-24". */
  today: string;
  /** Nothing if there is none for these answers. */
  estimate?: Rate;
  deathbank: DeathbankUse;
  answers: Answers;
  change: (...changes: AnswerChange[]) => void;
  kills?: number;
  /** The one to train to. */
  level: number;
  setSearch: (changes: Partial<PlannerSearch>) => void;
  /** Nothing if their levels and quests are not known. */
  account?: AccountFacts;
}) {
  const id = useId();
  const grind = grinds[goal];
  const { hoursADay } = answers;
  const daysLeft = own.deadline
    ? daysUntil(own.deadline, today) + 1
    : undefined;
  const skill = grind.counts === "xp" ? grind.skill : undefined;
  const has = skill && account?.levels[skill];
  const xp = skill && account?.xp[skill];
  return (
    <ScrollArea className="pane-scroll">
      <div className="planner-form">
        <Row label="What do you want to do?">
          <OptionSelect
            label="Goal"
            className="planner-goal"
            options={grindNames.map((name) => ({ value: name, label: name }))}
            value={goal}
            onChange={(next) =>
              setSearch({
                goal:
                  isGrind(next) && next !== grindNames[0] ? next : undefined,
                route: undefined,
              })
            }
          />
        </Row>
        {!account && (
          <p className="planner-note">
            This character isn't on RuneProfile, so levels and quests aren't
            checked
            {skill &&
              `, and it isn't known how much ${skill} XP you still need`}
            .
          </p>
        )}
        <h2 className="log-title osrs-text-bold">Your grind</h2>
        {grind.counts === "kills" ? (
          <Row label="How many do you want to kill?" htmlFor={id + "kills"}>
            <NumberField
              id={id + "kills"}
              value={kills}
              placeholder="Any"
              min={1}
              whole
              onChange={(kills) => setSearch({ kills })}
            />
          </Row>
        ) : (
          <Row
            label={`Which ${grind.skill} level do you want?`}
            hint={
              xp === undefined
                ? undefined
                : xp >= xpForLevel(level)
                  ? `You're already level ${has}.`
                  : `You're level ${has}, with ${fmt(xpForLevel(level) - xp)} XP to go.`
            }
            htmlFor={id + "level"}
          >
            <NumberField
              id={id + "level"}
              value={level}
              min={2}
              max={maxLevel}
              whole
              onChange={(level) =>
                setSearch({ level: level === maxLevel ? undefined : level })
              }
            />
          </Row>
        )}
        <Row label="How many hours a day do you play?" htmlFor={id + "day"}>
          <NumberField
            id={id + "day"}
            value={hoursADay}
            placeholder={String(usualHoursADay)}
            min={0.1}
            max={24}
            onChange={(hours) =>
              change({ about: "hoursADay", answer: hours ?? null })
            }
          />
        </Row>
        <Row
          label="When do you want to be done?"
          hint={
            daysLeft === undefined
              ? undefined
              : daysLeft < 1
                ? "That day has passed."
                : daysLeft === 1
                  ? "That's today."
                  : `That's ${daysLeft} days including today, or about ${timeText(daysLeft * (hoursADay ?? usualHoursADay))}.`
          }
          htmlFor={id + "deadline"}
        >
          <DateField
            id={id + "deadline"}
            value={own.deadline}
            min={today}
            onChange={(deadline) => setOwn({ deadline })}
          />
        </Row>
        {grind.counts === "kills" ? (
          <>
            <HuntRows
              grind={grind}
              estimate={estimate}
              own={own}
              setOwn={setOwn}
            />
            <PileRows answers={answers} change={change} />
          </>
        ) : (
          <Row
            label={`How much ${grind.skill} XP do you get in an hour?`}
            hint={trainingHint(grind, has)}
            htmlFor={id + "xp"}
          >
            <NumberField
              id={id + "xp"}
              value={own.xpAnHour}
              placeholder={
                has
                  ? String(
                      grind.rates.findLast(([from]) => from <= has)?.[1] ??
                        "Not known",
                    )
                  : "Not known"
              }
              min={1}
              onChange={(xpAnHour) => setOwn({ xpAnHour })}
            />
          </Row>
        )}
        <DeathbankRow deathbank={deathbank} setOwn={setOwn} />
      </div>
    </ScrollArea>
  );
}
