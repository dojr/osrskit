import type { Profile } from "../features/character/character.ts";
import type { AccountFacts } from "../features/planner/account-facts.ts";
import type { Answers } from "../features/planner/answers.ts";
import type { Export } from "../features/storage/export-file.ts";

export const dataSourceKinds = ["dwms", "export"] as const;
export type DataSourceKind = (typeof dataSourceKinds)[number];

export const sourcePreferences = ["auto", ...dataSourceKinds] as const;
export type SourcePreference = (typeof sourcePreferences)[number];

export type SourceFreshness = {
  source: DataSourceKind;
  /** Latest ISO container update timestamp in this snapshot, if any container recorded one. */
  seen?: string;
  /** ISO timestamp when the source file was last modified on disk. */
  fileModifiedAt?: string;
};

export type AvailableCharacter = {
  character: string;
  mode?: string;
  sources: SourceFreshness[];
};

export type SnapshotMeta = {
  source: DataSourceKind;
  character: string;
  mode?: string;
  /** Whether DWMS recorded this account as an Ultimate Ironman. */
  ultimate?: boolean;
  /** Latest ISO timestamp among containers in this snapshot. */
  seen?: string;
  /** ISO timestamp when the underlying file was last modified. */
  fileModifiedAt?: string;
  /** Other data sources also present for this character. */
  otherSources: SourceFreshness[];
};

export type AccountSnapshot = {
  meta: SnapshotMeta;
  export: Export;
  availableCharacters: AvailableCharacter[];
};

export type ProfileLookup =
  | {
      status: "loaded";
      checked: true;
      username: string;
      updatedAt?: string;
      profile: Profile;
      accountFacts: AccountFacts;
    }
  | {
      status:
        | "disabled"
        | "skipped-mode"
        | "invalid-name"
        | "not-found"
        | "rate-limited"
        | "error";
      checked: false;
      message: string;
    };

export type AnswersLookup =
  | {
      status: "loaded";
      loaded: true;
      character: string;
      answers: Answers;
      fetchedAt: string;
    }
  | {
      status:
        | "unconfigured"
        | "disabled"
        | "not-saved"
        | "unauthorized"
        | "rate-limited"
        | "error";
      loaded: false;
      message: string;
    };

export const accountLoadErrorCodes = [
  "no-data-found",
  "file-missing",
  "invalid-data",
  "character-required",
  "character-not-found",
  "source-unavailable",
] as const;
export type AccountLoadErrorCode = (typeof accountLoadErrorCodes)[number];

export class AccountLoadError extends Error {
  readonly code: AccountLoadErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: AccountLoadErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AccountLoadError";
    this.code = code;
    this.details = details;
  }
}

/**
 * Transport-independent data source boundary for MCP tools.
 * Local stdio uses RuneLite files; a future Streamable HTTP server can back
 * this interface with authenticated account data.
 */
export type AccountSource = {
  /** Loads a fresh snapshot for the requested or default character. */
  loadAccount: (options?: {
    character?: string;
    source?: SourcePreference;
  }) => Promise<AccountSnapshot>;
  /** Optionally fetches RuneProfile facts for a main-game character. */
  loadProfile: (options: {
    character: string;
    mode?: string;
    useRuneProfile?: boolean;
    refresh?: boolean;
  }) => Promise<ProfileLookup>;
  /** Optionally loads saved planner answers from the user's OSRSKit account. */
  loadAnswers: (options: {
    character: string;
    useSavedAnswers?: boolean;
    refresh?: boolean;
  }) => Promise<AnswersLookup>;
  /** Whether RuneProfile lookups are enabled by default in this server instance. */
  runeProfileEnabled: boolean;
  /** Whether a saved-answers token is configured in this server instance. */
  savedAnswersEnabled: boolean;
};

/** Latest container updatedAt ISO timestamp across an export, matching openPlanner's source.seen. */
export function latestExportSeen(from: Export): string | undefined {
  return from.containers
    .flatMap(({ updatedAt }) => (updatedAt ? [updatedAt] : []))
    .reduce<string | undefined>(
      (last, time) => (last && last > time ? last : time),
      undefined,
    );
}
