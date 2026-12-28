import { createFileRoute, Link } from "@tanstack/react-router";
import { Sailboat } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { optionalStringParam } from "../shared/schemas";
import { ItemSlot } from "@/components/ui/item-slot";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Item, Snapshot } from "../features/storage/data";
import { ExportPage } from "../features/storage/export-page";
import type { MissingPiece } from "../features/storage/house-sets";
import { loadPreview, shareMeta } from "../features/sharing/shares";
import { shipIcon } from "../shared/ship-icons";
import { OptionSelect, PaneHeading, Panes, Shell } from "../shared/shell";
import { ItemMenu } from "../features/storage/favourites";
import { currentItem, fmt, ItemGrid, Sprite } from "../features/storage/storage";
import { RelativeAge } from "../shared/relative-time";
import "../features/storage/storage-log.css";
import "../shared/ships.css";

const shipsSearchSchema = z.object({
  ship: z.coerce
    .number()
    .refine((n) => Number.isFinite(n) && n !== 0)
    .optional()
    .catch(undefined),
  share: optionalStringParam,
});
export const Route = createFileRoute("/ships")({
  validateSearch: shipsSearchSchema,
  loaderDeps: ({ search: { share } }) => ({ share }),
  loader: ({ deps }) => loadPreview(deps.share),
  // A link's preview never changes.
  staleTime: Infinity,
  head: ({ match, loaderData }) => ({
    meta: [
      { title: "Ships | OSRSKit" },
      ...shareMeta(match.search.share, loaderData),
    ],
  }),
  component: () => (
    <ExportPage title="Ships" closable>
      {(data) => <Ships {...data} />}
    </ExportPage>
  ),
});

type Ship = Snapshot["ships"][number];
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

function ShipDetails({ character, ship }: { character?: string; ship: Ship }) {
  const { share } = Route.useSearch();
  const [picked, inspect] = useState<Item | MissingPiece>();
  const item = currentItem(picked, ship.cargo);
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
                category: storage.category,
                location: storage.name,
                share,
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
          <span>
            Cargo updated <RelativeAge updated={storage.updated} />
          </span>
        )}
      </div>
    </>
  );
}

function Ships({ character, ships }: Snapshot) {
  const { ship: slot, share } = Route.useSearch();
  const navigate = Route.useNavigate();
  const selected = ships.find((ship) => ship.slot === slot) ?? ships[0];
  return (
    <Shell
      title={"Ships" + (character ? " - " + character : "")}
      closable
      fromExport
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
                  search={{ ship: ship.slot, share }}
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
                navigate({ search: { ship: Number(value), share } })
              }
            />
          }
        >
          <ShipDetails
            key={selected.slot}
            character={character}
            ship={selected}
          />
        </Panes>
      ) : (
        <div className="empty">
          {share ? "No ships in this shared copy" : "No ships recorded"}
        </div>
      )}
    </Shell>
  );
}
