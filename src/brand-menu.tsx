import { Menu } from "@base-ui/react/menu";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const pages = [
  { to: "/faq", label: "FAQ" },
  { to: "/credits", label: "Credits" },
] as const;

/** public/vault.svg in two parts, so that its lid can open. */
const Chest = () => (
  <svg viewBox="0 0 36 32" shapeRendering="crispEdges" aria-hidden>
    <g className="chest-inside">
      <path fill="#100c07" d="M3 7h30v7H3z" />
      <path fill="#ab6619" d="M6 11h24v3H6z" />
      <path fill="#ffc02a" d="M8 10h6v2H8zM16 9h5v3h-5zM23 10h5v2h-5z" />
      <path fill="#fff59b" d="M9 10h2v1H9zM17 9h2v1h-2zM25 10h2v1h-2z" />
    </g>
    <g className="chest-lid">
      <path fill="#100c07" d="M5 3h26v2h2v2h2v7H1V7h2V5h2z" />
      <path fill="#71320f" d="M5 7h2V5h22v2h2v2h2v4H3V9h2z" />
      <path fill="#ae511b" d="M5 8h26v3H5z" />
      <path fill="#ea8233" d="M7 6h22v2H7zM4 9h26v1H4z" />
      <path fill="#44230c" d="M6 5h6v8H6zM24 5h6v8h-6z" />
      <path fill="#ab6619" d="M7 5h4v8H7zM25 5h4v8h-4z" />
      <path fill="#ffc333" d="M7 5h3v8H7zM25 5h3v8h-3z" />
      <path fill="#ffef8e" d="M7 6h3v3H7zM25 6h3v3h-3z" />
    </g>
    <path fill="#100c07" d="M1 13h34v15h-2v2H3v-2H1z" />
    <path fill="#71320f" d="M3 17h30v11H3z" />
    <path fill="#ae511b" d="M3 18h30v4H3zM3 23h30v2H3z" />
    <path fill="#ea8233" d="M4 18h28v1H4z" />
    <path fill="#44230c" d="M6 13h6v15H6zM24 13h6v15h-6z" />
    <path
      fill="#ab6619"
      d="M7 13h4v15H7zM25 13h4v15h-4zM3 13h30v3H3zM3 26h30v2H3z"
    />
    <path
      fill="#ffc333"
      d="M7 16h3v11H7zM25 16h3v11h-3zM3 13h30v2H3zM3 26h30v1H3z"
    />
    <path fill="#ffef8e" d="M3 13h30v1H3zM7 17h2v7H7zM25 17h2v7h-2z" />
    <path fill="#261407" d="M13 12h10v9h-2v2h-6v-2h-2z" />
    <path fill="#ffc02a" d="M14 13h8v7h-2v2h-4v-2h-2z" />
    <path fill="#fff59b" d="M14 13h8v2h-6v4h-2z" />
    <path fill="#341b0d" d="M17 15h3v3h-1v2h-2z" />
  </svg>
);

/** The site's chest, which opens into the pages that are about the site. */
export function BrandMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="brand osrs-text-bold">
        <Chest />
        OSRSKit
        <ChevronDown className="brand-arrow" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="brand-menu">
        {pages.map(({ to, label }) => (
          <Menu.LinkItem
            key={to}
            className="osrs-window-menu-item"
            closeOnClick
            render={<Link to={to} />}
          >
            {label}
          </Menu.LinkItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
