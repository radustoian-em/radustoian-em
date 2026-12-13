#!/usr/bin/env node

import fs from "node:fs";
import {
  DEFAULT_ENDPOINT,
  startStdioBridge,
  validateEndpointUrl
} from "../src/bridge.js";

const pkg = JSON.parse(
  fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")
);

function printHelp() {
  process.stdout.write(
    `radustoian-mcp v${pkg.version}
MCP stdio bridge for Radu Stoian - TA & Recruitment Marketing Consultant (${DEFAULT_ENDPOINT})

Usage:
  radustoian-mcp [options]

Options:
  --url <url>       Remote MCP Streamable HTTP endpoint (env: RADUSTOIAN_MCP_URL)
                    Default: ${DEFAULT_ENDPOINT}
  --timeout <ms>    HTTP request timeout in milliseconds (default: 60000)
  -v, --version     Show version number and exit
  -h, --help        Show this help message and exit

Example MCP client configuration (Claude Desktop / Cursor):
  {
    "mcpServers": {
      "radustoian": {
        "command": "npx",
        "args": ["-y", "radustoian-mcp"]
      }
    }
  }

Docs: https://radustoian.com/docs/
`
  );
}

function parseArgs(argv) {
  let url = process.env.RADUSTOIAN_MCP_URL || DEFAULT_ENDPOINT;
  let timeoutMs = 60_000;
  let showHelp = false;
  let showVersion = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      showHelp = true;
    } else if (arg === "-v" || arg === "--version") {
      showVersion = true;
    } else if (arg === "--url") {
      const value = argv[++i];
      if (!value) {
        throw new Error("Missing value for --url");
      }
      url = value;
    } else if (arg.startsWith("--url=")) {
      url = arg.slice("--url=".length);
    } else if (arg === "--timeout") {
      const value = argv[++i];
      if (!value) {
        throw new Error("Missing value for --timeout");
      }
      timeoutMs = parseTimeout(value);
    } else if (arg.startsWith("--timeout=")) {
      timeoutMs = parseTimeout(arg.slice("--timeout=".length));
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return {
    url: validateEndpointUrl(url),
    timeoutMs,
    showHelp,
    showVersion
  };
}

function parseTimeout(raw) {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid --timeout value "${raw}". Must be a positive integer.`);
  }
  return num;
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(
      `[radustoian-mcp] ${err instanceof Error ? err.message : String(err)}\n`
    );
    process.exit(1);
  }

  if (options.showHelp) {
    printHelp();
    return;
  }

  if (options.showVersion) {
    process.stdout.write(`${pkg.version}\n`);
    return;
  }

  // Reserve stdout strictly for newline-delimited JSON-RPC frames.
  console.log = console.error;

  await startStdioBridge({
    url: options.url,
    timeoutMs: options.timeoutMs,
    version: pkg.version
  });
}

main().catch((err) => {
  process.stderr.write(
    `[radustoian-mcp] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`
  );
  process.exit(1);
});
