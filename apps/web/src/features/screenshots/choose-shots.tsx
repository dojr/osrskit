import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CopyPath, localPath, pasteHint } from "../../shared/copy-path";
import { canLink } from "../storage/linked-file";
import type { Shot } from "./runelite-screenshots";
import { folderShots } from "./shot-folder";

/** Asks for RuneLite's screenshots folder and reads what is in it. */
export function ChooseShots({
  found,
  children,
  note,
}: {
  /** The folder is only there in browsers that can open it again later. */
  found: (shots: Shot[], folder?: FileSystemDirectoryHandle) => void;
  /** What it is for, above the button. */
  children: ReactNode;
  /** Shown at the end. */
  note?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string>();
  /** Set once the browser refuses its own picker. */
  const [refused, setRefused] = useState(false);
  const path = localPath("~/.runelite/screenshots");

  async function read(chosen: FileSystemDirectoryHandle | File[]) {
    setReading(true);
    setProblem(undefined);
    try {
      const shots = await folderShots(chosen);
      if (shots.length)
        return found(shots, Array.isArray(chosen) ? undefined : chosen);
      setProblem(
        "There are no screenshots from RuneLite in that folder. Choose the one called screenshots.",
      );
    } catch {
      setProblem("The browser couldn't read that folder. Try again.");
    }
    setReading(false);
  }
  async function choose() {
    if (!canLink() || refused) return input.current?.click();
    let folder: FileSystemDirectoryHandle;
    try {
      folder = await window.showDirectoryPicker!({ id: "osrskit-shots" });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setRefused(true);
      return setProblem("The browser couldn't open that. Choose it again.");
    }
    await read(folder);
  }
  return (
    <div className="upload-choose">
      {children}
      <Button disabled={reading} onClick={() => void choose()}>
        {reading ? "Looking..." : "Choose folder"}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        aria-label="Screenshots folder"
        // React's types leave this out.
        {...{ webkitdirectory: "" }}
        onChange={({ target }) => {
          const files = [...(target.files ?? [])];
          // So that choosing the same again counts as a change.
          target.value = "";
          if (files.length) void read(files);
        }}
      />
      {problem && (
        <p className="open-problem" role="alert">
          {problem}
        </p>
      )}
      <div className="open-path">
        <p>Copy this path and {pasteHint("folder")}</p>
        <code>{path}</code>
        <CopyPath path={path} />
      </div>
      {note}
    </div>
  );
}
