// Makes a key for one computer, and the command that lets it in.

import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const name = process.argv[2];
if (!/^[\w-]{1,40}$/.test(name ?? "")) {
  console.error("Say which computer it is for, such as: npm run key -- tower");
  process.exit(1);
}
const key = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(key).digest("base64url");
// It fails if there is one, which may be in use.
writeFileSync("key", key + "\n", { mode: 0o600, flag: "wx" });
console.log(`Wrote it to the file "key". To let this computer in, run:

npx cf d1 query <id> --sql "INSERT INTO converters (key_hash, name) VALUES ('${hash}', '${name}')"`);
