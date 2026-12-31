import { memo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useLookups } from "../../shared/prices";
import { itemData } from "../storage/favourites";
import { categoryInfo, fmt, Sprite } from "../storage/storage";
import { storageIcons } from "../storage/storage-icons";

export type Row = {
  id: number;
  name: string;
  category: string;
  /** Where it is, or what became of it. */
  note: string;
  quantity: string;
  value: number;
};

/** Names the first few, as an item can be spread over dozens. */
export function placeNames(names: string[]) {
  const shown = names.length > 3 ? names.slice(0, 2) : names;
  const more = names.length - shown.length;
  return shown.join(", ") + (more ? " and " + more + " more" : "");
}

/** A heading with how many things are under it. */
export const Title = ({
  children,
  count,
}: {
  children: string;
  count: number;
}) => (
  <h2 className="log-title osrs-text-bold">
    {children} <b>{fmt(count)}</b>
  </h2>
);

const shownAtOnce = 60;
/** Items with their quantity and value, two to a row where there is room. */
export const ItemList = memo(function ItemList({
  rows,
  tone,
}: {
  rows: Row[];
  tone?: "gain" | "loss";
}) {
  const [shown, setShown] = useState(shownAtOnce);
  // For icons of what is only known by name.
  const { data: lookups } = useLookups();
  return (
    <>
      <div className="history-list">
        {rows
          .slice(0, shown)
          .map(({ id, name, category, note, quantity, value }) => {
            const itemId = id ? String(id) : "";
            return (
              <div
                className="history-row"
                key={name}
                {...itemData({ id: itemId, name })}
              >
                <span className="potion-icon">
                  <Sprite
                    id={
                      itemId ||
                      storageIcons.get(name) ||
                      lookups?.prices.id(name)
                    }
                    fallback={categoryInfo(category)[1]}
                  />
                </span>
                <span className="history-item">
                  <b>{name}</b>
                  <span>{note}</span>
                </span>
                <span className="history-amount">
                  <b data-tone={tone}>{quantity}</b>
                  {value > 0 && <span>{fmt(value)} GP</span>}
                </span>
              </div>
            );
          })}
      </div>
      {rows.length > shown && (
        <div className="loot-more">
          <Button size="sm" onClick={() => setShown(shown + shownAtOnce)}>
            Show more
          </Button>
        </div>
      )}
    </>
  );
});
