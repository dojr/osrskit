import { Link } from "@tanstack/react-router";
import { useMemo, type ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { PlannerSearch } from "../../routes/planner";
import { fmt } from "../storage/storage";
import type { AccountFacts } from "./account-facts";
import type { Answers } from "./answers";
import { todoFor } from "./items-tab";
import type { Planner, Setup } from "./planner";
import { compareRoutes, type Route, type RouteId } from "./routes";
import { cellsOf, Slots } from "./slots";
import { bagSize, inventorySize } from "./storage-rules";
import { inventory, lootingBag } from "./storages";
import { linesFor, listed, roundHours, some, timeText } from "./use-details";

const names: Record<RouteId, string> = {
  now: "Go now",
  pile: "Go now with a deathpile",
  balanced: "Balanced",
  full: "Full prep",
};
const about: Record<RouteId, string> = {
  now: "Without using anything up first.",
  pile: "Everything else stays in a pile, and you're back at it every trip.",
  balanced:
    "Only quick prep that frees a slot and needs nothing you don't have.",
  full: "Uses up everything you chose, as far as you can.",
};

/** How a route compares with leaving right away. */
function verdict({ hours }: Route, now: Route) {
  if (hours.total === undefined || now.hours.total === undefined) return;
  // Of what the cards show, so that it adds up.
  const more = roundHours(hours.total) - roundHours(now.hours.total);
  const open = hours.unknown.length > 0;
  if (more > 0)
    return `Takes ${open ? "at least" : "about"} ${timeText(more)} longer than going now.`;
  return (
    (more
      ? `Saves about ${timeText(-more)}.`
      : "Takes about as long as going now.") +
    (open ? " Some of the prep isn't in that, as its time isn't known." : "")
  );
}

function Card({
  route,
  now,
  search,
  shown,
}: {
  route: Route;
  now: Route;
  search: PlannerSearch;
  shown: boolean;
}) {
  const { id, hours, trip, experience, suggested, prep, short } = route;
  const { room } = suggested;
  const rows: [string, ReactNode][] = [
    ...(hours.total !== undefined
      ? [
          [
            "In all",
            (hours.unknown.length ? "over " : "about ") + timeText(hours.total),
          ] as [string, ReactNode],
        ]
      : []),
    [
      "Prep",
      !prep.length
        ? "None"
        : hours.prep
          ? (hours.unknown.length ? "over " : "") + timeText(hours.prep)
          : "Not known",
    ],
    ...(hours.grind !== undefined
      ? [["Grind", timeText(hours.grind)] as [string, ReactNode]]
      : []),
    ...(hours.between
      ? [["Between trips", timeText(hours.between)] as [string, ReactNode]]
      : []),
    ...(trip
      ? [
          [
            "Trips",
            (trip.count ? fmt(trip.count) + " × " : "") +
              timeText(trip.minutes / 60),
          ] as [string, ReactNode],
        ]
      : []),
    ["Free slots", room.now < 0 ? `${-room.now} too few` : room.now],
  ];
  const line = route === now ? undefined : verdict(route, now);
  return (
    <li className="planner-route" data-shown={shown || undefined}>
      <h2 className="osrs-text-bold">{names[id]}</h2>
      <p>{about[id]}</p>
      <dl>
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {line && <p>{line}</p>}
      {experience.length > 0 && (
        <p>
          Gives{" "}
          {listed.format(
            experience.map(({ skill, amount }) => `${fmt(amount)} ${skill} XP`),
          )}
          .
        </p>
      )}
      {short.length > 0 && (
        <p>
          All trips together need{" "}
          {listed.format(
            short.map(({ name, quantity }) => `${fmt(quantity)} more ${name}`),
          )}
          .
        </p>
      )}
      <Link
        className={buttonVariants({ size: "sm" })}
        to="/planner"
        search={{ ...search, route: id === "now" ? undefined : id }}
        replace
        aria-current={shown || undefined}
      >
        {shown ? "Shown below" : "Show"}
      </Link>
    </li>
  );
}

/** Compares going now with using things up first. */
export function RoutesTab({
  planner,
  setup,
  account,
  answers,
  search,
}: {
  planner: Planner;
  setup: Setup;
  account?: AccountFacts;
  answers: Answers;
  search: PlannerSearch;
}) {
  const { routes, waiting } = useMemo(
    () => compareRoutes({ planner, setup, account, answers }),
    [planner, setup, account, answers],
  );
  const [now] = routes;
  // The one in the address may be gone after another answer.
  const shown = routes.find(({ id }) => id === search.route) ?? now;
  const { suggested, storages, prep } = shown;
  const own = answers.activities?.[setup.activity] ?? {};
  const unsaid = [
    ...(setup.kills ? [] : ["how many you want to kill"]),
    ...(own.tripMinutes ? [] : ["how long a trip is"]),
    ...(own.restockMinutes && !own.restockTrips
      ? ["how many trips a restock lasts"]
      : []),
    ...(own.restockTrips && own.restockMinutes === undefined
      ? ["how long a restock is"]
      : []),
    ...(setup.styles ? [] : ["which styles you use"]),
  ];
  const todo = todoFor(suggested);
  return (
    <ScrollArea className="pane-scroll">
      {unsaid.length > 0 && (
        <p className="planner-note">
          Say {listed.format(unsaid)} under{" "}
          <Link to="/planner" search={{ ...search, tab: undefined }}>
            1. Goal
          </Link>{" "}
          to compare all of it.
        </p>
      )}
      <ul className="planner-routes">
        {routes.map((route) => (
          <Card
            key={route.id}
            route={route}
            now={now}
            search={search}
            shown={route === shown}
          />
        ))}
      </ul>
      {routes.every(({ id }) => id === "now" || id === "pile") && (
        <p className="planner-note">
          There's nothing to prepare yet. Choose Use up for something under{" "}
          <Link to="/planner" search={{ ...search, tab: "items" }}>
            3. Items
          </Link>{" "}
          to compare that.
        </p>
      )}
      <div className="planner-items">
        <div className="planner-grids">
          <Slots
            title="Inventory"
            cells={cellsOf(inventory, suggested, storages)}
            size={inventorySize}
          />
          <Slots
            title="Looting bag"
            cells={cellsOf(lootingBag, suggested, storages)}
            size={bagSize}
          />
          <p className="planner-key">
            <span data-kind="setup">Setup and potions</span>
          </p>
        </div>
        <div className="planner-questions">
          {prep.length > 0 && (
            <section>
              <h2 className="log-title osrs-text-bold">Use up first</h2>
              <ul className="planner-todo">
                {prep.map(({ id, name, use }) => (
                  <li key={id}>
                    <h3>{some(use.uses, name)}</h3>
                    <p>{use.name}.</p>
                    {linesFor(use, use.uses).map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {todo.length > 0 && (
            <section>
              <h2 className="log-title osrs-text-bold">Before you go</h2>
              <ul className="planner-todo">
                {todo.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </section>
          )}
          {waiting.length > 0 && (
            <section>
              <h2 className="log-title osrs-text-bold">Not in any route</h2>
              <ul className="planner-todo">
                {waiting.map(({ id, name, use }) => (
                  <li key={id}>
                    {name}:{" "}
                    {use
                      ? `${use.name.toLowerCase()} needs ${listed.format(use.locked)}.`
                      : "choose how to use it up under 3. Items."}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </ScrollArea>
  );
}
