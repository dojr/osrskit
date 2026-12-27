import { Pause, Play } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { drawOn, readPicture } from "./local-picture";
import { fmt } from "./storage";
import {
  addDays,
  daysBetween,
  levelOn,
  type Highlight,
  type Timeline,
  type TimelineShot,
} from "./timeline";

/** As they are in the game, by row. */
const skillOrder = [
  ...["Attack", "Hitpoints", "Mining", "Strength", "Agility", "Smithing"],
  ...["Defence", "Herblore", "Fishing", "Ranged", "Thieving", "Cooking"],
  ...["Prayer", "Crafting", "Firemaking", "Magic", "Fletching", "Woodcutting"],
  ...["Runecraft", "Slayer", "Farming", "Construction", "Hunter", "Sailing"],
];
const longDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});
const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** How long a day takes, one with a picture, and a stretch with nothing. */
const dayMs = 35;
const sceneMs = 1200;
const gapMs = 500;

const shape = 16 / 9;
/** The latest pictures, as going back and forth asks for the same ones. */
const ready = new Map<TimelineShot, Promise<ImageBitmap>>();
function prepare(shot: TimelineShot) {
  let picture = ready.get(shot);
  ready.delete(shot);
  picture ??= readPicture(shot, 1280, shape);
  ready.set(shot, picture);
  // Asked for again the next time.
  picture.catch(() => ready.delete(shot));
  for (const [old, bitmap] of ready) {
    if (ready.size <= 10) break;
    ready.delete(old);
    bitmap.then(
      (bitmap) => bitmap.close(),
      () => {},
    );
  }
  return picture;
}

/** The picture of a moment. The one before stays until it is there. */
function Stage({ shot, next }: { shot?: TimelineShot; next?: TimelineShot }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (!shot?.read) return setDrawn(false);
    let current = true;
    // Not for each one that is passed on the way to another.
    const timer = setTimeout(
      () =>
        prepare(shot).then(
          (bitmap) => {
            if (!current) return;
            drawOn(ref.current!, bitmap);
            setDrawn(true);
            if (next?.read) void prepare(next).catch(() => {});
          },
          () => current && setDrawn(false),
        ),
      ready.has(shot) ? 0 : 60,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [shot, next]);
  return <canvas ref={ref} width={16} height={9} hidden={!drawn} />;
}

/** Goes through the timeline day by day, like a film. */
export function Replay({
  timeline,
  day,
  setDay,
  view,
  ref,
}: {
  timeline: Timeline;
  day: number;
  setDay: (day: number) => void;
  /** Shows a whole picture. */
  view: (highlight: Highlight) => void;
  ref?: RefObject<HTMLElement | null>;
}) {
  const { start, end, scenes, skills, deaths, activity, gaps } = timeline;
  const [playing, setPlaying] = useState(false);
  const at = scenes.findLastIndex((scene) => scene.day <= day);
  const scene = scenes[at] as (typeof scenes)[number] | undefined;

  const step = useEffectEvent(() => {
    if (day >= end) return setPlaying(false);
    const date = addDays(start, day + 1);
    // Nothing happens in there.
    const gap = gaps.find(({ from, to }) => from <= date && date <= to);
    setDay(gap ? daysBetween(start, gap.to) + 1 : day + 1);
  });
  useEffect(() => {
    if (!playing) return;
    const inGap = gaps.some(({ to }) => addDays(to, 1) === addDays(start, day));
    const timer = setTimeout(
      step,
      scene?.day === day ? sceneMs : inGap ? gapMs : dayMs,
    );
    return () => clearTimeout(timer);
  }, [playing, day, scene, gaps, start]);

  const bars = useMemo(() => {
    const width = Math.max(1, Math.ceil((end + 1) / 120));
    const bars: { from: number; count: number }[] = [];
    for (let from = 0; from <= end; from += width) {
      let count = 0;
      for (let i = from; i < from + width; i++) count += activity.get(i) ?? 0;
      if (count) bars.push({ from, count });
    }
    const most = Math.sqrt(Math.max(...bars.map(({ count }) => count)));
    return { width, bars, most };
  }, [activity, end]);
  const deathsSoFar = useMemo(() => {
    let sum = 0;
    for (const [on, count] of deaths) if (on <= day) sum += count;
    return sum;
  }, [deaths, day]);
  const levels = skillOrder.map((name) => {
    const skill = skills.find((skill) => skill.name === name);
    return {
      name,
      level: skill && levelOn(skill, day),
      up: skill && day > 0 && levelOn(skill, day - 1) !== levelOn(skill, day),
    };
  });
  const maxed = levels.filter(({ level }) => level === 99).length;
  const date = longDate.format(new Date(addDays(start, day)));

  return (
    <section className="replay" ref={ref} aria-label="Replay">
      <div
        className="replay-stage"
        data-plain={!scenes.some(({ shot }) => shot.read) || undefined}
      >
        <Stage shot={scene?.shot} next={scenes[at + 1]?.shot} />
        {scene?.shot.read && (
          <button
            className="replay-view"
            aria-label={"Show the whole picture of " + scene.title}
            onClick={() => {
              setPlaying(false);
              view(scene);
            }}
          />
        )}
        <div className="replay-caption">
          <h2>
            {scene?.title ?? "The beginning"}
            {scene?.detail && <span>{scene.detail}</span>}
          </h2>
          <time dateTime={addDays(start, day)}>{date}</time>
        </div>
      </div>
      <div className="replay-controls">
        <button
          className="replay-play"
          aria-label={playing ? "Pause" : "Play"}
          onClick={() => {
            if (!playing && day >= end) setDay(0);
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        <div className="replay-bar">
          <svg
            viewBox={`0 0 ${end + 1} 52`}
            preserveAspectRatio="none"
            aria-hidden
          >
            {bars.bars.map(({ from, count }) => {
              const height = 4 + (Math.sqrt(count) / bars.most) * 36;
              return (
                <rect
                  key={from}
                  x={from}
                  y={52 - height}
                  width={bars.width * 0.72}
                  height={height}
                />
              );
            })}
          </svg>
          {scenes.map(({ day, shot }) => (
            <i key={shot.id} style={{ left: (day / (end || 1)) * 100 + "%" }} />
          ))}
          <b style={{ left: (day / (end || 1)) * 100 + "%" }} />
          <input
            type="range"
            aria-label="Date"
            aria-valuetext={date}
            min={0}
            max={end}
            value={day}
            onChange={({ target }) => {
              setPlaying(false);
              setDay(Number(target.value));
            }}
          />
        </div>
      </div>
      <div className="replay-ends" aria-hidden>
        <span>{monthYear.format(new Date(start))}</span>
        <span>{monthYear.format(new Date(addDays(start, end)))}</span>
      </div>
      <div className="replay-totals">
        {skills.length > 0 && (
          <span>
            <b>{maxed}</b> {maxed === 1 ? "skill" : "skills"} at 99
          </span>
        )}
        <span>
          <b>{fmt(deathsSoFar)}</b> {deathsSoFar === 1 ? "death" : "deaths"} so
          far
        </span>
      </div>
      {skills.length > 0 && (
        <ul className="replay-skills" aria-label="Levels">
          {levels.map(({ name, level, up }) => (
            <li
              key={name}
              data-level={level === undefined ? "unknown" : level}
              data-up={(up && level !== undefined) || undefined}
            >
              {name}{" "}
              <b>
                {level ?? (
                  <>
                    <span aria-hidden>?</span>
                    <span className="sr-only">not known yet</span>
                  </>
                )}
              </b>
              <i style={{ width: `${((level ?? 0) / 99) * 100}%` }} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
