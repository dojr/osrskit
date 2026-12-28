import { Checkbox } from "@base-ui/react/checkbox";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CopyButton } from "../../shared/copy-path";
import type { Place } from "../storage/favourites";
import { openExport, useLinkedFile } from "../storage/linked-file";
import { copyPicture, SharePicture } from "./share-picture";
import { summarize } from "./share-preview";
import {
  lifetimes,
  shareExport,
  shareUrl,
  unshare,
  useOwnShares,
  type OwnShare,
} from "./shares";
import { OptionSelect } from "../../shared/shell";
import { duration, timeLeft, useNow } from "../../shared/time";

export function ShareRow({ share, now }: { share: OwnShare; now: number }) {
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = shareUrl(share);
  const what = share.timeline ? "Timeline" : (share.place ?? "Everything");
  return (
    <li>
      <div className="share-link">
        <a href={url} target="_blank" title="Open the link">
          {what}
        </a>
        <div>
          {share.character && <span>{share.character}</span>}
          <span>{timeLeft(share.expires, now)}</span>
        </div>
      </div>
      <CopyButton
        size="sm"
        variant="tile"
        aria-label={"Copy link to " + what}
        copy={() => navigator.clipboard.writeText(url)}
      >
        Copy
      </CopyButton>
      <Button
        size="sm"
        variant="tile"
        aria-label={"Delete link to " + what}
        disabled={deleting}
        onClick={async () => {
          setDeleting(true);
          setFailed(false);
          await unshare(share).catch(() => setFailed(true));
          setDeleting(false);
        }}
      >
        Delete
      </Button>
      {failed && (
        <p className="open-problem" role="alert">
          Couldn't delete the link. Try again.
        </p>
      )}
    </li>
  );
}

/**
 * Creates links to the open export, or to one location in it, and lists the
 * ones created before.
 */
export function ShareButton({ place }: { place?: Place }) {
  const data = useLinkedFile((s) => s.data);
  const now = useNow();
  const shares = useOwnShares(now);
  const [named, setNamed] = useState(false);
  const [minutes, setMinutes] = useState(lifetimes.at(-1)!);
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const links = useRef<HTMLUListElement>(null);
  const [created, setCreated] = useState(0);
  // A new link is the first one, which may be below what is in view.
  useEffect(() => {
    if (created)
      links.current?.firstElementChild?.scrollIntoView({ block: "nearest" });
  }, [created]);
  // Waits for prices, as they decide which items it shows.
  const preview = useMemo(() => {
    if (!open || !data?.prices) return;
    const { character, rows, prices } = data;
    return summarize(
      {
        character: named ? character : undefined,
        rows: place
          ? rows.filter(
              ({ category, storage }) =>
                category === place.category && storage === place.name,
            )
          : rows,
        prices,
      },
      place?.name,
    );
  }, [open, data, named, place]);
  async function create() {
    const shared = openExport();
    if (!shared) return;
    setCreating(true);
    setFailed(false);
    await shareExport(shared, {
      character: named ? data?.character : undefined,
      place,
      minutes,
    }).then(
      () => setCreated((count) => count + 1),
      () => setFailed(true),
    );
    setCreating(false);
  }
  return (
    <Dialog
      onOpenChange={(open) => {
        setOpen(open);
        setFailed(false);
      }}
    >
      <DialogTrigger render={<Button variant="tile" size="sm" />}>
        {place ? "Share this location" : "Share all"}
      </DialogTrigger>
      <DialogContent
        title={place ? "Share one location" : "Share your storage"}
        className="share-dialog"
      >
        <ScrollArea className="share-body">
          <DialogDescription>
            Anyone with the link can see{" "}
            {place ? (
              <>
                what's in <b>{place.name}</b> now, and nothing else.
              </>
            ) : (
              "everything you have stored now, and your ships."
            )}
          </DialogDescription>
          {preview ? (
            <SharePicture preview={preview} />
          ) : (
            <p role="status">Loading...</p>
          )}
          <div className="share-options">
            <div>
              <span>Expires after</span>
              <OptionSelect
                label="Link expires after"
                options={lifetimes.map((minutes) => ({
                  value: String(minutes),
                  label: duration(minutes),
                }))}
                value={String(minutes)}
                onChange={(value) => setMinutes(Number(value))}
              />
            </div>
            {data?.character && (
              <label>
                Show my character name
                <Checkbox.Root
                  className="osrs-checkbox osrs-sprite"
                  checked={named}
                  onCheckedChange={setNamed}
                />
              </label>
            )}
          </div>
          <div className="share-actions">
            <Button disabled={creating} onClick={create}>
              {creating ? "Creating..." : "Create link"}
            </Button>
            <CopyButton
              disabled={!preview}
              copy={async () => preview && copyPicture(preview)}
            >
              Copy image
            </CopyButton>
          </div>
          <p className="share-note">
            Chats like Discord may keep the preview after the link expires.
          </p>
          {failed && (
            <p className="open-problem" role="alert">
              Couldn't create the link. Wait a minute and try again.
            </p>
          )}
          {shares.length > 0 && (
            <section>
              <h3 className="osrs-text-bold">Your links</h3>
              <ul className="share-links" ref={links}>
                {shares.map((share) => (
                  <ShareRow key={share.id} share={share} now={now} />
                ))}
              </ul>
            </section>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
