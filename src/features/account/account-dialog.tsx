import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  deleteAccount,
  loginUrl,
  logOut,
  removeCharacter,
  renameCharacter,
  saveCharacter,
  showAccount,
  useAccount,
  type Account,
} from "./account";
import { useAction } from "./account-action";
import { ConfirmButton } from "../../shared/confirm-button";
import { useServiceError } from "../../shared/query-client";
import { ApiTokensSection } from "./api-tokens-section";
import { DinkSection } from "./dink-section";
import { formatTimestamp } from "../storage/export-file";
import { nameShown } from "../storage/file-status";
import { useLinkedFile } from "../storage/linked-file";
import { NameForm } from "../../shared/name-form";
import { findPlayer, nameKey } from "../storage/players";
import { RelativeAge } from "../../shared/relative-time";

type Row = {
  key: string;
  label: string;
  /** The open player, if they are open here. */
  id?: string;
  named: boolean;
  /** When the export was made. */
  exported: string;
  /** What they are called in the account, if they are saved to it. */
  saved?: string;
  /** What they were called before, if they are saved. */
  past?: string[];
  /** Who has had this name before, if they are not saved. */
  formerly?: string;
  /** Set when this browser has nothing else of them than what is saved. */
  online?: boolean;
};

/** Everyone who is open here or saved to the account. */
function useRows({ characters }: Account): Row[] {
  const players = useLinkedFile((s) => s.players);
  const names = characters.map(({ character, modified, past }) => ({
    name: character,
    modified,
    past,
  }));
  const had = (name: string) =>
    names.find(({ past }) =>
      past.some((old) => nameKey(old) === nameKey(name)),
    );
  return [
    ...players.map(({ id, label, name, saved, online }) => {
      const character = name ? findPlayer(names, name) : undefined;
      return {
        key: id,
        id,
        label,
        named: name !== undefined,
        exported: saved,
        saved: character?.name,
        past: character?.past,
        formerly: name && !character ? had(name)?.name : undefined,
        online,
      };
    }),
    // Those that are still on their way here.
    ...names
      .filter(({ name }) => !findPlayer(players, name))
      .map(({ name, modified, past }) => ({
        key: name,
        label: name,
        named: true,
        exported: formatTimestamp(new Date(modified).toISOString()),
        saved: name,
        past,
      })),
  ];
}

function CharacterRow({
  row,
  others,
}: {
  row: Row;
  /** Who is saved, one of whom may have this name now. */
  others: string[];
}) {
  const player = useLinkedFile((s) => s.player);
  const { label, id, saved, past, formerly } = row;
  /** Whose new name this is, once that was chosen. */
  const [from, setFrom] = useState<string>();
  const saving = useAction(
    async () => id && saveCharacter(id),
    "Couldn't save this character. Try again.",
  );
  const removing = useAction(
    async () => saved && removeCharacter(saved),
    "Couldn't remove this character. Try again.",
  );
  const renaming = useAction(
    async () => id && from && renameCharacter(id, from),
    "Couldn't change the name. Try again.",
  );
  const busy = saving.busy || renaming.busy;
  return (
    <li>
      <div className="share-link">
        <b>{label}</b>
        <div>
          <span>{saved ? "Saved" : "Only in this browser"}</span>
          <span>
            Exported <RelativeAge updated={row.exported} />
          </span>
          {!!past?.length && <span>Was {past.join(", ")}</span>}
          {formerly && <span>Old name of {formerly}</span>}
        </div>
      </div>
      {saved ? (
        <ConfirmButton
          confirm="Sure?"
          label={label + " from your account"}
          disabled={removing.busy}
          onConfirm={removing.run}
        >
          Remove
        </ConfirmButton>
      ) : (
        row.named && (
          <>
            {others.length > 0 && !formerly && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className={buttonVariants({ size: "sm", variant: "tile" })}
                  aria-label={label + " is a new name"}
                  disabled={busy}
                >
                  New name
                  <ChevronDown />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {others.map((name) => (
                    <DropdownMenuItem key={name} onClick={() => setFrom(name)}>
                      Was {name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button
              size="sm"
              variant="tile"
              aria-label={"Save " + label + " to your account"}
              disabled={busy}
              onClick={saving.run}
            >
              {saving.busy ? "Saving..." : "Save"}
            </Button>
          </>
        )
      )}
      {!saved && from && others.includes(from) && (
        <div className="account-rename">
          <p>
            Is {label} the new name of {from}? This export replaces the one
            saved for {from}.
          </p>
          <Button
            size="sm"
            variant="tile"
            disabled={busy}
            onClick={renaming.run}
          >
            {renaming.busy ? "Saving..." : "Yes, same character"}
          </Button>
          <Button
            size="sm"
            variant="tile"
            disabled={busy}
            onClick={() => setFrom(undefined)}
          >
            Cancel
          </Button>
        </div>
      )}
      {!row.named &&
        (id === player ? (
          <NameForm
            label="To save it, say whose file this is."
            save={(name) => {
              nameShown(name);
              void saving.run();
            }}
          />
        ) : (
          <p className="share-note">Open it first to say whose it is.</p>
        ))}
      {saving.problem || renaming.problem || removing.problem}
    </li>
  );
}

function LoggedIn({ account }: { account: Account }) {
  const { failed } = useAccount();
  const serviceError = useServiceError();
  const rows = useRows(account);
  const leaving = useAction(logOut, "Couldn't log out. Try again.");
  const deleting = useAction(
    deleteAccount,
    "Couldn't delete your account. Try again.",
  );
  return (
    <>
      <DialogDescription>
        Logged in as <b>{account.name}</b>. Characters you save open on every
        device you log in on. Your account keeps the newest export of each.
      </DialogDescription>
      {serviceError ? (
        <p className="open-problem" role="alert">
          {serviceError.notice}
        </p>
      ) : (
        failed && (
          <p className="open-problem" role="alert">
            Couldn't reach your account. Trying again in a few minutes.
          </p>
        )
      )}
      <section>
        <h3 className="osrs-text-bold">Your characters</h3>
        {rows.length ? (
          <ul className="share-links">
            {rows.map((row) => (
              <CharacterRow
                key={row.key}
                row={row}
                others={account.characters.map(({ character }) => character)}
              />
            ))}
          </ul>
        ) : (
          <p>None yet. Open an export on the Storage Log to save it.</p>
        )}
      </section>
      <DinkSection account={account} />
      <ApiTokensSection account={account} />
      <section>
        <div className="account-actions">
          <Button
            size="sm"
            variant="tile"
            disabled={leaving.busy}
            onClick={leaving.run}
          >
            Log out
          </Button>
          <ConfirmButton
            confirm="Really delete everything"
            disabled={deleting.busy}
            onConfirm={deleting.run}
          >
            Delete account
          </ConfirmButton>
        </div>
        {leaving.problem || deleting.problem}
      </section>
    </>
  );
}

const LoggedOut = () => {
  const { failed, loginFailed } = useAccount();
  const serviceError = useServiceError();
  const unavailable = !!serviceError || failed;
  return (
    <>
      <DialogDescription>
        Save your characters to an account to open them on your phone or another
        computer.
      </DialogDescription>
      {serviceError ? (
        <p className="open-problem" role="alert">
          {serviceError.notice}
        </p>
      ) : failed ? (
        <p className="open-problem" role="alert">
          Couldn't reach the account server right now. Reload the page to try
          again.
        </p>
      ) : (
        loginFailed && (
          <p className="open-problem" role="alert">
            Couldn't log in with Discord. Try again.
          </p>
        )
      )}
      {unavailable ? (
        <Button disabled>Log in with Discord</Button>
      ) : (
        /* An ordinary link, as it leaves the site. */
        <a href={loginUrl()} className={buttonVariants()}>
          Log in with Discord
        </a>
      )}
      <p className="share-note">
        Discord only tells us your user ID and name. Nothing is saved until you
        choose a character.
      </p>
    </>
  );
};

/** Where to log in, choose which characters are saved, and log out. */
export function AccountDialog() {
  const { account, open } = useAccount();
  return (
    <Dialog open={open} onOpenChange={showAccount}>
      <DialogContent
        title={account ? "Your account" : "Log in"}
        className="share-dialog"
      >
        <ScrollArea className="share-body">
          {account ? <LoggedIn account={account} /> : <LoggedOut />}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
