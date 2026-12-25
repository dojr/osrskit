import { useRef, type Ref } from "react";
import { Link } from "@tanstack/react-router";
import { Info, TriangleAlert } from "lucide-react";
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
  chooseFiles,
  chooseFolder,
  closeFile,
  dismissProblem,
  namePlayer,
  openFiles,
  openFolder,
  resumeFile,
  useLinkedFile,
} from "./linked-file";
import { copyFavourites } from "./favourites";
import { NameForm } from "./name-form";
import { ShareButton } from "./share-dialog";
import { useShare } from "./shares";
import { age, useNow } from "./time";

/** Picks files where they cannot be linked. */
export function FileInput({
  ref,
  replace,
}: {
  ref: Ref<HTMLInputElement>;
  replace?: boolean;
}) {
  return (
    <input
      ref={ref}
      type="file"
      accept=".json,.csv,application/json,text/csv"
      multiple={!replace}
      hidden
      onChange={({ target }) => {
        if (target.files?.length) void openFiles([...target.files], replace);
        // So that choosing the same file again counts as a change.
        target.value = "";
      }}
    />
  );
}

/** Opens the file picker, or the input's in browsers that cannot link files. */
export const pickFiles = (input: HTMLInputElement | null, replace?: boolean) =>
  canLink() ? void chooseFiles(replace) : input?.click();

/** Picks a folder where it cannot be linked. */
export const FolderInput = ({ ref }: { ref: Ref<HTMLInputElement> }) => (
  <input
    ref={ref}
    type="file"
    // React's types leave this out.
    {...{ webkitdirectory: "" }}
    hidden
    onChange={({ target }) => {
      if (target.files) void openFolder(target.files);
      target.value = "";
    }}
  />
);

/** Opens the folder picker, or the input's in browsers that cannot link files. */
export const pickFolder = (input: HTMLInputElement | null) =>
  canLink() ? void chooseFolder() : input?.click();

/** Opens every character in the plugin's folder. */
export function ChooseFolder(props: ButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button {...props} onClick={() => pickFolder(input.current)} />
      <FolderInput ref={input} />
    </>
  );
}

/** `replace` asks for one file, to take the place of the one shown. */
export function ChooseFile({
  replace,
  ...props
}: ButtonProps & { replace?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button {...props} onClick={() => pickFiles(input.current, replace)} />
      <FileInput ref={input} replace={replace} />
    </>
  );
}

/** Asks whose the shown file is, once there are others to tell it from. */
function WhoseFile() {
  const { players, player } = useLinkedFile();
  const shown = players.find(({ id }) => id === player);
  if (!shown || shown.name || players.length < 2) return null;
  function save(name: string) {
    copyFavourites(name);
    namePlayer(name);
  }
  return (
    <NameForm
      key={shown.id}
      className="alert pile file-notice"
      label="This file doesn't say whose it is. Who is this?"
      save={save}
    >
      {/* This may be a newer file of theirs. */}
      {players.map(
        ({ id, name, nameless }) =>
          name &&
          nameless && (
            <Button key={id} size="sm" onClick={() => save(name)}>
              {name}
            </Button>
          ),
      )}
    </NameForm>
  );
}

/** Says what is wrong with the open file, if anything, and how to fix it. */
export function FileNotice() {
  const { data, link, problem } = useLinkedFile();
  if (!data) return null;
  const [text, action] = problem
    ? [
        problem,
        problem === chooseAgain ? (
          <ChooseFile size="sm">Choose file</ChooseFile>
        ) : (
          <Button size="sm" onClick={dismissProblem}>
            Dismiss
          </Button>
        ),
      ]
    : link === "paused" && !canLink()
      ? [
          "This browser stops following the file when the page reloads. Choose it again to resume live updates.",
          <ChooseFile size="sm" replace>
            Choose file
          </ChooseFile>,
        ]
      : link === "paused"
        ? [
            'Live updates are paused. Press Resume, then "Allow on every visit" to skip this next time.',
            <Button size="sm" onClick={resumeFile}>
              Resume
            </Button>,
          ]
        : link === "lost"
          ? [
              "The linked file has been moved or can't be read. This is its last export.",
              <ChooseFile size="sm" replace>
                Choose file
              </ChooseFile>,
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

const liveHint =
  "Updates after each export. That's about once an hour with Export automatically turned on in OSRSKit.";

/** Whether the page updates itself, and how old what it shows is. */
export function FileStatus() {
  const { data, link } = useLinkedFile();
  if (!data) return null;
  const live = link === "live";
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
        <span>{link === "once" ? "Not live" : "Paused"}</span>
      )}
      <ExportAge saved={data.saved} />
      {data.prices?.complete === false && (
        <span>Prices unavailable, retrying</span>
      )}
      <ShareButton />
      <ChooseFile variant="tile" size="sm" replace>
        {link === "once" ? "Open latest" : "Change file"}
      </ChooseFile>
      <Button
        variant="tile"
        size="sm"
        title="Also deletes this browser's copy. The file itself is kept."
        onClick={closeFile}
      >
        Close file
      </Button>
    </footer>
  );
}
