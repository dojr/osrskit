import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmButton } from "../../shared/confirm-button";
import { CopyButton } from "../../shared/copy-path";
import { RelativeAge } from "../../shared/relative-time";
import {
  createApiToken,
  deleteApiToken,
  type Account,
  type ApiToken,
} from "./account";
import { useAction } from "./account-action";
import { maxApiTokens } from "./api-tokens";

function TokenRow({ token }: { token: ApiToken }) {
  const { id, name, created, lastUsed } = token;
  const deleting = useAction(
    () => deleteApiToken(id),
    "Couldn't revoke this token. Try again.",
  );
  return (
    <li>
      <div className="share-link">
        <b>{name}</b>
        <div>
          <span>
            Created <RelativeAge updated={new Date(created).toISOString()} />
          </span>
          <span>
            {lastUsed ? (
              <>
                Last used{" "}
                <RelativeAge updated={new Date(lastUsed).toISOString()} />
              </>
            ) : (
              "Never used"
            )}
          </span>
        </div>
      </div>
      <ConfirmButton
        confirm="Sure?"
        label={"token " + name}
        disabled={deleting.busy}
        onConfirm={deleting.run}
      >
        Revoke
      </ConfirmButton>
      {deleting.problem}
    </li>
  );
}

/** Personal read-only API tokens for loading saved planner answers in the local MCP server. */
export function ApiTokensSection({ account: { tokens } }: { account: Account }) {
  const id = useId();
  const [name, setName] = useState("");
  const [createdToken, setCreatedToken] = useState<string>();
  const creating = useAction(async (label: string) => {
    const raw = await createApiToken(label);
    setCreatedToken(raw);
    setName("");
  }, "Couldn't create a token. Try again.");

  return (
    <section>
      <h3 className="osrs-text-bold">Local MCP access</h3>
      <p>
        Create a read-only token so the local MCP server can read your saved
        planner answers. You can have up to {maxApiTokens}, and each token is
        only shown once.
      </p>
      {createdToken && (
        <div className="dink-help">
          <p>
            <b>Copy your new token now</b> — it will not be shown again once you
            close this dialog. Set it as <code>OSRSKIT_TOKEN</code> in your MCP
            client config.
          </p>
          <p>
            <code>{createdToken}</code>
          </p>
          <div className="account-actions">
            <CopyButton
              size="sm"
              variant="tile"
              aria-label="Copy new MCP token"
              copy={() => navigator.clipboard.writeText(createdToken)}
            >
              Copy token
            </CopyButton>
            <Button
              size="sm"
              variant="tile"
              onClick={() => setCreatedToken(undefined)}
            >
              Done
            </Button>
          </div>
        </div>
      )}
      <ul className="share-links">
        {tokens.map((token) => (
          <TokenRow key={token.id} token={token} />
        ))}
        {tokens.length < maxApiTokens && (
          <li>
            <form
              className="name-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (name.trim()) void creating.run(name.trim());
              }}
            >
              <label htmlFor={id}>Token label</label>
              <Input
                id={id}
                value={name}
                maxLength={40}
                placeholder="e.g. Local MCP"
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
              <Button
                size="sm"
                type="submit"
                disabled={creating.busy || !name.trim()}
              >
                {creating.busy ? "Creating..." : "Create token"}
              </Button>
            </form>
            {creating.problem}
          </li>
        )}
      </ul>
      {tokens.length > 0 && (
        <p className="share-note">
          Keep tokens private. Anyone with a token can read your saved planner
          answers until you revoke it.
        </p>
      )}
    </section>
  );
}
