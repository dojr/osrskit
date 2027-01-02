import { Button } from "@/components/ui/button";
import {
  createWebhook,
  deleteWebhook,
  webhookUrl,
  type Account,
  type Webhook,
} from "./account";
import { useAction } from "./account-action";
import { ConfirmButton } from "../../shared/confirm-button";
import { CopyButton } from "../../shared/copy-path";
import { dinkSettings, maxSent, maxWebhooks } from "./dink";
import { NameForm } from "../../shared/name-form";
import { findPlayer } from "../storage/players";
import { RelativeAge } from "../../shared/relative-time";

function WebhookRow({ webhook }: { webhook: Webhook }) {
  const { id, name, received, other } = webhook;
  const deleting = useAction(
    () => deleteWebhook(id),
    "Couldn't delete the link. Try again.",
  );
  return (
    <li>
      <div className="share-link">
        <b>{name}</b>
        <div>
          <span>
            {received ? (
              <>
                Last sent{" "}
                <RelativeAge updated={new Date(received).toISOString()} />
              </>
            ) : other ? (
              `Only sent for ${other} so far`
            ) : (
              "Waiting for Dink"
            )}
          </span>
        </div>
      </div>
      <CopyButton
        size="sm"
        variant="tile"
        aria-label={"Copy Dink settings for " + name}
        copy={() =>
          navigator.clipboard.writeText(dinkSettings(webhookUrl(webhook)))
        }
      >
        Copy settings
      </CopyButton>
      <CopyButton
        size="sm"
        variant="tile"
        aria-label={"Copy Dink link for " + name}
        copy={() => navigator.clipboard.writeText(webhookUrl(webhook))}
      >
        Copy link
      </CopyButton>
      <ConfirmButton
        confirm="Sure?"
        label={"Dink link for " + name}
        disabled={deleting.busy}
        onConfirm={deleting.run}
      >
        Delete
      </ConfirmButton>
      {deleting.problem}
    </li>
  );
}

/** Links that the Dink plugin can send each character's screenshots to. */
export function DinkSection({
  account: { characters, webhooks, sent },
}: {
  account: Account;
}) {
  // Special worlds are left out, as Dink does not say which one it was.
  const others = characters
    .map(({ character }) => character)
    .filter((name) => !name.includes("(") && !findPlayer(webhooks, name));
  return (
    <section>
      <h3 className="osrs-text-bold">Screenshots from Dink</h3>
      <p>
        The Dink plugin for RuneLite can add screenshots here as you play. Each
        character needs a link, and you can have {maxWebhooks}.
      </p>
      <ul className="share-links">
        {webhooks.map((webhook) => (
          <WebhookRow key={webhook.id} webhook={webhook} />
        ))}
        {webhooks.length < maxWebhooks && (
          <NewWebhook key={webhooks.length} names={others} />
        )}
      </ul>
      {webhooks.length > 0 && (
        <div className="dink-help">
          <p>
            <b>New to Dink?</b> Press <b>Copy settings</b>, then type{" "}
            <b>::dinkimport</b> in the game's chat. That turns on 99s, new
            collection log items, pets, quests, elite diaries, Master and
            Grandmaster combat tasks, and drops and deaths worth 1M or more. It
            also hides the chat box in the pictures.
          </p>
          <p>
            <b>Already use it?</b> Press <b>Copy link</b> and add it on its own
            line to <b>Primary Webhook URLs</b> in Dink's settings.
          </p>
          <p className="share-note">
            Keep the links to yourself, as anyone who has one can add
            screenshots to your account.
          </p>
          <p
            className={sent < maxSent ? "share-note" : "open-problem"}
            role={sent < maxSent ? undefined : "alert"}
          >
            {sent < maxSent
              ? `${sent} of ${maxSent} screenshots used.`
              : `All ${maxSent} screenshots are used. Delete some on the Screenshots page to get new ones.`}
          </p>
        </div>
      )}
    </section>
  );
}

function NewWebhook({ names }: { names: string[] }) {
  const creating = useAction(
    createWebhook,
    "Couldn't create the link. Check the name and try again.",
  );
  return (
    <li>
      <NameForm
        label="Who is it for?"
        submit={creating.busy ? "Creating..." : "Create link"}
        disabled={creating.busy}
        save={(name) => void creating.run(name)}
      >
        {names.map((name) => (
          <Button
            key={name}
            size="sm"
            variant="tile"
            disabled={creating.busy}
            onClick={() => void creating.run(name)}
          >
            {name}
          </Button>
        ))}
      </NameForm>
      {creating.problem}
    </li>
  );
}
