import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  canFollow,
  canLink,
  onPhone,
  useLinkedFile,
} from "../features/storage/linked-file";
import { Shell } from "../shared/shell";
import "../shared/text-page.css";

export const Route = createFileRoute("/faq")({
  head: () => ({ meta: [{ title: "FAQ | OSRSKit" }] }),
  component: Faq,
});

const browsers = [
  {
    id: "link",
    name: "Chrome, Edge or Opera on a computer",
    updates: "Yes",
    reload:
      "Carries on by itself. If the page says Paused, press Refresh and pick Allow on every visit.",
  },
  {
    id: "follow",
    name: "Firefox on a computer",
    updates: "Yes",
    reload:
      "Carries on by itself after a reload. If you closed the site, choose the folder again.",
  },
  {
    id: "once",
    name: "Safari, browsers built into other apps, and all phones and tablets",
    updates: "No",
    reload: "Shows your last export. Choose it again to see changes.",
  },
];

/** Which row is about this browser. Only call this once started. */
function thisBrowser() {
  if (onPhone() || !canFollow()) return "once";
  return canLink() ? "link" : "follow";
}

function Browsers() {
  const status = useLinkedFile((s) => s.status);
  const current = status === "starting" ? undefined : thisBrowser();
  return (
    <table className="faq-browsers">
      <thead>
        <tr>
          <th scope="col">Browser</th>
          <th scope="col">Updates by itself?</th>
          <th scope="col">After you reload or come back</th>
        </tr>
      </thead>
      <tbody>
        {browsers.map(({ id, name, updates, reload }) => (
          <tr key={id} className={id === current ? "faq-current" : undefined}>
            <th scope="row">
              {name}
              {id === current && <span>You're using this</span>}
            </th>
            <td
              data-label="Updates by itself?"
              className={updates === "Yes" ? "faq-yes" : "faq-no"}
            >
              {updates}
            </td>
            <td data-label="After you reload or come back">{reload}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const sections: { title: string; questions: [string, ReactNode][] }[] = [
  {
    title: "Getting started",
    questions: [
      [
        "What is OSRSKit?",
        <p>
          It shows everything your Old School RuneScape character has stored, in
          one place you can search: your bank, house, boats, STASH units and
          more. A RuneLite plugin saves the list to a file on your computer, and
          this website shows you that file. The{" "}
          <Link to="/character">Character</Link> page shows your levels, quests,
          diaries and combat achievements, the{" "}
          <Link to="/collection-log">Collection Log</Link> page shows what you
          have and what is missing, and the <Link to="/loot">Loot</Link> page
          shows what every boss and monster has given you.
        </p>,
      ],
      [
        "Is it made by Jagex or RuneLite?",
        <p>
          No. OSRSKit is an unofficial fan project, and neither of them endorses
          it. The <Link to="/credits">Credits</Link> page lists whose work it's
          built on.
        </p>,
      ],
      [
        "How do I set it up?",
        <ol>
          <li>
            Turn on the OSRSKit plugin in RuneLite and log in to your character.
          </li>
          <li>Open your bank and any other storage you want to see here.</li>
          <li>
            Click the chest icon in RuneLite's sidebar and press{" "}
            <b>Export now</b>, then <b>Open export folder</b>.
          </li>
          <li>
            Drag <b>storage.json</b> from that folder onto this website.
          </li>
        </ol>,
      ],
      [
        "I can't find the file. Where is it?",
        <p>
          It's in a hidden folder, so it's hard to find by browsing. Use{" "}
          <b>Open export folder</b> in the plugin's sidebar panel, or pick your
          plugin on the <Link to="/storage-log">Storage Log</Link> to copy the
          path. Each character's file is in a folder with their name. If the
          plugin says nothing has been exported yet, log in to your character
          and press <b>Export now</b>.
        </p>,
      ],
      [
        "Can I use Dude, Where's My Stuff? instead of the plugin?",
        <>
          <p>Yes. Its CSV export opens here too:</p>
          <ol>
            <li>
              Open its sidebar panel in RuneLite, right-click your character's
              name at the top and press <b>Export items to CSV</b>.
            </li>
            <li>
              Pick it on the <Link to="/storage-log">Storage Log</Link>, press{" "}
              <b>Choose folder</b> and choose{" "}
              <b>.runelite/plugin-data/dude-wheres-my-stuff</b>. That opens the
              newest export of each of your characters.
            </li>
          </ol>
          <p>
            The CSV only lists items, so you won't see your ships, bank tabs,
            when each storage was last updated or which ones are empty. It
            leaves out a few things too, such as your Forestry shop. Each export
            is a new file, so choose the folder again to see changes.
          </p>
        </>,
      ],
    ],
  },
  {
    title: "Browsers and updates",
    questions: [
      [
        "Which browser should I use?",
        <>
          <p>
            Every browser can open your file and shows the same things. The
            difference is whether the page shows each new export by itself or
            you have to choose it again. Chrome or Edge on a computer works
            best.
          </p>
          <Browsers />
        </>,
      ],
      [
        "How quickly do changes show up?",
        <p>
          Press <b>Export now</b> in the plugin's sidebar panel. If your browser
          updates by itself, the page changes a few seconds later. You can do
          this every 30 seconds.
        </p>,
      ],
      [
        "Can it export by itself?",
        <p>
          Yes. Turn on <b>Export automatically</b> in the plugin's settings in
          RuneLite. It then exports once an hour if anything has changed. It's
          off unless you turn it on, and you can still press <b>Export now</b>{" "}
          at any time.
        </p>,
      ],
      [
        "What do Live, Paused and Not live mean?",
        <>
          <p>They're at the bottom of the page once a file is open.</p>
          <ul>
            <li>
              <b>Live</b>: each new export appears by itself.
            </li>
            <li>
              <b>Paused</b>: new exports have stopped appearing. The message at
              the top of the page tells you how to start them again.
            </li>
            <li>
              <b>From your account</b>: this is what you saved from another
              device. It gets that device's later exports too.
            </li>
            <li>
              <b>Not live</b>: this browser can't update by itself, or you
              opened a CSV. Press <b>Storage folder</b> at the top right, then{" "}
              <b>Refresh</b> to see your newest export. If it isn't there,
              choose the folder again.
            </li>
          </ul>
        </>,
      ],
      [
        "Can I use it on my phone?",
        <p>
          Yes. Save your character to an account on your computer, then log in
          to the same account on your phone. Or send a copy of storage.json to
          your phone and open it here, but that won't update by itself.
        </p>,
      ],
      [
        "How do I see my storage on another device?",
        <>
          <ol>
            <li>
              Open your export on your computer, press <b>Log in</b> at the top
              right and log in with Discord.
            </li>
            <li>
              Press <b>Save</b> beside each character you want in your account.
            </li>
            <li>Log in with the same Discord account on the other device.</li>
          </ol>
          <p>
            Your account keeps one export for each character, always the newest.
            Later exports are saved by themselves while this site is open on
            your computer, and other devices show them within a few minutes.
            Leagues and Deadman count as separate characters, and an account has
            room for 30. Your loot and favourites aren't saved.
          </p>
          <p>
            If you change your name in the game, press <b>New name</b> beside
            the new one in <b>Account</b> and choose who it was. Then it stays
            the same character.
          </p>
        </>,
      ],
    ],
  },
  {
    title: "History",
    questions: [
      [
        "How does the history work?",
        <p>
          On each day you open this website with an export, your browser keeps
          what you had. The <Link to="/history">History</Link> page then shows
          your wealth over time, what changed between two days, and when you
          last had an item. It can't look back to before you started, and
          nothing is kept while the website is closed. Characters that only came
          from your account aren't recorded, so look on the device you export
          to.
        </p>,
      ],
      [
        "Why is a storage listed as newly recorded?",
        <p>
          The earlier export didn't have it, so the page can't know whether its
          items are new. That happens the first time you open your bank with the
          plugin on, or when you switch between OSRSKit and Dude, Where's My
          Stuff?. Those items are listed apart from what you gained.
        </p>,
      ],
      [
        "Can I lose my history?",
        <p>
          Yes. It's only in this browser, so clearing the browser's website data
          deletes it, and it can't be recorded again. Press <b>Backup</b> on the{" "}
          <Link to="/history">History</Link> page, then <b>Download backup</b>{" "}
          now and then. To add it back, or move it to another browser, drop the
          file onto this website. The file has your character names and what
          they owned. <b>Clear folder</b> doesn't delete your history.
        </p>,
      ],
    ],
  },
  {
    title: "Loot",
    questions: [
      [
        "How do I see my loot?",
        <>
          <p>
            Drag either of these onto this website, or both for the fullest
            record. They're in RuneLite's <b>.runelite</b> folder. If you drop
            that whole folder, only these two are read.
          </p>
          <ul>
            <li>
              <b>profiles2</b>: the totals from RuneLite's own Loot Tracker, and
              your character names.
            </li>
            <li>
              <b>loots</b>: every kill with its date and drops. The Loot Logger
              plugin from the Plugin Hub saves it.
            </li>
          </ul>
          <p>
            The <Link to="/loot">Loot</Link> page has a <b>Copy path</b> button
            for each. Once you have loot there, both paths are under{" "}
            <b>Loot files</b>. You don't need the OSRSKit plugin for this.
          </p>
        </>,
      ],
      [
        "Does my loot update by itself?",
        <p>
          No, not in any browser. Drop the folders again to add your latest
          loot. Kills that are already here aren't counted twice, so you can do
          this as often as you like, and add folders from other computers.
        </p>,
      ],
      [
        "Why is some of my loot missing?",
        <p>
          Loot Logger only has kills from when you installed it, on that
          computer. RuneLite's Loot Tracker forgets a monster after a year
          without loot from it, or when you reset it. Loot you added here before
          that is kept, and new loot is added to it. When the two plugins
          differ, this page shows the higher number.
        </p>,
      ],
      [
        "Why are my calendar and trips empty?",
        <p>
          They need to know when you got each drop. Only the Loot Logger plugin
          saves that, from the day you install it. RuneLite's Loot Tracker only
          keeps totals.
        </p>,
      ],
      [
        "How does it know how lucky I am?",
        <p>
          It compares your drops with their rates on the OSRS Wiki. "Drier than
          87% of players" means that 87% of players with as many kills would
          have more of that drop. It only does this for drops with the same
          chance on every kill. In a raid, for example, the chance depends on
          your points, which RuneLite doesn't save.
        </p>,
      ],
      [
        "Can I back up my loot or move it to another browser?",
        <>
          <p>
            Yes. Open <b>Loot files</b> on the <Link to="/loot">Loot</Link> page
            and press <b>Download backup</b>. It saves one file with the loot of
            all your characters. To add it back, drop it onto this website in
            any browser. It joins the loot that's already there, and nothing is
            counted twice.
          </p>
          <p>
            Keep the file to yourself. It has your character names and account
            numbers, and may have your login name if you used Loot Logger years
            ago.
          </p>
        </>,
      ],
    ],
  },
  {
    title: "Privacy and safety",
    questions: [
      [
        "Are my files uploaded anywhere?",
        <p>
          Only if you save a character to your account, or create a link to
          share, which uploads a copy of what you share. Otherwise your browser
          reads your export and loot on your own device, and they're never sent
          to us. Item pictures are loaded from RuneLite's website, so it can see
          which pictures your browser asks for, but not your character name or
          how many you have.
        </p>,
      ],
      [
        "Why does my browser ask about the folder?",
        <p>
          Browsers ask before a website can read a whole folder, and the page
          can't turn that off. Some call it uploading, but nothing leaves your
          computer. The page only looks for exports in it. To skip the question,
          drag the folder onto the page instead.
        </p>,
      ],
      [
        "How do I share my storage with someone?",
        <>
          <p>
            Open your export, press <b>Share all</b> at the bottom of the page,
            then <b>Create link</b>. Anyone with the link can see everything in
            that export, including your ships. To share just one place, such as
            your deathbank, open it in the Storage Log and press{" "}
            <b>Share this location</b> instead. Your loot and favourites aren't
            included, and your character name is only shown if you tick the box.
          </p>
          <p>
            The link shows your storage as it was when you made it. Make a new
            one to share later changes. It works for 24 hours, or less if you
            choose a shorter time. To stop it sooner, press <b>Share all</b> in
            the same browser, then <b>Delete</b> beside the link. That can take
            a minute to work everywhere.
          </p>
          <p>
            Discord and other chats show a preview with the link: what it's
            worth and its most valuable items. They keep their own copy, so it
            may still show after the link stops working. Delete your message to
            remove it.
          </p>
          <p>
            To show your items without a link, press <b>Copy image</b> in the
            same window and paste the picture into your chat. That doesn't
            upload anything to this site.
          </p>
        </>,
      ],
      [
        "What does my account keep?",
        <>
          <p>
            Your Discord user ID and display name, and the newest export and any
            old names of each character you save. If you have screenshots in it,
            it keeps those with what they were taken for and when. It also keeps
            what you answer in the Planner. For each link you create for Dink,
            it also keeps your time zone and Dink's ID for the character.
            Discord doesn't give us your email, messages or servers. Only you
            can see what you save, unless you also share it.
          </p>
          <p>
            Press <b>Account</b> at the top right, then <b>Remove</b> to delete
            a character from it, or <b>Delete account</b> to delete everything
            and log out on all your devices. A character's screenshots stay when
            you remove them. To delete one, open it on the <b>Screenshots</b>{" "}
            page and press <b>Delete</b>.
          </p>
        </>,
      ],
      [
        "Can I look through my screenshots without uploading them?",
        <>
          <p>
            Yes, all of them. Open <Link to="/screenshots">Screenshots</Link> on
            the computer you play on and choose RuneLite's screenshots folder.
            You don't need to log in, and nothing is uploaded. Your browser
            shows the pictures from your own computer.
          </p>
          <p>
            <Link to="/timeline">Timeline</Link> uses the same folder. Chrome,
            Edge and similar browsers remember it. In Firefox, Zen and Safari,
            choose it again on your next visit to see the pictures.{" "}
            <b>Remove folder</b> is under <b>Sources</b>.
          </p>
          <p>
            If you are logged in, those in your account are there as well. What
            is in both is only there once.
          </p>
        </>,
      ],
      [
        "Can I add the screenshots that RuneLite took?",
        <>
          <p>
            Yes, up to 100 of them. Log in on the computer you play on, open{" "}
            <Link to="/screenshots">Screenshots</Link>, press{" "}
            <b>Add screenshots</b> and choose RuneLite's screenshots folder. It
            suggests pets, 99s, capes, big quests and valuable drops, and you
            pick what to add. Nothing else in the folder leaves your computer.
          </p>
          <p>
            An AI model at Cloudflare checks that each one is of the game before
            it is saved. Cloudflare says it keeps nothing it is shown. If it
            leaves out a real one, or adds something it shouldn't, that is a
            mistake it can make. Only you can see what you add.
          </p>
        </>,
      ],
      [
        "Does the timeline upload my screenshots?",
        <>
          <p>
            No. If you choose RuneLite's folder, the{" "}
            <Link to="/timeline">Timeline</Link> goes by the names of your
            screenshots, which say what happened and when. Your browser reads
            those names, keeps them, and shows the pictures from your own
            computer. You don't need to log in for it.
          </p>
          <p>
            If you are logged in, it also uses the screenshots in your account,
            so you can see it on your phone as well. Only you can see it, unless
            you share it. What is in both counts once.
          </p>
          <p>
            It only knows what there is a screenshot of, so a level or death
            without one is missing. If that leaves out some of your 99s, it
            looks up your name on{" "}
            <a href="https://wiseoldman.net" target="_blank">
              Wise Old Man
            </a>
            , which knows around when they were, and on{" "}
            <a href="https://runeprofile.com" target="_blank">
              RuneProfile
            </a>{" "}
            and the hiscores to see if you maxed. It only does so for characters
            in your account. For others, it asks you if you maxed. If it has the
            wrong day for that, press <b>Ask again if I maxed</b> under{" "}
            <b>Sources</b>.
          </p>
          <p>
            If you changed your name, press <b>Sources</b> and tick your old
            ones. <b>Remove folder</b> is there as well.
          </p>
        </>,
      ],
      [
        "How do I show others my timeline?",
        <>
          <p>
            Press <b>Share</b> above the map on the{" "}
            <Link to="/timeline">Timeline</Link>. A link works for up to 24
            hours and needs no account. If you log in, your character can also
            have a page that stays, with their name in its address.
          </p>
          <p>
            For that page, you first show that the character is yours. We pick
            two skills, you gain a little XP in both and log out, and we look
            for it on the hiscores. We never ask for your password or anything
            else of your game account.
          </p>
          <p>
            Your pictures are only shown if you choose to. Others get copies
            with the chat, title bar and side panel hidden. Press a picture to
            hide more or less of it, or to leave it out. Look through them
            first, as names can be elsewhere too.
          </p>
          <p>
            Press <b>Update page</b> to add what happened since, or{" "}
            <b>Take down</b> to remove it.
          </p>
        </>,
      ],
      [
        "Can my screenshots be added by themselves?",
        <>
          <p>
            Yes, with the{" "}
            <a href="https://runelite.net/plugin-hub/show/dink">Dink</a> plugin
            for RuneLite. Log in, press <b>Account</b> at the top right and
            create a link for up to three characters. The steps to add it to
            Dink are shown there.
          </p>
          <p>
            Dink then sends a screenshot when something happens in the game,
            such as a level or a drop, with what it was. Only you can see them.
            It can't send older ones, and Leagues and other special worlds are
            left out. Your account has room for 300 of them. After that, new
            ones are skipped until you delete some.
          </p>
          <p>
            Cloudflare makes them smaller so that they load faster. When it has
            done as many as it does for free in a month, one of the site owner's
            own computers does it instead, without keeping a copy.
          </p>
          <p>
            Anyone who has a link can add screenshots to your account, but not
            see any. If someone else got it, press <b>Delete</b> beside it and
            create a new one.
          </p>
        </>,
      ],
      [
        "What's in the export?",
        <p>
          Your character's name, what you have stored and where, and your boats.
          It never has your password, login details or bank PIN. Anyone you send
          the file to can see what you own.
        </p>,
      ],
      [
        "Can this website change anything in my game?",
        <p>
          No. It only reads the file. It can't move items, log in or control
          RuneLite.
        </p>,
      ],
      [
        "How do I remove my data from this browser?",
        <p>
          Your browser keeps a copy so it's there when you come back. To delete
          it, press <b>Storage folder</b> at the top right of the Storage Log,
          then <b>Clear folder</b>. That closes every character, but keeps their
          history. To delete that too, open <b>Backup</b> on the History page
          and press <b>Delete history</b> for each character. For loot, open{" "}
          <b>Loot files</b> on the Loot page and press <b>Clear saved loot</b>.
          Download a backup first if you want to keep it. If you're logged in,
          press <b>Account</b>, then <b>Log out</b> to close the characters that
          came from your account. The files on your computer, your favourites
          and supplies, what's in your account and any links you shared stay. Do
          this if you're on a shared computer.
        </p>,
      ],
    ],
  },
  {
    title: "Understanding what you see",
    questions: [
      [
        "Where does the Character page get its data?",
        <p>
          From{" "}
          <a href="https://runeprofile.com" target="_blank" rel="noreferrer">
            RuneProfile
          </a>
          , using the character open in your Storage Log or any name you look
          up. Install the RuneProfile plugin from the RuneLite Plugin Hub and
          log in to sync your levels, quests, achievement diaries and combat
          achievements. RuneProfile only tracks main-game characters, not
          Leagues or Deadman worlds.
        </p>,
      ],
      [
        "Why are some Collection Log pages grey?",
        <p>
          Your Collection Log hasn't been synced to RuneProfile yet. Open the
          Collection Log in game with the RuneProfile plugin on so it can sync
          your items and kill counts.
        </p>,
      ],
      [
        "What does the Planner do?",
        <>
          <p>
            It helps Ultimate Ironmen fit a long grind in their inventory. The{" "}
            <Link to="/planner">Planner</Link> takes the character open in your
            Storage Log, asks how you want to do it and what each item you carry
            is for, and shows how much room that leaves. It then compares going
            now with using things up first, and lists what to do before you go.
            It only has Tormented Demons so far.
          </p>
          <p>
            It follows rules from the OSRS Wiki and doesn't use AI. It can still
            be wrong, so check in the game before you drop or sell something.
            Your answers are saved if the character is in your account.
            Otherwise they're gone when you close the tab.
          </p>
        </>,
      ],
      [
        "Why is something missing or out of date?",
        <p>
          The Storage Log shows your last export, so press <b>Export now</b>{" "}
          first. If it's still wrong, open that storage in the game and export
          again. The plugin can only record most storage when you open it. Older
          versions of the plugin saved to a different file, so if you've updated
          it, press <b>Open export folder</b> and open the new file here once.
        </p>,
      ],
      [
        "What do Empty, Nothing recorded and Imported mean?",
        <ul>
          <li>
            <b>Empty</b>: the plugin looked inside and found nothing.
          </li>
          <li>
            <b>Nothing recorded</b>: the plugin hasn't seen inside yet. You may
            still have items there.
          </li>
          <li>
            <b>Imported</b>: copied from the Dude, Where's My Stuff? plugin, and
            not checked in the game yet.
          </li>
        </ul>,
      ],
      [
        "Where do the values come from?",
        <p>
          Grand Exchange values are RuneLite's guide prices, and high alch
          values are from the OSRS Wiki. Click a value to switch between them.
          Untradeable items count as 0, so your real total may be higher. Loot
          uses today's values, not those from the day you got it.
        </p>,
      ],
      [
        "Can I rely on the death storage warnings?",
        <p>
          Only as a reminder. They show what was true at the last export, so
          your items may already be gone or collected. Always check in the game.
        </p>,
      ],
      [
        "What if I play more than one character?",
        <>
          <p>
            Press <b>Choose folder</b> and choose your plugin's whole folder,
            not just one character's, or drop it here. Then swap between your
            characters with the list of names at the top right of the Storage
            Log. Loot opens the same character, if you added their loot.
            Favourites are kept separately for each character.
          </p>
          <p>
            Pick <b>All characters</b> in that list to see what they're worth
            together, and to find which of them has an item.
          </p>
          <p>
            After exporting a new character, press <b>Storage folder</b>, then{" "}
            <b>Refresh</b>, or choose the folder again if it isn't there.
            Leagues and Deadman are listed separately, as your character has
            other storage there.
          </p>
        </>,
      ],
      [
        "How do I find my best gear setups?",
        <>
          <p>
            Press <b>Copy for GearScape</b> at the bottom of the page. It copies
            the shown character's items from every storage, not only the bank.
            Then open{" "}
            <a href="https://gearscape.net/calculators/best" target="_blank">
              GearScape's Best Setup
            </a>
            , press <b>Include</b>, then the RuneLite icon, paste and press{" "}
            <b>Import</b>.
          </p>
          <p>
            GearScape may still suggest items to buy. To only use what you have,
            turn on the switch above its list. Clear the list before you import
            another character, as it adds to what's there.
          </p>
          <p>
            Ultimate Ironmen can't take a piece out of the costume room until
            its whole set is stored there, so pieces of incomplete sets aren't
            copied for them.
          </p>
        </>,
      ],
      [
        "How do I save favourites?",
        <p>
          Right-click an item, or press and hold it on a touch screen. Your
          favourites are saved in this browser only, so they won't show up in
          another one.
        </p>,
      ],
    ],
  },
];

function Faq() {
  return (
    <Shell title="Frequently Asked Questions" closable>
      <ScrollArea className="pane-scroll">
        <div className="text-page">
          {sections.map(({ title, questions }) => (
            <section key={title}>
              <h2 className="osrs-text-bold">{title}</h2>
              {questions.map(([question, answer]) => (
                <article key={question}>
                  <h3 className="osrs-text-bold">{question}</h3>
                  {answer}
                </article>
              ))}
            </section>
          ))}
          <p className="faq-end">
            Ready? <Link to="/storage-log">Go to the Storage Log</Link>
          </p>
        </div>
      </ScrollArea>
    </Shell>
  );
}
