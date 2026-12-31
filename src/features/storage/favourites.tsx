import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import type { Supply } from "../tidy/tidy";
import type { Item } from "./data";
import type { MissingPiece } from "./house-sets";

/** An item, wherever it is stored. The name is kept to show it when it is not. */
type Favourite = MissingPiece;
/** Each character's favourites. */
type Saved<T> = Record<string, T[]>;

// Where favourites are kept: this browser, until the site has a database.
// Only read, write and subscribe need to change to move them.
const itemsKey = "osrskit:favourites";
const placesKey = "osrskit:favourite-places";
const suppliesKey = "osrskit:supplies";
const listeners = new Set<() => void>();
const read = (storageKey: string) => {
  try {
    return localStorage.getItem(storageKey) ?? "{}";
  } catch {
    return "{}";
  }
};
function write<T>(storageKey: string, saved: Saved<T>) {
  localStorage.setItem(storageKey, JSON.stringify(saved));
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  // Fired for changes made in other tabs.
  addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    removeEventListener("storage", listener);
  };
}
function parse<T>(text: string): Saved<T> {
  try {
    return JSON.parse(text) ?? {};
  } catch {
    return {};
  }
}

/** Some items are only known by name. */
const favouriteKey = ({ id, name }: Favourite) => id || name;
export const itemKey = (item: Item | MissingPiece) =>
  "id" in item ? favouriteKey(item) : item.item_id || item.item_name;

/** A character's favourites of one kind, in the order they were added. */
function useSaved<T>(
  storageKey: string,
  character: string,
  keyOf: (favourite: T) => string,
) {
  const text = useSyncExternalStore(
    subscribe,
    () => read(storageKey),
    () => "{}",
  );
  return useMemo(() => {
    const list = parse<T>(text)[character] ?? [];
    const keys = new Set(list.map(keyOf));
    return {
      list,
      has: (favourite: T) => keys.has(keyOf(favourite)),
      /** Changes one that is there already. */
      update(favourite: T) {
        const saved = parse<T>(read(storageKey));
        write(storageKey, {
          ...saved,
          [character]: (saved[character] ?? []).map((other) =>
            keyOf(other) === keyOf(favourite) ? favourite : other,
          ),
        });
      },
      toggle(favourite: T) {
        const saved = parse<T>(read(storageKey));
        const current = saved[character] ?? [];
        const others = current.filter(
          (other) => keyOf(other) !== keyOf(favourite),
        );
        write(storageKey, {
          ...saved,
          [character]:
            others.length < current.length ? others : [...current, favourite],
        });
      },
    };
  }, [storageKey, text, character, keyOf]);
}

export const useFavourites = (character = "") =>
  useSaved(itemsKey, character, favouriteKey);

/** A storage category, or one location in it. */
export type Place = { category: string; name?: string };

/** Boats are kept by number, as they can be renamed. */
export const placeKey = ({ category, name }: Place) =>
  name === undefined
    ? category
    : category + "/" + (category === "sailing" ? name.split(" · ")[0] : name);
export function parsePlace(key: string): Place {
  const at = key.indexOf("/");
  return at < 0
    ? { category: key }
    : { category: key.slice(0, at), name: key.slice(at + 1) };
}

/** Gives a character that was just named what was saved without a name. */
export function copyFavourites(name: string) {
  for (const key of [itemsKey, placesKey, suppliesKey]) {
    const saved = parse<unknown>(read(key));
    if (saved[""]?.length && !saved[name]?.length)
      write(key, { ...saved, [name]: saved[""] });
  }
}

const samePlace = (key: string) => key;
/** Favourite categories and locations, as their `placeKey`. */
export const useFavouritePlaces = (character = "") =>
  useSaved(placesKey, character, samePlace);

const supplyName = ({ name }: Supply) => name;
/** What a character takes on trips, which `src/features/tidy/tidy.ts` counts. */
export const useSupplies = (character = "") =>
  useSaved(suppliesKey, character, supplyName);

/** What a right-click on an item needs to know. Goes on the item's button. */
export const itemData = (item: Item | MissingPiece) => ({
  "data-item-id": "id" in item ? item.id : item.item_id,
  "data-item-name": "id" in item ? item.name : item.item_name,
});

/** What a right-click on a sidebar entry needs to know. */
export const placeData = (key: string, label: string) => ({
  "data-place": key,
  "data-place-label": label,
});

/** The in-game right-click menu, for the elements `find` recognises. */
function FavouriteMenu<T>({
  find,
  favourites,
  children,
}: {
  /** Reads what was clicked, if it can be a favourite. */
  find: (element: Element) => { favourite: T; label: string } | undefined;
  favourites: { has: (item: T) => boolean; toggle: (item: T) => void };
  children: ReactNode;
}) {
  const [target, setTarget] = useState<ReturnType<typeof find>>();
  const [open, setOpen] = useState(false);
  const aim = (element: EventTarget) => {
    const found = find(element as Element);
    setTarget(found);
    return found;
  };
  return (
    <ContextMenu
      open={open}
      onOpenChange={(open) => setOpen(open && target !== undefined)}
    >
      <ContextMenuTrigger
        // A long press opens the menu on touch screens.
        onTouchStartCapture={(event) => aim(event.target)}
        onContextMenuCapture={(event) => {
          // Anywhere else, leave the browser's own menu alone.
          if (!aim(event.target)) event.stopPropagation();
        }}
      >
        {children}
      </ContextMenuTrigger>
      {target && (
        <ContextMenuContent>
          <ContextMenuItem
            target={target.label}
            onClick={() => favourites.toggle(target.favourite)}
          >
            {favourites.has(target.favourite)
              ? "Remove from favourites"
              : "Add to favourites"}
          </ContextMenuItem>
          <ContextMenuItem>Cancel</ContextMenuItem>
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}

function findItem(element: Element) {
  const button = element.closest<HTMLElement>("[data-item-name]");
  const { itemId: id = "", itemName: name } = button?.dataset ?? {};
  return name ? { favourite: { id, name }, label: name } : undefined;
}
/** Gives the items inside it a menu to add them to the favourites. */
export function ItemMenu({
  character,
  children,
}: {
  character?: string;
  children: ReactNode;
}) {
  return (
    <FavouriteMenu find={findItem} favourites={useFavourites(character)}>
      {children}
    </FavouriteMenu>
  );
}

function findPlace(element: Element) {
  const entry = element.closest<HTMLElement>("[data-place]");
  const { place, placeLabel = "" } = entry?.dataset ?? {};
  return place ? { favourite: place, label: placeLabel } : undefined;
}
/** The same for the categories and locations inside it. */
export function PlaceMenu({
  character,
  children,
}: {
  character?: string;
  children: ReactNode;
}) {
  return (
    <FavouriteMenu find={findPlace} favourites={useFavouritePlaces(character)}>
      {children}
    </FavouriteMenu>
  );
}
