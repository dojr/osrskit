import { createContext, use, type ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Sprite } from "./storage";
import { coins, itemTier, type Highlight } from "./timeline";

/** Finds the ID of an item's icon by its name, once they are known. */
export const IconIds = createContext<
  ((name: string) => string | undefined) | undefined
>(undefined);

const Nothing = () => null;

/** What to call something. Items have their icon and what they are worth. */
export function Named({ of: { title, item, value } }: { of: Highlight }) {
  const iconIds = use(IconIds);
  if (!item) return title;
  const iconId = iconIds?.(item);
  return (
    <span className="item" data-tier={value && itemTier(value)}>
      <Sprite key={iconId} id={iconId} fallback={Nothing} />
      <span>
        {title}
        {value && (
          <>
            {" "}
            <b>({coins(value)})</b>
          </>
        )}
      </span>
    </span>
  );
}

const fullDay = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

/** Something on the map, which says what it is when it is pointed at. */
export function Pointable({
  of,
  view,
  className,
  label,
  children,
}: {
  of: Highlight;
  view: (highlight: Highlight) => void;
  className: string;
  /** Whether it has no text of its own. */
  label?: boolean;
  children: ReactNode;
}) {
  const { shot, title, value } = of;
  const worth = value && coins(value);
  const date = fullDay.format(new Date(shot.taken + "Z"));
  return (
    <Tooltip>
      <TooltipTrigger
        className={className}
        aria-label={
          label ? [title, worth, date].filter(Boolean).join(", ") : undefined
        }
        // Nothing can be pointed at on phones, but the picture says it all too.
        onClick={shot.read && (() => view(of))}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent variant="interface" className="map-about">
        <span className="item" data-tier={value && itemTier(value)}>
          {title}
        </span>
        {worth && <span>{worth}</span>}
        <span>{date}</span>
      </TooltipContent>
    </Tooltip>
  );
}

/** An item without its name. */
export function ItemIcon({
  of,
  view,
}: {
  of: Highlight;
  view: (highlight: Highlight) => void;
}) {
  const iconIds = use(IconIds);
  return (
    <Pointable of={of} view={view} className="item-icon" label>
      {iconIds && <Sprite id={of.item && iconIds(of.item)} />}
    </Pointable>
  );
}
