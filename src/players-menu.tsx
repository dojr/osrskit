import { useRef } from "react";
import { ChevronDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FileInput, FolderInput, pickFiles, pickFolder } from "./file-status";
import { closeFile, onPhone, showPlayer, useLinkedFile } from "./linked-file";
import { age, useNow } from "./time";

/**
 * Swaps between the characters whose files are open, adds more, and changes or
 * closes the file of the one shown.
 */
export function PlayersMenu() {
  const { players, player, link } = useLinkedFile();
  const now = useNow();
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const change = useRef<HTMLInputElement>(null);
  const shown = players.find(({ id }) => id === player);
  if (!shown) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className={buttonVariants({ size: "sm" }) + " players"}
          aria-label={"Players, showing " + shown.label}
        >
          {/* A lone file without a name has nothing to be told from. */}
          {shown.name || players.length > 1 ? shown.label : "Players"}
          <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuRadioGroup
            aria-label="Players"
            value={player}
            onValueChange={(id: string) => void showPlayer(id)}
          >
            {players.map(({ id, label, saved }) => (
              <DropdownMenuRadioItem
                key={id}
                value={id}
                className="balance-row"
              >
                {label} <span className="muted">{age(saved, now)}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => pickFiles(files.current)}>
            Add file
          </DropdownMenuItem>
          {!onPhone() && (
            <DropdownMenuItem onClick={() => pickFolder(folder.current)}>
              Add folder
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => pickFiles(change.current, true)}>
            {link === "once" ? "Open latest" : "Change file"}
          </DropdownMenuItem>
          <DropdownMenuItem
            title="Also deletes this browser's copy. The file itself is kept."
            onClick={() => void closeFile()}
          >
            Close file
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Outside the menu, which is gone once a file is picked. */}
      <FileInput ref={files} />
      <FolderInput ref={folder} />
      <FileInput ref={change} replace />
    </>
  );
}
