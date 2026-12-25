import { Checkbox } from "@base-ui/react/checkbox";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CopyButton } from "./copy-path";
import type { Place } from "./favourites";
import { openExport, useLinkedFile } from "./linked-file";
import {
  lifetimes,
  shareExport,
  shareUrl,
  unshare,
  useOwnShares,
  type OwnShare,
} from "./shares";
import { OptionSelect } from "./shell";
import { duration, until, useNow } from "./time";

function ShareRow({ share, now }: { share: OwnShare; now: number }) {
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = shareUrl(share);
  return (
    <li>
      <a href={url} target="_blank">
        {url.replace(/^https?:\/\//, "")}
      </a>
      <b>{share.place ?? "Everything"}</b>
      <span>
        {share.character ?? "No name"} · Expires {until(share.expires, now)}
      </span>
      <div>
        <CopyButton text={url}>Copy link</CopyButton>
        <Button
          size="sm"
          variant="tile"
          disabled={deleting}
          onClick={async () => {
            setDeleting(true);
            setFailed(false);
            await unshare(share).catch(() => setFailed(true));
            setDeleting(false);
          }}
        >
          {deleting ? "Deleting..." : "Delete link"}
        </Button>
      </div>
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
  const { data } = useLinkedFile();
  const now = useNow();
  const shares = useOwnShares(now);
  const [named, setNamed] = useState(false);
  const [minutes, setMinutes] = useState(lifetimes.at(-1)!);
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState(false);
  async function create() {
    const shared = openExport();
    if (!shared) return;
    setCreating(true);
    setFailed(false);
    await shareExport(shared, {
      character: named ? data?.character : undefined,
      place,
      minutes,
    }).catch(() => setFailed(true));
    setCreating(false);
  }
  return (
    <Dialog onOpenChange={() => setFailed(false)}>
      <DialogTrigger render={<Button variant="tile" size="sm" />}>
        {place ? "Share this location" : "Share all"}
      </DialogTrigger>
      <DialogContent
        title={place ? "Share one location" : "Share your storage"}
        className="share-dialog"
      >
        <DialogDescription>
          This uploads a copy of {place ? <b>{place.name}</b> : "your export"}{" "}
          as it is now. Later exports don't change it. Anyone with the link can
          see{" "}
          {place
            ? "what's in it, but nothing else you have stored,"
            : "everything you have stored, and your ships,"}{" "}
          until it expires or you delete it. Chats like Discord show its most
          valuable items with the link, and may keep showing them after that.
        </DialogDescription>
        <div className="share-lifetime">
          <span>Link works for:</span>
          <OptionSelect
            label="How long the link works"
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
            <Checkbox.Root
              className="osrs-checkbox osrs-sprite"
              checked={named}
              onCheckedChange={setNamed}
            />
            Show my character name ({data.character})
          </label>
        )}
        <Button disabled={creating} onClick={create}>
          {creating ? "Creating..." : "Create link"}
        </Button>
        {failed && (
          <p className="open-problem" role="alert">
            Couldn't create the link. Wait a minute and try again.
          </p>
        )}
        {shares.length > 0 && (
          <section>
            <h3 className="osrs-text-bold">Your links</h3>
            <ScrollArea className="share-links">
              <ul>
                {shares.map((share) => (
                  <ShareRow key={share.id} share={share} now={now} />
                ))}
              </ul>
            </ScrollArea>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
