import { ChevronDown } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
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
  startAccount,
  useAccount,
  type Account,
} from "./account";
import { formatTimestamp } from "./export-file";
import { nameShown } from "./file-status";
import { useLinkedFile } from "./linked-file";
import { NameForm } from "./name-form";
import { findPlayer, nameKey } from "./players";
import { age, useNow } from "./time";

/** Opens the account's dialog, or the one to log in with. */
export function AccountButton() {
  const { account } = useAccount();
  // Here, as every page has it, and React has then taken over the page that the
  // dialog may open on.
  useEffect(startAccount, []);
  return (
    <Button
      size="sm"
      aria-haspopup="dialog"
      // Keeps its place until it is known which of the two it is.
      className={account === undefined ? "invisible" : undefined}
      onClick={() => showAccount(true)}
    >
      {account ? "Account" : "Log in"}
    </Button>
  );
}

/** Does something with the account, and says so while it takes and if it fails. */
function useAction(action: () => Promise<unknown>, problem: string) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  return {
    busy,
    run: async () => {
      setBusy(true);
      setFailed(undefined);
      await action().catch((error) =>
        setFailed(
          error instanceof Error && error.message === "Too many characters"
            ? "Your account is full. Remove another character first."
            : problem,
        ),
      );
      setBusy(false);
    },
    problem: failed && (
      <p className="open-problem" role="alert">
        {failed}
      </p>
    ),
  };
}

/** A button for what cannot be undone, which has to be pressed twice. */
function ConfirmButton({
  onConfirm,
  confirm,
  disabled,
  label,
  children,
}: {
  onConfirm: () => void;
  /** What it says once it was pressed. */
  confirm: string;
  disabled?: boolean;
  /** What it does, for screen readers. */
  label?: string;
  children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => setAsking(false), 5000);
    return () => clearTimeout(timer);
  }, [asking]);
  return (
    <Button
      size="sm"
      variant="tile"
      tone={asking ? "destructive" : undefined}
      disabled={disabled}
      aria-label={label && (asking ? confirm + " " + label : label)}
      onBlur={() => setAsking(false)}
      onClick={() => {
        setAsking(!asking);
        if (asking) onConfirm();
      }}
    >
      {asking ? confirm : children}
    </Button>
  );
}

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
  const { players } = useLinkedFile();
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
  now,
}: {
  row: Row;
  /** Who is saved, one of whom may have this name now. */
  others: string[];
  now: number;
}) {
  const { player } = useLinkedFile();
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
          <span>Exported {age(row.exported, now)}</span>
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
  const now = useNow();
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
      {failed && (
        <p className="open-problem" role="alert">
          Couldn't reach your account. Trying again in a few minutes.
        </p>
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
                now={now}
              />
            ))}
          </ul>
        ) : (
          <p>None yet. Open an export on the Storage Log to save it.</p>
        )}
      </section>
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
  const { loginFailed } = useAccount();
  return (
    <>
      <DialogDescription>
        Save your characters to an account to open them on your phone or another
        computer.
      </DialogDescription>
      {loginFailed && (
        <p className="open-problem" role="alert">
          Couldn't log in with Discord. Try again.
        </p>
      )}
      {/* An ordinary link, as it leaves the site. */}
      <a href={loginUrl()} className={buttonVariants()}>
        Log in with Discord
      </a>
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
