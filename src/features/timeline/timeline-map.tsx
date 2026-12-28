import {
  Fragment,
  memo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  use,
} from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { LocalPicture } from "../screenshots/local-picture";
import { shootConfetti } from "../../shared/confetti";
import { fmt, Sprite } from "../storage/storage";
import { between, IconIds, ItemIcon, Named, Pointable } from "./timeline-item";
import {
  isItem,
  isQuest,
  skillLevel,
  type Day,
  type Highlight,
  type Month,
  type Timeline,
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

const shortDay = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const titles = (highlights: Highlight[]) =>
  highlights.map(({ title }) => title);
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
  const { shot, detail } = highlight;
  return (
    <Pointable of={highlight} view={view} className="map-photo">
      {shot.read && <LocalPicture shot={shot} shape={shape} />}
      <span>
        <Named of={highlight} />
        {detail && <small>{detail}</small>}
      </span>
    </Pointable>
  );
}

/** In percent of the width and height. */
const curve = "M50 0C43 20 43 30 43 50S43 80 50 100";
/** A piece of the path, from the top to the bottom of what it is behind. */
function Trail() {
  const ref = useRef<SVGPathElement>(null);
  useEffect(() => {
    const path = ref.current!;
    const svg = path.ownerSVGElement!;
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = svg;
      path.setAttribute(
        "d",
        curve.replace(
          /(\d+) (\d+)/g,
          (_, x, y) => `${(x * width) / 100} ${(y * height) / 100}`,
        ),
      );
      // Only whole dashes, so that the pieces go on from each other.
      const pixel = parseFloat(getComputedStyle(path).strokeWidth) / 4;
      const dashes = Math.round(path.getTotalLength() / pixel / 21) || 1;
      path.setAttribute("pathLength", String(dashes * 21));
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  return (
    <svg aria-hidden>
      <path ref={ref} />
    </svg>
  );
}

/** What is listed under a name of its own, as there can be many in a day. */
const groups: Record<string, string> = {
  collection: "Collection log",
  pet: "Collection log",
  drop: "Drops",
  quest: "Quests",
  "combat-task": "Combat tasks",
  "league-task": "League tasks",
};
/** Everything that happened on a day, a line for each kind of thing. */
function linesOf({ gains, others, deaths }: Day) {
  type Entry = { times: number; name: ReactNode };
  const lines = new Map<string, Map<string, Entry>>();
  const add = (group: string, text: string, name: ReactNode = text) => {
    const line = lines.get(group) ?? new Map<string, Entry>();
    const times = (line.get(text)?.times ?? 0) + 1;
    lines.set(group, line.set(text, { times, name }));
  };
  for (const { skill, to } of gains) add("", `${skill} ${to}`);
  const known = new Set(
    others.flatMap(({ shot, item }) =>
      shot.kind === "collection" ? [] : (item ?? []),
    ),
  );
  for (const highlight of others) {
    const { shot, title, value } = highlight;
    // A drop or pet that was new is there already.
    if (shot.kind === "collection" && known.has(shot.title)) continue;
    add(
      groups[shot.kind] ?? "",
      value ? `${title} ${value}` : title,
      <Named of={highlight} />,
    );
  }
  if (deaths) add("", deathCount(deaths));
  return ["", ...new Set(Object.values(groups))].flatMap((group) => {
    const line = lines.get(group);
    return line ? { group, entries: [...line] } : [];
  });
}

/** Everything that happened in a month, by day. */
const Days = ({ month }: { month: Month }) => (
  <dl className="map-days">
    {month.days.map((day) => (
      <div key={day.date}>
        <dt>{dayName(day.date)}</dt>
        <dd>
          {linesOf(day).map(({ group, entries }) =>
            group === groups.collection || group === groups.drop ? (
              <Fragment key={group}>
                <i>{group}</i>
                <ul className="map-items">
                  {entries.map(([text, { times, name }]) => (
                    <li key={text}>
                      {times > 1 && `${times} x`}
                      {name}
                    </li>
                  ))}
                </ul>
              </Fragment>
            ) : (
              <p key={group}>
                {group && <i>{group}: </i>}
                {entries
                  .map(([text, { times }]) =>
                    times > 1 ? `${times} times ${text}` : text,
                  )
                  .join(", ")}
              </p>
            ),
          )}
        </dd>
      </div>
    ))}
  </dl>
);

/** A note that points at a mark, as nothing else says that it can be pressed. */
const Hint = ({ children }: { children: ReactNode }) => (
  <span className="map-hint" aria-hidden>
    <span>{children}</span>
    <svg viewBox="0 0 24 60">
      <path d="M2 6C12 7 17 22 12 52M4 43 12 53 18 42" />
    </svg>
  </span>
);

const Cross = () => (
  <svg viewBox="0 0 30 30" aria-hidden>
    <path d="M5 5 25 25M25 5 5 25" />
  </svg>
);
/** Marks the month that someone maxed in. */
function MaxCape() {
  const id = use(IconIds)?.("Max cape");
  return <Sprite key={id} id={id} fallback={Cross} />;
}

function Stop({
  month,
  first,
  view,
}: {
  month: Month;
  /** Whether it is where the path begins. */
  first: boolean;
  view: (highlight: Highlight) => void;
}) {
  const [open, setOpen] = useState(false);
  const { gains, capes, pictured, highlights, quests, items } = month;
  const { days, deaths, gaps, maxed } = month;
  const name = monthName(month.month + "-01");
  const milestones = highlights.filter(({ shot }) => shot.kind === "level");
  const levels = [
    ...gains
      // Those have their cape.
      .filter(({ to }) => to !== 99)
      .filter(
        ({ skill }, i) =>
          i < 3 || milestones.some(({ shot }) => shot.title === skill),
      )
      .map(({ skill, to }) => `${to} ${skill}`),
    // Such as a combat level.
    ...titles(milestones.filter(({ shot }) => skillLevel(shot) === undefined)),
  ];
  const others = highlights.filter(
    ({ shot }) =>
      !["level", "maxed"].includes(shot.kind) &&
      !isQuest(shot) &&
      !isItem(shot),
  );
  return (
    <li className="map-stop">
      <Trail />
      <Tooltip>
        <TooltipTrigger
          className="map-mark"
          data-maxed={maxed || undefined}
          aria-label={`${name}, day by day${maxed ? ", maxed" : ""}`}
          aria-expanded={open}
          onClick={({ currentTarget }) => {
            setOpen(!open);
            if (maxed) shootConfetti(currentTarget);
          }}
        >
          {maxed ? <MaxCape /> : <Cross />}
          {maxed ? (
            <Hint>
              <b>Maxed!</b>
            </Hint>
          ) : (
            first && (
              <Hint>
                <img src="/vault.svg" alt="" />
                <b>
                  Treasure
                  <br />
                  here!
                </b>
              </Hint>
            )
          )}
        </TooltipTrigger>
        <TooltipContent variant="interface" className="map-about">
          <span>{name}</span>
          <span>{open ? "Hide the days" : "Day by day"}</span>
        </TooltipContent>
      </Tooltip>
      <div className="map-photos" data-count={pictured.length}>
        {pictured.map((highlight) => (
          <Photo key={highlight.shot.id} highlight={highlight} view={view} />
        ))}
      </div>
      <div className="map-text">
        <h3>{name}</h3>
        {items.length > 0 && (
          <ul className="map-icons">
            {items.map((highlight) => (
              <li key={highlight.shot.id}>
                <ItemIcon of={highlight} view={view} />
              </li>
            ))}
          </ul>
        )}
        {capes.length > 0 && (
          <ul className="map-capes">
            {capes.map((highlight) => (
              <li key={highlight.shot.id}>
                <Pointable of={highlight} view={view} className="map-cape">
                  <Named of={highlight} />
                </Pointable>
                {highlight.since && (
                  <small>{between(highlight, shortDay)}</small>
                )}
              </li>
            ))}
          </ul>
        )}
        {[levels, titles(quests), titles(others)].map(
          (line, i) =>
            line.length > 0 && (
              <p key={i}>
                {line.map((text, i) => (
                  <Fragment key={text}>
                    <span>
                      {text}
                      {i < line.length - 1 && ","}
                    </span>{" "}
                  </Fragment>
                ))}
              </p>
            ),
        )}
        <p className="map-count">
          {days.length
            ? `${days.length} ${days.length === 1 ? "day" : "days"}`
            : "No screenshots"}
          {deaths > 0 && `, ${deathCount(deaths)}`}
        </p>
        {gaps.map(({ from, to }) => (
          <p key={from} className="map-count">
            No screenshots {dayName(from)} to {dayName(to)}
          </p>
        ))}
      </div>
      {open && days.length > 0 && <Days month={month} />}
    </li>
  );
}

/** The months as stops on a treasure map, the first at the top. */
export const TreasureMap = memo(function TreasureMap({
  timeline,
  view,
}: {
  timeline: Timeline;
  view: (highlight: Highlight) => void;
}) {
  return (
    <ol className="map parchment" aria-label="Month by month">
      {timeline.parts.map((part, i) =>
        "gap" in part ? (
          <li key={part.gap.from} className="map-gap">
            {fmt(part.gap.days)} days later
          </li>
        ) : (
          <Stop
            key={part.month.month}
            month={part.month}
            first={i === 0}
            view={view}
          />
        ),
      )}
    </ol>
  );
});
