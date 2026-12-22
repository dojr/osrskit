import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

type Status = { name: string; enabled: boolean };

export async function readPlugins() {
  const file = join(
    homedir(),
    ".runelite",
    "plugin-data",
    "osrskit",
    "plugins.json",
  );
  try {
    const raw: unknown = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(raw)) throw Error("Invalid plugin list");
    const plugins: Status[] = raw.map((row) => {
      if (typeof row?.name !== "string" || typeof row.enabled !== "boolean")
        throw Error("Invalid plugin");
      return { name: row.name, enabled: row.enabled };
    });
    return {
      state: "ready" as const,
      plugins,
      modified: (await stat(file)).mtime.toISOString(),
    };
  } catch (error) {
    return {
      state:
        (error as NodeJS.ErrnoException).code === "ENOENT"
          ? ("waiting" as const)
          : ("error" as const),
    };
  }
}
