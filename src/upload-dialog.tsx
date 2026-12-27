import { Checkbox } from "@base-ui/react/checkbox";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { reloadAccount, type Account } from "./account";
import { CopyPath, localPath, pasteHint } from "./copy-path";
import { canLink, onPhone } from "./linked-file";
import { nameKey } from "./players";
import { getLookups } from "./prices";
import {
  folderCharacter,
  suggestShots,
  type Shot,
} from "./runelite-screenshots";
import {
  describeEvent,
  screenshotTabs,
  tabOf,
  type ScreenshotTab,
} from "./screenshot-list";
import { findSaved, forgetScreenshots } from "./screenshots";
import { folderShots } from "./shot-folder";
import { OptionSelect, tabClass } from "./shell";
import { fmt } from "./storage";
import { uploadShots, type UploadProgress } from "./upload-shots";
import { maxUploads } from "./uploads";

const time = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const dateOf = ({ taken }: Shot) => time.format(new Date(taken + "Z"));
const pictures = (count: number) =>
  fmt(count) + (count === 1 ? " screenshot" : " screenshots");

/** Only a few at a time, as each is decoded in full first. */
const drawing: Promise<unknown>[] = [];
let turn = 0;
async function thumbnail(shot: Shot, canvas: HTMLCanvasElement) {
  const bitmap = await createImageBitmap(await shot.read(), {
    resizeWidth: 480,
    resizeQuality: "medium",
  });
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
}

/** A picture on this computer, drawn once it is about to be seen. */
function LocalPicture({ shot }: { shot: Shot }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    let gone = false;
    const observer = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (!isIntersecting) return;
        observer.disconnect();
        const line = turn++ % 3;
        drawing[line] = (drawing[line] ?? Promise.resolve())
          .then(() => (gone ? undefined : thumbnail(shot, canvas)))
          // It stays dark. Adding it says what is wrong.
          .catch(() => {});
      },
      {
        root: canvas.closest("[data-slot=scroll-area-viewport]"),
        rootMargin: "300px 0px",
      },
    );
    observer.observe(canvas);
    return () => {
      gone = true;
      observer.disconnect();
    };
  }, [shot]);
  return <canvas ref={ref} width={4} height={3} />;
}

/** Asks for RuneLite's folder. */
function Choose({ found }: { found: (shots: Shot[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string>();
  /** Set once the browser refuses its own picker. */
  const [refused, setRefused] = useState(false);
  const path = localPath("~/.runelite/screenshots");

  async function read(chosen: Parameters<typeof folderShots>[0]) {
    setReading(true);
    setProblem(undefined);
    try {
      const shots = await folderShots(chosen);
      if (shots.length) return found(shots);
      setProblem(
        "There are no screenshots from RuneLite in that folder. Choose the one called screenshots.",
      );
    } catch {
      setProblem("The browser couldn't read that folder. Try again.");
    }
    setReading(false);
  }
  async function choose() {
    if (!canLink() || refused) return input.current?.click();
    let folder: FileSystemDirectoryHandle;
    try {
      folder = await window.showDirectoryPicker!({ id: "osrskit-shots" });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setRefused(true);
      return setProblem("The browser couldn't open that. Choose it again.");
    }
    await read(folder);
  }
  if (onPhone())
    return (
      <div className="upload-choose">
        <p>
          Open this page on the computer you play on, as that is where RuneLite
          keeps your screenshots.
        </p>
      </div>
    );
  return (
    <div className="upload-choose">
      <DialogDescription>
        Choose RuneLite's screenshots folder, then pick what to add. Nothing is
        uploaded until you press Add.
      </DialogDescription>
      <Button disabled={reading} onClick={() => void choose()}>
        {reading ? "Looking..." : "Choose folder"}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        aria-label="Screenshots folder"
        // React's types leave this out.
        {...{ webkitdirectory: "" }}
        onChange={({ target }) => {
          const files = [...(target.files ?? [])];
          // So that choosing the same again counts as a change.
          target.value = "";
          if (files.length) void read(files);
        }}
      />
      {problem && (
        <p className="open-problem" role="alert">
          {problem}
        </p>
      )}
      <div className="open-path">
        <p>Copy this path and {pasteHint("folder")}</p>
        <code>{path}</code>
        <CopyPath path={path} />
      </div>
      <p className="share-note">
        Each picture is checked automatically, by an AI model at Cloudflare, to
        see that it is of the game. Only you can see the ones you add.
      </p>
    </div>
  );
}

type Tab = "suggested" | ScreenshotTab;
const shownAtOnce = 60;

/** Lets someone tick what to add, starting with what is most worth keeping. */
function Pick({
  shots,
  account,
  shown,
  room,
  add,
}: {
  shots: Shot[];
  account: Account;
  /** Who the page is about now. */
  shown?: string;
  room: number;
  add: (character: string, shots: Shot[]) => void;
}) {
  const folders = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { folder } of shots)
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [shots]);
  const names = useMemo(() => {
    const all = new Map<string, string>();
    for (const name of [
      ...account.characters.map(({ character }) => character),
      ...(shown ? [shown] : []),
      ...folders.map(([folder]) => folderCharacter(folder)),
    ])
      if (!all.has(nameKey(name))) all.set(nameKey(name), name);
    return [...all.values()];
  }, [account, folders, shown]);
  /** Theirs, by what they are called now or were before. */
  const foldersOf = (name: string) => {
    const past = account.characters.find(
      ({ character }) => nameKey(character) === nameKey(name),
    )?.past;
    const keys = [name, ...(past ?? [])].map(nameKey);
    return folders
      .map(([folder]) => folder)
      .filter((folder) => keys.includes(nameKey(folderCharacter(folder))));
  };
  const [character, setCharacter] = useState(
    () =>
      (shown && foldersOf(shown).length ? shown : undefined) ??
      folderCharacter(folders[0][0]),
  );
  const [from, setFrom] = useState(() => foldersOf(character));
  const [prices, setPrices] = useState<(name: string) => number | undefined>();
  useEffect(() => {
    let current = true;
    void getLookups().then(({ prices }) => {
      if (current) setPrices(() => (name: string) => prices.price("", name));
    });
    return () => {
      current = false;
    };
  }, []);

  const [saved, setSaved] = useState<{
    character: string;
    has: Awaited<ReturnType<typeof findSaved>>;
  }>();
  useEffect(() => {
    let current = true;
    void findSaved(character).then(
      (has) => current && setSaved({ character, has }),
    );
    return () => {
      current = false;
    };
  }, [character]);
  const ready = prices && saved?.character === character;

  /** Without those that are in the account already. */
  const theirs = useMemo(
    () =>
      shots.filter((shot) => from.includes(shot.folder) && !saved?.has(shot)),
    [shots, from, saved],
  );
  const suggested = useMemo(
    () => (ready ? suggestShots(theirs, prices) : undefined),
    [ready, theirs, prices],
  );
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [tab, setTab] = useState<Tab>("suggested");
  const [limit, setLimit] = useState(shownAtOnce);
  // Starts over when whose they are changes.
  useEffect(() => {
    if (!suggested) return;
    setTicked(new Set(suggested.slice(0, room).map(({ id }) => id)));
    setTab(suggested.length ? "suggested" : tabOf(theirs[0]?.kind));
    setLimit(shownAtOnce);
  }, [suggested, theirs, room]);

  const tabs = useMemo(() => {
    const byTab = new Map<Tab, Shot[]>();
    if (suggested?.length) byTab.set("suggested", suggested);
    for (const key of Object.keys(screenshotTabs) as ScreenshotTab[]) {
      const found = theirs.filter(({ kind }) => tabOf(kind) === key);
      if (found.length) byTab.set(key, found);
    }
    return byTab;
  }, [suggested, theirs]);
  const listed = tabs.get(tab) ?? [];
  const full = ticked.size >= room;
  const toggle = (id: string) => {
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    setTicked(next);
  };

  return (
    <>
      <DialogDescription className="sr-only">
        Pick the screenshots to add
      </DialogDescription>
      <div className="upload-whose">
        <label>
          Add to
          <OptionSelect
            label="Character"
            options={names.map((name) => ({ value: name, label: name }))}
            value={character}
            onChange={(name) => {
              setCharacter(name);
              setFrom(foldersOf(name));
            }}
          />
        </label>
        {(folders.length > 1 || !from.length) && (
          <fieldset>
            <legend>Folders to look in, including old names</legend>
            {folders.map(([folder, count]) => (
              <label key={folder}>
                <Checkbox.Root
                  className="osrs-checkbox osrs-sprite"
                  checked={from.includes(folder)}
                  onCheckedChange={(checked) =>
                    setFrom(
                      checked
                        ? [...from, folder]
                        : from.filter((other) => other !== folder),
                    )
                  }
                />
                {folder} <span className="muted">{fmt(count)}</span>
              </label>
            ))}
          </fieldset>
        )}
      </div>
      {!suggested ? (
        <div className="empty">Looking for the best ones…</div>
      ) : !theirs.length ? (
        <div className="empty">
          {from.length
            ? "Everything in there is in your account already."
            : "Tick a folder to see what is in it."}
        </div>
      ) : (
        <>
          <div
            className="osrs-tabs-list tab-row"
            role="group"
            aria-label="Screenshot categories"
          >
            {[...tabs].map(([key, { length }]) => (
              <button
                key={key}
                className={tabClass}
                aria-pressed={tab === key}
                data-active={tab === key || undefined}
                onClick={() => {
                  setTab(key);
                  setLimit(shownAtOnce);
                }}
              >
                {key === "suggested" ? "Suggested" : screenshotTabs[key].label}{" "}
                <span className="muted">{fmt(length)}</span>
              </button>
            ))}
          </div>
          <ScrollArea className="upload-shots" key={tab}>
            <div className="shots">
              {listed.slice(0, limit).map((shot) => {
                const { title, detail } = describeEvent(shot);
                const on = ticked.has(shot.id);
                return (
                  <button
                    key={shot.id}
                    className="shot"
                    aria-pressed={on}
                    disabled={full && !on}
                    title={title}
                    onClick={() => toggle(shot.id)}
                  >
                    <LocalPicture shot={shot} />
                    <i
                      className="osrs-checkbox osrs-sprite"
                      data-checked={on ? "" : undefined}
                      aria-hidden
                    />
                    <b>{title}</b>
                    <span>{detail}</span>
                    <time dateTime={shot.taken}>{dateOf(shot)}</time>
                  </button>
                );
              })}
            </div>
            {listed.length > limit && (
              <Button
                className="upload-more"
                onClick={() => setLimit(limit + shownAtOnce)}
              >
                Show more
              </Button>
            )}
          </ScrollArea>
        </>
      )}
      <div className="upload-bar">
        <span aria-live="polite">
          {fmt(ticked.size)} of {fmt(room)} picked
          {full && ", which is all there is room for"}
        </span>
        <div className="share-actions">
          <Button
            variant="tile"
            disabled={!ticked.size}
            onClick={() => setTicked(new Set())}
          >
            Clear
          </Button>
          <Button
            disabled={!ticked.size}
            onClick={() =>
              add(
                character,
                theirs.filter(({ id }) => ticked.has(id)),
              )
            }
          >
            {ticked.size ? "Add " + pictures(ticked.size) : "Add"}
          </Button>
        </div>
      </div>
    </>
  );
}

const Names = ({ shots }: { shots: Shot[] }) => (
  <ul className="upload-names">
    {shots.slice(0, 10).map((shot) => {
      const { title, detail } = describeEvent(shot);
      return (
        <li key={shot.id}>
          {title} {detail} <span className="share-note">{dateOf(shot)}</span>
        </li>
      );
    })}
    {shots.length > 10 && <li>and {fmt(shots.length - 10)} more</li>}
  </ul>
);

/** How adding them goes, and what became of them. */
function Adding({
  character,
  shots,
  done,
  retry,
}: {
  character: string;
  shots: Shot[];
  /** Called once there is nothing more to wait for, with how many it added. */
  done: (saved: number) => void;
  retry: (shots: Shot[]) => void;
}) {
  const [progress, setProgress] = useState<UploadProgress>();
  const [ended, setEnded] = useState<"complete" | "stopped">();
  const stop = useRef<AbortController>(null);
  const finished = useRef(done);
  useEffect(() => {
    finished.current = done;
  });
  useEffect(() => {
    const stopping = (stop.current = new AbortController());
    let current = true;
    void uploadShots(
      character,
      shots,
      (next) => current && setProgress(next),
      stopping.signal,
    ).then(({ saved }) => {
      if (current) setEnded(stopping.signal.aborted ? "stopped" : "complete");
      finished.current(saved);
    });
    // Closing the window stops it. What was added stays.
    return () => {
      current = false;
      stopping.abort();
    };
  }, [character, shots]);

  const { saved = 0, rejected = [], failed = [], full } = progress ?? {};
  const handled = saved + rejected.length + failed.length;
  if (!ended)
    return (
      <div className="upload-choose">
        <p role="status">
          Added {fmt(saved)} of {pictures(shots.length)} to <b>{character}</b>
        </p>
        <progress max={shots.length} value={handled} />
        <p className="share-note">Keep this page open until it is done.</p>
        <Button onClick={() => stop.current?.abort()}>Stop</Button>
      </div>
    );
  const again = failed.length > 0 && !full;
  return (
    <div className="upload-choose">
      <p role="status">
        {saved ? `Added ${pictures(saved)}` : "Nothing was added"} to{" "}
        <b>{character}</b>
        {ended === "stopped" && " before you stopped it"}.
      </p>
      {rejected.length > 0 && (
        <div>
          <p>
            {rejected.length === 1
              ? "One was left out, as it doesn't look like Old School RuneScape:"
              : `${fmt(rejected.length)} were left out, as they don't look like Old School RuneScape:`}
          </p>
          <Names shots={rejected} />
        </div>
      )}
      {full ? (
        <p className="open-problem" role="alert">
          {full === "No room"
            ? `Your account has all ${maxUploads} it has room for. Delete some to add others.`
            : "That's all you can add today. Try the rest tomorrow."}
        </p>
      ) : (
        again && (
          <div>
            <p className="open-problem" role="alert">
              {pictures(failed.length)} couldn't be added:
            </p>
            <Names shots={failed} />
          </div>
        )
      )}
      <div className="share-actions">
        {again && <Button onClick={() => retry(failed)}>Try again</Button>}
        <DialogClose render={<Button variant={again ? "tile" : undefined} />}>
          Done
        </DialogClose>
      </div>
    </div>
  );
}

/** Adds screenshots from RuneLite's folder to the account. */
export function UploadDialog({
  account,
  shown,
  added,
  children,
  size,
}: {
  account: Account;
  /** Who the page is about now. */
  shown?: string;
  /** Called when some were added, with whose they are. */
  added: (character: string) => void;
  /** What the button says. */
  children: ReactNode;
  size?: "sm";
}) {
  const [open, setOpen] = useState(false);
  const [shots, setShots] = useState<Shot[]>();
  const [adding, setAdding] = useState<{
    character: string;
    shots: Shot[];
    /** Goes up when the same are tried again. */
    attempt: number;
  }>();
  const room = maxUploads - account.uploaded;
  /** Whose are not on the page yet. */
  const pending = useRef<string>(undefined);
  /** Set while this is on the page. */
  const here = useRef({ open: false, added });
  useEffect(() => {
    here.current = { open, added };
  });
  useEffect(() => () => void (here.current.added = () => {}), []);
  // Only once it is closed, as the page around it is loaded again.
  function refresh() {
    if (!pending.current) return;
    forgetScreenshots();
    void reloadAccount();
    here.current.added(pending.current);
    pending.current = undefined;
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        setOpen(open);
        if (!open) return refresh();
        setShots(undefined);
        setAdding(undefined);
      }}
    >
      <DialogTrigger render={<Button size={size} />}>{children}</DialogTrigger>
      <DialogContent
        title="Add screenshots"
        className={shots && !adding ? "upload-pick" : "upload-dialog"}
      >
        {adding ? (
          <Adding
            key={adding.attempt}
            character={adding.character}
            shots={adding.shots}
            done={(saved) => {
              if (saved) pending.current = adding.character;
              // It was closed before it was done.
              if (!here.current.open) refresh();
            }}
            retry={(shots) =>
              setAdding({ ...adding, shots, attempt: adding.attempt + 1 })
            }
          />
        ) : room <= 0 ? (
          <div className="upload-choose">
            <DialogDescription>
              Your account has all {maxUploads} screenshots it has room for.
              Delete some to add others.
            </DialogDescription>
          </div>
        ) : shots ? (
          <Pick
            shots={shots}
            account={account}
            shown={shown}
            room={room}
            add={(character, shots) =>
              setAdding({ character, shots, attempt: 0 })
            }
          />
        ) : (
          <Choose found={setShots} />
        )}
      </DialogContent>
    </Dialog>
  );
}
