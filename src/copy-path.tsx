import { useState } from "react";
import { Button } from "@/components/ui/button";

const onWindows = () => navigator.userAgent.includes("Windows");

/** What to do with a copied path in a file picker, after "then". */
export function pasteHint(kind: string) {
  if (onWindows()) return `paste it as the ${kind} name.`;
  const keys = navigator.userAgent.includes("Mac") ? "Cmd+Shift+G" : "Ctrl+L";
  return `press ${keys} in the file window and paste it.`;
}

/** A path in the home folder, as this computer writes it. */
export const localPath = (path: string) =>
  onWindows() ? "%USERPROFILE%" + path.slice(1).replaceAll("/", "\\") : path;

export function CopyPath({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="tile"
      onClick={async () => {
        await navigator.clipboard.writeText(path);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "Copied" : "Copy path"}
    </Button>
  );
}
