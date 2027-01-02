import {
  BrowserClient,
  defaultStackParser,
  linkedErrorsIntegration,
  makeFetchTransport,
  Scope,
} from "@sentry/browser";
import { eventFilter, sdkOptions, type Context } from "./event";

export type Settings = {
  dsn: string;
  environment: string;
  release: string;
  dist: string;
};
export type Send = (error: unknown, context: Context) => void;

export function createSend(settings: Settings): Send {
  const client = new BrowserClient({
    ...sdkOptions,
    ...settings,
    integrations: [linkedErrorsIntegration()],
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    beforeSend: eventFilter(),
  });
  client.init();
  return (error, context) => {
    const scope = new Scope();
    scope.setTags(context);
    client.captureException(
      error,
      {
        // For the errors that caused it.
        originalException: error,
        mechanism: {
          type: context.surface,
          handled: context.surface !== "window",
        },
      },
      scope,
    );
  };
}
