import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { jagexNotice, Shell } from "../shared/shell";
import "../shared/text-page.css";

export const Route = createFileRoute("/credits")({
  head: () => ({ meta: [{ title: "Credits | OSRSKit" }] }),
  component: Credits,
});

const away = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noreferrer">
    {text}
  </a>
);

const credits: { title: string; body: ReactNode }[] = [
  {
    title: "Jagex",
    body: (
      <>
        <p>{jagexNotice}</p>
        <p>
          Old School RuneScape, its artwork, item icons, fonts and names belong
          to Jagex. That includes the game-style windows, buttons and textures
          on this website. Read{" "}
          {away(
            "https://legal.jagex.com/docs/policies/fan-content-policy",
            "Jagex's Fan Content Policy",
          )}
          .
        </p>
      </>
    ),
  },
  {
    title: "OSRS UI by Austin Robinson",
    body: (
      <p>
        The look of this website is built with{" "}
        {away("https://osrsui.com", "OSRS UI")}, made by{" "}
        {away("https://github.com/austinmrobinson", "Austin Robinson")}. The
        code is used under the MIT License, and the game artwork it's traced
        from is Jagex's. OSRS UI in turn credits{" "}
        {away("https://github.com/RuneStar/fonts", "RuneStar")} for the fonts
        (CC0) and{" "}
        {away(
          "https://github.com/melkypie/resource-packs",
          "melkypie's resource packs",
        )}{" "}
        for the sprites.
      </p>
    ),
  },
  {
    title: "RuneLite",
    body: (
      <p>
        Item icons, item names and Grand Exchange guide prices come from{" "}
        {away("https://runelite.net", "RuneLite")}. The STASH unit list and the
        items each unit accepts are based on its{" "}
        {away("https://github.com/runelite/runelite", "source code")}, used
        under the BSD 2-Clause License. OSRSKit isn't made or endorsed by
        RuneLite.
      </p>
    ),
  },
  {
    title: "Dude, Where's My Stuff? by Thource",
    body: (
      <p>
        Some storage icons and STASH unit requirements are based on{" "}
        {away(
          "https://github.com/Thource/dude-wheres-my-stuff",
          "Dude, Where's My Stuff?",
        )}
        , a RuneLite plugin used under the BSD 2-Clause License. The Storage Log
        can also read the CSV files it exports.
      </p>
    ),
  },
  {
    title: "RuneProfile",
    body: (
      <p>
        Character levels, quests, achievement diaries, combat achievements,
        Collection Log and maxing dates come from the public{" "}
        {away("https://runeprofile.com", "RuneProfile")} API, for players who
        use its RuneLite plugin.
      </p>
    ),
  },
  {
    title: "Loot Logger by TheStonedTurtle",
    body: (
      <p>
        The Loot page can read the files saved by{" "}
        {away("https://github.com/TheStonedTurtle/Loot-Logger", "Loot Logger")},
        a RuneLite plugin.
      </p>
    ),
  },
  {
    title: "Old School RuneScape Wiki",
    body: (
      <>
        <p>
          High alch values come from the{" "}
          {away("https://oldschool.runescape.wiki", "OSRS Wiki")}. STASH unit
          requirements are based on its{" "}
          {away("https://oldschool.runescape.wiki/w/STASH", "STASH")} page. The
          Grand Exchange tax and the items without it are from its{" "}
          {away(
            "https://oldschool.runescape.wiki/w/Grand_Exchange",
            "Grand Exchange",
          )}{" "}
          page.
        </p>
        <p>
          The costume sets are adapted from its{" "}
          {away(
            "https://oldschool.runescape.wiki/w/Costume_room",
            "Costume room",
          )}{" "}
          page by OSRS Wiki contributors, used under{" "}
          {away(
            "https://creativecommons.org/licenses/by-nc-sa/3.0/",
            "CC BY-NC-SA 3.0",
          )}
          . Item names were changed to match RuneLite's and some variants were
          grouped together. The adapted list is shared under the same license.
        </p>
        <p>
          The drop rates on the Loot page are adapted from the wiki's drop
          tables, also by OSRS Wiki contributors and under CC BY-NC-SA 3.0. Only
          some drops were kept, and pieces of the same item were grouped
          together. This list is shared under the same license too.
        </p>
      </>
    ),
  },
  {
    title: "Open source software",
    body: (
      <>
        <p>
          This website also uses {away("https://react.dev", "React")},{" "}
          {away("https://tanstack.com", "TanStack")},{" "}
          {away("https://base-ui.com", "Base UI")},{" "}
          {away("https://ui.shadcn.com", "shadcn/ui")},{" "}
          {away("https://tailwindcss.com", "Tailwind CSS")} and{" "}
          {away("https://lucide.dev", "Lucide")} icons. Thank you to everyone
          who makes them.
        </p>
        <p>
          Full license texts: {away("/licenses.txt", "code and data")}
          {/* Only the build makes this list, from what it bundled. */}
          {import.meta.env.PROD && (
            <> and {away("/package-licenses.txt", "software packages")}</>
          )}
          .
        </p>
      </>
    ),
  },
];

function Credits() {
  return (
    <Shell title="Credits" closable>
      <ScrollArea className="pane-scroll">
        <div className="text-page">
          <p>
            OSRSKit is an unofficial fan project. It's built on the work of the
            people below.
          </p>
          {credits.map(({ title, body }) => (
            <section key={title}>
              <h2 className="osrs-text-bold">{title}</h2>
              {body}
            </section>
          ))}
        </div>
      </ScrollArea>
    </Shell>
  );
}
