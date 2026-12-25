import { Link, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CopyPath, localPath, pasteHint } from "./copy-path";
import type { Snapshot } from "./data";
import { ChooseFile } from "./file-status";
import {
  canFollow,
  dismissProblem,
  onPhone,
  useLinkedFile,
} from "./linked-file";
import { useShare } from "./shares";
import { Shell } from "./shell";

type PageProps = {
  title: string;
  closable?: boolean;
  children: (data: Snapshot) => ReactNode;
};

/** A page about the shared export in the URL, or else about the open one. */
export function ExportPage(props: PageProps) {
  const { share } = useSearch({ strict: false });
  return share ? (
    <SharedPage key={share} id={share} {...props} />
  ) : (
    <LinkedPage {...props} />
  );
}

function SharedPage({
  id,
  title,
  closable,
  children,
}: PageProps & { id: string }) {
  const { status, data } = useShare(id);
  if (data) return children(data);
  if (status === "loading")
    return (
      <Shell title={title} closable={closable}>
        <div className="empty" role="status">
          Loading...
        </div>
      </Shell>
    );
  return (
    <Shell title={title} className="page-fitted">
      <div className="empty open-file" role="alert">
        <h1 className="osrs-text-bold">
          {status === "gone"
            ? "This link no longer works"
            : "Couldn't open this link"}
        </h1>
        <p>
          {status === "gone"
            ? "Shared links only work for up to 24 hours, and whoever made one can delete it sooner. Ask for a new one."
            : "Check your connection, then reload the page."}
        </p>
        <Link to="/storage-log">Open your own storage</Link>
      </div>
    </Shell>
  );
}

/** Asks for the file when there is none. */
function LinkedPage({ title, closable, children }: PageProps) {
  const { status, data } = useLinkedFile();
  if (data) return children(data);
  const reopening = status === "reopening";
  // Hidden until it is known which of the two sizes is next.
  if (status === "starting")
    return (
      <Shell title={title} closable={closable} className="page-waiting">
        {null}
      </Shell>
    );
  return (
    <Shell
      title={title}
      closable={closable}
      className={reopening ? undefined : "page-fitted"}
    >
      {reopening ? (
        <div className="empty" role="status">
          Loading...
        </div>
      ) : (
        <OpenFile />
      )}
    </Shell>
  );
}

const Problem = () => {
  const { problem } = useLinkedFile();
  return (
    problem && (
      <p className="open-problem" role="alert">
        {problem}
      </p>
    )
  );
};

/** One of the plugins to open a file from, and where it saves that file. */
function PluginFile({
  name,
  path,
  steps,
  children,
}: {
  name: string;
  path: string;
  /** How to get the file, up to copying its path. */
  steps: ReactNode;
  /** What to know once it is open. */
  children: ReactNode;
}) {
  const { status } = useLinkedFile();
  const opening = status === "opening";
  const local = localPath(path);
  return (
    // What was wrong with the last file is not about the next one.
    <Dialog onOpenChange={(open) => open && dismissProblem()}>
      <DialogTrigger render={<Button />}>{name}</DialogTrigger>
      <DialogContent title={name} className="share-dialog">
        <ScrollArea className="share-body">
          <DialogDescription>{steps}</DialogDescription>
          {!onPhone() && (
            <>
              <p>Copy the path, press Choose file, then {pasteHint("file")}</p>
              <code className="open-path">{local}</code>
            </>
          )}
          <div className="share-actions">
            {!onPhone() && <CopyPath path={local} />}
            <ChooseFile size="sm" variant="tile" disabled={opening}>
              {opening ? "Opening..." : "Choose file"}
            </ChooseFile>
          </div>
          <Problem />
          <p className="open-private">{children}</p>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

function OpenFile() {
  return (
    <div className="empty open-file">
      <h1 className="osrs-text-bold">Open your storage</h1>
      <p>Which RuneLite plugin do you use?</p>
      <div className="open-plugins">
        <PluginFile
          name="OSRSKit"
          path="~/.runelite/plugin-data/osrskit/storage.json"
          steps="Press Export now in the plugin's sidebar panel. Then press Open export folder and drag storage.json here, or open it by its path."
        >
          {canFollow()
            ? "The page then updates whenever the plugin saves."
            : "This browser can't follow the file, so open it again to see changes. Chrome, Edge and Firefox on a computer update by themselves."}
        </PluginFile>
        <PluginFile
          name="Dude, Where's My Stuff?"
          path="~/.runelite/plugin-data/dude-wheres-my-stuff"
          steps="Right-click your name at the top of the plugin's sidebar panel and press Export items to CSV. It saves a new file each time, in a hidden folder with your character's name."
        >
          Open the newest file to see changes. It has your items but not your
          ships.
        </PluginFile>
      </div>
      <Problem />
      <p>Or drop the file anywhere on this page.</p>
      <p className="open-private">
        Your export stays in this browser unless you share it.
      </p>
      <Link to="/faq" className="faq-link">
        Need help? Read the FAQ
      </Link>
    </div>
  );
}
