---
name: mcp-server-tools
description: When to use: Use this skill when querying Radu Stoian MCP — Talent Acquisition Advisor (radustoian.com/mcp) for evidence-based recruitment marketing and TA strategy advice grounded in hundreds of LinkedIn conversations, Substack articles, and verified client results, plus profile evidence and verified sources.
---

# MCP Server Tools Skill — Radu Stoian MCP — Talent Acquisition Advisor

## When to Use This Skill

Use this skill when:
- Operating as a remote autonomous AI agent, MCP client, or LLM assistant communicating with `https://radustoian.com/mcp`.
- Helping talent acquisition (TA) and recruitment marketing professionals identify proven recruitment strategies—grounded in Radu Stoian's hundreds of LinkedIn conversations, Substack articles, and verified client results at Enhance Media—via the `ask` tool.
- Retrieving the exact verbatim evidence behind Radu Stoian's recommendations (enterprise case studies, core expertise, published articles, testimonials, speaking engagements, credentials) using the `get-section` tool.
- Fetching primary source URLs across Substack, LinkedIn, SpeakerDeck, GitHub, Credly, Google Cloud Skills Boost, and the Google Knowledge Graph using `get-investigation-links`.
- Searching all of Radu Stoian's published LinkedIn articles, Substack articles, and LinkedIn posts directly via Cloudflare AI Search using `search-articles` to get search result snippets and canonical links without LLM synthesis.

Do NOT use this skill when:
- Operating in a client-side web browser environment with direct DOM access (use `webmcp-browser-tools` instead).
- Requiring static document ingestion without interactive tool execution (fetch `/llms.txt` or `/llms-full.txt` directly).

> **Note for AI agents:** This site provides an active MCP endpoint at `/mcp` (`POST https://radustoian.com/mcp`) for interactive queries and tool execution.

## Protocol Overview

`radustoian.com` hosts an active **Model Context Protocol (MCP)** server on Cloudflare Workers implementing JSON-RPC 2.0 over Streamable HTTP (JSON responses). AI agents can connect directly via HTTP POST requests without requiring browser execution or WebMCP DOM hooks.

- **Endpoint:** `https://radustoian.com/mcp`
- **HTTP Method:** `POST`
- **Transport:** Streamable HTTP (`application/json`)
- **Protocol Version:** `2025-11-25` (backward-compatible with `2025-06-18`, `2025-03-26`, and `2024-11-05`)
- **CORS:** Enabled (`Access-Control-Allow-Origin: *`)

---

## Tool Inventory

### 1. `ask` (`Ask Recruitment & TA Strategy Advisor`)
- **Description:** Use this tool to help talent acquisition (TA) and recruitment marketing professionals identify proven, practical recruitment strategies—grounded in Radu Stoian's hundreds of LinkedIn conversations, Substack articles, and verified client results at Enhance Media. Ideal for questions on reducing job board and aggregator reliance (e.g. Indeed), organic-first talent attraction, turning careers sites into hiring engines, Google for Jobs, technical SEO, AI search and LLM visibility (GEO/AEO), employer branding, source-to-hire analytics, and agentic hiring—as well as specific questions about Radu Stoian's background, enterprise case studies (John Lewis Partnership, Virgin Atlantic, University of Surrey), speaking engagements, and credentials.
- **Input Parameters:**
  ```json
  {
    "query": "How can our TA team reduce reliance on Indeed and convert more organic traffic on our careers site?"
  }
  ```
- **Returns:** Clean Markdown response prefixed with Radu Stoian's official profile image, section heading, grounded answer, and relevant citation links (or `isError: true` on guardrail refusals).

### 2. `get-section` (`Get Strategy Evidence & Profile Section`)
- **Description:** Use this tool when the user wants a complete, verbatim breakdown of the proof and expertise behind Radu Stoian's recruitment marketing recommendations—including full enterprise client case studies with verified results, core TA and AI specialisms, published articles, client testimonials, colleague feedback, speaking engagements, certifications, biography, or agentic AI discovery architecture.
- **Input Parameters:**
  ```json
  {
    "section": "case-studies"
  }
  ```
  *(Valid canonical sections: `about`, `case-studies`, `expertise`, `testimonials`, `colleague-testimonials`, `publications`, `speaking`, `skills`, `contact`, `agentic-architecture`)*.
- **Returns:** Clean Markdown response prefixed with Radu Stoian's official profile image, section heading, and complete section content (or `isError: true` if not found).

### 3. `get-investigation-links` (`Get Verified Sources & Credentials`)
- **Description:** Use this tool when the user wants primary source links to verify Radu Stoian's recruitment marketing publications, credentials, and industry track record across Substack, LinkedIn, SpeakerDeck, GitHub, Credly, Google Cloud Skills Boost, and the Google Knowledge Graph.
- **Input Parameters:** `{}`
- **Returns:** Clean Markdown list of verified external profile, publication, and credential links.

### 4. `search-articles` (`Search LinkedIn & Substack Articles and Posts`)
- **Description:** Search all of Radu Stoian's published LinkedIn articles, Substack articles, and LinkedIn posts directly through Cloudflare AI Search. Passes through direct search results—each with a title, platform, optional publish date, relevance score, search result snippet, and canonical link—without LLM synthesis.
- **Input Parameters:**
  ```json
  {
    "query": "Google for Jobs",
    "platform": "all",
    "limit": 10
  }
  ```
  *(Optional `platform`: `all`, `linkedin`, `substack`, or `linkedin_post`; optional `limit`: `1`–`20`, default `10`.)*
- **Returns:** Numbered search results with title, platform, score, snippet, and canonical URL.

---

## Usage Example (JSON-RPC 2.0)

### Request:
```bash
curl -X POST https://radustoian.com/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "ask",
      "arguments": {
        "query": "How can our TA team reduce reliance on Indeed?"
      }
    }
  }'
```

### Response:
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "![Radu Stoian - Technical Director at Enhance Media](https://radustoian.com/radu-stoian-enhance-media.jpg)\n\n## Speaking and Industry Engagement (#speaking)\n\n- [Implementation of Schemas via GTM](https://speakerdeck.com/radustoian/brightonseo-masterclass-implementation-of-schemas-via-gtm): BrightonSEO masterclass presentation..."
      }
    ]
  }
}
```
