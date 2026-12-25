import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { CopyPath, localPath, pasteHint } from "./copy-path";
import type { Snapshot } from "./data";
import { ChooseFile } from "./file-status";
import { canFollow, onPhone, useLinkedFile } from "./linked-file";
import { Shell } from "./shell";

/** A page about the open export, which asks for the file when there is none. */
export function ExportPage({
  title,
  closable,
  children,
}: {
  title: string;
  closable?: boolean;
  children: (data: Snapshot) => ReactNode;
}) {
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

function OpenFile() {
  const { status, problem } = useLinkedFile();
  const path = localPath("~/.runelite/plugin-data/osrskit/storage.json");
  const opening = status === "opening";
  return (
    <div className="empty open-file">
      <h1 className="osrs-text-bold">Open your OSRSKit export</h1>
      <p>
        Choose the storage.json saved by the OSRSKit plugin, or drop it anywhere
        on this page.{" "}
        {canFollow()
          ? "The page then updates whenever the plugin saves."
          : "This browser can't follow the file, so open it again to see changes. Chrome, Edge and Firefox on a computer update by themselves."}
      </p>
      <ChooseFile disabled={opening}>
        {opening ? "Opening..." : "Choose file"}
      </ChooseFile>
      {problem && (
        <p className="open-problem" role="alert">
          {problem}
        </p>
      )}
      {!onPhone() && (
        <div className="open-path">
          <p>
            It's in a hidden folder. Press Open export folder in the plugin's
            sidebar panel, then drag the file here.
          </p>
          <p>Or copy its path. Press Choose file, then {pasteHint("file")}</p>
          <code>{path}</code>
          <CopyPath path={path} />
        </div>
      )}
      <p className="open-private">
        Your export stays in this browser and isn't uploaded.
      </p>
      <Link to="/faq" className="faq-link">
        Need help? Read the FAQ
      </Link>
    </div>
  );
}
