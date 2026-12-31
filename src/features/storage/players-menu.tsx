import { useLocation, useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { ChevronDown } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { chooseExports, chooseLabel, ExportInput } from "./file-status";
import {
  clearFiles,
  onPhone,
  refresh,
  showPlayer,
  useLinkedFile,
} from "./linked-file";
import { OptionSelect } from "../../shared/shell";
import { RelativeAge } from "../../shared/relative-time";

const everyone = "everyone";

/**
 * Swaps between the characters whose files are open, or shows them together, and
 * adds more or closes all.
 */
export function PlayersMenu() {
  const { players, player, canRefresh } = useLinkedFile(
    useShallow((s) => ({
      players: s.players,
      player: s.player,
      canRefresh: s.canRefresh,
    })),
  );
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const together = useLocation({
    select: ({ pathname }) => pathname === "/everyone",
  });
  const shown = players.find(({ id }) => id === player);
  if (!shown) return null;
  return (
    <>
      {players.length > 1 && (
        <OptionSelect
          className="character-select"
          label="Character"
          options={[
            { value: everyone, label: "All characters" },
            ...players.map(({ id, label, saved }) => ({
              value: id,
              label,
              note: <RelativeAge updated={saved} />,
            })),
          ]}
          value={together ? everyone : shown.id}
          onChange={(id) => {
            if (id === everyone) return void navigate({ to: "/everyone" });
            void showPlayer(id);
            if (together) void navigate({ to: "/storage-log" });
          }}
        />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger className={buttonVariants({ size: "sm" })}>
          Storage folder
          <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canRefresh && (
            <DropdownMenuItem onClick={() => void refresh()}>
              Refresh
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => chooseExports(input.current)}>
            {chooseLabel()}
          </DropdownMenuItem>
          {/* What is only here from the account would come right back. */}
          {players.some(({ online }) => !online) && (
            <DropdownMenuItem
              title="Closes everyone listed and deletes this browser's copies. The files themselves, your history and what's saved to your account are kept."
              onClick={() => void clearFiles()}
            >
              {onPhone() ? "Clear files" : "Clear folder"}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Outside the menu, which is gone once a folder is picked. */}
      <ExportInput ref={input} />
    </>
  );
}
