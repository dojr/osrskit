import { useRef, type Ref } from "react";
import { Link } from "@tanstack/react-router";
import { Info, TriangleAlert } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import {
  Button,
  buttonVariants,
  type ButtonProps,
} from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  canLink,
  chooseAgain,
  chooseFolder,
  dismissProblem,
  namePlayer,
  onPhone,
  openFiles,
  openFolder,
  refresh,
  useLinkedFile,
} from "./linked-file";
import { CopyButton } from "../../shared/copy-path";
import type { Snapshot } from "./data";
import { copyFavourites } from "./favourites";
import { gearscapeText } from "../character/gearscape";
import { NameForm } from "../../shared/name-form";
import { ShareButton } from "../sharing/share-dialog";
import { useShare } from "../sharing/shares";
import { age, useNow } from "../../shared/time";

/** Phones do not have the plugins' folders, so files are chosen there instead. */
export const chooseLabel = () => (onPhone() ? "Choose file" : "Choose folder");

/** For browsers that cannot link a folder. `again` is for the one shown. */
export const ExportInput = ({
  ref,
  again,
}: {
  ref: Ref<HTMLInputElement>;
  again?: boolean;
}) => (
  <input
    ref={ref}
    type="file"
    hidden
    {...(onPhone()
      ? { accept: ".json,.csv,application/json,text/csv", multiple: true }
      : // React's types leave this out.
        { webkitdirectory: "" })}
    onChange={({ target }) => {
      const files = [...(target.files ?? [])];
      // So that choosing the same again counts as a change.
      target.value = "";
      if (onPhone()) void openFiles(files);
      else void openFolder(files, again);
    }}
  />
);

/** Opens the folder picker, or the input's in browsers that cannot link one. */
export const chooseExports = (
  input: HTMLInputElement | null,
  again?: boolean,
) => (canLink() && !onPhone() ? void chooseFolder(again) : input?.click());

/** Opens every character in a plugin's folder. */
export function ChooseExports({
  again,
  ...props
}: Omit<ButtonProps, "children"> & { again?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button {...props} onClick={() => chooseExports(input.current, again)}>
        {chooseLabel()}
      </Button>
      <ExportInput ref={input} again={again} />
    </>
  );
}

/** Says whose the shown file is, with the favourites it had without a name. */
export function nameShown(name: string) {
  copyFavourites(name);
  namePlayer(name);
}

/** Asks whose the shown file is, once there are others to tell it from. */
function WhoseFile() {
  const { players, player } = useLinkedFile(
    useShallow((s) => ({ players: s.players, player: s.player })),
  );
  const shown = players.find(({ id }) => id === player);
  if (!shown || shown.name || players.length < 2) return null;
  return (
    <NameForm
      key={shown.id}
      className="alert pile file-notice"
      label="This file doesn't say whose it is. Who is this?"
      save={nameShown}
    >
      {/* This may be a newer file of theirs. */}
      {players.map(
        ({ id, name, nameless }) =>
          name &&
          nameless && (
            <Button key={id} size="sm" onClick={() => nameShown(name)}>
              {name}
            </Button>
          ),
      )}
    </NameForm>
  );
}

/** Says what is wrong with the open file, if anything, and how to fix it. */
export function FileNotice() {
  const { data, link, problem, canRefresh } = useLinkedFile(
    useShallow((s) => ({
      data: s.data,
      link: s.link,
      problem: s.problem,
      canRefresh: s.canRefresh,
    })),
  );
  if (!data) return null;
  const again = (
    <>
      {canRefresh && (
        <Button size="sm" onClick={() => void refresh()}>
          Refresh
        </Button>
      )}
      <ChooseExports size="sm" again />
    </>
  );
  const [text, action] = problem
    ? [
        problem,
        problem === chooseAgain ? (
          <ChooseExports size="sm" />
        ) : (
          <Button size="sm" onClick={dismissProblem}>
            Dismiss
          </Button>
        ),
      ]
    : link === "paused"
      ? [
          canRefresh
            ? 'Live updates are paused. Press Refresh, then "Allow on every visit" to skip this next time.'
            : "This browser stops following files once the site is closed. Choose the folder again to resume live updates.",
          again,
        ]
      : link === "lost"
        ? [
            "The linked file has been moved or can't be read. This is its last export.",
            again,
          ]
        : [];
  if (!text) return <WhoseFile />;
  return (
    <div className="alert pile file-notice" role="status">
      <TriangleAlert aria-hidden />
      <span>{text}</span>
      {action}
    </div>
  );
}

/** Says that the page shows someone's shared export, and how to leave it. */
export function ShareNotice() {
  return (
    <div className="alert pile file-notice" role="status">
      <Info aria-hidden />
      <span>This is a shared copy. It doesn't update.</span>
      <Link to="/storage-log" className={buttonVariants({ size: "sm" })}>
        Open your own
      </Link>
    </div>
  );
}

function ExportAge({ saved }: { saved: string }) {
  const now = useNow();
  return (
    <span>
      Exported {age(saved, now)}
      <span className="file-date"> ({saved})</span>
    </span>
  );
}

/** How old the shared export is. */
export function ShareStatus({ id }: { id: string }) {
  const { data } = useShare(id);
  if (!data) return null;
  return (
    <footer>
      <span>Shared copy</span>
      <ExportAge saved={data.saved} />
      {data.prices?.complete === false && (
        <span>Prices unavailable, reload to try again</span>
      )}
    </footer>
  );
}

const gearscapeHint =
  "Copies the items in all your storages. For UIMs, only full sets from the POH. In GearScape's Best Setup, press Include, then the RuneLite icon, and paste.";

/** Copies what the shown character has, to find their best setups with. */
const GearscapeButton = ({ data }: { data: Snapshot }) => (
  <Tooltip>
    <TooltipTrigger
      aria-description={gearscapeHint}
      render={
        <CopyButton
          size="sm"
          variant="tile"
          copy={() => navigator.clipboard.writeText(gearscapeText(data))}
        >
          Copy for GearScape
        </CopyButton>
      }
    />
    <TooltipContent>{gearscapeHint}</TooltipContent>
  </Tooltip>
);

const liveHint =
  "Updates after each export. That's about once an hour with Export automatically turned on in OSRSKit.";

/** Whether the page updates itself, and how old what it shows is. */
export function FileStatus() {
  const { data, link, players, player } = useLinkedFile(
    useShallow((s) => ({
      data: s.data,
      link: s.link,
      players: s.players,
      player: s.player,
    })),
  );
  if (!data) return null;
  const live = link === "live";
  const online = players.find(({ id }) => id === player)?.online;
  return (
    <footer>
      {live ? (
        <Tooltip>
          <TooltipTrigger className="file-live" aria-description={liveHint}>
            Live
          </TooltipTrigger>
          <TooltipContent>{liveHint}</TooltipContent>
        </Tooltip>
      ) : (
        <span>
          {online
            ? "From your account"
            : link === "once"
              ? "Not live"
              : "Paused"}
        </span>
      )}
      <ExportAge saved={data.saved} />
      {data.prices?.complete === false && (
        <span>Prices unavailable, retrying</span>
      )}
      <ShareButton />
      <GearscapeButton data={data} />
    </footer>
  );
}
