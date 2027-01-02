import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SearchField } from "@/components/ui/search-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Shortcut } from "@/components/ui/shortcut";
import { Window, WindowClose, WindowHeader } from "@/components/ui/window";
import {
  FileNotice,
  FileStatus,
  ShareNotice,
  ShareStatus,
} from "../features/storage/file-status";
import { AccountButton } from "../features/account/account-button";
import { Chest } from "./logo";
import { PlayersMenu } from "../features/storage/players-menu";

const pages = [
  { to: "/storage-log", label: "Storage Log" },
  { to: "/ships", label: "Ships" },
  { to: "/tidy", label: "Tidy Up" },
  { to: "/history", label: "History" },
  { to: "/loot", label: "Loot" },
  { to: "/timeline", label: "Timeline" },
  { to: "/screenshots", label: "Screenshots" },
  { to: "/character", label: "Character" },
  { to: "/collection-log", label: "Collection Log" },
  { to: "/planner", label: "Planner" },
] as const;
const aboutPages = [
  { to: "/faq", label: "FAQ" },
  { to: "/credits", label: "Credits" },
] as const;

/** Jagex's Fan Content Policy requires this exact wording, in plain sight. */
export const jagexNotice =
  "Created using intellectual property belonging to Jagex Limited under the terms of Jagex's Fan Content Policy. This content is not endorsed by or affiliated with Jagex.";

/** The site's chest, whose lid opens to list every page. */
function PagesMenu({
  share,
  character,
}: {
  share?: string;
  character?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="brand" aria-label="Pages">
        <Chest />
        <ChevronDown className="brand-chevron" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {pages.map(({ to, label }) => (
          <DropdownMenuLinkItem
            key={to}
            render={
              <Link
                to={to}
                search={
                  to === "/storage-log" || to === "/ships" || to === "/tidy"
                    ? { share }
                    : to === "/history" ||
                        to === "/timeline" ||
                        to === "/screenshots" ||
                        to === "/character" ||
                        to === "/collection-log"
                      ? { character }
                      : undefined
                }
                activeOptions={{ exact: true, includeSearch: false }}
              />
            }
          >
            {label}
          </DropdownMenuLinkItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The site bar and the riveted game window every page is drawn in. */
export function Shell({
  title,
  search,
  barStart,
  bar,
  fromExport,
  footer,
  closable,
  windowless,
  className,
  children,
}: {
  title: string;
  search?: ReactNode;
  /** Shown beside the chest menu, at the left end of the site bar. */
  barStart?: ReactNode;
  /** Shown at the right end of the site bar. */
  bar?: ReactNode;
  /** Set when the page shows the open export, to say how current it is. */
  fromExport?: boolean;
  /** Shown under the window, on pages that are not from the export. */
  footer?: ReactNode;
  closable?: boolean;
  /** Leaves out the window, for pages with a look of their own. */
  windowless?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  // Someone's shared export stays open between the pages that show it, and so
  // does whose screenshots they are.
  const { share, character } = useSearch({ strict: false });
  const own = fromExport && !share;
  return (
    <div className={className ? "page " + className : "page"}>
      <header className="page-bar">
        <PagesMenu share={share} character={character} />
        {barStart && <div className="bar-start">{barStart}</div>}
        <div className="bar-end">
          {bar}
          {own && <PlayersMenu />}
          <AccountButton />
        </div>
      </header>
      {fromExport && (share ? <ShareNotice /> : <FileNotice />)}
      <main>
        {windowless ? (
          children
        ) : (
          <Window className="page-window">
            <WindowHeader
              start={search}
              end={
                closable && (
                  <WindowClose
                    onClick={() =>
                      navigate({ to: "/storage-log", search: { share } })
                    }
                  />
                )
              }
            >
              {title}
            </WindowHeader>
            <div className="window-content">{children}</div>
          </Window>
        )}
      </main>
      {fromExport && (share ? <ShareStatus id={share} /> : <FileStatus />)}
      {footer && <footer>{footer}</footer>}
      <nav className="about-links" aria-label="About this site">
        {aboutPages.map(({ to, label }) => (
          <Link key={to} to={to}>
            {label}
          </Link>
        ))}
      </nav>
      <small>{jagexNotice}</small>
    </div>
  );
}

/** The window's search. `/` focuses it and Escape clears it from anywhere. */
export function PageSearch({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      // An open window is in front of the search, and closes with Escape.
      if (e.defaultPrevented || document.querySelector("[role=dialog]")) return;
      if (e.key === "/" && document.activeElement !== input.current) {
        e.preventDefault();
        input.current?.focus();
      }
      // An open menu takes Escape for itself.
      if (e.key === "Escape" && !document.querySelector("[data-popup-open]"))
        change.current("");
    }
    // Capture, so menus are still open when the check above runs.
    document.addEventListener("keydown", shortcut, true);
    return () => document.removeEventListener("keydown", shortcut, true);
  }, []);
  return (
    <SearchField
      ref={input}
      size="sm"
      className="page-search"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      end={
        value ? (
          <button aria-label="Clear search" onClick={() => onChange("")}>
            Clear
          </button>
        ) : (
          <Shortcut>/</Shortcut>
        )
      }
    />
  );
}

export const tabClass = "osrs-tab osrs-framed osrs-text osrs-tab-medium";

export type Option = {
  value: string;
  label: string;
  /** Shown beside the label in the list. */
  note?: ReactNode;
  /** Heading to list the option under. */
  group?: string;
  muted?: boolean;
};

/** Splits options into runs that share a heading. */
export function optionGroups<T extends { group?: string }>(options: T[]) {
  const groups = new Map<string | undefined, T[]>();
  for (const option of options)
    groups.set(option.group, [...(groups.get(option.group) ?? []), option]);
  return [...groups];
}

/** Also stands in for the location list on small screens. */
export function OptionSelect({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(next) => onChange(next ?? "")}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="option-popup">
        {optionGroups(options).map(([group, items]) => (
          <SelectPrimitive.Group key={group ?? ""}>
            {group && (
              <SelectPrimitive.GroupLabel className="option-group">
                {group}
              </SelectPrimitive.GroupLabel>
            )}
            {items.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}
                className={option.muted ? "muted" : undefined}
              >
                {option.note ? (
                  <span className="balance-row">
                    {option.label} <span className="muted">{option.note}</span>
                  </span>
                ) : (
                  option.label
                )}
              </SelectItem>
            ))}
          </SelectPrimitive.Group>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The striped list on the left and the selected entry on the right. */
export function Panes({
  label,
  list,
  picker,
  children,
}: {
  label: string;
  /** Left out when there is only one entry. */
  list?: ReactNode;
  picker?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="panes">
      {list && (
        <ScrollArea className="pane-list" role="navigation" aria-label={label}>
          {/* Resizes the scrollbar when another list takes this one's place. */}
          <ScrollAreaPrimitive.Content style={{ minWidth: 0 }}>
            {list}
          </ScrollAreaPrimitive.Content>
        </ScrollArea>
      )}
      {picker}
      <div className="pane">{children}</div>
    </div>
  );
}

/** An entry's bold name over its orange "Label: value" lines. */
export function PaneHeading({
  title,
  stats,
  tools,
  children,
}: {
  title: string;
  stats: [string, ReactNode][];
  tools?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="pane-heading">
      {tools}
      <h1 className="osrs-text-bold">{title}</h1>
      {stats.map(([name, value]) => (
        <div key={name} aria-live="polite">
          {name}: <b>{value}</b>
        </div>
      ))}
      {children}
    </div>
  );
}
