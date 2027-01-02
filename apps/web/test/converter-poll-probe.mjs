import timers from "node:timers/promises";
import { once } from "node:events";
import { syncBuiltinESMExports } from "node:module";

// Let the real converter schedule its next poll, then pause at that boundary
// so the test can inspect the HTTP exchange and control when time advances.
const requests = [];
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  const response = await fetchOriginal(url, options);
  requests.push({
    method: options.method,
    path: url.pathname,
    status: response.status,
    error: response.headers.get("X-OSRSKit-Error"),
    legacy: response.headers.get("X-OSRSKit-DB-Limit"),
  });
  return response;
};

timers.setTimeout = async (delay) => {
  const resume = once(process, "message");
  process.send({ delay, requests: requests.splice(0) });
  await resume;
};
syncBuiltinESMExports();
