import readline from "node:readline";

export const DEFAULT_ENDPOINT = "https://radustoian.com/mcp";
const DEFAULT_TIMEOUT_MS = 60_000;
const DELETE_TIMEOUT_MS = 2_000;

/**
 * Validate that an MCP endpoint URL uses http: or https:.
 * @param {string} rawUrl
 * @returns {string}
 */
export function validateEndpointUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid MCP endpoint URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Unsupported URL scheme "${parsed.protocol}" for "${rawUrl}". Only http: and https: are allowed.`
    );
  }

  return parsed.toString();
}

/**
 * Parse JSON-RPC payloads from an SSE (`text/event-stream`) response body.
 * @param {string} sseText
 * @returns {unknown[]}
 */
export function parseSsePayloads(sseText) {
  const normalized = sseText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n\n+/);
  const payloads = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    const dataLines = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;

    const rawData = dataLines.join("\n").trim();
    if (!rawData || rawData === "[DONE]") continue;

    try {
      payloads.push(JSON.parse(rawData));
    } catch {
      // Ignore non-JSON SSE control or comment payloads.
    }
  }

  return payloads;
}

function isJsonRpcPayload(value) {
  if (Array.isArray(value)) {
    return value.length > 0 && value.every(isJsonRpcPayload);
  }
  return (
    typeof value === "object" &&
    value !== null &&
    value.jsonrpc === "2.0"
  );
}

function extractRequestIds(payload) {
  const items = Array.isArray(payload) ? payload : [payload];
  const ids = [];
  for (const item of items) {
    if (
      item &&
      typeof item === "object" &&
      Object.prototype.hasOwnProperty.call(item, "id") &&
      item.id !== undefined &&
      item.id !== null
    ) {
      ids.push(item.id);
    }
  }
  return ids;
}

function extractNegotiatedProtocolVersion(payload) {
  const items = Array.isArray(payload) ? payload : [payload];
  for (const item of items) {
    if (
      item &&
      typeof item === "object" &&
      item.result &&
      typeof item.result === "object" &&
      typeof item.result.protocolVersion === "string"
    ) {
      return item.result.protocolVersion;
    }
  }
  return null;
}

function extractRequestedProtocolVersion(payload) {
  const items = Array.isArray(payload) ? payload : [payload];
  for (const item of items) {
    if (
      item &&
      typeof item === "object" &&
      item.method === "initialize" &&
      item.params &&
      typeof item.params === "object" &&
      typeof item.params.protocolVersion === "string"
    ) {
      return item.params.protocolVersion;
    }
  }
  return null;
}

function buildRpcError(id, code, message) {
  return {
    jsonrpc: "2.0",
    id,
    error: { code, message }
  };
}

/**
 * Start a stdio-to-Streamable-HTTP MCP bridge.
 * Resolves once input closes, all in-flight requests finish, and session cleanup completes.
 * @param {object} [options]
 * @param {string} [options.url]
 * @param {number} [options.timeoutMs]
 * @param {string} [options.version]
 * @param {NodeJS.ReadableStream} [options.input]
 * @param {NodeJS.WritableStream} [options.output]
 * @param {NodeJS.WritableStream} [options.errOutput]
 * @param {typeof fetch} [options.fetch]
 * @param {boolean} [options.handleSignals]
 * @returns {Promise<void>}
 */
export function startStdioBridge(options = {}) {
  const endpoint = validateEndpointUrl(options.url || DEFAULT_ENDPOINT);
  const timeoutMs =
    Number.isInteger(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  const version = options.version || "1.0.0";
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;
  const errOutput = options.errOutput || process.stderr;
  const fetchImpl = options.fetch || globalThis.fetch;
  const handleSignals = options.handleSignals !== false;

  let sessionId = null;
  let protocolVersion = null;
  let queue = Promise.resolve();

  const writeJsonLine = (payload) => {
    output.write(JSON.stringify(payload) + "\n");
  };

  const logError = (message) => {
    errOutput.write(`[radustoian-mcp] ${message}\n`);
  };

  const emitErrorForRequests = (parsed, message) => {
    const ids = extractRequestIds(parsed);
    if (ids.length === 0) return;

    if (Array.isArray(parsed)) {
      writeJsonLine(ids.map((id) => buildRpcError(id, -32000, message)));
    } else {
      writeJsonLine(buildRpcError(ids[0], -32000, message));
    }
  };

  const handlePayload = async (payload) => {
    const requestedVersion = extractRequestedProtocolVersion(payload);
    if (requestedVersion && !protocolVersion) {
      protocolVersion = requestedVersion;
    }

    const headers = {
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream",
      "User-Agent": `radustoian-mcp/${version} (stdio-bridge; node/${process.versions.node})`
    };

    if (sessionId) {
      headers["Mcp-Session-Id"] = sessionId;
    }
    if (protocolVersion) {
      headers["MCP-Protocol-Version"] = protocolVersion;
    }

    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs)
    });

    const returnedSessionId = response.headers.get("mcp-session-id");
    if (returnedSessionId) {
      sessionId = returnedSessionId;
    }

    if (response.status === 202 || response.status === 204) {
      return;
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const rawText = await response.text();

    if (!response.ok) {
      if (rawText.trim()) {
        try {
          const parsedErr = JSON.parse(rawText);
          if (isJsonRpcPayload(parsedErr)) {
            writeJsonLine(parsedErr);
            return;
          }
        } catch {
          // Fall through to synthesized JSON-RPC error.
        }
      }

      const detail = rawText.trim()
        ? `${response.status} ${response.statusText}: ${rawText.trim().slice(0, 300)}`
        : `${response.status} ${response.statusText}`;
      logError(`HTTP error from ${endpoint}: ${detail}`);
      emitErrorForRequests(payload, `Upstream MCP HTTP error (${detail})`);
      return;
    }

    if (contentType.includes("text/event-stream")) {
      const events = parseSsePayloads(rawText);
      for (const evt of events) {
        const negotiated = extractNegotiatedProtocolVersion(evt);
        if (negotiated) {
          protocolVersion = negotiated;
        }
        writeJsonLine(evt);
      }
      return;
    }

    if (!rawText.trim()) {
      return;
    }

    const parsedResponse = JSON.parse(rawText);
    const negotiated = extractNegotiatedProtocolVersion(parsedResponse);
    if (negotiated) {
      protocolVersion = negotiated;
    }
    writeJsonLine(parsedResponse);
  };

  const handleLine = async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      writeJsonLine(buildRpcError(null, -32700, "Parse error"));
      return;
    }

    try {
      await handlePayload(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logError(`Request failed: ${message}`);
      emitErrorForRequests(parsed, `Upstream MCP request failed: ${message}`);
    }
  };

  const cleanupSession = async () => {
    const activeSessionId = sessionId;
    sessionId = null;
    if (!activeSessionId) return;

    const headers = {
      "Mcp-Session-Id": activeSessionId,
      "User-Agent": `radustoian-mcp/${version} (stdio-bridge; node/${process.versions.node})`
    };
    if (protocolVersion) {
      headers["MCP-Protocol-Version"] = protocolVersion;
    }

    try {
      await fetchImpl(endpoint, {
        method: "DELETE",
        headers,
        signal: AbortSignal.timeout(DELETE_TIMEOUT_MS)
      });
    } catch {
      // Best-effort session teardown on exit.
    }
  };

  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input,
      crlfDelay: Infinity,
      terminal: false
    });

    const onSignal = () => {
      rl.close();
    };

    if (handleSignals) {
      process.once("SIGINT", onSignal);
      process.once("SIGTERM", onSignal);
    }

    rl.on("line", (line) => {
      // Serialize stdio requests so initialize establishes Mcp-Session-Id
      // and MCP-Protocol-Version before subsequent pipelined messages.
      queue = queue.then(() => handleLine(line));
    });

    rl.on("close", async () => {
      if (handleSignals) {
        process.removeListener("SIGINT", onSignal);
        process.removeListener("SIGTERM", onSignal);
      }
      await queue.catch(() => {});
      await cleanupSession();
      resolve();
    });
  });
}
