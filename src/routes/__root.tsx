import {
  createRootRoute,
  HeadContent,
  Scripts,
  Outlet,
} from "@tanstack/react-router";
import { AccountDialog } from "../features/account/account-dialog";
import { FileDrop } from "../shared/file-drop";
import bold12 from "../fonts/runescape-bold-12.woff2";
import plain11 from "../fonts/runescape-plain-11.woff2";
import plain12 from "../fonts/runescape-plain-12.woff2";
import "../style.css";
export const Route = createRootRoute({
  head: () => ({
    links: [
      { rel: "icon", href: "/vault.svg" },
      ...[plain12, bold12, plain11].map((href) => ({
        rel: "preload",
        as: "font",
        type: "font/woff2",
        href,
        // Fonts are always fetched this way, and only a match is reused.
        crossOrigin: "anonymous" as const,
      })),
    ],
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "OSRSKit" },
    ],
  }),
  component: () => (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="osrs osrs-text">
        <Outlet />
        <FileDrop />
        <AccountDialog />
        <Scripts />
      </body>
    </html>
  ),
});
