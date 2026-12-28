import { useState, type ReactNode } from "react";
import { RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isPlayerName } from "./hiscores";
import { NameForm } from "../../shared/name-form";
import { nameKey } from "../storage/players";
import { runeProfileUrl, type ProfileState as LoadState } from "./runeprofile";
import { OptionSelect } from "../../shared/shell";
import { age, useNow } from "../../shared/time";

/** Character switcher, lookup toggle and refresh button for the site bar. */
export function ProfileBar({
  current,
  openCharacters,
  onPick,
  onRefresh,
  refreshing,
  canRefresh,
}: {
  current?: string;
  openCharacters: { id: string; name: string }[];
  onPick: (name: string) => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  canRefresh?: boolean;
}) {
  const [searching, setSearching] = useState(false);

  const options = openCharacters.map(({ name }) => ({
    value: name,
    label: name,
  }));
  const hasCurrent =
    current && options.some(({ value }) => nameKey(value) === nameKey(current));
  const selectOptions =
    current && !hasCurrent
      ? [{ value: current, label: current }, ...options]
      : options;

  const pick = (name: string) => {
    setSearching(false);
    onPick(name);
  };

  if (searching) {
    return (
      <div className="profile-bar-lookup">
        <NameForm
          label="Character"
          submit="Look up"
          save={pick}
          className="profile-bar-form"
        />
        <Button size="sm" onClick={() => setSearching(false)}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <>
      {selectOptions.length > 1 && (
        <OptionSelect
          className="character-select"
          label="Character"
          options={selectOptions}
          value={
            selectOptions.find(
              ({ value }) => current && nameKey(value) === nameKey(current),
            )?.value ?? selectOptions[0].value
          }
          onChange={pick}
        />
      )}
      <Button size="sm" onClick={() => setSearching(true)}>
        <Search />
        Look up
      </Button>
      {canRefresh && onRefresh && (
        <Button
          size="sm"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh from RuneProfile"
        >
          <RefreshCw />
          {refreshing ? "Refreshing..." : "Refresh"}
        </Button>
      )}
    </>
  );
}

/** Shown when no character is selected yet. */
export function ProfileLookup({
  title,
  description,
  openCharacters,
  onPick,
}: {
  title: string;
  description: ReactNode;
  openCharacters: { id: string; name: string }[];
  onPick: (name: string) => void;
}) {
  return (
    <div className="empty open-file profile-lookup">
      <h2 className="osrs-text-bold">{title}</h2>
      <p>{description}</p>
      <NameForm label="Character name:" submit="Look up" save={onPick} />
      {openCharacters.length > 0 && (
        <div className="profile-picks">
          <span>Open characters:</span>
          {openCharacters.map(({ id, name }) => (
            <Button key={id} size="sm" onClick={() => onPick(name)}>
              {name}
            </Button>
          ))}
        </div>
      )}
      <p className="muted">
        Uses public profiles from{" "}
        <a href="https://runeprofile.com" target="_blank" rel="noreferrer">
          RuneProfile
        </a>
        . Install the RuneProfile plugin from the RuneLite Plugin Hub and log in
        to sync your character.
      </p>
    </div>
  );
}

/** Loading, missing, special-mode and error states for a RuneProfile page. */
export function ProfileStatus({
  active,
  state,
  onPick,
  onRetry,
}: {
  active: { name: string; mode?: string };
  state: Exclude<LoadState, { status: "ready" } | { status: "idle" }>;
  onPick: (name: string) => void;
  onRetry: () => void;
}) {
  if (active.mode) {
    return (
      <div className="empty open-file">
        <h2 className="osrs-text-bold">Not available for {active.mode}</h2>
        <p>
          RuneProfile only tracks main-game characters, not {active.mode}{" "}
          worlds.
        </p>
        {isPlayerName(active.name) && (
          <Button size="sm" onClick={() => onPick(active.name)}>
            Look up {active.name} on the main game
          </Button>
        )}
      </div>
    );
  }
  if (!isPlayerName(active.name)) {
    return (
      <div className="empty open-file">
        <h2 className="osrs-text-bold">Invalid character name</h2>
        <p>
          "{active.name}" isn't a valid Old School RuneScape name. Try looking
          up another character.
        </p>
      </div>
    );
  }
  if (state.status === "loading") {
    return (
      <div className="empty" role="status">
        Loading {active.name} from RuneProfile...
      </div>
    );
  }
  if (state.status === "not-found") {
    return (
      <div className="empty open-file">
        <h2 className="osrs-text-bold">{active.name} isn't on RuneProfile</h2>
        <p>
          Install the{" "}
          <a href="https://runeprofile.com" target="_blank" rel="noreferrer">
            RuneProfile
          </a>{" "}
          plugin from the RuneLite Plugin Hub and log in to sync your levels,
          quests, achievement diaries and collection log.
        </p>
        <Button size="sm" onClick={onRetry}>
          Check again
        </Button>
      </div>
    );
  }
  if (state.status === "rate-limited") {
    return (
      <div className="empty open-file" role="alert">
        <h2 className="osrs-text-bold">RuneProfile is busy</h2>
        <p>Too many lookups right now. Wait a minute and try again.</p>
        <Button size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div className="empty open-file" role="alert">
      <h2 className="osrs-text-bold">Couldn't reach RuneProfile</h2>
      <p>Check your connection, then try again.</p>
      <Button size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

/** Attribution and sync age under the window. */
export function ProfileFooter({
  username,
  updatedAt,
}: {
  username: string;
  updatedAt?: string;
}) {
  const now = useNow();
  const synced = updatedAt ? age(updatedAt, now) : undefined;
  return (
    <span className="profile-footer">
      Data from{" "}
      <a href={runeProfileUrl(username)} target="_blank" rel="noreferrer">
        RuneProfile
      </a>
      {synced && <> · synced {synced}</>}
    </span>
  );
}
