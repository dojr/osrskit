import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Sailboat } from "lucide-react";
import { useState } from "react";
import { ItemSlot } from "@/components/ui/item-slot";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ships, type Item } from "../data.server";
import type { MissingPiece } from "../house-sets";
import { shipIcon } from "../ship-icons";
import { OptionSelect, PaneHeading, Panes, Shell } from "../shell";
import { ItemMenu } from "../favourites";
import { age, fmt, ItemGrid, Sprite } from "../storage";
import "../storage-log.css";
import "../ships.css";

const loadShips = createServerFn({ method: "GET" }).handler(() => ships());

export const Route = createFileRoute("/ships")({
  validateSearch: (search: Record<string, unknown>): { ship?: number } => ({
    ship: Number(search.ship) || undefined,
  }),
  head: () => ({ meta: [{ title: "Ships | OSRSKit" }] }),
  loader: () => loadShips(),
  component: Ships,
  errorComponent: () => (
    <Shell title="Ships" closable>
      <div className="empty" role="alert">
        Could not load your ships. Place a valid plugin export at
        data/storage.json and reload.
      </div>
    </Shell>
  ),
});

type Ship = Awaited<ReturnType<typeof ships>>["ships"][number];
const shipName = (ship: Ship) => ship.name ?? "Boat " + ship.slot;

/** Docks the plugin has no name for are exported by number. */
function portLabel(port?: string) {
  // Not a dock: the value a boat gets when its owner teleports off it at sea.
  if (port === "Port #253") return "Left at sea";
  return !port || port.startsWith("Port #") ? "Unknown" : port;
}

function Part({
  name,
  label,
  count = 1,
}: {
  name: string;
  label?: string;
  count?: number;
}) {
  return (
    <li>
      <ItemSlot>
        <Sprite id={shipIcon(name)} fallback={Sailboat} />
      </ItemSlot>
      <span>
        {label && <small>{label}</small>}
        <b>{name}</b>
        {count > 1 && " × " + count}
      </span>
    </li>
  );
}

function ShipDetails({
  character,
  ship,
  now,
}: {
  character?: string;
  ship: Ship;
  now: number;
}) {
  const [item, inspect] = useState<Item | MissingPiece>();
  const parts = (
    [
      ["Hull", ship.hull],
      ["Keel", ship.keel],
      ["Mast and sails", ship.sail],
      ["Helm", ship.steering],
      ["Trim", ship.trim],
      ["Flag", ship.flag],
      ["Brazier", ship.brazier],
    ] as const
  ).flatMap(([label, name]) => (name ? [{ label, name }] : []));
  const facilities = new Map<string, number>();
  for (const { name } of ship.facilities)
    facilities.set(name, (facilities.get(name) ?? 0) + 1);
  const { cargo, storage } = ship;
  return (
    <>
      <PaneHeading
        title={shipName(ship)}
        stats={[
          ["Type", ship.type ?? "Unknown"],
          ["Port", portLabel(ship.port)],
          ["Hitpoints", fmt(ship.hp) + "/" + fmt(ship.maxHp)],
        ]}
      />
      <ScrollArea className="pane-scroll">
        <section>
          <h2 className="log-title osrs-text-bold">
            Facilities <b>{ship.facilities.length}</b>
          </h2>
          {facilities.size ? (
            <ul className="ship-parts">
              {[...facilities].map(([name, count]) => (
                <Part key={name} name={name} count={count} />
              ))}
            </ul>
          ) : (
            <p className="ship-empty">None installed</p>
          )}
        </section>
        <section>
          <h2 className="log-title osrs-text-bold">Parts</h2>
          {parts.length ? (
            <ul className="ship-parts">
              {parts.map((part) => (
                <Part key={part.label} {...part} />
              ))}
            </ul>
          ) : (
            <p className="ship-empty">Nothing recorded</p>
          )}
        </section>
        <section>
          <h2 className="log-title osrs-text-bold">
            <Link
              to="/storage-log"
              search={{
                source: "osrskit",
                category: storage.category,
                location: storage.name,
              }}
              title="Open in the Storage Log"
            >
              Cargo hold
            </Link>
            {cargo.length > 0 && <b>{cargo.length}</b>}
          </h2>
          {cargo.length ? (
            <ItemMenu character={character}>
              <ItemGrid items={cargo} inspect={inspect} />
            </ItemMenu>
          ) : (
            <p className="ship-empty">
              {storage.observed ? "Empty" : "Nothing recorded"}
            </p>
          )}
        </section>
      </ScrollArea>
      <div className="log-detail">
        {item && !("id" in item) ? (
          <span>
            <b>{item.item_name}</b> × {fmt(item.quantity)}
          </span>
        ) : (
          <span>
            {cargo.length
              ? "Select an item in the cargo hold to see its quantity."
              : "Open the cargo hold in game to record it."}
          </span>
        )}
        {storage.updated && (
          <span>Cargo updated {age(storage.updated, now)}</span>
        )}
      </div>
    </>
  );
}

function Ships() {
  const { character, ships, now, modified } = Route.useLoaderData();
  const { ship: slot } = Route.useSearch();
  const navigate = Route.useNavigate();
  const selected = ships.find((ship) => ship.slot === slot) ?? ships[0];
  return (
    <Shell
      title={"Ships" + (character ? " - " + character : "")}
      closable
      source={"Plugin export · " + modified}
    >
      {selected ? (
        <Panes
          label="Ships"
          list={
            <div className="osrs-list">
              {ships.map((ship) => (
                <Link
                  key={ship.slot}
                  className="osrs-list-item"
                  to="/ships"
                  search={{ ship: ship.slot }}
                  activeOptions={{ exact: true }}
                  aria-current={ship === selected ? "page" : undefined}
                  data-selected={ship === selected || undefined}
                >
                  {shipName(ship)}
                </Link>
              ))}
            </div>
          }
          picker={
            <OptionSelect
              className="pane-picker"
              label="Ship"
              options={ships.map((ship) => ({
                value: String(ship.slot),
                label: shipName(ship),
              }))}
              value={String(selected.slot)}
              onChange={(value) =>
                navigate({ search: { ship: Number(value) } })
              }
            />
          }
        >
          <ShipDetails
            key={selected.slot}
            character={character}
            ship={selected}
            now={now}
          />
        </Panes>
      ) : (
        <div className="empty">No ships recorded</div>
      )}
    </Shell>
  );
}
