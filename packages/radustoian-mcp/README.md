# radustoian-mcp

Lightweight, zero-dependency MCP `stdio` bridge and Node.js SDK for **[Radu Stoian - TA & Recruitment Marketing Consultant](https://radustoian.com/docs/)**.

Connects local `stdio`-only MCP clients (Claude Desktop, Cursor, VS Code, Claude Code) and Node.js applications to the public remote Streamable HTTP MCP server at `https://radustoian.com/mcp`.

## Features

- **Zero runtime dependencies** — uses built-in Node.js (`>=18.0.0`) `fetch`, `node:readline`, and `AbortSignal.timeout`.
- **Zero credentials bundled** — connects directly to the public, read-only `https://radustoian.com/mcp` endpoint.
- **Full Streamable HTTP bridge** — manages `Mcp-Session-Id`, `MCP-Protocol-Version`, `application/json` and `text/event-stream` (SSE) responses, notifications (`202`/`204`), and graceful `DELETE` session teardown.
- **Typed ESM SDK** — includes `RaduStoianMcpClient` with TypeScript declarations (`src/client.d.ts`).

## Quick Start (`npx`)

Run the stdio MCP bridge directly:

```bash
npx -y radustoian-mcp
```

CLI options:

```bash
npx -y radustoian-mcp --help
npx -y radustoian-mcp --version
npx -y radustoian-mcp --url https://radustoian.com/mcp --timeout 60000
```

## MCP Client Configuration

### Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "radustoian": {
      "command": "npx",
      "args": ["-y", "radustoian-mcp"]
    }
  }
}
```

### Cursor

Add to `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "radustoian": {
      "command": "npx",
      "args": ["-y", "radustoian-mcp"]
    }
  }
}
```

### VS Code

Add to `.vscode/mcp.json`:

```json
{
  "servers": {
    "radustoian": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "radustoian-mcp"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add radustoian -- npx -y radustoian-mcp
```

## Node.js SDK Usage

```bash
npm install radustoian-mcp
```

```js
import { RaduStoianMcpClient } from "radustoian-mcp";

const client = new RaduStoianMcpClient();
await client.initialize();

const answer = await client.ask(
  "How can our TA team reduce reliance on Indeed and convert more organic traffic?"
);
console.log(answer.text);
console.log(answer.structuredContent?.sources);

const articles = await client.searchArticles("careers sites", {
  platform: "substack",
  limit: 5
});
console.log(articles.text);

const caseStudies = await client.getSection("case-studies");
console.log(caseStudies.text);

const links = await client.getInvestigationLinks();
console.log(links.text);

await client.close();
```

### Available SDK Methods

- `initialize()` — performs the MCP `initialize` handshake, captures `serverInfo`, `capabilities`, and `instructions` on the client instance, and sends `notifications/initialized`.
- `listTools()` — lists available MCP tools (`ask`, `search-articles`, `get-section`, `get-investigation-links`).
- `callTool(name, args)` — invokes any MCP tool by name and returns `{ text, content, structuredContent, raw }`.
- `ask(query)` — queries the Talent Acquisition & recruitment marketing strategy advisor, returning synthesized Markdown in `text` and typed structured JSON (`answer`, `recommendations`, `sources`, `related_case_studies`, `followups`) in `structuredContent`.
- `searchArticles(query, options?)` — searches Radu Stoian's LinkedIn articles, Substack articles, and LinkedIn posts via Cloudflare AI Search without LLM synthesis (`options`: `{ platform?: "all" | "linkedin" | "substack" | "linkedin_post", limit?: number }` with `limit` from `1` to `20`).
- `getSection(section)` — retrieves a canonical knowledge-base section (`"about"`, `"case-studies"`, `"expertise"`, `"testimonials"`, `"colleague-testimonials"`, `"publications"`, `"speaking"`, `"skills"`, `"contact"`, `"agentic-architecture"`).
- `getInvestigationLinks()` — retrieves verified primary source links and credentials.
- `listResources()` / `readResource(uri)` — lists and reads published MCP resources.
- `close()` — terminates the remote MCP session (`DELETE /mcp`).

## Security & Privacy

- All MCP tools exposed by `https://radustoian.com/mcp` are strictly **read-only** (`readOnlyHint: true`, `destructiveHint: false`).
- This package contains **no API keys, secrets, or credentials**, and requires none.
- All traffic is transmitted over HTTPS directly to `https://radustoian.com/mcp` (unless overridden via `--url` or `RADUSTOIAN_MCP_URL`).
- Do not submit passwords, API keys, confidential material, or sensitive personal information in queries.

## Links

- Documentation: https://radustoian.com/docs/
- Remote MCP Endpoint: https://radustoian.com/mcp
- Terms & Privacy Policy: https://radustoian.com/terms-and-conditions.html
