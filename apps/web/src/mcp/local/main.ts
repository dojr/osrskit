#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createOsrsKitMcpServer } from "../server.ts";
import { localConfigUsage, parseLocalConfig } from "./config.ts";
import { createLocalAccountSource } from "./files.ts";

async function main() {
  let config;
  try {
    config = parseLocalConfig(process.argv.slice(2), process.env);
  } catch (error) {
    process.stderr.write(
      `Error: ${error instanceof Error ? error.message : String(error)}\n\n${localConfigUsage}`,
    );
    process.exitCode = 1;
    return;
  }

  if (config.help) {
    process.stderr.write(localConfigUsage);
    return;
  }

  const accountSource = createLocalAccountSource(config);
  const server = createOsrsKitMcpServer(accountSource);
  const transport = new StdioServerTransport();

  const shutdown = () => {
    void server.close().finally(() => {
      process.exit(0);
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  await server.connect(transport);
}

main().catch((error) => {
  process.stderr.write(
    `OSRSKit MCP server failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`,
  );
  process.exit(1);
});
