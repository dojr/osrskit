import { useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  HeadContent,
  Scripts,
  Outlet,
} from "@tanstack/react-router";
import { AccountDialogHost } from "../features/account/account-button";
import { FileDrop } from "../shared/file-drop";
import { getQueryClient } from "../shared/query-client";
import bold12 from "../fonts/runescape-bold-12.woff2";
import plain11 from "../fonts/runescape-plain-11.woff2";
import plain12 from "../fonts/runescape-plain-12.woff2";
import "../style.css";

function RootComponent() {
  const [queryClient] = useState(getQueryClient);
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="osrs osrs-text">
        <QueryClientProvider client={queryClient}>
          <Outlet />
          <FileDrop />
          <AccountDialogHost />
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  );
}

export const Route = createRootRoute({
  // Pages have characters, searches and links to shared exports in their address,
  // which browsers otherwise send along with every request and Cloudflare logs.
  headers: () => ({ "Referrer-Policy": "strict-origin" }),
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
  component: RootComponent,
});
