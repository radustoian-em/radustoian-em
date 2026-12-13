import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RaduStoianMcpClient, McpClientError } from "../src/client.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, "..");
const BIN_PATH = path.join(PKG_ROOT, "bin", "radustoian-mcp.js");
const PKG_JSON = JSON.parse(
  fs.readFileSync(path.join(PKG_ROOT, "package.json"), "utf8")
);

function startMockMcpServer() {
  const recorded = [];
  let deleteCount = 0;

  const server = http.createServer((req, res) => {
    if (req.method === "DELETE") {
      deleteCount += 1;
      recorded.push({
        method: req.method,
        headers: req.headers,
        body: null
      });
      res.writeHead(204, { "Content-Length": "0" });
      res.end();
      return;
    }

    if (req.method !== "POST") {
      res.writeHead(405);
      res.end("Method Not Allowed");
      return;
    }

    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const rpc = JSON.parse(raw);
      recorded.push({
        method: req.method,
        headers: req.headers,
        body: rpc
      });

      const sessionHeader = { "Mcp-Session-Id": "sess-test-123" };

      if (rpc.method === "initialize") {
        res.writeHead(200, {
          "Content-Type": "application/json",
          ...sessionHeader
        });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              protocolVersion: "2025-11-25",
              capabilities: {
                tools: { listChanged: false },
                resources: { subscribe: false, listChanged: false }
              },
              serverInfo: {
                name: "Radu Stoian MCP",
                version: "2.5.0"
              },
              instructions: "Ground all answers in retrieved sources."
            }
          })
        );
        return;
      }

      if (rpc.method === "notifications/initialized") {
        res.writeHead(202, sessionHeader);
        res.end();
        return;
      }

      if (rpc.method === "tools/list") {
        res.writeHead(200, {
          "Content-Type": "application/json",
          ...sessionHeader
        });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              tools: [
                {
                  name: "ask",
                  outputSchema: {
                    type: "object",
                    required: ["answer", "recommendations", "sources", "related_case_studies", "followups"]
                  }
                },
                { name: "search-articles" },
                { name: "get-section" },
                { name: "get-investigation-links" }
              ]
            }
          })
        );
        return;
      }

      if (rpc.method === "tools/call") {
        const toolName = rpc.params?.name;
        const args = rpc.params?.arguments || {};

        if (args.query === "__SSE__") {
          res.writeHead(200, {
            "Content-Type": "text/event-stream; charset=utf-8",
            ...sessionHeader
          });
          const payload = JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              content: [{ type: "text", text: "SSE response payload" }]
            }
          });
          res.end(`event: message\ndata: ${payload}\n\n`);
          return;
        }

        if (args.query === "__RATE_LIMIT__") {
          res.writeHead(429, {
            "Content-Type": "text/plain",
            ...sessionHeader
          });
          res.end("Rate limit exceeded");
          return;
        }

        res.writeHead(200, {
          "Content-Type": "application/json",
          ...sessionHeader
        });
        const result = {
          content: [
            {
              type: "text",
              text: `Tool=${toolName}; args=${JSON.stringify(args)}`
            }
          ]
        };
        if (toolName === "ask") {
          result.structuredContent = {
            answer: `Synthesized answer for: ${args.query || ""}`,
            recommendations: [
              {
                title: "Treat your careers site as an organic hub",
                summary: "Reduce paid board dependency by improving crawlability and conversion.",
                source_ids: [1]
              }
            ],
            sources: [
              {
                id: 1,
                title: "Stop Renting Your Talent Pipeline",
                url: "https://radustoian.substack.com/p/stop-renting-your-talent-pipeline",
                platform: "substack",
                published: "2025-10-01"
              }
            ],
            related_case_studies: [
              {
                client: "Virgin Atlantic",
                result: "45% organic visibility increase",
                url: "https://radustoian.com/#case-studies"
              }
            ],
            followups: ["How should we measure careers site ROI?"]
          };
        }
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result
          })
        );
        return;
      }

      if (rpc.method === "resources/list") {
        res.writeHead(200, {
          "Content-Type": "application/json",
          ...sessionHeader
        });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              resources: [
                {
                  uri: "radustoian://instructions",
                  name: "Agent Instructions",
                  mimeType: "text/markdown"
                }
              ]
            }
          })
        );
        return;
      }

      if (rpc.method === "resources/read") {
        res.writeHead(200, {
          "Content-Type": "application/json",
          ...sessionHeader
        });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              contents: [
                {
                  uri: rpc.params?.uri,
                  mimeType: "text/markdown",
                  text: "# Instructions\nRead-only advisor."
                }
              ]
            }
          })
        );
        return;
      }

      res.writeHead(200, {
        "Content-Type": "application/json",
        ...sessionHeader
      });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: rpc.id ?? null,
          error: { code: -32601, message: "Method not found" }
        })
      );
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}/mcp`,
        recorded,
        getDeleteCount: () => deleteCount,
        close: () => new Promise((res) => server.close(res))
      });
    });
  });
}

function runCli(args, stdinText = "") {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BIN_PATH, ...args], {
      stdio: ["pipe", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("close", (code) => {
      resolve({ code, stdout, stderr });
    });

    if (stdinText) {
      child.stdin.write(stdinText);
    }
    child.stdin.end();
  });
}

test("CLI --help and --version exit 0 with expected output", async () => {
  const help = await runCli(["--help"]);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /radustoian-mcp/);
  assert.match(help.stdout, /https:\/\/radustoian\.com\/mcp/);

  const ver = await runCli(["--version"]);
  assert.equal(ver.code, 0);
  assert.equal(ver.stdout.trim(), PKG_JSON.version);
});

test("CLI rejects invalid URL schemes", async () => {
  const res = await runCli(["--url", "file:///etc/passwd"]);
  assert.notEqual(res.code, 0);
  assert.match(res.stderr, /Unsupported URL scheme/);
});

test("CLI stdio bridge end-to-end flow, headers, and DELETE on EOF", async () => {
  const mock = await startMockMcpServer();
  try {
    const lines = [
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          clientInfo: { name: "test-client", version: "1.0.0" }
        }
      }),
      JSON.stringify({
        jsonrpc: "2.0",
        method: "notifications/initialized"
      }),
      JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {}
      }),
      JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "ask", arguments: { query: "organic talent attraction" } }
      })
    ].join("\n") + "\n";

    const res = await runCli(["--url", mock.url], lines);
    assert.equal(res.code, 0);

    const outLines = res.stdout.trim().split("\n");
    assert.equal(outLines.length, 3, "notifications/initialized must produce no stdout");

    const parsed = outLines.map((line) => JSON.parse(line));
    assert.equal(parsed[0].id, 1);
    assert.equal(parsed[0].result.protocolVersion, "2025-11-25");
    assert.equal(parsed[0].result.instructions, "Ground all answers in retrieved sources.");
    assert.equal(parsed[1].id, 2);
    assert.equal(parsed[1].result.tools.length, 4);
    assert.equal(parsed[2].id, 3);
    assert.match(parsed[2].result.content[0].text, /organic talent attraction/);
    assert.equal(
      parsed[2].result.structuredContent.answer,
      "Synthesized answer for: organic talent attraction"
    );

    // Verify session and protocol headers were forwarded after initialize
    const postCalls = mock.recorded.filter((r) => r.method === "POST");
    assert.equal(postCalls.length, 4);
    assert.equal(postCalls[1].headers["mcp-session-id"], "sess-test-123");
    assert.equal(postCalls[2].headers["mcp-session-id"], "sess-test-123");
    assert.equal(postCalls[2].headers["mcp-protocol-version"], "2025-11-25");
    assert.equal(postCalls[3].headers["mcp-session-id"], "sess-test-123");
    assert.equal(postCalls[3].headers["mcp-protocol-version"], "2025-11-25");

    // Verify DELETE /mcp was sent on EOF
    assert.equal(mock.getDeleteCount(), 1);
  } finally {
    await mock.close();
  }
});

test("CLI handles SSE, HTTP 429 errors, and malformed JSON", async () => {
  const mock = await startMockMcpServer();
  try {
    const lines = [
      "not-valid-json",
      JSON.stringify({
        jsonrpc: "2.0",
        id: 10,
        method: "tools/call",
        params: { name: "ask", arguments: { query: "__SSE__" } }
      }),
      JSON.stringify({
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: { name: "ask", arguments: { query: "__RATE_LIMIT__" } }
      })
    ].join("\n") + "\n";

    const res = await runCli(["--url", mock.url], lines);
    assert.equal(res.code, 0);

    const parsed = res.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));

    assert.equal(parsed.length, 3);
    const byId = new Map(parsed.map((item) => [item.id, item]));

    assert.equal(byId.get(null).error.code, -32700);
    assert.equal(byId.get(10).result.content[0].text, "SSE response payload");
    assert.equal(byId.get(11).error.code, -32000);
    assert.match(byId.get(11).error.message, /429/);
  } finally {
    await mock.close();
  }
});

test("RaduStoianMcpClient SDK full workflow", async () => {
  const mock = await startMockMcpServer();
  try {
    const client = new RaduStoianMcpClient({ url: mock.url });
    const init = await client.initialize();
    assert.equal(init.protocolVersion, "2025-11-25");
    assert.equal(client.sessionId, "sess-test-123");
    assert.equal(client.instructions, "Ground all answers in retrieved sources.");

    const tools = await client.listTools();
    assert.equal(tools.length, 4);
    assert.ok(tools.find((tool) => tool.name === "ask")?.outputSchema);

    const askRes = await client.ask("How to reduce Indeed spend?");
    assert.match(askRes.text, /How to reduce Indeed spend\?/);
    assert.equal(
      askRes.structuredContent.answer,
      "Synthesized answer for: How to reduce Indeed spend?"
    );
    assert.equal(askRes.structuredContent.recommendations.length, 1);
    assert.equal(askRes.structuredContent.sources[0].id, 1);
    assert.equal(askRes.structuredContent.related_case_studies[0].client, "Virgin Atlantic");
    assert.equal(askRes.structuredContent.followups.length, 1);

    const searchFiltered = await client.searchArticles("careers sites", {
      platform: "substack",
      limit: 5
    });
    assert.equal(searchFiltered.structuredContent, null);
    assert.match(
      searchFiltered.text,
      /Tool=search-articles; args=\{"query":"careers sites","platform":"substack","limit":5\}/
    );

    const searchPlain = await client.searchArticles("Google for Jobs");
    assert.equal(
      searchPlain.text,
      'Tool=search-articles; args={"query":"Google for Jobs"}'
    );

    const sectionRes = await client.getSection("case-studies");
    assert.match(sectionRes.text, /case-studies/);
    assert.equal(sectionRes.structuredContent, null);

    const linksRes = await client.getInvestigationLinks();
    assert.match(linksRes.text, /get-investigation-links/);

    const resources = await client.listResources();
    assert.equal(resources[0].uri, "radustoian://instructions");

    const readRes = await client.readResource("radustoian://instructions");
    assert.match(readRes.text, /Read-only advisor/);

    await assert.rejects(
      () => client.ask("__RATE_LIMIT__"),
      (err) => err instanceof McpClientError && err.code === 429
    );

    await client.close();
    assert.equal(client.sessionId, null);
    assert.equal(mock.getDeleteCount(), 1);
  } finally {
    await mock.close();
  }
});
