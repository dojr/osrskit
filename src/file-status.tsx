import { useRef } from "react";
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
  chooseFile,
  closeFile,
  dismissProblem,
  openFile,
  resumeFile,
  useLinkedFile,
} from "./linked-file";
import { ShareButton } from "./share-dialog";
import { useShare } from "./shares";
import { age, useNow } from "./time";

/** Opens the file picker. The input is for browsers that cannot link files. */
export function ChooseFile(props: ButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        {...props}
        onClick={() => (canLink() ? chooseFile() : input.current?.click())}
      />
      <input
        ref={input}
        type="file"
        accept=".json,.csv,application/json,text/csv"
        hidden
        onChange={({ target }) => {
          if (target.files?.[0]) openFile(target.files[0]);
          // So that choosing the same file again counts as a change.
          target.value = "";
        }}
      />
    </>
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
          <ChooseFile size="sm">Choose file</ChooseFile>,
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
              <ChooseFile size="sm">Choose file</ChooseFile>,
            ]
          : [];
  if (!text) return null;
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
      <ChooseFile variant="tile" size="sm">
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
