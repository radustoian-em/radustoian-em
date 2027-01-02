---
name: create-article
description: >-
  End-to-end runbook for creating, migrating, auditing, and publishing blog articles under
  /article/<slug> on radustoian.com. Use this skill whenever the user asks to add a new article,
  import a post from Substack or LinkedIn, update the article template, prepare an article for
  Google Discover / Core Web Vitals / NeMo Curator / WebMCP, or wire an article into sitemap.xml,
  llms.txt, llms-full.txt, Markdown content negotiation, and .well-known discovery manifests.
---

# Create & Publish an Article on radustoian.com

This skill captures the complete architecture, editorial, SEO, Google Discover, Core Web Vitals (CWV), NeMo Curator, WebMCP, and agent-discovery workflow validated on the reference article:

- **HTML:** `article/the-organic-first-approach-to-talent-acquisition.html`
- **Markdown:** `article/the-organic-first-approach-to-talent-acquisition.md`
- **Clean URL:** `https://radustoian.com/article/<slug>` (file stored as `article/<slug>.html`)

---

## Architecture & Core Rules

- **Zero core-site churn:** Never modify `styles.css` or `js/webmcp.js` when creating a new article.
  - Shared site chrome comes from `/styles.css?v=5.12` (matches `index.html` for cache reuse).
  - Article-specific styles live in `/article.css?v=1.0`.
  - Article WebMCP tools live in `/js/webmcp-article.js?v=1.1` (discovers sections dynamically from the DOM).
  - Share `<dialog>` logic lives in `/js/script.js?v=5.13` (reads `<link rel="canonical">` and `.article-header h1` dynamically).
  - Ask Bar placeholder overrides come from `data-placeholder-desktop` / `data-placeholder-mobile` via `/js/chat-widget.js?v=5.11`.
- **Clean URLs everywhere:** Store files as `article/<slug>.html`, but use extensionless `https://radustoian.com/article/<slug>` in every `canonical`, `og:url`, Microdata `itemid`/`url`, internal link, Share URL, `sitemap.xml`, `llms.txt`, `llms-full.txt`, and manifest. Cloudflare Pages serves `article/<slug>.html` at `/article/<slug>` and `308`-redirects `.html`.
- **Already automated for every new `/article/*` article (do NOT re-configure per article):**
  - `_headers`: `/article/*` (`Cache-Control: public, max-age=0, must-revalidate`, `Vary: Accept`) and `/article/*.md` (`Content-Type: text/markdown; charset=utf-8`, CORS, `Vary: Accept`, `Content-Signal: ai-train=yes, search=yes, ai-input=yes`, 24h cache + SWR).
  - `markdown-for-agents/src/index.js`: Generic regex route handles `/article/<slug>` HTML `Link` headers (`rel="alternate"; type="text/markdown"` + site discovery), `Accept: text/markdown` content negotiation, direct `/article/<slug>.md` (and `.md.txt` alias) fetches with canonical `Link`, dynamic `x-markdown-tokens`, and `MARKDOWN_AGENT_REQUEST` telemetry.
  - `js/webmcp-article.js`: Dynamically discovers `article section.article-section[id]` plus optional `author-bio`, `additional-insights`, `explore-more`, and `ask-bar`.
- **Image placement rule:** Save newly downloaded article hero images (and their WebP variants) inside `/images/`. **Never** move existing root-level site images (e.g., `/radu-stoian-enhance-media.webp`, `/careers-site-hiring-engine.png`, `/ai-optimisation.png`) into `/images/`.

---

## Phase 1: Content, Copy & Image Preparation

### 1.1 Copy Hygiene & NeMo Curator Readiness
Prepare article text so it passes **NVIDIA NeMo Curator** HTML extraction (`JusText` default, `Resiliparse`, `Trafilatura`) and heuristic quality filters (`heuristic_filter_en.yaml`), as well as neural quality classifiers (e.g., Nemotron-CC / FineWeb-Edu):

- **Make content evergreen where appropriate:** Avoid tying headings/sections to a passing year (keep actual ISO dates in `datePublished` / `dateModified` metadata).
- **Keep link density `<= 0.15` (hard limit `0.20`) per paragraph:** JusText marks any block with `link_density > 0.20` (`linked chars / total chars`) as `BAD` boilerplate and **permanently drops it**, even when surrounded by good paragraphs. Use concise 2–4 word anchor phrases instead of linking whole clauses.
- **Strip corrupt Unicode & social-post noise:**
  - Remove copy-paste artifacts such as `&#78477;` (`U+1328D`, Egyptian hieroglyph imported from LinkedIn/Substack).
  - Remove decorative emoji entities from headings and bullet labels.
- **Clean outbound links:**
  - Replace `https://www.linkedin.com/safety/go/?url=...` redirect wrappers with clean destination URLs.
  - Replace bare visible `https://lnkd.in/...` text with short descriptive anchors (keeps `UrlsFilter` ratio near `0.00` and avoids stub paragraphs).
- **Check target heuristic thresholds on `<article>` body:**
  - `WordCountFilter`: `>= 50` words (aim `500–2,000+`).
  - `MeanWordLengthFilter`: `3–10` chars.
  - `NonAlphaNumericFilter`: `<= 0.25`.
  - `AlphaNumericFilter` (alpha words): `>= 0.80`.
  - `SymbolsToWordsFilter` (`#`, `...`): `<= 0.10`.
  - `PunctuationFilter` (terminal punctuation lines): `>= 0.12`.
  - `RepeatingTopNGramsFilter` (2/3/4-gram char ratio): `<= 0.20 / 0.18 / 0.16`.
- **Proofread subtitle & meta descriptions:** Ensure identical grammar-checked text across `<meta name="description">`, `og:description`, `twitter:description`, and `.article-subtitle`.

### 1.2 Hero Image & Responsive WebP Variants
- **Dimensions (Google Discover + Social):** At least `1200 px` wide, ~16:9 (ideal `1280×720`, `> 300,000 px`).
- **Keep original PNG/JPG** at `/images/<slug>.png` (or `.jpg`) for `og:image` / `twitter:image` and `sitemap.xml` `<image:image>`.
- **Create responsive WebP variants** (dramatically cuts Mobile Slow 4G LCP — e.g., `578 KB` PNG → `23 KB` `720w` + `41 KB` `1280w` WebP):
  - `/images/<slug>-720.webp` (target `< 35 KB`)
  - `/images/<slug>-1280.webp` (target `< 60 KB`)
  - *Tip:* If local image encoders (`cwebp`, `ffmpeg`, `convert`, `PIL`) are unavailable and the source is Substack CDN, download transformed WebP directly with `f_webp,q_auto:good,w_720` and `w_1280` (remember to single-quote URLs containing `$s_!...!`).
- **Light-background diagram blending pitfall:** Avoid `mix-blend-mode: multiply` inside `overflow: hidden` — Chromium isolates the blend and reveals a vertical letterbox seam if the image background is `#fdfdfd` rather than `#ffffff`. Instead, sample the image's corner RGB and set matching `background` (e.g., `#fdfdfd`) plus `filter: brightness(0.93) contrast(1.02)` on `.article-header .article-figure` (not on `<img>`).
- **CSP check:** `_headers` restricts `img-src 'self' data:` — serve all images locally from `/` or `/images/`.

---

## Phase 2: Authoring `article/<slug>.html`

Start by duplicating `article/the-organic-first-approach-to-talent-acquisition.html`, then update each area below.

### 2.1 `<head>` Checklist (SEO, Google Discover, CWV & Agentic Discovery)
- `<title>`: `<Article Title> - Radu Stoian` (accurate, non-clickbait).
- `<meta name="description">`, `og:description`, `twitter:description` (match `.article-subtitle`).
- `<meta name="robots" content="index, follow, max-image-preview:large">` (**required** for large Google Discover cards).
- `<link rel="canonical" href="https://radustoian.com/article/<slug>" />` (no `.html`).
- **Preload LCP hero WebP:**
  ```html
  <link rel="preload" as="image" type="image/webp" imagesrcset="/images/<slug>-720.webp 720w, /images/<slug>-1280.webp 1280w" imagesizes="(max-width: 640px) calc(100vw - 64px), 605px" fetchpriority="high">
  ```
- **Markdown alternate link:**
  ```html
  <link rel="alternate" type="text/markdown" href="https://radustoian.com/article/<slug>.md" title="Markdown Version">
  ```
- **Keep all 9 site-wide agentic discovery `<link>` tags** (`describedby` `llms-full.txt` & `metadata.json`, `ard`, `ai-catalog`, `api-catalog`, `mcp-server-card` ×2, `poppy`, `agent-card`). Do **not** copy `index.md.txt` (homepage-only).
- **Open Graph & Twitter:**
  - `og:type="article"`, `og:url` (no `.html`), `og:title`, `og:description`
  - `og:image` (`https://radustoian.com/images/<slug>.png`), `og:image:width` (`1280`), `og:image:height` (`720`), `og:image:alt`
  - `article:published_time` & `article:modified_time` (ISO-8601 with timezone, matching visible date)
  - `article:author="https://radustoian.com/#person"`
  - `twitter:card="summary_large_image"`, `twitter:site="@radustoian"`, `twitter:title`, `twitter:description`, `twitter:image`
- **Critical CSS + zero render-blocking stylesheets (required for Mobile Slow 4G LCP `<= 2,500 ms`):**
  - Keep `<style id="critical-css">` with metric-matched `Inter Fallback` / `Fraunces Fallback` `@font-face` rules and above-the-fold layout/article rules (including `.article-byline-left`, `.article-meta-sep`, `.article-byline-date`).
  - **CLS pitfall:** Do **not** place mobile overrides inside `<style id="critical-css">` (like smaller `.highlights-grid` padding/gap) at a higher cascade position than `styles.css`, or mobile CLS will spike (`0.22`) when `styles.css` activates!
  - Load Google Fonts, `/styles.css?v=5.12`, and `/article.css?v=1.0` asynchronously using `media="print" data-async-style` + `<noscript>` fallbacks (reuses `js/script.js`'s CSP-safe loader).
  - Do **not** add `<link rel="preload" as="style" href="/styles.css...">` — on Slow 4G it contends with the `fetchpriority="high"` LCP hero image.
- **Scripts:**
  - `<script src="/js/script.js?v=5.13" defer></script>`
  - `<script src="/js/webmcp-article.js?v=1.1" defer fetchpriority="low"></script>`
  - `<script src="/js/chat-widget.js?v=5.11" defer fetchpriority="low"></script>`

### 2.2 Schema.org Microdata Rules (Not JSON-LD)
Google & AI crawlers parse Microdata inline across the HTML sections:
- Root `<article itemscope itemtype="https://schema.org/Article" itemid="https://radustoian.com/article/<slug>#article">`.
- Include `mainEntityOfPage`, `url` (both extensionless), `inLanguage="en-GB"`, `articleSection`, `dateModified`, `timeRequired` (e.g., `PT3M`), and `isPartOf` (`WebSite`, `itemid="https://radustoian.com/#website"`).
- **Author & Publisher:** Use `itemprop="author publisher" itemscope itemtype="https://schema.org/Person" itemid="https://radustoian.com/#person"` (Google's Article schema accepts `Person` without requiring an `Organization`). Keep `Person` details synced with the homepage Profile schema.
- **`datePublished` scope pitfall:** Place `<time itemprop="datePublished" datetime="...">` **outside** the `Person` `itemscope` (inside `.article-byline-left` right after `.article-author-wrap`) so it attaches directly to `Article` and appears visibly to readers & Google Discover.
- **ImageObject:** `<figure id="article-hero-figure" class="article-figure" itemprop="image" itemscope itemtype="https://schema.org/ImageObject">` with `<meta itemprop="width">`, `<meta itemprop="height">`, and `<meta itemprop="representativeOfPage" content="true">`.
- **Sections:** Each `<section id="<section-id>" class="article-section" itemprop="hasPart" itemscope itemtype="https://schema.org/WebPageElement" itemid="https://radustoian.com/article/<slug>#<section-id>">` with `meta[itemprop="position"]`, `link[itemprop="url"]`, `h2[itemprop="headline name"]`, and `div[itemprop="text"]`.
- **Do NOT add:**
  - `<meta itemprop="isAccessibleForFree" content="true">` (triggers paywalled-content warnings in Google Rich Results Test).
  - `<meta itemprop="keywords">` (removed from article and section markup).
  - `itemprop="citation"` (caused Schema errors).
  - Article-level `<link itemprop="sameAs">` pointing to Substack/LinkedIn (keep `sameAs` only inside `Person`).

### 2.3 Top Tile, Body, Author Bio, Next Reads, Ask Bar & Share Dialog
- **Top header tile (`.article-header.article-panel`):**
  - Single-line `<h1>` on desktop (`clamp(1.45rem, 2.4vw, 1.9rem)` scoped via `.article-header h1.section-title`; never touch homepage `.hero h1`).
  - Compact single-row `.article-byline`: `[avatar] Radu Stoian · Published <date>` on the left (`.article-byline-left`), `Share` pill flush right (`#articleShareBtn`).
  - **Hero `<img>` directly inside `<figure>` (no `<picture>`):** Use direct `<img src="/images/<slug>-1280.webp" srcset="/images/<slug>-720.webp 720w, /images/<slug>-1280.webp 1280w" sizes="(max-width: 640px) calc(100vw - 64px), 605px" width="1280" height="720" ... itemprop="contentUrl url" fetchpriority="high" decoding="async">` (avoid wrapping in `<picture>` with a PNG fallback `<img>`, which triggers an aborted PNG request on desktop Chrome). No `<a>` wrapper or `<figcaption>`.
  - Subtitle (`.article-subtitle`) directly below the image.
- **Section jump pills:** Use native `<nav class="highlights-grid article-tags" aria-label="Article sections">` (not `<div role="navigation">`) so Resiliparse and Trafilatura strip navigation cleanly.
- **Author Bio (`#author-bio`):** Place **inside `<article>`** right after the closing `</div>` of `.article-body` (so Trafilatura, Resiliparse, and JusText all retain it with the article text), using heading `Author Bio` (no name repetition), `<= 3` lines on desktop, link density `< 0.15`, and no duplicate `Person` `itemscope`.
  - *Spacing note:* `.article-author-bio` has `margin-top: 0` because the final section's `.panel` already supplies `margin-bottom: 28px` (adding `margin-top: 28px` doubles it to `56px` across `content-visibility: auto`).
- **Page order below `</article>`:**
  1. `<aside class="article-related-aside" id="additional-insights">` — **Go Deeper with These Next Reads**: 2 relevant tiles pulled from `index.html` `#insights` (`talk-item card-3d article-related-card`), side-by-side on desktop (`2` cols), stacked on mobile (`<= 640px`), `loading="lazy" decoding="async"` native-ratio thumbnails (`124×71` for `138×79` PNGs).
  2. `<aside class="article-assistant-aside" aria-label="Interactive AI Assistant">` — Unboxed `<section id="ask-bar" class="ask-section article-ask-section">` containing:
     - `<div id="explore-more" class="article-ask-intro">` with a **1-line** `<h2>` + **2-line** description (**3 lines total** on desktop) directly on the page background (no `.panel` box).
     - `<form id="askInputForm" role="search" toolname="ask_article_assistant" tooldescription="...">` with article-specific `tooldescription`.
     - `<textarea id="askTextInput" name="question" toolparamdescription="..." data-placeholder-desktop="..." data-placeholder-mobile="...">` tailored to the article.
     - 2 article-specific `.ask-chip` buttons (`data-query="..."`).
     - Standard `.ask-mcp-note` blurb.
  3. `<footer>` with profile attribution, `Terms and Conditions`, and `#translateControl`.
- **Share `<dialog>` (`#articleShareDialog`):**
  - Update `#articleSharePreviewImg` (`src="/images/<slug>-720.webp"`), `#articleSharePreviewTitle`, and the 4 static `href` links (`shareLinkedIn`, `shareX`, `shareFacebook`, `shareWhatsApp`) to use `https%3A%2F%2Fradustoian.com%2Farticle%2F<slug>`.
  - **WebMCP form-coverage pitfall:** Use `<button type="button" class="article-share-close" id="articleShareClose">` — do **not** wrap it in `<form method="dialog">`, or Lighthouse flags `webmcp-form-coverage` (an unannotated form). `js/script.js` already wires `#articleShareClose` to close the dialog.
  - Note: Keep Share dialog JS **before** Section 8 (Translator bootstrapper) in `js/script.js` because Section 8 has an early `return;` when Chrome's Translator API is absent.

---

## Phase 3: Create the Markdown Twin (`article/<slug>.md`)

Create `article/<slug>.md` with YAML frontmatter parsed automatically by `mcp-server/src/retrieval-quality.js`:

```yaml
---
title: <Article Title>
description: <Exact subtitle / meta description>
canonical: https://radustoian.com/article/<slug>
url: https://radustoian.com/article/<slug>
author: Radu Stoian
published: <ISO-8601 timestamp>
modified: <ISO-8601 timestamp>
type: advice
---
```

Include:
- `# <Article Title>`, byline + date, subtitle blockquote.
- Every section verbatim with anchor tags (`## Heading (#section-id)`), clean Markdown links matching the HTML, blockquotes, and callouts.
- `## Author Bio (#author-bio)` and `## Go Deeper with These Next Reads (#additional-insights)`.
- Omit UI chrome (sidebar nav, Share dialog, Ask Bar form, footer).

---

## Phase 4: Integrate with Site Discovery Infrastructure

Update each manifest below (keep `llms-full.txt` **link-only** — never inline full articles into `llms-full.txt`, or context size explodes as articles grow):

1. **`sitemap.xml`**: Add `<url>` with `<loc>https://radustoian.com/article/<slug></loc>`, `<lastmod>YYYY-MM-DD</lastmod>`, `<image:image><image:loc>https://radustoian.com/images/<slug>.png</image:loc></image:image>`, `<changefreq>monthly</changefreq>`, and `<priority>0.8</priority>`.
2. **`llms.txt`**: Add both the HTML URL and `.md` URL under `## Articles` with a 1-line summary.
3. **`llms-full.txt`**: Add/update a single link-only bullet under `## Publications and Insights (#insights)` pointing to `/article/<slug>` with an inline `([Markdown](https://radustoian.com/article/<slug>.md))` pointer.
4. **`.well-known/ard.json` & `.well-known/ai-catalog.json`**: Add an entry (`urn:air:radustoian.com:article:<short-slug>`) pointing to `https://radustoian.com/article/<slug>.md` (`type: 'text/markdown; profile="urn:air:agent-skills"'` in `ard.json`, `'text/markdown'` in `ai-catalog.json`) with description and 2–3 representative queries.
5. **`metadata.json`**: Add/update the `subjectOf` `CreativeWork` entry (`@id` and `url` → `https://radustoian.com/article/<slug>`, `name` → article title).
6. **Homepage sync (only if featured in `#insights`):**
   - Update the card's two `href` links in `index.html`.
   - Update the matching `#insights` bullet and `subjectOf` entry in `index.md.txt` and `.md.txt`.
   - Note: if a page replaces an older Substack/LinkedIn post, confirm canonical priority (publish on `radustoian.com` first or ensure the external post links back clearly).
7. **Agent Skills (if any `SKILL.md` references the article or tool inventory):**
   - Update the `SKILL.md` file(s) under `.well-known/agent-skills/`.
   - **Mandatory:** Recompute `sha256sum` for every modified `SKILL.md` and update its `"digest": "sha256:..."` in `.well-known/agent-skills/index.json` so RFC integrity digests stay valid.
8. **Pre-launch optional scaling (once 3+ articles exist):** Consider an RSS/Atom feed (`/feed.xml` + `<link rel="alternate" type="application/rss+xml">`) for Google Discover Follow and an `/article/` index page.

---

## Phase 5: Verification Checklist

Run every check before finishing:

1. **Automated Tests & Manifest Validation:**
   - `node --test markdown-for-agents/test/cors-and-headers.test.js` (expect all tests passing).
   - Validate `sitemap.xml` XML syntax, `metadata.json`, `.well-known/ard.json`, `.well-known/ai-catalog.json`, and `.well-known/agent-skills/index.json`.
   - Verify SHA-256 digests in `.well-known/agent-skills/index.json` match all 4 `SKILL.md` files on disk.
   - Run a quick Python block-parser check on `article/<slug>.html` to confirm `0` numeric/corrupt entities, `0` `linkedin.com/safety/go` wrappers, `0` bare `lnkd.in` text, and `0` prose paragraphs in `<article>` with `link_density > 0.20` (and Author Bio `link_density <= 0.20`, `stopword_density >= 0.32`).
2. **Clean URL & Markdown Content Negotiation:**
   - `GET /article/<slug>` → `200 OK` (`text/html`), `Link` header advertises `</article/<slug>.md>; rel="alternate"; type="text/markdown"`, `Vary: Accept`.
   - `GET /article/<slug>.html` → `308 Permanent Redirect` → `/article/<slug>`.
   - `GET /article/<slug>.md` → `200 OK` (`text/markdown; charset=utf-8`), `Link: <https://radustoian.com/article/<slug>>; rel="canonical"`, `Content-Signal: ai-train=yes, search=yes, ai-input=yes`, `Vary: Accept`, `X-Markdown-Tokens`.
   - `GET /article/<slug>` with `Accept: text/markdown` → `200 OK` identical Markdown body & headers.
3. **Browser, Visual & Microdata Checks (Chrome DevTools):**
   - `0` console errors/warnings; only `.webp` hero image requested on desktop (`0` aborted `.png` requests).
   - `meta[name="robots"]` contains `max-image-preview:large`; `og:image:width/height/alt` and `article:modified_time` present.
   - Exactly `1` `[itemprop="datePublished"]`, closest `[itemscope]` is `Article` (not `Person`).
   - Desktop (`1280×800`): single-line `<h1>`, single-row byline, seamless hero figure background, equal **`28 px`** gaps above & below Author Bio, Author Bio `<= 3` lines, Next Reads 2-up equal height, Ask Bar intro **`1 + 2 = 3` lines** on shared background, Share `<dialog>` opens & closes cleanly.
   - Mobile (`412×915`): Next Reads stacked vertically, `0` horizontal overflow.
4. **Lighthouse & Core Web Vitals:**
   - Desktop Lighthouse: **100 / 100 / 100 / 100** (0 failures).
   - Mobile Lighthouse: **100 / 100 / 100 / 100** (0 failures).
   - WebMCP / Agentic audits (Desktop & Mobile): `ard-schema: 1`, `llms-txt: 1`, `webmcp-registered-tools: 1` (confirm dynamic section enums), `webmcp-form-coverage: 1`, `webmcp-schema-validity: 1`, `agent-accessibility-tree: 1`.
   - Mobile Slow 4G + 4× CPU cold-cache trace: **LCP `<= 2,500 ms`**, **CLS `<= 0.1`**, `0` render-blocking requests.
   - Desktop cold-cache trace: **LCP `< 500 ms`**, **CLS `0.00`**.
5. **External Validation (pre-launch / post-deploy):**
   - Google Rich Results Test (`https://search.google.com/test/rich-results`) — verify valid `Article` with `Person` author/publisher and no paywall warning.
   - Schema Markup Validator (`https://validator.schema.org/`) — verify `0` errors.
   - Reset Chrome emulation to desktop (`1280×800`, 1× CPU, no throttling).
   - Confirm `git diff styles.css` is empty and no unrelated files or root images were moved.
