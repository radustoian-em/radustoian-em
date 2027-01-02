---
name: webmcp-browser-tools
description: When to use: Use this skill when operating inside an AI-enabled web browser or automated agent to discover, invoke, and navigate radustoian.com using client-side WebMCP tools.
---

# WebMCP Browser Agent Tools Skill

## When to Use This Skill

Use this skill when:
- Operating inside an AI-enabled web browser, headless browser automation, or client-side agent on `https://radustoian.com`.
- Navigating page sections smoothly or scrolling to specific content blocks (`navigateToSection`).
- Browsing multi-card client case studies or testimonial carousels programmatically (`showCarouselSlide`).
- Extracting structured case studies, testimonials, contact links, publications, speaking engagements, and credentials via `document.modelContext` without DOM scraping.
- Triggering or pre-filling the interactive on-page AI chat widget (`askChatbot`).

Do NOT use this skill when:
- Operating as an external server-side or CLI agent without browser execution capabilities (use `mcp-server-tools` instead).

## Protocol Overview

`radustoian.com` implements the [WebMCP specification](https://webmachinelearning.github.io/webmcp/) via `document.modelContext.registerTool` (with fallback to `navigator.modelContext`). Tools are registered client-side upon page load and provide structured programmatic access to page data without DOM scraping.

All WebMCP tools declare standard `annotations.readOnlyHint` metadata (`true` for read-only extraction and scroll tools; `false` for `showCarouselSlide` and `askChatbot`, which mutate UI state). Each tool declares an `outputSchema` and returns a plain JSON object directly (or `{ isError: true, error }` on invalid input).

---

## Registered Tool Inventory

### Navigation & Carousels
1. **`navigateToSection`**
   - **Parameters:** `{ "section": "top" | "about" | "expertise" | "insights" | "projects" | "testimonials" | "speaking" | "skills" | "connect" }`
   - **Behavior:** Smoothly scrolls the viewport to the target section (or instantly if `prefers-reduced-motion` is active) and returns section heading (with fallback for headingless sections like `#about`) and text.
2. **`showCarouselSlide`**
   - **Parameters:**
     - `carousel`: Always-active: `"caseStudies"` | `"testimonials"` | `"colleagueTestimonials"`; mobile-only (all 4 items visible on desktop): `"expertise"` | `"insights"` | `"speaking"`.
     - `action`: `"next"` | `"previous"` | `"goto"`
     - `index` (optional integer): 1-based slide index when `action` is `"goto"`.
   - **Behavior:** Operates the multi-card carousel (automatically switching the Testimonials tab when needed), waits for `scrollend`, and returns visible slide objects and boundary states (`atStart`, `atEnd`).

### Structured Data Extraction
3. **`listCaseStudies`**
   - **Parameters:** `{}`
   - **Returns:** Object with `totalCaseStudies` and `caseStudies` array (John Lewis Partnership, University of Surrey, Virgin Atlantic, JLP Smart Careers) containing titles, metric highlights, and direct `url` / `link` fields.
4. **`listTestimonials`**
   - **Parameters:** `{}`
   - **Returns:** Object with `totalTestimonials` and `testimonials` array of verified client testimonials including person name, organizational role, and complete recommendation quotes.
5. **`listColleagueTestimonials`**
   - **Parameters:** `{}`
   - **Returns:** Object with `totalColleagueTestimonials` and `colleagueTestimonials` array of feedback and recommendations from colleagues, direct reports, and team members (distinct from client testimonials), including `name`, `role`, `relationshipContext`, and full `quote`.
6. **`getContactLinks`**
   - **Parameters:** `{}`
   - **Returns:** Object with `totalLinks` and deduplicated `links` array of official profile and outreach links (LinkedIn, Substack, GitHub, X, MCP tutorial/guide) with `url` and `link` fields.
7. **`listPublications`**
   - **Parameters:** `{ "platform": "all" | "substack" | "linkedin" }` (optional)
   - **Returns:** Main publications, topics, summaries, and specifically identifies all direct links to Radu's articles on Substack (`/p/` article links) with `url` and `link` fields.
8. **`listSpeakingEngagements`**
   - **Parameters:** `{ "format": string }` (optional keyword filter)
   - **Returns:** Speaking engagements, masterclasses (BrightonSEO), podcast guest spots, panel sessions, and open-source contributions (OJCP RFC) with normalized direct `url` and `link` fields, `eventUrl`, and `resource` media links (YouTube, Speaker Deck, GitHub).
9. **`listCertificatesAndSkills`**
   - **Parameters:** `{}`
   - **Returns:** Professional credentials (Deploy Multi-Agent Architectures, Google Cloud GenAI Leader, Intro to GenAI), skill tags, and external profile links to all skills and certifications on LinkedIn, Credly, and Google Skills (public profile URL).

### Conversational Chat
10. **`askChatbot`**
    - **Parameters:** `{ "question": string }` (optional)
    - **Behavior:** Opens the interactive conversational AI chat dialog on the page, ensures the chat window is visible, and focuses the chat input box ready for the user to type their question (with optional pre-filled question text).

---

## Article Pages (`/article/*`)

Article pages under `/article/*` load `/js/webmcp-article.js`, which discovers `<section class="article-section" id="...">` elements dynamically from the DOM and registers:

1. **`getArticleContent`** (`readOnlyHint: true`) — Extracts `headline`, `subtitle`, `author`, canonical `url`, and structured `sections` (`"all"` or any discovered section ID).
2. **`navigateToArticleSection`** (`readOnlyHint: true`) — Scrolls smoothly to `"top"`, any discovered article section ID, or present supporting blocks (`"author-bio"`, `"additional-insights"`, `"explore-more"`, `"ask-bar"`).
3. **`askChatbot`** (`readOnlyHint: false`) — Opens the site's AI assistant chatbot with an optional pre-filled `question`.

In addition, the article Ask Bar form exposes a declarative WebMCP tool: **`ask_article_assistant`** (`question` string parameter).
