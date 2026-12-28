import { Link } from "@tanstack/react-router";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CopyPath, localPath, pasteHint } from "../../shared/copy-path";
import { onPhone } from "../storage/linked-file";
import { chosenFiles } from "./loot-files";
import { addLoot } from "./loot-state";
import type { Loot } from "./loot-store";

export const trackerPath = "~/.runelite/profiles2/$rsprofile--1.properties";
export const loggerPath = "~/.runelite/loots";

/** Splits "hash-Game Mode". Hashes can start with a minus. */
export function splitCharacter(key: string) {
  const [, hash = key, mode] = /^(-?\d+)-(.+)$/.exec(key) ?? [];
  return { hash, mode };
}

export function characterLabel(key: string, names: Loot["characters"]) {
  const { hash, mode } = splitCharacter(key);
  // Old logs are in folders named after a login, which may be an email address.
  const name =
    names[hash] ??
    (/^-?\d+$/.test(hash) ? "Account " + hash.slice(-4) : "Old account");
  return name + (mode ? " (" + mode + ")" : "");
}

/** Buttons for picking files, for when they cannot be dragged. */
export function useFilePickers() {
  const folder = useRef<HTMLInputElement>(null);
  const profile = useRef<HTMLInputElement>(null);
  const backup = useRef<HTMLInputElement>(null);
  const input = (ref: typeof folder, label: string, props: object) => (
    <input
      ref={ref}
      type="file"
      hidden
      aria-label={label}
      onChange={(event) => {
        const { files } = event.target;
        if (files?.length) void addLoot(chosenFiles(files));
        // So the same files can be picked again.
        event.target.value = "";
      }}
      {...props}
    />
  );
  return {
    inputs: (
      <>
        {input(folder, "Loots folder", { webkitdirectory: "" })}
        {input(profile, "Loot Tracker file", { accept: ".properties" })}
        {input(backup, "Loot backup", { accept: ".json,application/json" })}
      </>
    ),
    pickFolder: () => folder.current?.click(),
    pickProfile: () => profile.current?.click(),
    pickBackup: () => backup.current?.click(),
  };
}

/** Where one kind of loot is, with buttons to get it. */
function LootSection({
  title,
  children,
  path,
  choose,
}: {
  title: string;
  children: ReactNode;
  path: string;
  choose: ReactNode;
}) {
  return (
    <section>
      <h2 className="osrs-text-bold">{title}</h2>
      <p>{children}</p>
      {!onPhone() && <code>{localPath(path)}</code>}
      <div className="loot-buttons">
        {choose}
        {!onPhone() && <CopyPath path={localPath(path)} />}
      </div>
    </section>
  );
}

export function LootWelcome({
  busy,
  pickFolder,
  pickProfile,
  pickBackup,
}: {
  busy?: boolean;
  pickFolder: () => void;
  pickProfile: () => void;
  pickBackup: () => void;
}) {
  return (
    <div className="loot-welcome">
      <h1 className="osrs-text-bold">Drop your loot here</h1>
      <p>
        Browse your RuneLite loot by boss, monster and item. Add either of
        these, or both for the fullest record.
      </p>
      <LootSection
        title="Loot Tracker"
        path={trackerPath}
        choose={
          <Button size="sm" disabled={busy} onClick={pickProfile}>
            Choose file
          </Button>
        }
      >
        RuneLite's own totals for each monster, and your character names.
      </LootSection>
      <LootSection
        title="Loot Logger"
        path={loggerPath}
        choose={
          <Button size="sm" disabled={busy} onClick={pickFolder}>
            Choose folder
          </Button>
        }
      >
        Every kill with its date and drops, if you use the Loot Logger plugin.
      </LootSection>
      {!onPhone() && (
        <p className="loot-hint">
          Both are in a hidden folder. Copy a path, press its Choose button,
          then {pasteHint("file or folder")} You can also drop the whole{" "}
          <b>.runelite</b> folder here. Only these two are read.
        </p>
      )}
      <section>
        <h2 className="osrs-text-bold">Backup</h2>
        <p>Loot you downloaded from this page before.</p>
        <div className="loot-buttons">
          <Button size="sm" disabled={busy} onClick={pickBackup}>
            Choose backup
          </Button>
        </div>
      </section>
      <p className="loot-hint">
        Your loot stays in this browser and isn't uploaded.
      </p>
      <Link to="/faq" className="loot-help">
        Need help? Read the FAQ
      </Link>
    </div>
  );
}
