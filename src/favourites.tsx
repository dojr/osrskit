import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import type { Item } from "./data.server";
import type { MissingPiece } from "./house-sets";

/** An item, wherever it is stored. The name is kept to show it when it is not. */
type Favourite = MissingPiece;
type Saved = Record<string, Favourite[]>;

// Where favourites are kept: this browser, until the site has a database.
// Only read, write and subscribe need to change to move them.
const storageKey = "osrskit:favourites";
const listeners = new Set<() => void>();
const read = () => {
  try {
    return localStorage.getItem(storageKey) ?? "{}";
  } catch {
    return "{}";
  }
};
function write(saved: Saved) {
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
function parse(text: string): Saved {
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

/** A character's favourites, in the order they were added. */
export function useFavourites(character = "") {
  const text = useSyncExternalStore(subscribe, read, () => "{}");
  return useMemo(() => {
    const list = parse(text)[character] ?? [];
    const keys = new Set(list.map(favouriteKey));
    return {
      list,
      has: (key: string) => keys.has(key),
      toggle(item: Favourite) {
        const key = favouriteKey(item);
        const saved = parse(read());
        const current = saved[character] ?? [];
        const others = current.filter((other) => favouriteKey(other) !== key);
        write({
          ...saved,
          [character]:
            others.length < current.length ? others : [...current, item],
        });
      },
    };
  }, [text, character]);
}

/** What a right-click on an item needs to know. Goes on the item's button. */
export const itemData = (item: Item | MissingPiece) => ({
  "data-item-id": "id" in item ? item.id : item.item_id,
  "data-item-name": "id" in item ? item.name : item.item_name,
});

/** Gives the items inside it the in-game right-click menu. */
export function ItemMenu({
  character,
  children,
}: {
  character?: string;
  children: ReactNode;
}) {
  const favourites = useFavourites(character);
  const [target, setTarget] = useState<Favourite>();
  const [open, setOpen] = useState(false);
  const find = (element: EventTarget) => {
    const button = (element as Element).closest<HTMLElement>(
      "[data-item-name]",
    );
    const { itemId: id = "", itemName: name } = button?.dataset ?? {};
    const item = name ? { id, name } : undefined;
    setTarget(item);
    return item;
  };
  return (
    <ContextMenu
      open={open}
      onOpenChange={(open) => setOpen(open && target !== undefined)}
    >
      <ContextMenuTrigger
        // A long press opens the menu on touch screens.
        onTouchStartCapture={(event) => find(event.target)}
        onContextMenuCapture={(event) => {
          // Between items, leave the browser's own menu alone.
          if (!find(event.target)) event.stopPropagation();
        }}
      >
        {children}
      </ContextMenuTrigger>
      {target && (
        <ContextMenuContent>
          <ContextMenuItem
            target={target.name}
            onClick={() => favourites.toggle(target)}
          >
            {favourites.has(favouriteKey(target))
              ? "Remove from favourites"
              : "Add to favourites"}
          </ContextMenuItem>
          <ContextMenuItem>Cancel</ContextMenuItem>
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}
