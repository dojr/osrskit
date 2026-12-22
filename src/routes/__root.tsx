import {
  createRootRoute,
  HeadContent,
  Scripts,
  Outlet,
} from "@tanstack/react-router";
import "../style.css";
export const Route = createRootRoute({
  head: () => ({
    links: [{ rel: "icon", href: "/vault.svg" }],
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Item Vault | OSRSKit" },
    ],
  }),
  component: () => (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="osrs osrs-text">
        <Outlet />
        <Scripts />
      </body>
    </html>
  ),
});
