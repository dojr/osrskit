/** Followed files, by the ID of their player. */
type Files = Record<string, File>;

// Shorter than the time a service worker with nothing to do is kept.
const pingMs = 10_000;
let pinging = false;

async function worker(register: boolean) {
  const { serviceWorker } = navigator;
  // Not there in private windows.
  if (!serviceWorker) return undefined;
  if (register) await serviceWorker.register("/keep-files.js");
  else if (!(await serviceWorker.getRegistration())) return undefined;
  return (await serviceWorker.ready).active ?? undefined;
}

/** Keeps the worker running for as long as this page is open. */
function ping() {
  if (pinging) return;
  pinging = true;
  setInterval(() => {
    void worker(false).then((active) => active?.postMessage({}));
  }, pingMs);
}

/** Has files held while the page reloads. For Firefox, see keep-files.js. */
export async function holdFiles(files: Files) {
  try {
    (await worker(true))?.postMessage({ keep: files });
    ping();
  } catch {
    // They only have to be chosen again after a reload.
  }
}

/** The files held from before the page was reloaded, if any still are. */
export async function heldFiles(): Promise<Files> {
  try {
    const active = await worker(false);
    if (!active) return {};
    const files = await new Promise<Files>((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = ({ data }) => resolve(data);
      active.postMessage({}, [port2]);
      setTimeout(() => resolve({}), 1000);
    });
    if (Object.keys(files).length) ping();
    return files;
  } catch {
    return {};
  }
}

export const releaseFiles = () =>
  worker(false).then(
    (active) => active?.postMessage({ clear: true }),
    () => {},
  );
