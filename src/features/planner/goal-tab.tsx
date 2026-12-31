import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { OptionSelect } from "../../shared/shell";
import { DateField } from "./date-field";
import type { ActivityAnswer, AnswerChange, Answers } from "./answers";
import { grinds, type Grind, type GrindName } from "./grinds";
import { NumberField } from "./number-field";
import type { Rate } from "./rate";
import { daysUntil, usualHoursADay } from "./schedule";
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

function rateHint({ rate }: Grind, estimate?: Rate) {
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

/** What only the player knows about the grind itself. */
export function GoalTab({
  goal,
  today,
  estimate,
  own,
  setOwn,
  answers,
  change,
  kills,
  setKills,
  unchecked,
}: {
  goal: GrindName;
  /** Such as "2027-01-24". */
  today: string;
  /** Nothing if there is none for these answers. */
  estimate?: Rate;
  own: ActivityAnswer;
  setOwn: (changes: Partial<ActivityAnswer>) => void;
  answers: Answers;
  change: (...changes: AnswerChange[]) => void;
  kills?: number;
  setKills: (kills?: number) => void;
  /** Whether levels and quests are not known. */
  unchecked: boolean;
}) {
  const id = useId();
  const grind = grinds[goal];
  const { rate, task } = grind;
  const using = own.styles ?? [];
  const { unsafeDeathpiles, deathpileHours, hoursADay } = answers;
  const daysLeft = own.deadline
    ? daysUntil(own.deadline, today) + 1
    : undefined;
  return (
    <ScrollArea className="pane-scroll">
      <div className="planner-form">
        <p className="planner-note">
          {goal} is the only goal so far.
          {unchecked &&
            " This character isn't on RuneProfile, so levels and quests aren't checked."}
        </p>
        <h2 className="log-title osrs-text-bold">Your grind</h2>
        <Row label="How many do you want to kill?" htmlFor={id + "kills"}>
          <NumberField
            id={id + "kills"}
            value={kills}
            placeholder="Any"
            min={1}
            whole
            onChange={setKills}
          />
        </Row>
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
          <Row
            label={`Are they your Slayer task (${task.name.toLowerCase()})?`}
          >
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
      </div>
    </ScrollArea>
  );
}
