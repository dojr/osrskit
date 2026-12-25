import { Link, useSearch } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  LeftArrowBtn,
  LeftArrowHoveredBtn,
} from "@/components/ui/button-sprites";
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

/** Where to find a plugin's file and how to open it, with a way back. */
function PluginFile({
  title,
  intro,
  finding,
  copying,
  path,
  back,
}: {
  title: string;
  intro: ReactNode;
  /** Where the file is, on the computer it was saved on. */
  finding: string;
  /** How to get there with the path instead. */
  copying: string;
  path: string;
  back: () => void;
}) {
  const { status } = useLinkedFile();
  const opening = status === "opening";
  const local = localPath(path);
  return (
    <>
      <button
        type="button"
        className="open-back"
        aria-label="Choose another plugin"
        title="Back"
        onClick={back}
        // The button that was pressed to get here is gone.
        autoFocus
      >
        <LeftArrowBtn />
        <LeftArrowHoveredBtn />
      </button>
      <h1 className="osrs-text-bold">{title}</h1>
      <p>{intro}</p>
      <ChooseFile disabled={opening}>
        {opening ? "Opening..." : "Choose file"}
      </ChooseFile>
      <Problem />
      {!onPhone() && (
        <div className="open-path">
          <p>{finding}</p>
          <p>{copying}</p>
          <code>{local}</code>
          <CopyPath path={local} />
        </div>
      )}
    </>
  );
}

function OpenFile() {
  const [plugin, setPlugin] = useState<"osrskit" | "dwms">();
  function show(next: typeof plugin) {
    // What was wrong with the last file is not about the next one.
    dismissProblem();
    setPlugin(next);
  }
  const back = () => show(undefined);
  return (
    <div className="empty open-file">
      {plugin === "osrskit" ? (
        <PluginFile
          title="Open your OSRSKit export"
          intro={
            <>
              Choose the storage.json saved by the OSRSKit plugin, or drop it
              anywhere on this page.{" "}
              {canFollow()
                ? "The page then updates whenever the plugin saves."
                : "This browser can't follow the file, so open it again to see changes. Chrome, Edge and Firefox on a computer update by themselves."}
            </>
          }
          finding="It's in a hidden folder. Press Open export folder in the plugin's sidebar panel, then drag the file here."
          copying={`Or copy its path. Press Choose file, then ${pasteHint("file")}`}
          path="~/.runelite/plugin-data/osrskit/storage.json"
          back={back}
        />
      ) : plugin === "dwms" ? (
        <PluginFile
          title="Open your DWMS export"
          intro="Choose the CSV that Dude, Where's My Stuff? saved, or drop it anywhere on this page. It has your items but not your ships."
          finding="To make one, right-click your name at the top of the plugin's sidebar panel and press Export items to CSV."
          copying={`It's in a hidden folder. Copy the path, press Choose file, then ${pasteHint("file")} Open the folder with your name and pick the newest file.`}
          path="~/.runelite/plugin-data/dude-wheres-my-stuff"
          back={back}
        />
      ) : (
        <>
          <h1 className="osrs-text-bold">Open your storage</h1>
          <p>Which RuneLite plugin do you use?</p>
          <div className="open-plugins">
            <Button onClick={() => show("osrskit")}>OSRSKit</Button>
            <Button onClick={() => show("dwms")}>
              Dude, Where's My Stuff?
            </Button>
          </div>
          <Problem />
          <p>Or drop the file anywhere on this page.</p>
        </>
      )}
      <p className="open-private">
        Your export stays in this browser unless you share it.
      </p>
      <Link to="/faq" className="faq-link">
        Need help? Read the FAQ
      </Link>
    </div>
  );
}
