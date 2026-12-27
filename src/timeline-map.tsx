import { memo, useState } from "react";
import { LocalPicture } from "./local-picture";
import { fmt } from "./storage";
import type {
  Day,
  Gap,
  Highlight,
  LevelGain,
  Month,
  Timeline,
} from "./timeline";

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: "UTC",
  });
  return (date: string) => formatter.format(new Date(date));
};
const monthName = format({ month: "long", year: "numeric" });
const dayName = format({ month: "short", day: "numeric" });
const fullDay = format({ dateStyle: "long" });

const gained = ({ skill, from, to }: LevelGain) =>
  from === undefined ? `${skill} to ${to}` : `${skill} ${from} to ${to}`;
const deathCount = (count: number) =>
  fmt(count) + (count === 1 ? " death" : " deaths");
const shape = 16 / 10;

/** A picture pinned to the map, or a note where it cannot be shown. */
function Photo({
  highlight,
  view,
}: {
  highlight: Highlight;
  view: (highlight: Highlight) => void;
}) {
  const { shot, title, detail } = highlight;
  const caption = (
    <span>
      {title}
      {detail && <small>{detail}</small>}
    </span>
  );
  return shot.read ? (
    <button
      className="map-photo"
      title="Show the whole picture"
      onClick={() => view(highlight)}
    >
      <LocalPicture shot={shot} shape={shape} />
      {caption}
    </button>
  ) : (
    <div className="map-photo">{caption}</div>
  );
}

/** What is listed under a name of its own, as there can be many in a day. */
const groups: Record<string, string> = {
  quest: "Quests",
  collection: "Collection log",
  "combat-task": "Combat tasks",
  "league-task": "League tasks",
};
/** Everything that happened on a day, a line for each kind of thing. */
function linesOf({ gains, others, deaths }: Day) {
  const lines = new Map<string, Map<string, number>>();
  const add = (group: string, text: string) => {
    const line = lines.get(group) ?? new Map<string, number>();
    lines.set(group, line.set(text, (line.get(text) ?? 0) + 1));
  };
  for (const { skill, to } of gains) add("", `${skill} ${to}`);
  const drops = new Set(
    others.flatMap(({ shot }) => (shot.kind === "drop" ? shot.title : [])),
  );
  for (const { shot, title, detail } of others) {
    const group = groups[shot.kind];
    // A drop that was new is there already.
    if (shot.kind === "collection" && drops.has(shot.title)) continue;
    add(group ?? "", !group && detail ? `${title} (${detail})` : title);
  }
  if (deaths) add("", deathCount(deaths));
  const sorted = [...lines].sort(([a], [b]) => Number(!!a) - Number(!!b));
  return sorted.map(([group, texts]) => ({
    group,
    text: [...texts]
      .map(([text, times]) => (times > 1 ? `${times} times ${text}` : text))
      .join(", "),
  }));
}

/** Everything that happened in a month, by day. */
const Days = ({ month }: { month: Month }) => (
  <dl className="map-days">
    {month.days.map((day) => (
      <div key={day.date}>
        <dt>{dayName(day.date)}</dt>
        <dd>
          {linesOf(day).map(({ group, text }) => (
            <p key={group}>
              {group && <i>{group}: </i>}
              {text}
            </p>
          ))}
        </dd>
      </div>
    ))}
  </dl>
);

function Stop({
  month,
  goTo,
  view,
}: {
  month: Month;
  goTo: (month: string) => void;
  view: (highlight: Highlight) => void;
}) {
  const [open, setOpen] = useState(false);
  const { gains, highlights, days, deaths, gaps } = month;
  const name = monthName(month.month + "-01");
  const shown = highlights.slice(0, 2);
  const more = highlights.slice(2, 5);
  return (
    <li className="map-stop">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <path d="M50 0C43 20 43 30 43 50S43 80 50 100" />
      </svg>
      <button
        className="map-mark"
        title="Show in the replay"
        aria-label={`Show ${name} in the replay`}
        onClick={() => goTo(month.month)}
      >
        <svg viewBox="0 0 30 30" aria-hidden>
          <path d="M5 5 25 25M25 5 5 25" />
        </svg>
      </button>
      <div className="map-photos" data-count={shown.length}>
        {shown.map((highlight) => (
          <Photo key={highlight.shot.id} highlight={highlight} view={view} />
        ))}
      </div>
      <div className="map-text">
        <h3>{name}</h3>
        {gains.length > 0 && <p>{gains.slice(0, 3).map(gained).join(", ")}</p>}
        {more.length > 0 && (
          <p>Also {more.map(({ title }) => title).join(", ")}</p>
        )}
        <p className="map-count">
          {days.length} {days.length === 1 ? "day" : "days"}
          {deaths > 0 && `, ${deathCount(deaths)}`}
        </p>
        {gaps.map(({ from, to }) => (
          <p key={from} className="map-count">
            No screenshots {dayName(from)} to {dayName(to)}
          </p>
        ))}
        <button
          className="map-more"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? "Hide the days" : "Day by day"}
        </button>
      </div>
      {open && <Days month={month} />}
    </li>
  );
}

const Uncharted = ({ gap: { from, to, days } }: { gap: Gap }) => (
  <li className="map-gap">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <path d="M50 0V100" />
    </svg>
    <div>
      <h3>Uncharted</h3>
      <p>No screenshots for {fmt(days)} days</p>
      <p>
        {fullDay(from)} to {fullDay(to)}
      </p>
    </div>
  </li>
);

/** The months as stops on a treasure map, the first at the top. */
export const TreasureMap = memo(function TreasureMap({
  timeline,
  goTo,
  view,
}: {
  timeline: Timeline;
  /** Shows a month in the replay. */
  goTo: (month: string) => void;
  view: (highlight: Highlight) => void;
}) {
  return (
    <ol className="map parchment" aria-label="Month by month">
      {timeline.parts.map((part) =>
        "gap" in part ? (
          <Uncharted key={part.gap.from} gap={part.gap} />
        ) : (
          <Stop
            key={part.month.month}
            month={part.month}
            goTo={goTo}
            view={view}
          />
        ),
      )}
    </ol>
  );
});
