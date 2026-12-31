import { createFileRoute } from "@tanstack/react-router";
import { finishLogin } from "../features/account/account.server";

/** Where Discord sends people back to. */
export const Route = createFileRoute("/auth/callback")({
  server: { handlers: { GET: () => finishLogin() } },
});
