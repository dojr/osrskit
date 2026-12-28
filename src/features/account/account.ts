import { useSyncExternalStore } from "react";
import { createServerFn } from "@tanstack/react-start";
import {
  endSession,
  readAccount,
  readExport,
  removeAccount,
  removeExport,
  renameCharacter as rename,
  saveExport,
} from "./account.server";
import { nextSync, type SavedExport } from "./account-sync";
import { isZone } from "./dink";
import { addWebhook, removeWebhook } from "./dink.server";
import {
  closeOnline,
  openOnline,
  openPlayers,
  subscribe as subscribeFiles,
} from "../storage/linked-file";
import type { SharedExport } from "../sharing/shares";

/** Who is logged in, by their name at Discord, and what they saved. */
export type Account = {
  name: string;
  characters: SavedCharacter[];
  /** Where Dink sends screenshots, by name. */
  webhooks: Webhook[];
  /** How many screenshots Dink has added. */
  sent: number;
  /** How many were uploaded on the site. */
  uploaded: number;
};
export type Webhook = {
  /** The character's. */
  id: string;
  name: string;
  token: string;
  /** When Dink last sent something for them, if it has. */
  received: number | null;
  /** Who it was for, when it has only been for someone else so far. */
  other: string | null;
};
export type SavedCharacter = SavedExport & {
  /** What they were called before, the latest first. */
  past: string[];
};

// What the server is sent can be anything, whatever its type says.
const fetchAccount = createServerFn({ method: "GET" }).handler(() =>
  readAccount(),
);
const isExport = (data?: SharedExport) =>
  typeof data?.text === "string" &&
  Number.isSafeInteger(data.modified) &&
  data.modified > 0;
const upload = createServerFn({ method: "POST" })
  .validator((data: SharedExport & { add: boolean }) => {
    if (!isExport(data) || typeof data.add !== "boolean")
      throw Error("Invalid request");
    return data;
  })
  .handler(({ data }) => saveExport(data));
const uploadRenamed = createServerFn({ method: "POST" })
  .validator((data: SharedExport & { from: string }) => {
    if (!isExport(data) || typeof data.from !== "string")
      throw Error("Invalid request");
    return data;
  })
  .handler(({ data }) => rename(data));
function character(data: { character: string }) {
  if (typeof data?.character !== "string") throw Error("Invalid request");
  return data;
}
const download = createServerFn({ method: "GET" })
  .validator(character)
  .handler(({ data }) => readExport(data.character));
const remove = createServerFn({ method: "POST" })
  .validator(character)
  .handler(({ data }) => removeExport(data.character));
const connect = createServerFn({ method: "POST" })
  .validator((data: { name: string; zone: string }) => {
    if (
      typeof data?.name !== "string" ||
      !/^[a-z\d](?:[a-z\d _-]{0,10}[a-z\d])?$/i.test(data.name) ||
      typeof data.zone !== "string" ||
      !isZone(data.zone)
    )
      throw Error("Invalid request");
    return data;
  })
  .handler(({ data }) => addWebhook(data));
const disconnect = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => {
    if (typeof data?.id !== "string") throw Error("Invalid request");
    return data;
  })
  .handler(({ data }) => removeWebhook(data.id));
const leave = createServerFn({ method: "POST" }).handler(() => endSession());
const erase = createServerFn({ method: "POST" }).handler(() => removeAccount());

type State = {
  /** Null when nobody is logged in, and undefined until that is known. */
  account?: Account | null;
  /** Whether the account could not be reached the last time. */
  failed: boolean;
  /** Whether the dialog about it is open, which stays so between pages. */
  open: boolean;
  /** Whether the visitor just came back from Discord without being logged in. */
  loginFailed: boolean;
};
const starting: State = { failed: false, open: false, loginFailed: false };
let current = starting;
const listeners = new Set<() => void>();
function update(changes: Partial<State>) {
  current = { ...current, ...changes };
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const useAccount = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => starting,
  );
export function showAccount(open: boolean) {
  update({ open, loginFailed: false });
  // Dink may have sent something meanwhile.
  if (open && current.account) void sync();
}

// Another device's exports show up after this long, or on coming back to the
// page. The plugin saves at most once an hour by itself.
const syncMs = 5 * 60_000;
/** Goes up whenever the account is known again, as a download may be too late. */
let version = 0;
let matching = false;
let queue: Promise<unknown> = Promise.resolve();

/**
 * Asks something that is answered with the account as it is after it. One at a
 * time, so that the last answer is the latest.
 */
async function change(request: () => Promise<Account | null>) {
  const asked = queue.then(request);
  queue = asked.catch(() => {});
  const account = await asked;
  version++;
  update({ account, failed: false });
}

/** Makes what is open here and what is saved the same, newest exports first. */
async function match() {
  if (matching) return;
  matching = true;
  try {
    while (current.account) {
      const { characters } = current.account;
      const players = await openPlayers();
      const next = nextSync(
        // So that the first one to show is the latest.
        characters.toSorted((a, b) => b.modified - a.modified),
        [...players],
      );
      if (!next) break;
      if ("save" in next) {
        const { text, modified } = next.save;
        await change(() => upload({ data: { text, modified, add: false } }));
        continue;
      }
      const id = version;
      const saved = await download({ data: next.open });
      // It may not be theirs to see anymore.
      if (id !== version) continue;
      if (saved) await openOnline(saved);
      // Another device removed it.
      else await change(fetchAccount);
    }
  } catch {
    // The next sync tries again.
    update({ failed: true });
  } finally {
    matching = false;
  }
}

/** Closes what is only here from the account, once it is not in there anymore. */
const closeOthers = () =>
  closeOnline(current.account?.characters.map(({ character }) => character));

/** Looks up what is saved, and brings both sides up to date. */
async function sync() {
  try {
    await change(fetchAccount);
  } catch {
    return update({ account: current.account ?? null, failed: true });
  }
  await closeOthers();
  await match();
}

/** How the login that led here went, which finishLogin puts in the hash. */
function takeLoginResult() {
  const { hash, pathname, search } = location;
  if (hash !== "#logged-in" && hash !== "#login-failed") return;
  // So that it is not said again after a reload.
  history.replaceState(history.state, "", pathname + search);
  return hash;
}

let started = false;
/** Finds out who is logged in and keeps their saved characters up to date. */
export function startAccount() {
  if (started) return;
  started = true;
  const result = takeLoginResult();
  if (result === "#login-failed") update({ open: true, loginFailed: true });
  void sync().then(() => {
    // Nothing is saved until they choose what, so this asks.
    if (result === "#logged-in" && current.account?.characters.length === 0)
      update({ open: true });
  });
  let last = Date.now();
  function again() {
    // Nobody can log in without loading the page again.
    if (document.hidden || (!current.account && !current.failed)) return;
    last = Date.now();
    void sync();
  }
  setInterval(again, syncMs);
  document.addEventListener("visibilitychange", () => {
    if (Date.now() - last > 10_000) again();
  });
  // New exports are saved as soon as they are read.
  subscribeFiles(() => {
    if (current.account && !current.failed) void match();
  });
}

/** Does what the visitor asked. If it fails, they may not be logged in anymore. */
async function act(request: () => Promise<Account | null>) {
  try {
    await change(request);
  } catch (error) {
    void sync();
    throw error;
  }
  await closeOthers();
}

/** Saves a character to the account, which then gets their later exports too. */
export async function saveCharacter(id: string) {
  const player = (await openPlayers()).find((player) => player.id === id);
  if (!player) return;
  const { text, modified } = player;
  await act(() => upload({ data: { text, modified, add: true } }));
  await match();
}

/** Saves a character as the new name of one that is saved already. */
export async function renameCharacter(id: string, from: string) {
  const player = (await openPlayers()).find((player) => player.id === id);
  if (!player) return;
  const { text, modified } = player;
  await act(() => uploadRenamed({ data: { text, modified, from } }));
  await match();
}

/** Deletes a character from the account. An open file of theirs stays open. */
export const removeCharacter = (character: string) =>
  act(() => remove({ data: { character } }));

/** Asks again what is in the account, such as after adding screenshots. */
export const reloadAccount = () => sync();

/** Creates a link that Dink can send a character's screenshots to. */
export const createWebhook = (name: string) =>
  act(() =>
    connect({
      data: {
        name,
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      },
    }),
  );
export const deleteWebhook = (id: string) =>
  act(() => disconnect({ data: { id } }));
export const webhookUrl = ({ token }: Webhook) =>
  location.origin + "/dink/" + token;

/** Logs out this browser, which then no longer has what is only saved online. */
export const logOut = () => act(async () => (await leave(), null));

/** Deletes the account and everything saved to it. Open files stay open. */
export const deleteAccount = () =>
  act(async () => {
    while (!(await erase()));
    return null;
  });

/** Logs in at Discord and comes back to this page. */
export const loginUrl = () =>
  "/auth/login?to=" + encodeURIComponent(location.pathname + location.search);
