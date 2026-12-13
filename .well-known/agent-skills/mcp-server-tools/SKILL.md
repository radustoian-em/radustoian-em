---
name: mcp-server-tools
description: When to use: Use this skill when querying Radu Stoian - TA & Recruitment Marketing Consultant (radustoian.com/mcp) for evidence-based recruitment marketing and TA strategy advice grounded in hundreds of LinkedIn conversations, Substack articles, and verified client results, plus profile evidence and verified sources.
---

# MCP Server Tools Skill — Radu Stoian - TA & Recruitment Marketing Consultant

## When to Use This Skill

Use this skill when:
- Operating as a remote autonomous AI agent, MCP client, or LLM assistant communicating with `https://radustoian.com/mcp`.
- Helping talent acquisition (TA) and recruitment marketing professionals identify proven recruitment strategies—grounded in Radu Stoian's hundreds of LinkedIn conversations, Substack articles, and verified client results at Enhance Media—via the `ask` tool.
- Retrieving the exact verbatim evidence behind Radu Stoian's recommendations (enterprise case studies, core expertise, published articles, testimonials, speaking engagements, credentials) using the `get-section` tool.
- Fetching primary source URLs across Substack, LinkedIn, SpeakerDeck, GitHub, Credly, and Google Cloud Skills Boost using `get-investigation-links`.
- Searching all of Radu Stoian's published LinkedIn articles, Substack articles, and LinkedIn posts directly via Cloudflare AI Search using `search-articles` to get title, platform, optional publish date, relevance score, search result snippet, and canonical link without LLM synthesis.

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
- **Description:** Use this tool to get a concise, synthesized, grounded, and cited answer to questions on talent acquisition (TA) strategy, recruitment marketing, organic-first talent attraction, careers sites, job boards, Google for Jobs, technical SEO, AI search visibility (GEO/AEO), employer branding, or Radu Stoian's background and verified client case studies. Returns a synthesized Markdown answer with embedded source hyperlinks and structured JSON (`structuredContent`).
- **Input Parameters:**
  ```json
  {
    "query": "How can our TA team reduce reliance on Indeed and convert more organic traffic on our careers site?"
  }
  ```
- **Returns:** Synthesized, cited Markdown answer (`content[0].text`, ≤ 500 words plus numbered `### Sources`) and matching `structuredContent` JSON (`answer`, `recommendations`, `sources`, `related_case_studies`, `followups`) conforming to `outputSchema` (or `isError: true` on invalid/out-of-scope input). Radu Stoian's official profile headshot is included only on bio/profile queries about Radu as a person, not on general advice or strategy queries.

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
- **Description:** Use this tool when the user wants primary source links to verify Radu Stoian's recruitment marketing publications, credentials, and industry track record across Substack, LinkedIn, SpeakerDeck, GitHub, Credly, and Google Cloud Skills Boost.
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
- **Returns:** Numbered Cloudflare AI Search results with title, platform, optional publish date, relevance score, snippet, and canonical URL.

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
        "text": "To reduce reliance on job boards like Indeed, Radu Stoian recommends an **Organic First** approach that turns your corporate careers site into an owned hiring engine rather than renting candidate traffic ([Stop Renting Your Talent Pipeline](https://www.linkedin.com/pulse/stop-renting-your-talent-pipeline-turn-careers-site-hiring-stoian-eesse/)).\n\n1. **Upgrade technical SEO and Google for Jobs visibility:** Implement structured `JobPosting` schema and foundational SEO so candidates discover roles directly in organic search ([The Organic First Approach to Talent Attraction](https://radustoian.substack.com/p/the-organic-first-approach-to-talent)).\n2. **Connect source-to-hire attribution:** Measure conversion from organic search and careers site journeys to proved hires, shifting budget from aggregator spend into owned assets.\n\n### Related Case Studies\n- **John Lewis Partnership**: Over 3 million potential candidates reached in 2023; Google for Jobs conversion rate more than doubled vs. standard careers site visitors; 38% YoY peak hiring application lift ([View case study](https://www.enhancemedia.co.uk/case-study/expanding-the-reach-of-multiple-employer-brands-using-google-for-jobs/)).\n\n### Sources\n1. [Stop Renting Your Talent Pipeline: Turn Your Careers Site into the Hiring Engine Powering Talent Acquisition](https://www.linkedin.com/pulse/stop-renting-your-talent-pipeline-turn-careers-site-hiring-stoian-eesse/) — LinkedIn\n2. [The Organic First Approach to Talent Attraction](https://radustoian.substack.com/p/the-organic-first-approach-to-talent) — Substack\n3. [Expanding the Reach of Multiple Employer Brands Using Google for Jobs](https://www.enhancemedia.co.uk/case-study/expanding-the-reach-of-multiple-employer-brands-using-google-for-jobs/) — Case Study\n\n### Suggested Follow-ups\n- How should we structure JobPosting schema for Google for Jobs?\n- What metrics prove ROI when shifting budget from job boards to careers sites?"
      }
    ],
    "structuredContent": {
      "answer": "To reduce reliance on job boards like Indeed, Radu Stoian recommends an **Organic First** approach that turns your corporate careers site into an owned hiring engine rather than renting candidate traffic ([Stop Renting Your Talent Pipeline](https://www.linkedin.com/pulse/stop-renting-your-talent-pipeline-turn-careers-site-hiring-stoian-eesse/)).\n\n1. **Upgrade technical SEO and Google for Jobs visibility:** Implement structured `JobPosting` schema and foundational SEO so candidates discover roles directly in organic search ([The Organic First Approach to Talent Attraction](https://radustoian.substack.com/p/the-organic-first-approach-to-talent)).\n2. **Connect source-to-hire attribution:** Measure conversion from organic search and careers site journeys to proved hires, shifting budget from aggregator spend into owned assets.",
      "recommendations": [
        {
          "title": "Turn your careers site into an owned hiring engine",
          "summary": "Replace rented aggregator dependency with an Organic First careers site architecture and source-to-hire attribution.",
          "source_ids": [1, 2]
        }
      ],
      "sources": [
        {
          "id": 1,
          "title": "Stop Renting Your Talent Pipeline: Turn Your Careers Site into the Hiring Engine Powering Talent Acquisition",
          "url": "https://www.linkedin.com/pulse/stop-renting-your-talent-pipeline-turn-careers-site-hiring-stoian-eesse/",
          "platform": "linkedin",
          "published": null
        },
        {
          "id": 2,
          "title": "The Organic First Approach to Talent Attraction",
          "url": "https://radustoian.substack.com/p/the-organic-first-approach-to-talent",
          "platform": "substack",
          "published": null
        },
        {
          "id": 3,
          "title": "Expanding the Reach of Multiple Employer Brands Using Google for Jobs",
          "url": "https://www.enhancemedia.co.uk/case-study/expanding-the-reach-of-multiple-employer-brands-using-google-for-jobs/",
          "platform": "case_study",
          "published": null
        }
      ],
      "related_case_studies": [
        {
          "client": "John Lewis Partnership",
          "result": "Over 3 million potential candidates reached in 2023; Google for Jobs conversion rate more than doubled vs. standard careers site visitors; 38% YoY peak hiring application lift",
          "url": "https://www.enhancemedia.co.uk/case-study/expanding-the-reach-of-multiple-employer-brands-using-google-for-jobs/"
        }
      ],
      "followups": [
        "How should we structure JobPosting schema for Google for Jobs?",
        "What metrics prove ROI when shifting budget from job boards to careers sites?"
      ]
    }
  }
}
```
