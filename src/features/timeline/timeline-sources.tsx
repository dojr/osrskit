import { Checkbox } from "@base-ui/react/checkbox";
import { useEffect, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useAccount } from "../account/account";
import { ChooseShots } from "../screenshots/choose-shots";
import { ConfirmButton } from "../../shared/confirm-button";
import { onPhone, useLinkedFile } from "../storage/linked-file";
import { nameKey } from "../storage/players";
import { folderCharacter } from "../screenshots/runelite-screenshots";
import { useScreenshotCharacters } from "../screenshots/screenshots";
import { fmt } from "../storage/storage";
import {
  charactersOf,
  guessMerged,
  sourcesOf,
  type Merged,
  type TimelineCharacter,
} from "./timeline";
import {
  answerMaxed,
  askAgain,
  forgetFolder,
  mergeSource,
  openShots,
  startTimeline,
  useTimeline,
} from "./timeline-state";

// What Timeline and Screenshots share: whose the screenshots in the folder and
// the account are, and choosing that folder.

/** Which names are of the character that is shown, and choosing a folder. */
export function Sources({
  character,
  characters,
  merged,
  open,
  setOpen,
  keep,
}: {
  character: TimelineCharacter;
  characters: TimelineCharacter[];
  merged: Merged;
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Stays with a character, as others may have more in a new folder. */
  keep: (name: string) => void;
}) {
  const all = characters
    .flatMap(({ sources }) => sources)
    .sort((a, b) => a.name.localeCompare(b.name));
  const hasFolder = all.some(({ count }) => count);
  const maxed = useTimeline((s) => s.maxed);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>Sources</DialogTrigger>
      <DialogContent title="Sources" className="upload-dialog">
        <div className="timeline-sources">
          {all.length > 1 && (
            <fieldset>
              <legend>
                Tick everything that is of <b>{latestName(character)}</b>,
                including old names
              </legend>
              {all.map((source) => {
                const { name, count, account } = source;
                const theirs = character.sources.includes(source);
                return (
                  <label key={name}>
                    <Checkbox.Root
                      className="osrs-checkbox osrs-sprite"
                      checked={theirs}
                      // There is always one left.
                      disabled={theirs && character.sources.length === 1}
                      onCheckedChange={(checked) =>
                        mergeSource(
                          merged,
                          name,
                          checked ? character.id : undefined,
                        )
                      }
                    />
                    <span>
                      {name}{" "}
                      {hasFolder && (
                        <span className="muted">
                          {count > 0 && fmt(count)}
                          {account &&
                            (count > 0
                              ? ", also in your account"
                              : "in your account")}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          )}
          {!onPhone() && (
            <ChooseShots
              found={(shots, folder) => {
                keep(latestName(character));
                openShots(shots, folder);
                setOpen(false);
              }}
            >
              <DialogDescription>
                {hasFolder
                  ? "Choose the folder again to add your latest screenshots, or another one to replace it."
                  : "Choose RuneLite's screenshots folder to see those that are not in your account. Nothing is uploaded."}
              </DialogDescription>
            </ChooseShots>
          )}
          {Object.keys(maxed).length > 0 && (
            <Button size="sm" variant="tile" onClick={() => answerMaxed()}>
              Ask again if I maxed
            </Button>
          )}
          {hasFolder && (
            <ConfirmButton
              confirm="Sure?"
              label="the folder from this browser"
              onConfirm={async () => forgetFolder()}
            >
              Remove folder
            </ConfirmButton>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export const latestName = ({ sources }: TimelineCharacter) =>
  folderCharacter(sources[0].name);

/** Everyone in the folder and the account, and what is known of each. */
export function useCharacters() {
  useEffect(() => void startTimeline(), []);
  const { ready, shots, merged } = useTimeline(
    useShallow((s) => ({ ready: s.ready, shots: s.shots, merged: s.merged })),
  );
  const { account } = useAccount();
  const found = useScreenshotCharacters(!!account);
  const saved = account ? found.characters : undefined;
  const { sources, all } = useMemo(() => {
    const sources = sourcesOf(shots, saved ?? []);
    const names = [
      ...(saved ?? []).map(({ name, past }) => [name, ...past]),
      ...(account?.characters ?? []).map(({ character, past }) => [
        character,
        ...past,
      ]),
    ];
    return {
      sources,
      all: {
        ...guessMerged(
          sources.map(({ name }) => name),
          names,
        ),
        ...merged,
      },
    };
  }, [shots, saved, account, merged]);
  return {
    /** Undefined until it is known. */
    characters: useMemo(
      () =>
        ready && account !== undefined && (!account || saved || found.failed)
          ? charactersOf(sources, all)
          : undefined,
      [ready, account, saved, found.failed, sources, all],
    ),
    merged: all,
    saved,
    failed: !!account && found.failed,
    dbLimited: !!account && found.dbLimited,
    reload: found.reload,
  };
}

const inFolder = ({ sources }: TimelineCharacter) =>
  sources.reduce((sum, { count }) => sum + count, 0);
/** Who to show, by the name that was asked for if there is one. */
export function usePicked(characters?: TimelineCharacter[], asked?: string) {
  const { players, player } = useLinkedFile(
    useShallow((s) => ({ players: s.players, player: s.player })),
  );
  const named = (name?: string) =>
    name &&
    characters?.find(({ sources }) =>
      sources.some(
        (source) => nameKey(folderCharacter(source.name)) === nameKey(name),
      ),
    );
  return (
    named(asked) ||
    // Whoever is picked on the other pages, or else the one with the most.
    named(players.find(({ id }) => id === player)?.name) ||
    characters?.toSorted((a, b) => inFolder(b) - inFolder(a))[0]
  );
}

/** Says what is missing while the folder cannot be read, and asks for it. */
export function FolderNotice({
  character,
  missing,
  choose,
  className,
}: {
  character: TimelineCharacter;
  /** What it is needed for. */
  missing: string;
  /** Opens where a folder can be chosen. */
  choose: () => void;
  className: string;
}) {
  const pictures = useTimeline((s) => s.pictures);
  if (!inFolder(character) || (pictures !== "ask" && pictures !== "no"))
    return null;
  return (
    <div className={className} role="status">
      <span>
        {pictures === "ask"
          ? `Allow the folder again to see ${missing}.`
          : onPhone()
            ? "The pictures are on the computer you play on."
            : `Choose the folder again to see ${missing}.`}
      </span>
      {pictures === "ask" ? (
        <Button size="sm" onClick={() => void askAgain()}>
          Allow
        </Button>
      ) : (
        !onPhone() && (
          <Button size="sm" onClick={choose}>
            Choose folder
          </Button>
        )
      )}
    </div>
  );
}
