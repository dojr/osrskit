import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { ArrowLeft, Puzzle, Search } from "lucide-react";
import { readPlugins } from "../plugins.server";
import "../plugins.css";

const loadPlugins = createServerFn({ method: "GET" }).handler(() =>
  readPlugins(),
);
export const Route = createFileRoute("/plugins")({
  head: () => ({ meta: [{ title: "Plugins | OSRSKit" }] }),
  loader: () => loadPlugins(),
  component: Plugins,
});

const filters = ["All", "Enabled", "Disabled"] as const;

function Plugins() {
  const initial = Route.useLoaderData();
  const [snapshot, setSnapshot] = useState(initial);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  useEffect(() => {
    let stopped = false;
    let timer: number;
    async function refresh() {
      try {
        const next = await loadPlugins();
        if (!stopped) setSnapshot(next);
      } catch {
        if (!stopped) setSnapshot({ state: "error" });
      } finally {
        if (!stopped) timer = window.setTimeout(refresh, 5000);
      }
    }
    timer = window.setTimeout(refresh, 5000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, []);
  const plugins = snapshot.plugins ?? [];
  const enabled = plugins.filter((plugin) => plugin.enabled).length;
  const counts = {
    All: plugins.length,
    Enabled: enabled,
    Disabled: plugins.length - enabled,
  };
  const visible = plugins.filter(
    (plugin) =>
      (filter === "All" || plugin.enabled === (filter === "Enabled")) &&
      plugin.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <main className="plugins-page">
      <div className="vault-links">
        <Link className="switch-view" to="/">
          <ArrowLeft size={18} />
          Item Vault
        </Link>
        <Link className="switch-view" to="/storage-log">
          Storage Log
        </Link>
      </div>
      <section>
        <h1>
          <Puzzle /> OSRSKit · RuneLite plugins
        </h1>
        {snapshot.state === "ready" ? (
          <>
            <div className="plugin-tools">
              <label className="search">
                <Search />
                <input
                  type="search"
                  placeholder="Search plugins"
                  aria-label="Search plugins"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <div className="kit-links">
                {filters.map((key) => (
                  <button
                    key={key}
                    aria-pressed={key === filter}
                    className="switch-view"
                    onClick={() => setFilter(key)}
                  >
                    {key} {counts[key]}
                  </button>
                ))}
              </div>
            </div>
            <ul className="list">
              {visible.map(({ name, enabled }, i) => (
                <li key={name + i}>
                  {name}
                  <span className={enabled ? "enabled" : ""}>
                    {enabled ? "Enabled" : "Disabled"}
                  </span>
                </li>
              ))}
            </ul>
            {!visible.length && <p>No matching plugins</p>}
            <p>
              Last export · {snapshot.modified.slice(0, 19).replace("T", " ")}{" "}
              UTC
            </p>
          </>
        ) : (
          <div className="plugin-wait" role="status">
            <img src="/vault.svg" alt="" width="54" />
            <h2>
              {snapshot.state === "waiting"
                ? "Waiting for RuneLite"
                : "Unable to read the plugin list"}
            </h2>
            <p>
              {snapshot.state === "waiting"
                ? "Start the OSRSKit development client and enable OSRSKit in RuneLite."
                : "Check the local OSRSKit export. This page will retry automatically."}
            </p>
            {snapshot.state === "waiting" && (
              <code>cd plugin &amp;&amp; ./gradlew run</code>
            )}
            <p>Plugin names and on/off states refresh here automatically.</p>
          </div>
        )}
      </section>
    </main>
  );
}
