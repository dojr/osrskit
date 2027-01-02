import { createFileRoute } from "@tanstack/react-router";
import { startLogin } from "../features/account/account.server";

/** Goes on to Discord to log in, and comes back to the page in `to`. */
export const Route = createFileRoute("/auth/login")({
  server: { handlers: { GET: () => startLogin() } },
});
