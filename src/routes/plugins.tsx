import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { List, ListItem } from "@/components/ui/list";
import { ScrollArea } from "@/components/ui/scroll-area";
import { readPlugins } from "../plugins.server";
import { PageSearch, Shell, tabClass } from "../shell";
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
    <Shell
      title="RuneLite Plugins"
      closable
      className="plugins-page"
      search={
        snapshot.state === "ready" && (
          <PageSearch
            label="Search plugins"
            value={query}
            onChange={setQuery}
          />
        )
      }
      source={
        snapshot.state === "ready" &&
        "Last export " +
          snapshot.modified.slice(0, 19).replace("T", " ") +
          " UTC"
      }
    >
      {snapshot.state === "ready" ? (
        <>
          <div className="osrs-tabs-list tab-row">
            {filters.map((key) => (
              <button
                key={key}
                className={tabClass}
                aria-pressed={key === filter}
                data-active={key === filter || undefined}
                onClick={() => setFilter(key)}
              >
                {key} <b>{counts[key]}</b>
              </button>
            ))}
          </div>
          {visible.length ? (
            <ScrollArea className="pane-scroll" key={filter + query}>
              <List>
                {visible.map(({ name, enabled }, i) => (
                  <ListItem key={name + i}>
                    {name}
                    <span className={enabled ? "enabled" : "muted"}>
                      {enabled ? "Enabled" : "Disabled"}
                    </span>
                  </ListItem>
                ))}
              </List>
            </ScrollArea>
          ) : (
            <div className="empty">No matching plugins</div>
          )}
        </>
      ) : (
        <div className="empty" role="status">
          <h2 className="osrs-text-bold">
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
            <code className="osrs-well osrs-text">
              cd plugin &amp;&amp; ./gradlew run
            </code>
          )}
          <p>Plugin names and on/off states refresh here automatically.</p>
        </div>
      )}
    </Shell>
  );
}
