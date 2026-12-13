import {
  DEFAULT_ENDPOINT,
  parseSsePayloads,
  validateEndpointUrl
} from "./bridge.js";

const DEFAULT_PROTOCOL_VERSION = "2025-11-25";
const DEFAULT_TIMEOUT_MS = 60_000;
const CLOSE_TIMEOUT_MS = 2_000;

export class McpClientError extends Error {
  /**
   * @param {string} message
   * @param {number} [code]
   * @param {unknown} [data]
   */
  constructor(message, code, data) {
    super(message);
    this.name = "McpClientError";
    this.code = code;
    this.data = data;
  }
}

export class RaduStoianMcpClient {
  /**
   * @param {object} [options]
   * @param {string} [options.url]
   * @param {number} [options.timeoutMs]
   * @param {{ name: string, version: string }} [options.clientInfo]
   * @param {string} [options.protocolVersion]
   * @param {typeof fetch} [options.fetch]
   */
  constructor(options = {}) {
    this.url = validateEndpointUrl(options.url || DEFAULT_ENDPOINT);
    this.timeoutMs =
      Number.isInteger(options.timeoutMs) && options.timeoutMs > 0
        ? options.timeoutMs
        : DEFAULT_TIMEOUT_MS;
    this.clientInfo = options.clientInfo || {
      name: "radustoian-mcp-sdk",
      version: "1.1.1"
    };
    this.protocolVersion = options.protocolVersion || DEFAULT_PROTOCOL_VERSION;
    this.fetchImpl = options.fetch || globalThis.fetch;
    this.sessionId = null;
    this.serverInfo = null;
    this.capabilities = null;
    this.instructions = null;
    this._nextId = 1;
  }

  /**
   * Perform the MCP initialize handshake and send notifications/initialized.
   */
  async initialize() {
    const result = await this._rpc("initialize", {
      protocolVersion: this.protocolVersion,
      capabilities: {},
      clientInfo: this.clientInfo
    });

    if (result && typeof result === "object") {
      if (typeof result.protocolVersion === "string") {
        this.protocolVersion = result.protocolVersion;
      }
      this.serverInfo = result.serverInfo || null;
      this.capabilities = result.capabilities || null;
      this.instructions =
        typeof result.instructions === "string" ? result.instructions : null;
    }

    await this._notify("notifications/initialized");
    return result;
  }

  /**
   * List available tools on the MCP server.
   */
  async listTools() {
    const result = await this._rpc("tools/list", {});
    return result?.tools || [];
  }

  /**
   * Call an MCP tool by name with arguments.
   * @param {string} name
   * @param {Record<string, unknown>} [args]
   */
  async callTool(name, args = {}) {
    const result = await this._rpc("tools/call", {
      name,
      arguments: args
    });

    const content = Array.isArray(result?.content) ? result.content : [];
    const text = content
      .filter((item) => item && item.type === "text" && typeof item.text === "string")
      .map((item) => item.text)
      .join("\n\n");
    const structuredContent =
      result && typeof result.structuredContent === "object" && result.structuredContent !== null
        ? result.structuredContent
        : null;

    if (result?.isError) {
      throw new McpClientError(
        text || `MCP tool "${name}" returned an error`,
        -32000,
        result
      );
    }

    return {
      text,
      content,
      structuredContent,
      raw: result
    };
  }

  /**
   * Ask the Recruitment & TA Strategy Advisor a question.
   * @param {string} query
   */
  async ask(query) {
    return this.callTool("ask", { query });
  }

  /**
   * Search published LinkedIn articles, Substack articles, and LinkedIn posts
   * directly through Cloudflare AI Search (raw pass-through, no LLM synthesis).
   * @param {string} query
   * @param {{ platform?: "all" | "linkedin" | "substack" | "linkedin_post", limit?: number }} [options]
   */
  async searchArticles(query, options = {}) {
    const args = { query };
    if (options && typeof options === "object") {
      if (typeof options.platform === "string" && options.platform.trim()) {
        args.platform = options.platform.trim();
      }
      if (Number.isInteger(options.limit)) {
        args.limit = options.limit;
      }
    }
    return this.callTool("search-articles", args);
  }

  /**
   * Retrieve a complete verbatim knowledge-base section.
   * @param {string} section
   */
  async getSection(section) {
    return this.callTool("get-section", { section });
  }

  /**
   * Retrieve verified primary source links and credentials.
   */
  async getInvestigationLinks() {
    return this.callTool("get-investigation-links", {});
  }

  /**
   * List available MCP resources.
   */
  async listResources() {
    const result = await this._rpc("resources/list", {});
    return result?.resources || [];
  }

  /**
   * Read an MCP resource by URI.
   * @param {string} uri
   */
  async readResource(uri) {
    const result = await this._rpc("resources/read", { uri });
    const contents = Array.isArray(result?.contents) ? result.contents : [];
    const text = contents
      .filter((item) => item && typeof item.text === "string")
      .map((item) => item.text)
      .join("\n\n");

    return {
      text,
      contents,
      raw: result
    };
  }

  /**
   * Terminate the active MCP session (best-effort DELETE).
   */
  async close() {
    const activeSessionId = this.sessionId;
    this.sessionId = null;
    if (!activeSessionId) return;

    const headers = {
      "Mcp-Session-Id": activeSessionId,
      "User-Agent": `${this.clientInfo.name}/${this.clientInfo.version}`
    };
    if (this.protocolVersion) {
      headers["MCP-Protocol-Version"] = this.protocolVersion;
    }

    try {
      await this.fetchImpl(this.url, {
        method: "DELETE",
        headers,
        signal: AbortSignal.timeout(CLOSE_TIMEOUT_MS)
      });
    } catch {
      // Ignore best-effort teardown errors.
    }
  }

  async _notify(method, params) {
    const body = { jsonrpc: "2.0", method };
    if (params !== undefined) {
      body.params = params;
    }
    await this._post(body, true);
  }

  async _rpc(method, params) {
    const id = this._nextId++;
    const body = { jsonrpc: "2.0", id, method, params };
    const payload = await this._post(body, false);

    if (payload?.error) {
      throw new McpClientError(
        payload.error.message || `MCP RPC error in ${method}`,
        payload.error.code,
        payload.error.data
      );
    }

    return payload?.result;
  }

  async _post(body, isNotification) {
    const headers = {
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream",
      "User-Agent": `${this.clientInfo.name}/${this.clientInfo.version}`
    };
    if (this.sessionId) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    if (this.protocolVersion) {
      headers["MCP-Protocol-Version"] = this.protocolVersion;
    }

    const response = await this.fetchImpl(this.url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs)
    });

    const returnedSessionId = response.headers.get("mcp-session-id");
    if (returnedSessionId) {
      this.sessionId = returnedSessionId;
    }

    if (response.status === 202 || response.status === 204) {
      return null;
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const rawText = await response.text();

    let payload = null;
    if (contentType.includes("text/event-stream")) {
      const events = parseSsePayloads(rawText);
      payload = events.find((evt) => evt && typeof evt === "object" && "id" in evt) || events[0] || null;
    } else if (rawText.trim()) {
      try {
        payload = JSON.parse(rawText);
      } catch (err) {
        if (response.ok) {
          throw err;
        }
      }
    }

    if (!response.ok) {
      if (payload?.error) {
        throw new McpClientError(
          payload.error.message || `HTTP ${response.status}`,
          payload.error.code,
          payload.error.data
        );
      }
      throw new McpClientError(
        `HTTP ${response.status} ${response.statusText}${rawText ? `: ${rawText.slice(0, 200)}` : ""}`,
        response.status
      );
    }

    if (isNotification) {
      return null;
    }

    return payload;
  }
}

export default RaduStoianMcpClient;
