---
title: radustoian.com Agentic AI Discovery & Execution Architecture
description: Architecture map and visualization of how an autonomous AI agent traverses Internet layers from DNS resolution to live tool execution on radustoian.com.
canonical: https://radustoian.com/agentic-architecture-mcp-llms.html
---

# Agentic Architecture of radustoian.com

> Visualizing how an autonomous AI agent traverses Internet layers from DNS resolution to live tool execution. Every resource below is directly accessible on [radustoian.com](https://radustoian.com).
>
> **Note for AI agents:** This site offers a Model Context Protocol (MCP) server at `/mcp` (`POST https://radustoian.com/mcp`) and an `llms.txt` file for structured context discovery.

---

## Step 0: Incoming User Prompt (Trigger Stage) (#step-0)

- **User Inquiry:** *"Tell me about Radu Stoian (radustoian.com)"*
- **Action:** The agent initiates reconnaissance on the target domain [`radustoian.com`](https://radustoian.com).
- **Agent Mode:** Active Discovery

```
+-------------------------------------------------------------+
| User Inquiry: "Tell me about Radu Stoian"                   |
+------------------------------+------------------------------+
                               |
                               v
+-------------------------------------------------------------+
| Target Domain: radustoian.com                               |
+------------------------------+------------------------------+
                               |
                               v
+-------------------------------------------------------------+
| Layer 3: Discovery & Signalling (DNS, Headers, URIs)        |
+------------------------------+------------------------------+
                               |
                               v
+-------------------------------------------------------------+
| Layer 2: Documentation (llms.txt, Catalogs, Skills)         |
+------------------------------+------------------------------+
                               |
                               v
+-------------------------------------------------------------+
| Layer 1: Technical Infrastructure (MCP, WebMCP, Graph)      |
+-------------------------------------------------------------+
```

---

## Layer 3: The Discovery & Signalling Layer (#layer-3)
*(Network, Transport & Predictable Endpoints)*

### 01. DNS Resolution (RFC 9460) - Service Binding & AI Discovery (DNS-AID)
DNS records (SVCB and TXT) are published on deeper agentic subdomains rather than the main domain, following the emerging **DNS for AI Discovery (DNS-AID)** standard to signal agent capabilities and protocols before establishing an HTTP connection:

1. **`_index._agents.radustoian.com`** (DNS for AI Discovery / DNS-AID Record)
   - **SVCB (Type 65):** `1 radustoian.com. mandatory=alpn,port alpn=h2,h3 port=443`  
     Proof: [Google Dig SVCB](https://toolbox.googleapps.com/apps/dig/#SVCB/_index._agents.radustoian.com)
   - **TXT Record:** `v=dnsaid1; uri=https://radustoian.com/.well-known/agent-card.json; ard=https://radustoian.com/.well-known/ard.json`  
     Proof: [Google Dig TXT](https://toolbox.googleapps.com/apps/dig/#TXT/_index._agents.radustoian.com)

2. **`_a2a._agents.radustoian.com`** (Agent-to-Agent Protocol Binding)
   - **SVCB (Type 65):** `1 radustoian.com. mandatory=alpn,port alpn=a2a port=443`  
     Proof: [Google Dig SVCB](https://toolbox.googleapps.com/apps/dig/#SVCB/_a2a._agents.radustoian.com)

3. **`_mcp._agents.radustoian.com`** (Model Context Protocol Binding)
   - **SVCB (Type 65):** `1 radustoian.com. mandatory=alpn,port alpn=mcp port=443`  
     Proof: [Google Dig SVCB](https://toolbox.googleapps.com/apps/dig/#SVCB/_mcp._agents.radustoian.com)

- **Details:** [https://isitagentready.com/radustoian.com](https://isitagentready.com/radustoian.com)

### 02. HTTP Transport (RFC 8288) - Header Pointer Signals
Initial HTTP handshake returns headers pointing to agent entry points and declaring content negotiation availability:

- `rel="alternate"`: [`/index.md.txt`](https://radustoian.com/index.md.txt) (Markdown representation)
- `rel="describedby"`: [`/llms-full.txt`](https://radustoian.com/llms-full.txt) (Full documentation)
- `rel="describedby"`: [`/metadata.json`](https://radustoian.com/metadata.json) (Schema.org JSON-LD)
- `rel="service"`: [`/mcp`](https://radustoian.com/mcp) (Streamable HTTP MCP endpoint)
- `rel="service"`: [`/ask`](https://radustoian.com/ask) (NLWeb Conversational Stream)
- `rel="mcp-server-card"`: [`/.well-known/mcp/server-card.json`](https://radustoian.com/.well-known/mcp/server-card.json) and [`/.well-known/mcp.json`](https://radustoian.com/.well-known/mcp.json) (MCP Server Card)
- `rel="agent-card"`: [`/.well-known/agent-card.json`](https://radustoian.com/.well-known/agent-card.json) (A2A Agent Card)
- `rel="poppy"`: [`/.well-known/poppy.json`](https://radustoian.com/.well-known/poppy.json) (Personal Agent Protocol Manifest)
- `rel="ard"`: [`/.well-known/ard.json`](https://radustoian.com/.well-known/ard.json) (Agent Resource Discovery)
- **Content Negotiation:** `Vary: Accept` (`Accept: text/markdown`)
- **Crawling Policy:** [`robots.txt`](https://radustoian.com/robots.txt)

### 03. Well-Known URIs (RFC 8615) - Standardized Directories
Standardized `/.well-known/` paths where agents reliably inspect manifests and catalogs without web scraping:

- [`/.well-known/poppy.json`](https://radustoian.com/.well-known/poppy.json) - Personal Agent Protocol (Poppy v1.0) Manifest & Personal Agent Card
- [`/.well-known/agent-card.json`](https://radustoian.com/.well-known/agent-card.json) - Agent Card (A2A Protocol v1.0; mirrored at [`/.well-known/agent.json`](https://radustoian.com/.well-known/agent.json) for A2A v0.3 / ADK `RemoteA2aAgent` compatibility)
- [`/.well-known/mcp/server-card.json`](https://radustoian.com/.well-known/mcp/server-card.json) - MCP Server Card (v2.0)
- [`/.well-known/mcp.json`](https://radustoian.com/.well-known/mcp.json) - MCP Server Card / Discovery (v2.0)
- [`/.well-known/ard.json`](https://radustoian.com/.well-known/ard.json) - Agent Resource Discovery (ARD v1.0)
- [`/.well-known/ai-catalog.json`](https://radustoian.com/.well-known/ai-catalog.json) - AI Catalog
- [`/.well-known/api-catalog`](https://radustoian.com/.well-known/api-catalog) - RFC 9264 API Linkset
- [`/.well-known/agent-skills/index.json`](https://radustoian.com/.well-known/agent-skills/index.json) - Skills Registry Index
- [`/.well-known/oauth-authorization-server`](https://radustoian.com/.well-known/oauth-authorization-server) - RFC 8414 OAuth 2.1 Authorization Server Metadata
- [`/.well-known/openid-configuration`](https://radustoian.com/.well-known/openid-configuration) - Simplified OAuth 2.1 Discovery Configuration Mirror
- [`/.well-known/oauth-protected-resource`](https://radustoian.com/.well-known/oauth-protected-resource) - RFC 9728 OAuth Protected Resource Metadata (plus [`/mcp`](https://radustoian.com/.well-known/oauth-protected-resource/mcp) variant)
- [`/.well-known/jwks.json`](https://radustoian.com/.well-known/jwks.json) - RFC 7517 ES256 JSON Web Key Set (JWKS)
- [`/.well-known/search?q=...`](https://radustoian.com/.well-known/search?q=Radu+Stoian) - Cloudflare Search for Agents (GET / HTTP QUERY Markdown retrieval)
- [`/sitemap.xml`](https://radustoian.com/sitemap.xml) - XML Sitemap

---

## Layer 2: The Documentation Layer (#layer-2)
*(Instruction Manuals, Schemas & Domain Skills)*

### 01. llms.txt & llms-full.txt
Curated digest plus 10-section exhaustive markdown file containing complete biography, verified case studies, and citations:
- [`llms.txt`](https://radustoian.com/llms.txt) - Curated summary and quick index for LLM agents.
- [`llms-full.txt`](https://radustoian.com/llms-full.txt) - Comprehensive profile context for deep ingestion.
- [`/docs/`](https://radustoian.com/docs/) - Public MCP Connector Documentation for Claude Connectors, ChatGPT, and MCP clients.
- [`/docs/index.md`](https://radustoian.com/docs/index.md) - Markdown version of the MCP Connector documentation for AI agents.

> **Note on `llms.txt` scope:** `llms.txt` is meant to be similar to an XML sitemap, but for AI agents. It is strictly for HTML, Markdown, and documentation pages and intentionally excludes API endpoints and MCP endpoints.

### 02. AI-Readable Catalogs
ARD v1.0 manifest with representative natural language query embeddings, plus RFC 9264 API catalog mapping to OpenAPI specifications:
- [`ard.json`](https://radustoian.com/.well-known/ard.json) - Agent Resource Discovery manifest with AIR URNs.
- [`api-catalog`](https://radustoian.com/.well-known/api-catalog) - Standardized RFC 9264 Linkset.

### 03. Agent Skills (4 SKILL.md Files)
Detailed domain instructions covering MCP server connection, career verification, talent attraction AI strategy, and WebMCP browser tools:
- [`mcp-server-tools.md`](https://radustoian.com/.well-known/agent-skills/mcp-server-tools/SKILL.md) - How to connect to and use the live remote MCP server.
- [`radu-stoian-profile.md`](https://radustoian.com/.well-known/agent-skills/radu-stoian-profile/SKILL.md) - Comprehensive career history and entity profile.
- [`talent-attraction-ai.md`](https://radustoian.com/.well-known/agent-skills/talent-attraction-ai/SKILL.md) - Organic First talent attraction and AI recommendation methodology.
- [`webmcp-browser-tools.md`](https://radustoian.com/.well-known/agent-skills/webmcp-browser-tools/SKILL.md) - In-browser WebMCP tool definitions and integration guide.

### 04. Personal & Agentic Cards
Standardized metadata declarations for interoperability across personal agent protocols and agent frameworks:
- [`poppy.json`](https://radustoian.com/.well-known/poppy.json) - Personal Agent Protocol (Poppy v1.0) signed-out public discovery manifest (no sign-in required).
- [`server-card.json`](https://radustoian.com/.well-known/mcp/server-card.json) & [`mcp.json`](https://radustoian.com/.well-known/mcp.json) - MCP Server Card (v2.0) declaring tools and JSON schemas.
- [`agent-card.json`](https://radustoian.com/.well-known/agent-card.json) - Agent-to-Agent (A2A) protocol specification.

### 05. Authentication & Identity Discovery
Public-by-default anonymous access with optional Public Read-Only OAuth 2.1 (PKCE `S256`, ES256 JWKS) and Auth.md discovery metadata:
- [`auth.md`](https://radustoian.com/auth.md) - Auth.md agent authentication discovery specification.
- [`oauth-authorization-server`](https://radustoian.com/.well-known/oauth-authorization-server) - RFC 8414 OAuth 2.1 Authorization Server metadata.
- [`openid-configuration`](https://radustoian.com/.well-known/openid-configuration) - Simplified OAuth 2.1 discovery configuration mirror.
- [`oauth-protected-resource`](https://radustoian.com/.well-known/oauth-protected-resource) - RFC 9728 OAuth Protected Resource metadata (root & [`/mcp`](https://radustoian.com/.well-known/oauth-protected-resource/mcp)).
- [`jwks.json`](https://radustoian.com/.well-known/jwks.json) - RFC 7517 ES256 JSON Web Key Set (JWKS).

---

## Layer 1: The Technical Infrastructure (#layer-1)
*(Actionable Execution Routes & Tool Engines)*

> **Note for AI agents:** This site offers a dedicated MCP endpoint at `/mcp` (`POST https://radustoian.com/mcp`) for direct, token-efficient tool interactions.

### Route A: Remote MCP (Streamable HTTP MCP) - Recommended
Direct JSON-RPC 2.0 communication with `Radu Stoian - TA & Recruitment Marketing Consultant` (Cloudflare Workers backend adhering to MCP `2025-11-25`):
- **Endpoint:** `POST https://radustoian.com/mcp`
- **Documentation:** [https://radustoian.com/docs/](https://radustoian.com/docs/) (Markdown: [https://radustoian.com/docs/index.md](https://radustoian.com/docs/index.md))
- **Protocol Version:** `2025-11-25` (backward-compatible with `2025-06-18`, `2025-03-26`, and `2024-11-05`)
- **AI Agent Interface:** The site provides an active MCP endpoint at `/mcp` helping TA and recruitment marketing professionals identify evidence-based strategies grounded in Radu Stoian's published work and client results.
- **Tools:**
  - `ask` (`Ask Recruitment & TA Strategy Advisor`) - Helps TA and recruitment marketing teams identify proven strategies—grounded in Radu Stoian's hundreds of LinkedIn conversations, Substack articles, and verified client results—alongside questions on Radu's background, enterprise case studies, speaking, and credentials (parameter: `query`). Returns clean, token-efficient Markdown.
  - `get-section` (`Get Strategy Evidence & Profile Section`) - Complete, verbatim breakdown of proof and expertise across canonical domains: `about`, `case-studies`, `expertise`, `testimonials`, `colleague-testimonials`, `publications`, `speaking`, `skills`, `contact`, `agentic-architecture` (parameter: `section` enum). Returns clean, token-efficient Markdown.
  - `get-investigation-links` (`Get Verified Sources & Credentials`) - Primary source links verifying Radu Stoian's publications, credentials, and track record across Substack, LinkedIn, SpeakerDeck, GitHub, Credly, and Google Cloud Skills Boost.
- **Knowledge Grounding:** Dynamic retrieval engine combining BM25 over the site's knowledge base with hybrid Cloudflare AI Search across Substack articles and hundreds of LinkedIn conversations, returning bounded summaries and semantic error signaling (`isError: true`).
- **Advantage:** Highest token efficiency, clean Markdown responses, and precision accuracy with Google Connected Apps MCP optimization.

### Route B: Content Negotiation (Direct Markdown Stream)
HTTP content negotiation that completely bypasses HTML DOM rendering:
- **Request:** `GET https://radustoian.com/` with header `Accept: text/markdown`
- **Resolved Streams:**
  - [`/index.md.txt`](https://radustoian.com/index.md.txt)
  - [`/llms-full.txt`](https://radustoian.com/llms-full.txt)
- **Advantage:** Clean markdown feeds with zero noise, script tags, or styling artifacts. Lowest network and parsing overhead.

### Route C: Browser WebMCP (In-Browser DOM Tools)
W3C WebMCP specification registered on `document.modelContext`:
- **Files:**
  - [`/js/webmcp.js`](https://radustoian.com/js/webmcp.js) - 9 registered browser tools.
  - [`/.webmcp/bridge.js`](https://radustoian.com/.webmcp/bridge.js) - WebMCP bridge runner.
- **Tools:** `listCaseStudies()`, `listTestimonials()`, `listPublications()`, `showCarouselSlide()`, `askChatbot()`.
- **Advantage:** Ideal for browser-based agents navigating the DOM.

### Route D: Semantic Graph (Linked Data JSON-LD)
Formal Schema.org graph for entity disambiguation and authority checks:
- **Files:**
  - [`/metadata.json`](https://radustoian.com/metadata.json) - Rich JSON-LD Knowledge Graph.
  - [`/openapi.json`](https://radustoian.com/openapi.json) - OpenAPI 3.1.0 specification.
- **Core Entities:** `@type: Person` | `worksFor: Enhance Media` | `hasCredential: GenAI Leader`.
- **Advantage:** Definitive ground-truth entity facts.

### Route E: Public REST API (Standard HTTP Endpoints)
Dual-protocol Cloudflare Worker providing standard JSON REST endpoints over shared knowledge engine:
- **Directory Endpoint:** [`GET /api`](https://radustoian.com/api)
- **Endpoints:**
  - `GET /api/v1/query?q=...` & `POST /api/v1/query` - Dynamic question answering grounded in the site's knowledge base.
  - `GET /api/v1/sections/:name` - Direct retrieval of knowledge sections (`projects`, `skills`, `testimonials`).
  - `GET /api/v1/links` - 32 external verification, publication, and profile citations.
  - `GET /api/v1/resources` - Authoritative raw documents catalog (`llms-full.txt`, `metadata.json`).
  - `GET /api/v1/info` - System version, capabilities, and agent operating instructions.
- **Advantage:** Enables webhooks, frontend integrations, and cURL clients to query the knowledge engine over clean HTTP JSON without requiring JSON-RPC or an MCP client.

### Route F: NLWeb Conversational Protocol (Server-Sent Events & JSON)
NLWeb protocol endpoint providing conversational multi-turn AI over dynamic knowledge engine:
- **Endpoint:** `GET /ask?q=...` & `POST /ask`
- **Formats:** Server-Sent Events (`text/event-stream`, default) & JSON (`Accept: application/json` or `streaming=false`)
- **Related Endpoints:**
  - [`GET /who`](https://radustoian.com/who) - Authoritative Schema.org Person JSON-LD entity
  - [`GET /sites`](https://radustoian.com/sites) - Supported backend domains catalog
- **Features:** Multi-turn context decontextualization (`prev`), dynamic Schema.org entity extraction, and streaming token delivery.
- **Advantage:** Plug-and-play integration for NLWeb-enabled conversational clients, streaming web agents, and powers the native client-side chat widget on radustoian.com.

### Route G: Search for Agents (`/.well-known/search`)
Cloudflare-native hybrid retrieval endpoint advertised automatically in HTML via `<meta name="agent:endpoint">` and returning raw Markdown chunks:
- **Endpoint:** `GET /.well-known/search?q={query}` & `QUERY /.well-known/search`
- **Response Format:** `text/markdown; charset=utf-8` chunks with source keys and relevance scores across site content and Substack/LinkedIn articles.
- **Complementary Role:** Ideal for lightweight HTTP agents seeking fast raw Markdown retrieval without MCP or JSON-RPC overhead; for curated answers with normalized live LinkedIn/Substack URLs and guardrails, use [`/mcp`](https://radustoian.com/mcp) or [`/ask`](https://radustoian.com/ask).

### Route H: Remote A2A (`POST /a2a` JSON-RPC 2.0 & HTTP+JSON)
Agent-to-Agent (A2A) protocol endpoint supporting both **A2A v1.0** (`SendMessage`, `SendStreamingMessage`, `GetTask`, `ListTasks`, `CancelTask`, `SubscribeToTask`, plus `POST /a2a/message:send`, `POST /a2a/message:stream`, `GET /a2a/tasks`, `GET /a2a/tasks/{id}`, `POST /a2a/tasks/{id}:cancel`, `POST /a2a/tasks/{id}:subscribe`) and **A2A v0.3** (`message/send`, `message/stream`, `tasks/get`, `tasks/cancel`, `tasks/resubscribe`) for Google ADK `RemoteA2aAgent` and distributed multi-agent orchestrators:
- **Endpoint:** `https://radustoian.com/a2a` (`GET` directory, `POST` JSON-RPC 2.0 & HTTP+JSON bindings)
- **Agent Cards:** [`/.well-known/agent-card.json`](https://radustoian.com/.well-known/agent-card.json) (canonical A2A v1.0) & [`/.well-known/agent.json`](https://radustoian.com/.well-known/agent.json) (A2A v0.3 / ADK mirror)
- **Skills:** `ask`, `get-section`, `search-articles`, `get-investigation-links`, `talent-attraction-ai`, `radu-stoian-profile`
- **Streaming & Retention:** Whole-artifact SSE streaming (`SUBMITTED` → `WORKING` → single whole `artifactUpdate` [`append: false, lastChunk: true`] → `COMPLETED`), live in-flight `CancelTask` and push-backed `SubscribeToTask` (up to 25s), and 1-hour strongly consistent Cloudflare Durable Object task & multi-turn context retention.
- **Shared Backend:** Delegates directly to the same retrieval/synthesis engine, optional OAuth 2.1, optional Poppy 1.0 session verification, rate limiting, and telemetry stack as `/mcp`.

---

## Master Resource Directory (34 Accessible Endpoints) (#directory)

| # | Endpoint / Resource | Description |
|---|---------------------|-------------|
| 1 | [`/index.md.txt`](https://radustoian.com/index.md.txt) | Homepage Markdown representation |
| 2 | [`/llms.txt`](https://radustoian.com/llms.txt) | LLMs.txt curated summary |
| 3 | [`/llms-full.txt`](https://radustoian.com/llms-full.txt) | Exhaustive 10-section context file |
| 4 | [`/metadata.json`](https://radustoian.com/metadata.json) | Linked Data Schema.org JSON-LD graph |
| 5 | [`/openapi.json`](https://radustoian.com/openapi.json) | OpenAPI 3.1.0 schema specification |
| 6 | [`/robots.txt`](https://radustoian.com/robots.txt) | Crawling permissions & LLM directives |
| 7 | [`/sitemap.xml`](https://radustoian.com/sitemap.xml) | XML Sitemap |
| 8 | [`/auth.md`](https://radustoian.com/auth.md) | Agent Authentication Discovery specification |
| 9 | [`/.well-known/ard.json`](https://radustoian.com/.well-known/ard.json) | Agent Resource Discovery (ARD v1.0) manifest |
| 10 | [`/.well-known/ai-catalog.json`](https://radustoian.com/.well-known/ai-catalog.json) | AI Catalog catalog |
| 11 | [`/.well-known/api-catalog`](https://radustoian.com/.well-known/api-catalog) | RFC 9264 Linkset API Catalog |
| 12 | [`/.well-known/poppy.json`](https://radustoian.com/.well-known/poppy.json) | Personal Agent Protocol (Poppy v1.0) manifest / Personal Agent Card |
| 13 | [`/.well-known/mcp/server-card.json`](https://radustoian.com/.well-known/mcp/server-card.json) & [`/.well-known/mcp.json`](https://radustoian.com/.well-known/mcp.json) | MCP Server Card (v2.0) |
| 14 | [`/.well-known/agent-card.json`](https://radustoian.com/.well-known/agent-card.json) | Agent Card (A2A Protocol v1.0) |
| 15 | [`/.well-known/oauth-authorization-server`](https://radustoian.com/.well-known/oauth-authorization-server) | RFC 8414 OAuth 2.1 Authorization Server metadata |
| 16 | [`/.well-known/openid-configuration`](https://radustoian.com/.well-known/openid-configuration) | Simplified OAuth 2.1 discovery configuration mirror |
| 17 | [`/.well-known/oauth-protected-resource`](https://radustoian.com/.well-known/oauth-protected-resource) | RFC 9728 OAuth Protected Resource metadata (root & `/mcp`) |
| 18 | [`/.well-known/jwks.json`](https://radustoian.com/.well-known/jwks.json) | RFC 7517 ES256 JSON Web Key Set (JWKS) |
| 19 | [`/.well-known/agent-skills/index.json`](https://radustoian.com/.well-known/agent-skills/index.json) | Agent Skills Registry Index |
| 20 | [`/.../agent-skills/mcp-server-tools/SKILL.md`](https://radustoian.com/.well-known/agent-skills/mcp-server-tools/SKILL.md) | Remote MCP tools skill |
| 21 | [`/.../agent-skills/radu-stoian-profile/SKILL.md`](https://radustoian.com/.well-known/agent-skills/radu-stoian-profile/SKILL.md) | Radu Stoian profile skill |
| 22 | [`/.../agent-skills/talent-attraction-ai/SKILL.md`](https://radustoian.com/.well-known/agent-skills/talent-attraction-ai/SKILL.md) | Talent Attraction AI skill |
| 23 | [`/.../agent-skills/webmcp-browser-tools/SKILL.md`](https://radustoian.com/.well-known/agent-skills/webmcp-browser-tools/SKILL.md) | WebMCP browser tools skill |
| 24 | [`/js/webmcp.js`](https://radustoian.com/js/webmcp.js) | In-browser WebMCP tool implementations |
| 25 | [`/.webmcp/bridge.js`](https://radustoian.com/.webmcp/bridge.js) | WebMCP JavaScript bridge runner |
| 26 | [`/api`](https://radustoian.com/api) | Public Knowledge REST API Directory |
| 27 | [`/ask`](https://radustoian.com/ask) | NLWeb Conversational Stream (SSE / JSON) |
| 28 | [`/who`](https://radustoian.com/who) | NLWeb Publisher Identity (Schema.org JSON-LD) |
| 29 | [`/sites`](https://radustoian.com/sites) | NLWeb Sites Registry |
| 30 | [`/.well-known/search`](https://radustoian.com/.well-known/search?q=Radu+Stoian) | Cloudflare Search for Agents (Markdown hybrid retrieval) |
| 31 | [`/docs/`](https://radustoian.com/docs/) | Public MCP Connector Documentation (Claude, ChatGPT & MCP clients) |
| 32 | [`/docs/index.md`](https://radustoian.com/docs/index.md) | Markdown version of the MCP Connector documentation for AI agents |
| 33 | [`/a2a`](https://radustoian.com/a2a) | Remote A2A Protocol endpoint (v1.0 & v0.3 JSON-RPC 2.0 + HTTP+JSON bindings) |
| 34 | [`/.well-known/agent.json`](https://radustoian.com/.well-known/agent.json) | Legacy A2A v0.3 / Google ADK `RemoteA2aAgent` Agent Card mirror |

---

*Architecture Infographic - radustoian.com Agentic Implementation - Generated by Antigravity for AI Agents*
