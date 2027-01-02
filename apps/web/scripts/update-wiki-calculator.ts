/**
 * Takes the parts of the OSRS Wiki's DPS calculator that work out damage, and
 * writes them to wiki-calculator.js in src/features/planner, with the gear in
 * wiki-gear.json. Run it with "npm run wiki-calculator" after a game update, with
 * a commit to use another version. damage.test.ts there says if anything we use
 * has changed.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import { grinds } from "../src/features/planner/grinds.ts";

const repository = "https://github.com/weirdgloop/osrs-dps-calc";
const commit = process.argv[2] ?? "HEAD";
const planner = new URL("../src/features/planner/", import.meta.url);

const entry = `
export { default as PlayerVsNPCCalc } from "@/lib/PlayerVsNPCCalc";
export { availableEquipment, calculateAttackSpeed, calculateEquipmentBonusesFromGear, getCanonicalItemId } from "@/lib/Equipment";
export { createMonsterInputs, getMonsters } from "@/lib/Monsters";
export { spellByName } from "@/types/Spell";
export { getCombatStylesForCategory, PotionMap } from "@/utils";
export { Prayer } from "@/enums/Prayer";
export { default as Potion } from "@/enums/Potion";
`;

type Gear = {
  name: string;
  id: number;
  version: string;
  slot: string;
  speed: number;
  category: string;
  bonuses: Record<string, number>;
  offensive: Record<string, number>;
  defensive: Record<string, number>;
  isTwoHanded: boolean;
};
/** The numbers of each piece are in this order in src/features/planner/wiki-gear.json. */
const styles = ["stab", "slash", "crush", "magic", "ranged"];
const numbers = [
  ["bonuses", ["str", "ranged_str", "magic_str", "prayer"]],
  ["offensive", styles],
  ["defensive", styles],
] as const;
const expandGear = `
import gear from "./wiki-gear.json" with { type: "json" };
const order = ${JSON.stringify(numbers)};
export default gear.map(([id, name, version, slot, stats, category = "", speed = 0, twoHanded = 0]) => {
  let at = 0;
  const groups = order.map(([group, keys]) => [group, Object.fromEntries(keys.map((key) => [key, stats[at++] ?? 0]))]);
  return { id, name, version, slot, category, speed, isTwoHanded: !!twoHanded, weight: 0, image: "", ...Object.fromEntries(groups) };
});
`;

const folder = mkdtempSync(join(tmpdir(), "wiki-calculator-"));
try {
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", folder, ...args], { encoding: "utf8" }).trim();
  git("init", "-q");
  git("fetch", "-q", "--depth", "1", repository, commit);
  git("checkout", "-q", "FETCH_HEAD");
  const version = git("rev-parse", "HEAD");
  const date = git("log", "-1", "--format=%cs");

  const read = (file: string) =>
    JSON.parse(readFileSync(join(folder, "cdn/json", file), "utf8"));
  const names = Object.keys(grinds).map((name) => name.replace(/s$/, ""));
  const monsters = (read("monsters.json") as { name: string }[]).filter(
    ({ name }) => names.includes(name),
  );
  const gear = (read("equipment.json") as Gear[]).map((piece) => {
    const stats = numbers.flatMap(([group, keys]) =>
      keys.map((key) => piece[group][key] ?? 0),
    );
    while (stats.at(-1) === 0) stats.pop();
    const { id, name, version, slot, category, speed, isTwoHanded } = piece;
    return slot === "weapon"
      ? [
          ...[id, name, version, slot, stats, category, speed],
          ...(isTwoHanded ? [1] : []),
        ]
      : [id, name, version, slot, stats];
  });

  // Only the website itself uses these.
  const website = /\.(png|webp|svg)$|^(axios|lodash\.mergewith)$/;
  const files: Record<string, string> = {
    entry,
    "equipment.json": expandGear,
    "monsters.json": `export default ${JSON.stringify(monsters)}`,
    website: "export default undefined",
  };
  const bundle = await rolldown({
    input: "entry",
    // Relative, so that it stays the file beside it.
    external: ["./wiki-gear.json"],
    makeAbsoluteExternalsRelative: false,
    treeshake: { moduleSideEffects: false },
    transform: {
      define: { "process.env.NEXT_PUBLIC_HIT_DIST_SANITY_CHECK": "undefined" },
    },
    tsconfig: join(folder, "tsconfig.json"),
    plugins: [
      {
        name: "wiki-calculator",
        resolveId(id) {
          const file = id.split("/").at(-1)!;
          if (website.test(id)) return "\0website";
          if (id in files) return "\0" + id;
          if (id.includes("cdn/json/") && file in files) return "\0" + file;
          return undefined;
        },
        load(id) {
          return id.startsWith("\0")
            ? { code: files[id.slice(1)], moduleType: "js" as const }
            : undefined;
        },
      },
    ],
    resolve: {
      alias: { "@": join(folder, "src") },
      // It uses our d3-array, as nothing is installed in the copy.
      modules: [fileURLToPath(new URL("../../../node_modules", import.meta.url))],
    },
    onLog(level, log) {
      if (level === "warn") throw Error(log.message);
    },
  });
  const { output } = await bundle.generate({ format: "esm", comments: true });
  if (output.length !== 1) throw Error("Expected a single file");
  writeFileSync(
    new URL("wiki-calculator.js", planner),
    `/**
 * Part of the OSRS Wiki's DPS calculator by its contributors, GPL-3.0.
 * Written by scripts/update-wiki-calculator.ts, so do not change it here.
 * Its source, from ${date}: ${repository}/tree/${version}
 */
// @ts-nocheck
${output[0].code.replace(/^\/\/ (?:\0|.*(?=\/(?:src|node_modules)\/)\/)/gm, "// ")}`,
  );
  writeFileSync(
    new URL("wiki-gear.json", planner),
    `[\n${gear.map((piece) => JSON.stringify(piece)).join(",\n")}\n]\n`,
  );
  console.log(
    `${version} from ${date}: ${gear.length} pieces of gear, ${monsters.length} monsters`,
  );
} finally {
  rmSync(folder, { recursive: true, force: true });
}
