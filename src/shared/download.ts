import { localDay } from "./time";

/** Downloads a backup, named after what is in it and today's date. */
export function downloadBackup(name: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name + "-" + localDay(Date.now()) + ".json";
  link.click();
  // Some browsers only start reading it after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
