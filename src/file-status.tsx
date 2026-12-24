import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  canLink,
  chooseFile,
  closeFile,
  dismissProblem,
  dropFile,
  openFile,
  resumeFile,
  startLinkedFile,
  useLinkedFile,
} from "./linked-file";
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
        accept=".json,application/json"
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
        <Button size="sm" onClick={dismissProblem}>
          Dismiss
        </Button>,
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

/** Whether the page updates itself, and how old what it shows is. */
export function FileStatus() {
  const { data, link } = useLinkedFile();
  const now = useNow();
  if (!data) return null;
  const live = link === "live";
  return (
    <footer>
      <span className={live ? "file-live" : undefined}>
        {live ? "Live" : link === "once" ? "Not live" : "Paused"}
      </span>
      <span>
        Exported {age(data.saved, now)}
        <span className="file-date"> ({data.saved})</span>
      </span>
      {!data.priced && <span>Prices unavailable, retrying</span>}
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

const hasFiles = (event: DragEvent) =>
  event.dataTransfer?.types.includes("Files");

/** Lets the file be dropped anywhere, on every page. */
export function FileDrop() {
  const [over, setOver] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    void startLinkedFile();
    const events = new AbortController();
    const listen = (
      type: "dragover" | "dragleave" | "drop",
      listener: (event: DragEvent) => void,
    ) => addEventListener(type, listener, { signal: events.signal });
    listen("dragover", (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = "copy";
      setOver(true);
    });
    listen("dragleave", (event) => {
      // Only when leaving the window, not when moving between elements.
      if (!event.relatedTarget) setOver(false);
    });
    listen("drop", (event) => {
      setOver(false);
      if (!hasFiles(event)) return;
      event.preventDefault();
      void dropFile(event.dataTransfer!);
      // The other pages have nothing to show from it.
      if (!["/storage-log", "/ships"].includes(location.pathname))
        void navigate({ to: "/storage-log" });
    });
    return () => events.abort();
  }, [navigate]);
  return (
    over && (
      <div className="file-drop">
        <div className="alert pile">Drop storage.json to open it</div>
      </div>
    )
  );
}
