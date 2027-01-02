import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { createServerFn } from "@tanstack/react-start";
import pLimit from "p-limit";
import { z } from "zod";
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
import { apiTokenNameSchema, type ApiToken } from "./api-tokens";
import { addApiToken, removeApiToken } from "./api-tokens.server";
import { addWebhook, removeWebhook } from "./dink.server";
import {
  closeOnline,
  openOnline,
  openPlayers,
  subscribe as subscribeFiles,
} from "../storage/linked-file";
import {
  getQueryClient,
  isServiceUnavailable,
  markServiceError,
  recordServerError,
  useServiceError,
} from "../../shared/query-client";
import {
  isNonRetryableServerError,
  isServerErrorCode,
} from "../../shared/server-error";
import {
  ianaTimeZoneSchema,
  playerNameSchema,
  sharedExportSchema,
} from "../../shared/schemas";

export type { ApiToken };

/** Who is logged in, by their name at Discord, and what they saved. */
export type Account = {
  name: string;
  characters: SavedCharacter[];
  /** Where Dink sends screenshots, by name. */
  webhooks: Webhook[];
  /** Read-only personal tokens for the local MCP server. */
  tokens: ApiToken[];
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
const fetchAccountFn = createServerFn({ method: "GET" }).handler(() =>
  readAccount(),
);
const characterSchema = z.object({ character: z.string() });
const saveExportFn = createServerFn({ method: "POST" })
  .validator(sharedExportSchema.extend({ add: z.boolean() }))
  .handler(({ data }) => saveExport(data));
const renameCharacterFn = createServerFn({ method: "POST" })
  .validator(sharedExportSchema.extend({ from: z.string() }))
  .handler(({ data }) => rename(data));
const readExportFn = createServerFn({ method: "GET" })
  .validator(characterSchema)
  .handler(({ data }) => readExport(data.character));
const removeExportFn = createServerFn({ method: "POST" })
  .validator(characterSchema)
  .handler(({ data }) => removeExport(data.character));
const addWebhookFn = createServerFn({ method: "POST" })
  .validator(z.object({ name: playerNameSchema, zone: ianaTimeZoneSchema }))
  .handler(({ data }) => addWebhook(data));
const removeWebhookFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(({ data }) => removeWebhook(data.id));
const addApiTokenFn = createServerFn({ method: "POST" })
  .validator(z.object({ name: apiTokenNameSchema }))
  .handler(({ data }) => addApiToken(data.name));
const removeApiTokenFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data }) => removeApiToken(data.id));
const endSessionFn = createServerFn({ method: "POST" }).handler(() =>
  endSession(),
);
const removeAccountFn = createServerFn({ method: "POST" }).handler(() =>
  removeAccount(),
);

const accountQueryKey = ["account"] as const;
// Another device's exports show up after this long, or on coming back to the
// page. The plugin saves at most once an hour by itself.
const syncMs = 5 * 60_000;

type UiState = {
  /** Whether local-file sync failed after reaching the account. */
  syncFailed: boolean;
  /** Whether the dialog about it is open, which stays so between pages. */
  open: boolean;
  /** Whether the visitor just came back from Discord without being logged in. */
  loginFailed: boolean;
};
const startingUi: UiState = {
  syncFailed: false,
  open: false,
  loginFailed: false,
};
let uiState = startingUi;
const uiListeners = new Set<() => void>();
function updateUi(changes: Partial<UiState>) {
  const next = { ...uiState, ...changes };
  if (
    next.syncFailed === uiState.syncFailed &&
    next.open === uiState.open &&
    next.loginFailed === uiState.loginFailed
  )
    return;
  uiState = next;
  uiListeners.forEach((listener) => listener());
}
function subscribeUi(listener: () => void) {
  uiListeners.add(listener);
  return () => {
    uiListeners.delete(listener);
  };
}

const getAccount = () =>
  getQueryClient().getQueryData<Account | null>(accountQueryKey);

/** Goes up whenever the account is known again, as a download may be too late. */
let version = 0;
let syncingLocalFiles = false;
const accountQueue = pLimit(1);

/**
 * Asks something that is answered with the account as it is after it. One at a
 * time, so that the last answer is the latest.
 */
async function runSerialized(request: () => Promise<Account | null>) {
  const account = await accountQueue(request);
  version++;
  return account;
}

async function enqueueAccountMutation(request: () => Promise<Account | null>) {
  const account = await runSerialized(request);
  getQueryClient().setQueryData(accountQueryKey, account);
  updateUi({ syncFailed: false });
}

export function useAccount() {
  const serviceError = useServiceError();
  const ui = useSyncExternalStore(
    subscribeUi,
    () => uiState,
    () => startingUi,
  );
  const query = useQuery({
    queryKey: accountQueryKey,
    queryFn: () => runSerialized(() => fetchAccountFn()),
    enabled: typeof window !== "undefined" && !serviceError,
    staleTime: 10_000,
    refetchInterval: (q) =>
      !isServiceUnavailable() &&
      !isNonRetryableServerError(q.state.error) &&
      (q.state.data || q.state.status === "error")
        ? syncMs
        : false,
    refetchOnWindowFocus: (q) =>
      !isServiceUnavailable() &&
      !isNonRetryableServerError(q.state.error) &&
      Boolean(q.state.data || q.state.status === "error"),
    retry: false,
  });
  return {
    /** Null when nobody is logged in, and undefined until that is known. */
    account: query.isError || serviceError ? (query.data ?? null) : query.data,
    /** Whether the account could not be reached the last time. */
    failed: query.isError || ui.syncFailed || !!serviceError,
    open: ui.open,
    loginFailed: ui.loginFailed,
  };
}

export function showAccount(open: boolean) {
  updateUi({ open, loginFailed: false });
  // Dink may have sent something meanwhile.
  if (open && getAccount() && !isServiceUnavailable()) void refreshAccount();
}

/** Makes what is open here and what is saved the same, newest exports first. */
async function syncAccountWithLocalFiles() {
  if (syncingLocalFiles || isServiceUnavailable()) return;
  syncingLocalFiles = true;
  try {
    while (true) {
      const account = getAccount();
      if (!account) break;
      const { characters } = account;
      const players = await openPlayers();
      const next = nextSync(
        // So that the first one to show is the latest.
        characters.toSorted((a, b) => b.modified - a.modified),
        [...players],
      );
      if (!next) break;
      if ("save" in next) {
        const { text, modified } = next.save;
        await enqueueAccountMutation(() =>
          saveExportFn({ data: { text, modified, add: false } }),
        );
        continue;
      }
      const id = version;
      const saved = await readExportFn({ data: next.open });
      // It may not be theirs to see anymore.
      if (id !== version) continue;
      if (saved) await openOnline(saved);
      // Another device removed it.
      else await enqueueAccountMutation(fetchAccountFn);
    }
  } catch (error) {
    // The next sync tries again, unless a non-retryable server error occurred.
    recordServerError(error);
    updateUi({ syncFailed: true });
  } finally {
    syncingLocalFiles = false;
  }
}

/** Closes what is only here from the account, once it is not in there anymore. */
const closeOthers = () =>
  closeOnline(getAccount()?.characters.map(({ character }) => character));

/** Looks up what is saved, and brings both sides up to date. */
async function refreshAccount() {
  await getQueryClient().refetchQueries({ queryKey: accountQueryKey });
}

/** How the login that led here went, which startLogin/finishLogin put in the hash. */
function takeLoginResult() {
  const { hash, pathname, search } = location;
  if (
    hash !== "#logged-in" &&
    hash !== "#login-failed" &&
    !hash.startsWith("#server-error=")
  )
    return;
  // So that it is not said again after a reload.
  history.replaceState(history.state, "", pathname + search);
  return hash;
}

let started = false;
let openIfEmpty = false;
/** Finds out who is logged in and keeps their saved characters up to date. */
export function startAccount() {
  if (started) return;
  started = true;
  const result = takeLoginResult();
  if (result?.startsWith("#server-error=")) {
    const code = result.slice("#server-error=".length);
    if (isServerErrorCode(code)) markServiceError(code);
    updateUi({ open: true, loginFailed: false });
  }
  if (result === "#login-failed") updateUi({ open: true, loginFailed: true });
  if (result === "#logged-in") openIfEmpty = true;

  const queryClient = getQueryClient();
  const onAccountReady = (account: Account | null | undefined) => {
    updateUi({ syncFailed: false });
    if (openIfEmpty) {
      openIfEmpty = false;
      // Nothing is saved until they choose what, so this asks.
      if (account?.characters.length === 0) updateUi({ open: true });
    }
    void closeOthers().then(syncAccountWithLocalFiles);
  };

  queryClient.getQueryCache().subscribe((event) => {
    if (
      event.type === "updated" &&
      event.action.type === "success" &&
      event.query.queryKey[0] === accountQueryKey[0]
    ) {
      onAccountReady(event.query.state.data as Account | null | undefined);
    }
  });

  const existing = queryClient.getQueryState<Account | null>(accountQueryKey);
  if (existing?.status === "success") onAccountReady(existing.data);

  // New exports are saved as soon as they are read.
  subscribeFiles(() => {
    const state = queryClient.getQueryState<Account | null>(accountQueryKey);
    if (state?.data && state.status !== "error" && !uiState.syncFailed) {
      void syncAccountWithLocalFiles();
    }
  });
}

/** Does what the visitor asked. If it fails, they may not be logged in anymore. */
async function runAccountAction(request: () => Promise<Account | null>) {
  try {
    await enqueueAccountMutation(request);
  } catch (error) {
    const info = recordServerError(error);
    if (!info || info.retryable) void refreshAccount();
    throw error;
  }
  await closeOthers();
}

/** Saves a character to the account, which then gets their later exports too. */
export async function saveCharacter(id: string) {
  const player = (await openPlayers()).find((player) => player.id === id);
  if (!player) return;
  const { text, modified } = player;
  await runAccountAction(() =>
    saveExportFn({ data: { text, modified, add: true } }),
  );
  await syncAccountWithLocalFiles();
}

/** Saves a character as the new name of one that is saved already. */
export async function renameCharacter(id: string, from: string) {
  const player = (await openPlayers()).find((player) => player.id === id);
  if (!player) return;
  const { text, modified } = player;
  await runAccountAction(() =>
    renameCharacterFn({ data: { text, modified, from } }),
  );
  await syncAccountWithLocalFiles();
}

/** Deletes a character from the account. An open file of theirs stays open. */
export const removeCharacter = (character: string) =>
  runAccountAction(() => removeExportFn({ data: { character } }));

/** Asks again what is in the account, such as after adding screenshots. */
export const reloadAccount = () => refreshAccount();

/** Creates a link that Dink can send a character's screenshots to. */
export const createWebhook = (name: string) =>
  runAccountAction(() =>
    addWebhookFn({
      data: {
        name,
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      },
    }),
  );
export const deleteWebhook = (id: string) =>
  runAccountAction(() => removeWebhookFn({ data: { id } }));
export const webhookUrl = ({ token }: Webhook) =>
  location.origin + "/dink/" + token;

/** Creates a read-only personal API token and returns the raw secret once. */
export async function createApiToken(name: string): Promise<string> {
  let created = "";
  await runAccountAction(async () => {
    const result = await addApiTokenFn({ data: { name } });
    created = result.token;
    return result.account;
  });
  return created;
}

/** Revokes a personal API token so it can no longer be used. */
export const deleteApiToken = (id: string) =>
  runAccountAction(() => removeApiTokenFn({ data: { id } }));

/** Logs out this browser, which then no longer has what is only saved online. */
export const logOut = () =>
  runAccountAction(async () => (await endSessionFn(), null));

/** Deletes the account and everything saved to it. Open files stay open. */
export const deleteAccount = () =>
  runAccountAction(async () => {
    while (!(await removeAccountFn()));
    return null;
  });

/** Logs in at Discord and comes back to this page. */
export const loginUrl = () =>
  "/auth/login?to=" + encodeURIComponent(location.pathname + location.search);
