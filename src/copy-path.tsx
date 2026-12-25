import { useState, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";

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

/** Copies something, and says for a moment whether that worked. */
export function CopyButton({
  copy,
  children,
  ...props
}: Omit<ButtonProps, "onClick"> & {
  copy: () => Promise<void>;
  children: ReactNode;
}) {
  const [result, setResult] = useState<string>();
  return (
    <Button
      {...props}
      onClick={async () => {
        // Browsers without a way to copy it throw right away.
        const copying = (async () => copy())();
        setResult(
          await copying.then(
            () => "Copied",
            () => "Couldn't copy",
          ),
        );
        setTimeout(() => setResult(undefined), 2000);
      }}
    >
      {result ?? children}
    </Button>
  );
}

export const CopyPath = ({ path }: { path: string }) => (
  <CopyButton
    size="sm"
    variant="tile"
    copy={() => navigator.clipboard.writeText(path)}
  >
    Copy path
  </CopyButton>
);
