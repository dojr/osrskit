// Firefox forgets the files a page follows when it reloads, and saving them would
// only save a copy. This service worker holds on to them meanwhile, by player. It
// stops soon after the last page is closed. src/kept-files.ts talks to it. It does
// not handle requests, so it never affects how the site loads.
let files = {};
addEventListener("install", () => skipWaiting());
addEventListener("message", ({ data, ports }) => {
  if (data.clear) files = {};
  if (data.keep) Object.assign(files, data.keep);
  ports[0]?.postMessage(files);
});
