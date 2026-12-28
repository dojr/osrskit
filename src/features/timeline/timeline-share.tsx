import { Checkbox } from "@base-ui/react/checkbox";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { showAccount, useAccount } from "../account/account";
import { useAction } from "../account/account-action";
import { ConfirmButton } from "../../shared/confirm-button";
import { CopyButton } from "../../shared/copy-path";
import { useServiceError } from "../../shared/query-client";
import { isPlayerName } from "../character/hiscores";
const LazyChoosePictures = lazy(() =>
  import("../screenshots/choose-pictures").then((m) => ({
    default: m.ChoosePictures,
  })),
);
import { makeCopies, useKept, type Copies } from "../screenshots/picture-copy";
import type { PriceOf } from "../screenshots/runelite-screenshots";
import { ShareRow } from "../sharing/share-dialog";
import { writeTimeline } from "./shared-timeline";
import { lifetimes, useOwnShares } from "../sharing/shares";
import { OptionSelect } from "../../shared/shell";
import { fmt } from "../storage/storage";
import {
  duration,
  formatLocalLongDate,
  timeLeft,
  useNow,
} from "../../shared/time";
import type { Highlight, Timeline } from "./timeline";
import {
  beginCheck,
  endCheck,
  pagePath,
  publishPage,
  readPage,
  shareTimeline,
  takeDownPage,
  type CheckAnswer,
  type NameCheck,
  type NewCheck,
  type OwnPage,
} from "./timelines";

const list = new Intl.ListFormat("en");

/** The pictures on the map that are in the account, each once. */
function picturesOn({ parts }: Timeline) {
  const found = new Map<string, Highlight>();
  for (const part of parts)
    if ("month" in part)
      for (const highlight of part.month.pictured) {
        const { hash } = highlight.shot;
        if (hash && !found.has(hash)) found.set(hash, highlight);
      }
  return found;
}

/** Makes what is sent to share the timeline as it is now. */
function useShared(
  timeline: Timeline,
  price: PriceOf,
  pictures: Map<string, Highlight>,
) {
  const { on } = useKept();
  const [step, setStep] = useState<string>();
  const [copies, setCopies] = useState<Copies>();
  const stop = useRef<AbortController>(undefined);
  useEffect(() => () => stop.current?.abort(), []);
  return {
    /** What it is doing now, if anything. */
    step,
    /** Those that were made the last time. */
    copies,
    async share(send: (shared: Shared) => Promise<unknown>) {
      stop.current = new AbortController();
      const { signal } = stop.current;
      try {
        const count = pictures.size;
        const say = (done: number) =>
          setStep(`Checking ${fmt(Math.min(done + 1, count))}/${fmt(count)}`);
        let made: Copies | undefined;
        setCopies(undefined);
        if (on && count) {
          say(0);
          made = await makeCopies([...pictures.keys()], say, signal);
        }
        if (signal.aborted) return;
        setStep("Sharing...");
        const ids = made?.ids ?? new Map<string, string>();
        // The one that chats show is of the most valuable, or else the latest.
        const [best] = [...pictures]
          .filter(([hash]) => ids.has(hash))
          .reverse()
          .sort(([, a], [, b]) => (b.value ?? 0) - (a.value ?? 0));
        await send({
          text: writeTimeline(timeline.shots, price, ids),
          cover: best && ids.get(best[0]),
        });
        setCopies(made);
      } finally {
        setStep(undefined);
      }
    },
  };
}
type Shared = { text: string; cover?: string };
type Sharing = ReturnType<typeof useShared>;

/** Says which pictures did not make it. */
function LeftBehind({
  copies: { held, later },
  pictures,
}: {
  copies: Copies;
  pictures: Map<string, Highlight>;
}) {
  const names = (hashes: string[]) =>
    list.format(hashes.map((hash) => pictures.get(hash)!.title));
  return (
    <>
      {held.length > 0 && (
        <p className="share-note" role="status">
          Shared without the {held.length === 1 ? "picture" : "pictures"} of{" "}
          {names(held)}. Our check wasn't sure{" "}
          {held.length === 1 ? "it's" : "they're"} fine for everyone.
        </p>
      )}
      {later.length > 0 && (
        <p className="share-note" role="status">
          Shared without {fmt(later.length)}{" "}
          {later.length === 1 ? "picture" : "pictures"} that couldn't be checked
          now. Try again later. There are 200 checks a day.
        </p>
      )}
    </>
  );
}

/** Links that anyone can make, which only work for a while. */
function Links({ name, sharing }: { name: string; sharing: Sharing }) {
  const now = useNow();
  const shares = useOwnShares(now, true);
  const [named, setNamed] = useState(false);
  const [minutes, setMinutes] = useState(lifetimes.at(-1)!);
  const creating = useAction(
    () =>
      sharing.share((shared) =>
        shareTimeline({ ...shared, minutes, name: named ? name : undefined }),
      ),
    "Couldn't create the link. Wait a minute and try again.",
  );
  return (
    <section>
      <h3 className="osrs-text-bold">A link for now</h3>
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
        <label>
          Show my character name
          <Checkbox.Root
            className="osrs-checkbox osrs-sprite"
            checked={named}
            onCheckedChange={setNamed}
          />
        </label>
      </div>
      <Button disabled={creating.busy || !!sharing.step} onClick={creating.run}>
        {(creating.busy && sharing.step) || "Create link"}
      </Button>
      {creating.problem}
      {shares.length > 0 && (
        <ul className="share-links">
          {shares.map((share) => (
            <ShareRow key={share.id} share={share} now={now} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Why a check could not begin or was not passed. */
function reasonOf(
  answer: Exclude<NewCheck | CheckAnswer, { result: "started" | "proved" }>,
  name: string,
) {
  switch (answer.result) {
    case "unknown":
      return `${name} isn't on the hiscores. After changing your name, take a screenshot under the new one first.`;
    case "unranked":
      return `${name}'s skills are too low for the hiscores. Train a few and try again.`;
    case "too-many":
      return "That's all for today. Try again tomorrow.";
    case "late":
      return "The time ran out. Start again.";
    case "missing":
      return `The hiscores don't show ${list.format(answer.skills)} XP yet. Log out in the game, then check again in a minute.`;
    case "others":
      return `You also gained XP in ${list.format(answer.skills)}. Start again.`;
    case "too-much":
      return `You gained too much XP in ${list.format(answer.skills)}. Start again, and do it only once or twice.`;
  }
}

/** Has someone prove that the character is theirs, by gaining some XP. */
function Prove({
  name,
  check,
  proved,
  begun,
}: {
  name: string;
  check?: NameCheck;
  proved: () => Promise<unknown>;
  begun: (check?: NameCheck) => void;
}) {
  const now = useNow();
  const [reason, setReason] = useState<string>();
  const problem = "Couldn't reach the hiscores. Try again in a minute.";
  const starting = useAction(async () => {
    setReason(undefined);
    const answer = await beginCheck(name);
    if (answer.result === "started") begun(answer.check);
    else setReason(reasonOf(answer, name));
  }, problem);
  const checking = useAction(async () => {
    setReason(undefined);
    const answer = await endCheck(name);
    if (answer.result === "proved") return proved();
    setReason(reasonOf(answer, name));
    if (answer.result !== "missing" && answer.result !== "unknown")
      begun(undefined);
  }, problem);
  const busy = starting.busy || checking.busy;
  const open = check && check.until > now ? check : undefined;
  return (
    <>
      {open ? (
        <ol className="share-steps">
          <li>
            In the game, gain a little XP in <b>{open.skills[0]}</b> and{" "}
            <b>{open.skills[1]}</b>, and in nothing else. Do each once or twice.
          </li>
          <li>Log out, as the hiscores only update then.</li>
          <li>Press Check. You have {timeLeft(open.until, now)}.</li>
        </ol>
      ) : (
        <p>
          First show that <b>{name}</b> is yours, by gaining a little XP that we
          then look for on the hiscores.
        </p>
      )}
      <div className="share-actions">
        {open && (
          <Button disabled={busy} onClick={checking.run}>
            {checking.busy ? "Checking..." : "Check"}
          </Button>
        )}
        <Button disabled={busy} onClick={starting.run}>
          {open ? "Other skills" : starting.busy ? "Starting..." : "Start"}
        </Button>
      </div>
      {reason && (
        <p className="open-problem" role="alert">
          {reason}
        </p>
      )}
      {starting.problem || checking.problem}
    </>
  );
}

/** The page of a character that stays, for whoever proves they are theirs. */
function OwnPageSection({ name, sharing }: { name: string; sharing: Sharing }) {
  const { account } = useAccount();
  const serviceError = useServiceError();
  const valid = isPlayerName(name);
  const queryClient = useQueryClient();
  const pageKey = ["timeline", "own-page", name] as const;
  const {
    data: page,
    isError: failed,
    refetch,
  } = useQuery({
    queryKey: pageKey,
    queryFn: () => readPage(name),
    enabled: !!account && valid && !serviceError,
  });
  const setPage = (next: OwnPage) => queryClient.setQueryData(pageKey, next);
  const publishing = useAction(
    () =>
      sharing.share(async (shared) =>
        setPage(await publishPage({ ...shared, name })),
      ),
    "Couldn't publish your page. Try again.",
  );
  const removing = useAction(
    async () => setPage(await takeDownPage(name)),
    "Couldn't take down your page. Try again.",
  );
  const path = pagePath(name);
  const busy = publishing.busy || removing.busy || !!sharing.step;
  return (
    <section>
      <h3 className="osrs-text-bold">A page that stays</h3>
      {!valid ? (
        <p>Only characters of the main game can have one.</p>
      ) : (
        <>
          <p>
            {page?.published ? (
              <a href={path} target="_blank">
                {location.host + path}
              </a>
            ) : (
              <span className="share-address">{location.host + path}</span>
            )}
          </p>
          {!account ? (
            <Button onClick={() => showAccount(true)}>Log in</Button>
          ) : serviceError ? (
            <p className="open-problem" role="alert">
              {serviceError.notice}
            </p>
          ) : failed ? (
            <div className="share-failed" role="alert">
              <p className="open-problem">Couldn't look up your page.</p>
              <Button size="sm" variant="tile" onClick={() => void refetch()}>
                Try again
              </Button>
            </div>
          ) : !page ? (
            <p role="status">Loading...</p>
          ) : !page.verified ? (
            <Prove
              name={name}
              check={page.check}
              begun={(check) => setPage({ ...page, check })}
              proved={async () => setPage(await readPage(name))}
            />
          ) : (
            <>
              <p>
                {page.published
                  ? `Published ${formatLocalLongDate(page.published)}. What came after isn't on it until you update it.`
                  : `You've shown that ${name} is yours. Anyone can see the page once you publish it.`}
              </p>
              <div className="share-actions">
                <Button disabled={busy} onClick={publishing.run}>
                  {(publishing.busy && sharing.step) ||
                    (page.published ? "Update page" : "Publish page")}
                </Button>
                {page.published && (
                  <>
                    <CopyButton
                      copy={() =>
                        navigator.clipboard.writeText(location.origin + path)
                      }
                    >
                      Copy link
                    </CopyButton>
                    <ConfirmButton
                      confirm="Sure?"
                      label="Take down your page"
                      disabled={busy}
                      onConfirm={removing.run}
                    >
                      Take down
                    </ConfirmButton>
                  </>
                )}
              </div>
              {publishing.problem || removing.problem}
            </>
          )}
        </>
      )}
    </section>
  );
}

function ShareBody({ name, timeline, price }: ShareProps) {
  const pictures = useMemo(() => picturesOn(timeline), [timeline]);
  const sharing = useShared(timeline, price, pictures);
  return (
    <>
      <DialogDescription>
        Others see your map and everything on it as it is now, with how often
        you died. The map leaves out your old names.
      </DialogDescription>
      {pictures.size > 0 ? (
        <Suspense fallback={null}>
          <LazyChoosePictures pictures={pictures} />
        </Suspense>
      ) : (
        <p className="share-note">
          Without pictures, as only those in your account can be shown.
        </p>
      )}
      {sharing.copies && (
        <LeftBehind copies={sharing.copies} pictures={pictures} />
      )}
      <Links name={name} sharing={sharing} />
      <OwnPageSection name={name} sharing={sharing} />
    </>
  );
}

type ShareProps = { name: string; timeline: Timeline; price: PriceOf };
/** Lets others see the timeline, for a while or on a page of its own. */
export const ShareTimelineDialog = ({
  open,
  onOpenChange,
  ...props
}: ShareProps & { open: boolean; onOpenChange: (open: boolean) => void }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent title="Share your timeline" className="share-dialog">
      <ScrollArea className="share-body">
        <ShareBody {...props} />
      </ScrollArea>
    </DialogContent>
  </Dialog>
);
