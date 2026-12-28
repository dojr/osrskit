import { useState, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

const onWindows = () => navigator.userAgent.includes("Windows");

/** What to do with a copied path in a file picker, after "then". */
export function pasteHint(kind: string) {
  if (onWindows()) return `paste it as the ${kind} name.`;
  const keys = navigator.userAgent.includes("Mac") ? "Cmd+Shift+G" : "Ctrl+L";
  return `paste it in the file window with ${keys}.`;
}

/** A path in the home folder, as this computer writes it. */
export const localPath = (path: string) =>
  onWindows() ? "%USERPROFILE%" + path.slice(1).replaceAll("/", "\\") : path;

/** Copies something when pressed, and says for a moment whether that worked. */
function useCopy(copy: () => Promise<void>, label: ReactNode) {
  const [result, setResult] = useState<string>();
  return {
    onClick: async () => {
      // Browsers without a way to copy it throw right away.
      const copying = (async () => copy())();
      setResult(
        await copying.then(
          () => "Copied",
          () => "Couldn't copy",
        ),
      );
      setTimeout(() => setResult(undefined), 2000);
    },
    // Kept under the result, so that what is pressed stays as wide.
    children: (
      <span className="copy-label">
        <span className={result && "invisible"}>{label}</span>
        {result && <span>{result}</span>}
      </span>
    ),
  };
}

export function CopyButton({
  copy,
  children,
  ...props
}: Omit<ButtonProps, "onClick"> & {
  copy: () => Promise<void>;
  children: ReactNode;
}) {
  return <Button {...props} {...useCopy(copy, children)} />;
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

/** Copies a path from a menu, which stays open to show that it did. */
export function CopyPathItem({
  path,
  children,
  ...props
}: {
  path: string;
  title: string;
  children: ReactNode;
}) {
  const copy = useCopy(() => navigator.clipboard.writeText(path), children);
  return <DropdownMenuItem {...props} {...copy} closeOnClick={false} />;
}
