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
import { FileInput, pickFiles } from "./file-status";
import { showPlayer, useLinkedFile } from "./linked-file";
import { age, useNow } from "./time";

/** Swaps between the characters whose files are open, and adds more. */
export function PlayersMenu() {
  const { players, player } = useLinkedFile();
  const now = useNow();
  const input = useRef<HTMLInputElement>(null);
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
          <DropdownMenuItem onClick={() => pickFiles(input.current)}>
            Add players
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Outside the menu, which is gone once a file is picked. */}
      <FileInput ref={input} />
    </>
  );
}
