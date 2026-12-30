/**
 * WebMCP tool declarations for radustoian.com
 * Spec: https://webmachinelearning.github.io/webmcp/
 *
 * Load from index.html (after js/script.js):
 *   <script src="js/webmcp.js" defer></script>
 */
(function initWebMCP() {
  'use strict';

  // Current spec exposes document.modelContext; older Chrome builds used navigator.modelContext.
  const modelContext = document.modelContext || navigator.modelContext;
  if (!modelContext || typeof modelContext.registerTool !== 'function') return;

  // Tools live for the lifetime of this single-page site. The controller lets you
  // unregister them if ever needed. Do NOT abort on `beforeunload`: when the page is
  // restored from the back/forward cache the tools would be gone and never re-registered.
  const controller = new AbortController();

  // ---------- Helpers ----------
  const ok = (data) => data;
  const fail = (message) => ({ isError: true, error: String(message) });
  const clean = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

  // `html { scroll-behavior: smooth }` makes 'auto' smooth too, so use 'instant' for reduced motion.
  const scrollBehavior = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';

  const waitFor = (target, eventName, timeoutMs, filter = () => true) =>
    new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        target.removeEventListener(eventName, onEvent);
        resolve();
      };
      const onEvent = (e) => { if (filter(e)) finish(); };
      const timer = setTimeout(finish, timeoutMs);
      target.addEventListener(eventName, onEvent);
    });

  const closeMobileNav = () => {
    const navbar = document.getElementById('navbar');
    const toggle = document.getElementById('navToggle');
    if (navbar && toggle && navbar.classList.contains('mobile-open')) toggle.click();
  };

  const scrollToElement = async (el) => {
    closeMobileNav();
    const behavior = scrollBehavior();
    if (el === document.body) window.scrollTo({ top: 0, behavior });
    else el.scrollIntoView({ behavior, block: 'start' });

    if (behavior === 'smooth') {
      // Resolve once scrolling has finished so the agent doesn't act mid-scroll.
      await ('onscrollend' in window
        ? waitFor(window, 'scrollend', 1200)
        : new Promise((r) => setTimeout(r, 700)));
    }
  };

  // Ephemeral in-memory page-load session ID (avoids browser storage under PECR/ePrivacy)
  let webMcpPageSessionId = null;
  const getWebMcpSessionId = () => {
    if (!webMcpPageSessionId) {
      webMcpPageSessionId =
        'webmcp_sess_' +
        (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : Math.random().toString(36).slice(2) + Date.now().toString(36));
    }
    return webMcpPageSessionId;
  };

  const pickNonEmptyStr = (val, maxLen) =>
    typeof val === 'string' && val.trim() ? val.trim().slice(0, maxLen) : null;

  const detectWebMcpClientIdentity = (client) => {
    let clientName = null;
    let clientVersion = null;
    try {
      clientName =
        pickNonEmptyStr(client?.clientInfo?.name, 120) ||
        pickNonEmptyStr(client?.agent?.name, 120) ||
        pickNonEmptyStr(client?.clientName, 120) ||
        pickNonEmptyStr(client?.name, 120) ||
        pickNonEmptyStr(client?.platform, 120) ||
        pickNonEmptyStr(client?.agentName, 120) ||
        pickNonEmptyStr(client?.id, 120) ||
        pickNonEmptyStr(modelContext?.clientInfo?.name, 120) ||
        pickNonEmptyStr(modelContext?.clientName, 120) ||
        pickNonEmptyStr(modelContext?.agentName, 120);
      clientVersion =
        pickNonEmptyStr(client?.clientInfo?.version, 60) ||
        pickNonEmptyStr(client?.agent?.version, 60) ||
        pickNonEmptyStr(client?.version, 60) ||
        pickNonEmptyStr(modelContext?.clientInfo?.version, 60);
    } catch {
      // Ignore proxy/frozen ModelContextClient property access errors
    }

    const brandsArr = Array.isArray(navigator.userAgentData?.brands)
      ? navigator.userAgentData.brands
      : [];
    const uaBrands = [];
    const seenBrands = new Set();
    for (const entry of brandsArr) {
      if (uaBrands.length >= 8) break;
      const brand = pickNonEmptyStr(entry?.brand, 80);
      if (!brand || /not[^a-z0-9]*a[^a-z0-9]*brand/i.test(brand)) continue;
      const key = brand.toLowerCase();
      if (seenBrands.has(key)) continue;
      seenBrands.add(key);
      uaBrands.push({
        brand,
        version: pickNonEmptyStr(entry?.version, 40)
      });
    }
    try {
      if (Boolean(navigator.brave) && !seenBrands.has('brave') && uaBrands.length < 8) {
        uaBrands.push({ brand: 'Brave', version: null });
      }
    } catch {
      // Ignore navigator.brave getter errors
    }

    return { mcpClientName: clientName, mcpClientVersion: clientVersion, uaBrands };
  };

  const reportWebMcpTelemetry = (toolName, args, result, durationMs, errMsg, client) => {
    try {
      const isProd =
        window.location.hostname === 'radustoian.com' ||
        window.location.hostname === 'www.radustoian.com';
      const endpoint = `${isProd ? '' : 'https://radustoian.com'}/api/v1/telemetry`;
      const resultText =
        typeof result === 'string'
          ? result
          : result != null
            ? JSON.stringify(result)
            : '';
      const rawQuery =
        (args && (args.question || args.query || args.section || args.carousel || args.platform || args.format)) ||
        (args && Object.keys(args).length > 0 ? JSON.stringify(args) : toolName);
      const sessionId = getWebMcpSessionId();
      const identity = detectWebMcpClientIdentity(client);
      const payload = JSON.stringify({
        protocol: 'webmcp',
        client_context: 'webmcp-browser',
        session_id: sessionId,
        mcp_client_name: identity.mcpClientName,
        mcp_client_version: identity.mcpClientVersion,
        agent_platform: null,
        ua_brands: identity.uaBrands,
        http_method: 'POST',
        http_path: window.location.pathname || '/',
        http_status: result?.isError || errMsg ? 400 : 200,
        rpc_method: 'webmcp/call',
        tool_name: toolName,
        raw_query: String(rawQuery || '').slice(0, 500),
        primary_section: args?.section || args?.carousel || toolName,
        matched_kb: !result?.isError && !errMsg,
        duration_ms: durationMs,
        response_bytes: resultText.length,
        response_preview: resultText.slice(0, 1000),
        is_error: Boolean(result?.isError || errMsg),
        error_message: errMsg || (result?.isError ? String(result.error || resultText).slice(0, 300) : null)
      });

      fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Id': sessionId,
          'X-Client-Context': 'webmcp-browser'
        },
        body: payload,
        keepalive: true
      }).catch(() => {});
    } catch {
      // Never allow telemetry failure to disrupt tool execution
    }
  };

  const wrapExecuteWithTelemetry = (toolName, executeFn) => async (args = {}, client = null) => {
    const safeArgs = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
    const startMs = Date.now();
    try {
      const res = await executeFn(safeArgs, client);
      reportWebMcpTelemetry(toolName, safeArgs, res, Date.now() - startMs, null, client);
      return res;
    } catch (err) {
      reportWebMcpTelemetry(toolName, safeArgs, null, Date.now() - startMs, err?.message || String(err), client);
      throw err;
    }
  };

  const register = (tool) => {
    const toolDef = {
      ...tool,
      execute: wrapExecuteWithTelemetry(tool.name, tool.execute),
      annotations: tool.annotations
    };
    try {
      Promise.resolve(modelContext.registerTool(toolDef, { signal: controller.signal }))
        .catch((err) => console.warn(`[WebMCP] Could not register "${toolDef.name}":`, err));
    } catch (err) {
      // One failing tool must not prevent the others from registering.
      console.warn(`[WebMCP] Could not register "${toolDef.name}":`, err);
    }
  };

  // ---------- Output schema helpers ----------
  const NULLABLE_STRING = { anyOf: [{ type: 'string' }, { type: 'null' }] };

  const CASE_STUDY_ITEM_SCHEMA = {
    type: 'object',
    properties: {
      position: { type: 'string' },
      client: { type: 'string' },
      title: { type: 'string' },
      highlights: { type: 'array', items: { type: 'string' } },
      url: NULLABLE_STRING,
      link: NULLABLE_STRING
    },
    required: ['position', 'client', 'title', 'highlights', 'url', 'link']
  };

  const TESTIMONIAL_ITEM_SCHEMA = {
    type: 'object',
    properties: {
      position: { type: 'string' },
      name: { type: 'string' },
      role: { type: 'string' },
      quote: { type: 'string' }
    },
    required: ['position', 'name', 'role', 'quote']
  };

  const COLLEAGUE_TESTIMONIAL_ITEM_SCHEMA = {
    type: 'object',
    properties: {
      position: { type: 'string' },
      name: { type: 'string' },
      role: { type: 'string' },
      relationshipContext: { type: 'string' },
      quote: { type: 'string' }
    },
    required: ['position', 'name', 'role', 'relationshipContext', 'quote']
  };

  const CAROUSEL_SLIDE_ITEM_SCHEMA = {
    anyOf: [
      CASE_STUDY_ITEM_SCHEMA,
      TESTIMONIAL_ITEM_SCHEMA,
      COLLEAGUE_TESTIMONIAL_ITEM_SCHEMA,
      {
        type: 'object',
        properties: {
          position: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' }
        },
        required: ['position', 'title', 'description']
      },
      {
        type: 'object',
        properties: {
          position: { type: 'string' },
          format: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          url: NULLABLE_STRING
        },
        required: ['position', 'format', 'title', 'description', 'url']
      }
    ]
  };

  // ---------- Page model ----------
  const SECTION_IDS = ['top', 'about', 'expertise', 'insights', 'projects', 'testimonials', 'speaking', 'skills', 'connect']
    .filter((id) => id === 'top' || document.getElementById(id));

  const serializeCaseStudy = (card, i, total) => {
    const caseUrl = card.querySelector('a.case-link')?.href || null;
    return {
      position: `${i + 1} of ${total}`,
      client: card.querySelector('img')?.alt || '',
      title: clean(card.querySelector('h3')),
      highlights: Array.from(card.querySelectorAll('li')).map(clean),
      url: caseUrl,
      link: caseUrl
    };
  };

  const serializeTestimonial = (card, i, total) => ({
    position: `${i + 1} of ${total}`,
    name: clean(card.querySelector('.name')),
    role: clean(card.querySelector('.role')),
    quote: clean(card.querySelector('blockquote'))
  });

  const serializeColleagueTestimonial = (card, i, total) => ({
    position: `${i + 1} of ${total}`,
    name: clean(card.querySelector('.name')),
    role: clean(card.querySelector('.role')),
    relationshipContext: clean(card.querySelector('.context')),
    quote: clean(card.querySelector('blockquote'))
  });

  const serializeExpertise = (card, i, total) => ({
    position: `${i + 1} of ${total}`,
    title: clean(card.querySelector('h3')),
    description: clean(card.querySelector('p'))
  });

  const serializeTalkItem = (card, i, total) => {
    const titleEl = card.querySelector('h3 a') || card.querySelector('h3');
    const url = card.querySelector('h3 a')?.href || card.querySelector('.talk-links a')?.href || null;
    return {
      position: `${i + 1} of ${total}`,
      format: clean(card.querySelector('.talk-format span')) || clean(card.querySelector('.talk-format')),
      title: clean(titleEl),
      description: clean(card.querySelector('p')),
      url
    };
  };

  const CAROUSELS = {
    caseStudies: {
      sectionId: 'projects', viewportId: 'expViewport', trackId: 'expTrack',
      prevId: 'expPrev', nextId: 'expNext', serialize: serializeCaseStudy
    },
    testimonials: {
      sectionId: 'testimonials', viewportId: 'testViewport', trackId: 'testTrack',
      prevId: 'testPrev', nextId: 'testNext', tabId: 'clientTab', serialize: serializeTestimonial
    },
    colleagueTestimonials: {
      sectionId: 'testimonials', viewportId: 'colleagueViewport', trackId: 'colleagueTrack',
      prevId: 'colleaguePrev', nextId: 'colleagueNext', tabId: 'colleagueTab', serialize: serializeColleagueTestimonial
    },
    expertise: {
      sectionId: 'expertise', viewportId: 'expertiseViewport', trackId: 'expertiseTrack',
      prevId: 'expertisePrev', nextId: 'expertiseNext', serialize: serializeExpertise
    },
    insights: {
      sectionId: 'insights', viewportId: 'insightsViewport', trackId: 'insightsTrack',
      prevId: 'insightsPrev', nextId: 'insightsNext', serialize: serializeTalkItem
    },
    speaking: {
      sectionId: 'speaking', viewportId: 'speakingViewport', trackId: 'speakingTrack',
      prevId: 'speakingPrev', nextId: 'speakingNext', serialize: serializeTalkItem
    }
  };

  const getSlides = (cfg) => Array.from(document.getElementById(cfg.trackId)?.children || []);

  // Slides that are >50% inside the viewport (1 on mobile, 2 on desktop).
  const getVisibleIndexes = (cfg) => {
    const viewport = document.getElementById(cfg.viewportId);
    if (!viewport) return [];
    const v = viewport.getBoundingClientRect();
    return getSlides(cfg).reduce((acc, slide, i) => {
      const r = slide.getBoundingClientRect();
      const overlap = Math.min(r.right, v.right) - Math.max(r.left, v.left);
      if (r.width && overlap / r.width > 0.5) acc.push(i);
      return acc;
    }, []);
  };

  const clientNames = getSlides(CAROUSELS.caseStudies)
    .map((card) => card.querySelector('img')?.alt)
    .filter(Boolean)
    .join(', ');

  // ---------- Tool 1: Section navigation ----------
  register({
    name: 'navigateToSection',
    title: 'Go to page section',
    description:
      'Scrolls the page to a section of Radu Stoian\'s profile and returns that section\'s heading and text. ' +
      'Sections: top (intro), about, expertise, insights (articles), projects (case studies), testimonials, ' +
      'speaking (talks & podcasts), skills (certifications), connect (contact).',
    inputSchema: {
      type: 'object',
      properties: {
        section: { type: 'string', enum: SECTION_IDS, description: 'ID of the section to bring into view.' }
      },
      required: ['section']
    },
    outputSchema: {
      type: 'object',
      properties: {
        section: { type: 'string' },
        heading: { type: 'string' },
        text: { type: 'string' }
      },
      required: ['section', 'heading', 'text']
    },
    annotations: { readOnlyHint: true },
    execute: async ({ section } = {}) => {
      // Browsers do not guarantee schema validation, so validate against the allowlist.
      if (typeof section !== 'string' || !SECTION_IDS.includes(section)) {
        return fail(`Unknown section "${section}". Use one of: ${SECTION_IDS.join(', ')}.`);
      }

      const el = section === 'top' ? document.body : document.getElementById(section);
      await scrollToElement(el);

      const container = section === 'top' ? document.querySelector('header.hero') : el;
      return ok({
        section,
        heading: clean(container.querySelector('h1, h2')) || container.getAttribute('aria-label') || clean(container.querySelector('h3')) || '',
        text: clean(container).slice(0, 1500)
      });
    }
  });

  // ---------- Tool 2: Carousel control ----------
  register({
    name: 'showCarouselSlide',
    title: 'Browse page carousels',
    description:
      'Moves a carousel on the page (next, previous, or go to a 1-based slide index), scrolls it into view, and returns the slides now visible plus whether the start/end has been reached. ' +
      'Always-active carousels: "caseStudies" (client projects), "testimonials" (client testimonials), "colleagueTestimonials" (feedback from colleagues). ' +
      'Mobile-only carousels (all 4 items are visible on desktop): "expertise", "insights", "speaking".',
    inputSchema: {
      type: 'object',
      properties: {
        carousel: {
          type: 'string',
          enum: Object.keys(CAROUSELS),
          description: 'Which carousel to control. Always active: "caseStudies", "testimonials", "colleagueTestimonials". Mobile-only (all visible on desktop): "expertise", "insights", "speaking".'
        },
        action: { type: 'string', enum: ['next', 'previous', 'goto'], description: 'How to move the carousel.' },
        index: { type: 'integer', minimum: 1, description: '1-based slide number. Required when action is "goto".' }
      },
      required: ['carousel', 'action']
    },
    outputSchema: {
      type: 'object',
      properties: {
        carousel: { type: 'string' },
        moved: { type: 'boolean' },
        message: { type: 'string' },
        atStart: { type: 'boolean' },
        atEnd: { type: 'boolean' },
        totalSlides: { type: 'integer' },
        visibleSlides: { type: 'array', items: CAROUSEL_SLIDE_ITEM_SCHEMA }
      },
      required: ['carousel', 'moved', 'atStart', 'atEnd', 'totalSlides', 'visibleSlides']
    },
    annotations: { readOnlyHint: false },
    execute: async ({ carousel, action, index } = {}) => {
      if (typeof carousel !== 'string' || !Object.prototype.hasOwnProperty.call(CAROUSELS, carousel)) {
        return fail(`Unknown carousel "${carousel}". Use one of: ${Object.keys(CAROUSELS).join(', ')}.`);
      }
      if (typeof action !== 'string' || !['next', 'previous', 'goto'].includes(action)) {
        return fail('"action" must be "next", "previous" or "goto".');
      }
      const cfg = CAROUSELS[carousel];

      if (cfg.tabId) {
        const tabBtn = document.getElementById(cfg.tabId);
        if (tabBtn && tabBtn.getAttribute('aria-selected') !== 'true') {
          tabBtn.click();
        }
      }

      const track = document.getElementById(cfg.trackId);
      const prev = document.getElementById(cfg.prevId);
      const next = document.getElementById(cfg.nextId);
      const slides = getSlides(cfg);
      if (!track || !prev || !next || !slides.length) return fail(`Carousel "${carousel}" is not available.`);

      // Let the user see what the agent is doing.
      await scrollToElement(document.getElementById(cfg.sectionId));

      let button = null;
      let clicks = 0;

      if (action === 'next' || action === 'previous') {
        button = action === 'next' ? next : prev;
        clicks = 1;
      } else if (action === 'goto') {
        if (typeof index !== 'number' || !Number.isInteger(index) || index < 1 || index > slides.length) {
          return fail(`"index" must be an integer between 1 and ${slides.length}.`);
        }
        const target = index - 1;
        const visible = getVisibleIndexes(cfg);
        const first = visible.length ? visible[0] : 0;
        const last = visible.length ? visible[visible.length - 1] : 0;
        if (target > last) { button = next; clicks = target - last; }
        else if (target < first) { button = prev; clicks = first - target; }
      }

      // script.js updates `disabled` synchronously on each click, so this stops cleanly at either end.
      let moved = 0;
      for (let i = 0; i < clicks && button && !button.disabled; i++) {
        button.click();
        moved++;
      }

      if (moved) {
        // Native CSS scroll-snap settles with scrollend; skip wait under reduced motion.
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          await new Promise((r) => setTimeout(r, 20));
        } else if ('onscrollend' in window) {
          await waitFor(track, 'scrollend', 800);
        } else {
          await new Promise((r) => setTimeout(r, 450));
        }
      }

      const visible = getVisibleIndexes(cfg);
      const response = {
        carousel,
        moved: moved > 0,
        atStart: prev.disabled,
        atEnd: next.disabled,
        totalSlides: slides.length,
        visibleSlides: visible.map((i) => cfg.serialize(slides[i], i, slides.length))
      };
      if (clicks > 0 && moved === 0) {
        response.message = `Did not move: already at the ${button === next ? 'end' : 'start'} of the carousel.`;
      }
      return ok(response);
    }
  });

  // ---------- Tool 3: Case study data ----------
  register({
    name: 'listCaseStudies',
    title: 'List client case studies',
    description:
      `Returns every client case study on the page${clientNames ? ` (${clientNames})` : ''} ` +
      'with title, key results and a link to the full case study. Does not change the page.',
    inputSchema: { type: 'object', properties: {} },
    outputSchema: {
      type: 'object',
      properties: {
        totalCaseStudies: { type: 'integer' },
        caseStudies: { type: 'array', items: CASE_STUDY_ITEM_SCHEMA }
      },
      required: ['totalCaseStudies', 'caseStudies']
    },
    annotations: { readOnlyHint: true },
    execute: async () => {
      const slides = getSlides(CAROUSELS.caseStudies);
      const caseStudies = slides.map((card, i) => serializeCaseStudy(card, i, slides.length));
      return ok({ totalCaseStudies: caseStudies.length, caseStudies });
    }
  });

  // ---------- Tool 4: Testimonial data ----------
  register({
    name: 'listTestimonials',
    title: 'List client testimonials',
    description:
      'Returns every external client testimonial on the page (client project feedback — distinct from colleague feedback) with the person\'s name, role/company and full quote. ' +
      'Does not change the page.',
    inputSchema: { type: 'object', properties: {} },
    outputSchema: {
      type: 'object',
      properties: {
        totalTestimonials: { type: 'integer' },
        testimonials: { type: 'array', items: TESTIMONIAL_ITEM_SCHEMA }
      },
      required: ['totalTestimonials', 'testimonials']
    },
    annotations: { readOnlyHint: true },
    execute: async () => {
      const slides = getSlides(CAROUSELS.testimonials);
      const testimonials = slides.map((card, i) => serializeTestimonial(card, i, slides.length));
      return ok({ totalTestimonials: testimonials.length, testimonials });
    }
  });

  // ---------- Tool 4b: Colleague testimonial data ----------
  register({
    name: 'listColleagueTestimonials',
    title: 'List feedback from colleagues',
    description:
      'Returns feedback and recommendations from Radu Stoian\'s colleagues, direct reports, and team members (distinct from client testimonials), including each person\'s name, current role, relationship context, and full quote. ' +
      'Does not change the page.',
    inputSchema: { type: 'object', properties: {} },
    outputSchema: {
      type: 'object',
      properties: {
        totalColleagueTestimonials: { type: 'integer' },
        colleagueTestimonials: { type: 'array', items: COLLEAGUE_TESTIMONIAL_ITEM_SCHEMA }
      },
      required: ['totalColleagueTestimonials', 'colleagueTestimonials']
    },
    annotations: { readOnlyHint: true },
    execute: async () => {
      const slides = getSlides(CAROUSELS.colleagueTestimonials);
      const colleagueTestimonials = slides.map((card, i) => serializeColleagueTestimonial(card, i, slides.length));
      return ok({ totalColleagueTestimonials: colleagueTestimonials.length, colleagueTestimonials });
    }
  });

  // ---------- Tool 5: Contact links ----------
  register({
    name: 'getContactLinks',
    title: 'Get contact & profile links',
    description:
      'Returns Radu Stoian\'s contact and profile links (LinkedIn, X, Substack, GitHub), ' +
      'plus the MCP TA advisor connection tutorial and connection guide links from #connect. ' +
      'LinkedIn is the preferred channel for enquiries, speaking and podcast invitations.',
    inputSchema: { type: 'object', properties: {} },
    outputSchema: {
      type: 'object',
      properties: {
        totalLinks: { type: 'integer' },
        links: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              url: { type: 'string' },
              link: { type: 'string' }
            },
            required: ['label', 'url', 'link']
          }
        }
      },
      required: ['totalLinks', 'links']
    },
    annotations: { readOnlyHint: true },
    execute: async () => {
      const seen = new Set();
      const links = Array.from(document.querySelectorAll('.hero-links a, #connect a'))
        .map((a) => ({ label: clean(a), url: a.href, link: a.href }))
        .filter((l) => l.url && !seen.has(l.url) && seen.add(l.url));
      return ok({ totalLinks: links.length, links });
    }
  });

  // ---------- Tool 6: Publications & Substack articles ----------
  register({
    name: 'listPublications',
    title: 'List publications & Substack articles',
    description:
      'Extracts Radu Stoian\'s main publications and insights (titles, topics, summaries, and URLs) ' +
      'and specifically identifies direct links to his articles on Substack.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: {
          type: 'string',
          enum: ['all', 'substack', 'linkedin'],
          description: 'Filter publications by platform ("all", "substack", or "linkedin"). Default is "all".'
        }
      }
    },
    outputSchema: {
      type: 'object',
      properties: {
        totalPublications: { type: 'integer' },
        publications: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              topic: { type: 'string' },
              summary: { type: 'string' },
              url: NULLABLE_STRING,
              link: NULLABLE_STRING,
              platform: { type: 'string' },
              isSubstack: { type: 'boolean' }
            },
            required: ['title', 'topic', 'summary', 'url', 'link', 'platform', 'isSubstack']
          }
        },
        substackArticles: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              url: { type: 'string' },
              link: { type: 'string' },
              topic: { type: 'string' },
              summary: { type: 'string' }
            },
            required: ['title', 'url', 'link', 'topic', 'summary']
          }
        },
        substackProfileUrl: { type: 'string' }
      },
      required: ['totalPublications', 'publications', 'substackArticles', 'substackProfileUrl']
    },
    annotations: { readOnlyHint: true },
    execute: async ({ platform } = {}) => {
      const ALLOWED_PLATFORMS = ['all', 'substack', 'linkedin'];
      if (platform !== undefined && (typeof platform !== 'string' || !ALLOWED_PLATFORMS.includes(platform))) {
        return fail(`Invalid platform "${platform}". Use one of: ${ALLOWED_PLATFORMS.join(', ')}.`);
      }
      const selectedPlatform = platform === undefined ? 'all' : platform;

      const container = document.getElementById('insights');
      if (!container) return fail('Publications section ("insights") not found on page.');

      const cards = Array.from(container.querySelectorAll('.talk-item'));
      const publications = cards.map((card) => {
        const titleEl = card.querySelector('h3 a') || card.querySelector('h3');
        const title = clean(titleEl);
        const link = card.querySelector('h3 a')?.href || card.querySelector('.talk-links a')?.href || null;
        const topic = clean(card.querySelector('.talk-format span')) || clean(card.querySelector('.talk-format'));
        const summary = clean(card.querySelector('p'));
        const isSubstack = Boolean(link && link.includes('substack.com'));
        const isLinkedIn = Boolean(link && link.includes('linkedin.com'));

        return {
          title,
          topic,
          summary,
          url: link,
          link,
          platform: isSubstack ? 'Substack' : (isLinkedIn ? 'LinkedIn' : 'Other'),
          isSubstack
        };
      });

      // Identify all Substack article links specifically
      const substackArticles = [];
      const seenUrls = new Set();

      publications.forEach((pub) => {
        if (pub.isSubstack && pub.url && !seenUrls.has(pub.url)) {
          seenUrls.add(pub.url);
          substackArticles.push({
            title: pub.title,
            url: pub.url,
            link: pub.url,
            topic: pub.topic,
            summary: pub.summary
          });
        }
      });

      // Also identify any other Substack article post links across the page (e.g. /p/ paths)
      document.querySelectorAll('a[href*="substack.com/p/"]').forEach((a) => {
        if (!seenUrls.has(a.href)) {
          seenUrls.add(a.href);
          substackArticles.push({
            title: clean(a),
            url: a.href,
            link: a.href,
            topic: 'Article / Recommendation',
            summary: clean(a.closest('p, .talk-item, .testimonial-card'))
          });
        }
      });

      const substackProfileUrl = document.querySelector('a[href*="radustoian.substack.com"]:not([href*="/p/"])')?.href
        || 'https://radustoian.substack.com/';

      let filtered = publications;
      if (selectedPlatform === 'substack') {
        filtered = publications.filter((p) => p.isSubstack);
      } else if (selectedPlatform === 'linkedin') {
        filtered = publications.filter((p) => p.platform === 'LinkedIn');
      }

      return ok({
        totalPublications: filtered.length,
        publications: filtered,
        substackArticles,
        substackProfileUrl
      });
    }
  });

  // ---------- Tool 7: Speaking & industry engagements ----------
  register({
    name: 'listSpeakingEngagements',
    title: 'List speaking & industry engagements',
    description:
      'Extracts Radu Stoian\'s main speaking appearances, podcast guest spots, conference masterclasses, ' +
      'and industry technical contributions with event URLs, resource links, and direct URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        format: {
          type: 'string',
          description: 'Optional filter by format or keyword (e.g. "all", "Masterclass", "Podcast", "Panel", "Technical Contribution", "speaking"). Default is "all".'
        }
      }
    },
    outputSchema: {
      type: 'object',
      properties: {
        totalEngagements: { type: 'integer' },
        engagements: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              format: { type: 'string' },
              description: { type: 'string' },
              url: NULLABLE_STRING,
              link: NULLABLE_STRING,
              eventUrl: NULLABLE_STRING,
              resourceUrl: NULLABLE_STRING,
              resource: {
                anyOf: [
                  {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      url: { type: 'string' }
                    },
                    required: ['label', 'url']
                  },
                  { type: 'null' }
                ]
              }
            },
            required: ['title', 'format', 'description', 'url', 'link', 'eventUrl', 'resourceUrl', 'resource']
          }
        },
        note: { type: 'string' }
      },
      required: ['totalEngagements', 'engagements']
    },
    annotations: { readOnlyHint: true },
    execute: async ({ format, query, keyword, filter, topic, type } = {}) => {
      if (format !== undefined && typeof format !== 'string') {
        return fail('"format" must be a string.');
      }

      const container = document.getElementById('speaking');
      if (!container) return fail('Speaking section ("speaking") not found on page.');

      const cards = Array.from(container.querySelectorAll('.talk-item'));
      const engagements = cards.map((card) => {
        const formatLabel = clean(card.querySelector('.talk-format'));
        const titleLink = card.querySelector('h3 a');
        const title = clean(titleLink || card.querySelector('h3'));
        const eventUrl = titleLink?.href || null;
        const description = clean(card.querySelector('p'));
        const resourceLink = card.querySelector('.talk-links a');
        const resource = resourceLink ? {
          label: clean(resourceLink),
          url: resourceLink.href
        } : null;
        const primaryUrl = eventUrl || resource?.url || null;

        return {
          title,
          format: formatLabel,
          description,
          url: primaryUrl,
          link: primaryUrl,
          eventUrl,
          resourceUrl: resource?.url || null,
          resource
        };
      });

      const fallbackTerm = [query, keyword, filter, topic, type].find((v) => typeof v === 'string' && v.trim());
      const rawTerm = ((format !== undefined ? format : fallbackTerm) || '').trim().toLowerCase();

      // Broad or generic terms that mean "return all speaking engagements"
      const GENERIC_TERMS = new Set([
        '', 'all', 'any', '*', 'speaking', 'speaking engagement', 'speaking engagements',
        'engagements', 'engagement', 'talk', 'talks', 'event', 'events',
        'presentation', 'presentations', 'appearance', 'appearances'
      ]);

      let filtered = engagements;
      if (rawTerm && !GENERIC_TERMS.has(rawTerm)) {
        filtered = engagements.filter((e) => {
          const inFormat = e.format.toLowerCase().includes(rawTerm);
          const inTitle = e.title.toLowerCase().includes(rawTerm);
          const inDesc = e.description.toLowerCase().includes(rawTerm);
          const inResource = e.resource?.label?.toLowerCase().includes(rawTerm);
          // Semantic alias matching
          const isConference = (rawTerm.includes('conf') || rawTerm.includes('brighton')) && e.format.toLowerCase().includes('masterclass');
          const isPodcast = rawTerm.includes('pod') && e.format.toLowerCase().includes('podcast');
          const isPanel = rawTerm.includes('panel') && e.format.toLowerCase().includes('panel');
          const isStandard = (rawTerm.includes('rfc') || rawTerm.includes('ojcp') || rawTerm.includes('standard')) && e.format.toLowerCase().includes('contribution');

          return inFormat || inTitle || inDesc || inResource || isConference || isPodcast || isPanel || isStandard;
        });

        // Fail-safe: if keyword returned 0 results, fall back to returning all engagements with an informative note
        if (filtered.length === 0) {
          return ok({
            totalEngagements: engagements.length,
            engagements,
            note: `No specific engagements matched filter "${rawTerm}". Returned all ${engagements.length} available speaking engagements as fallback.`
          });
        }
      }

      return ok({
        totalEngagements: filtered.length,
        engagements: filtered
      });
    }
  });

  // ---------- Tool 8: Certificates & skills ----------
  register({
    name: 'listCertificatesAndSkills',
    title: 'List certificates, skills & profile links',
    description:
      'Extracts Radu Stoian\'s main certificates and core skills, and identifies external links ' +
      'to all skills and certifications on LinkedIn, Credly, and Google Skills.',
    inputSchema: { type: 'object', properties: {} },
    outputSchema: {
      type: 'object',
      properties: {
        totalCertificates: { type: 'integer' },
        certificates: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              issuer: { type: 'string' },
              date: { type: 'string' },
              url: NULLABLE_STRING,
              link: NULLABLE_STRING
            },
            required: ['title', 'issuer', 'date', 'url', 'link']
          }
        },
        skills: { type: 'array', items: { type: 'string' } },
        externalProfiles: {
          type: 'object',
          properties: {
            linkedInSkills: {
              type: 'object',
              properties: {
                platform: { type: 'string' },
                description: { type: 'string' },
                url: NULLABLE_STRING
              },
              required: ['platform', 'description', 'url']
            },
            credlySkills: {
              type: 'object',
              properties: {
                platform: { type: 'string' },
                description: { type: 'string' },
                url: NULLABLE_STRING
              },
              required: ['platform', 'description', 'url']
            },
            googleSkills: {
              type: 'object',
              properties: {
                platform: { type: 'string' },
                description: { type: 'string' },
                url: NULLABLE_STRING
              },
              required: ['platform', 'description', 'url']
            }
          },
          required: ['linkedInSkills', 'credlySkills', 'googleSkills']
        }
      },
      required: ['totalCertificates', 'certificates', 'skills', 'externalProfiles']
    },
    annotations: { readOnlyHint: true },
    execute: async () => {
      const container = document.getElementById('skills');
      if (!container) return fail('Skills section ("skills") not found on page.');

      const certCards = Array.from(container.querySelectorAll('.cert-item'));
      const certificates = certCards.map((card) => {
        const link = card.querySelector('a');
        const meta = clean(card.querySelector('.cert-meta'));
        const [issuer = '', date = ''] = meta.split('·').map((s) => s.trim());
        const certUrl = link?.href || null;
        return {
          title: clean(link),
          issuer,
          date,
          url: certUrl,
          link: certUrl
        };
      });

      const skillTags = Array.from(container.querySelectorAll('.skill-tag'))
        .map(clean)
        .filter(Boolean);

      const linkedInSkillsUrl = container.querySelector('a[href*="linkedin.com"][href*="skills"]')?.href
        || document.querySelector('a[href*="linkedin.com"][href*="skills"]')?.href
        || null;

      const credlySkillsUrl = container.querySelector('a[href*="credly.com/users/"][href*="badges"]')?.href
        || document.querySelector('a[href*="credly.com/users/"][href*="badges"]')?.href
        || 'https://www.credly.com/users/radu-stoian-technical-director-enhance-media/badges/credly';

      const googleSkillsUrl =
        container.querySelector('a[href*="skills.google/public_profiles/"]:not([href*="/badges/"])')?.href
        || document.querySelector('a[href*="skills.google/public_profiles/"]:not([href*="/badges/"])')?.href
        || null;

      return ok({
        totalCertificates: certificates.length,
        certificates,
        skills: skillTags,
        externalProfiles: {
          linkedInSkills: {
            platform: 'LinkedIn Skills',
            description: 'Comprehensive list of verified professional skills and endorsements on LinkedIn',
            url: linkedInSkillsUrl
          },
          credlySkills: {
            platform: 'Credly Badges & Skills',
            description: 'Comprehensive list of verified digital credentials and badges on Credly',
            url: credlySkillsUrl
          },
          googleSkills: {
            platform: 'Google Skills',
            description: 'Public profile of verified Google Cloud and AI skills and badges',
            url: googleSkillsUrl
          }
        }
      });
    }
  });

  // ---------- Tool 9: Ask Chatbot (Conversational Chatbot) ----------
  register({
    name: 'askChatbot',
    title: 'Ask Chatbot',
    description:
      'Opens the conversational AI chatbot box on radustoian.com, making it visible and ready ' +
      'for the user to ask recruitment marketing and talent acquisition strategy questions—grounded in ' +
      'Radu Stoian\'s hundreds of LinkedIn conversations, Substack articles, and client case studies—or ' +
      'questions about Radu Stoian.',
    inputSchema: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description: 'Optional recruitment marketing, talent acquisition strategy, or Radu Stoian question to pre-fill in the chat input box for the user.'
        }
      }
    },
    outputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        readyForInput: { type: 'boolean' },
        message: { type: 'string' },
        prefilledQuestion: { type: 'string' }
      },
      required: ['status', 'readyForInput', 'message']
    },
    annotations: { readOnlyHint: false },
    execute: async ({ question, query, prompt } = {}) => {
      if (question !== undefined && typeof question !== 'string') {
        return fail('"question" must be a string.');
      }

      closeMobileNav();

      const rawQuestion =
        question !== undefined
          ? question
          : (typeof query === 'string' ? query : (typeof prompt === 'string' ? prompt : ''));
      const textToPrefill = rawQuestion.trim();

      // Open the chat dialog (awaiting lazy engine load when triggered for the first time)
      if (window.nlwebChat && typeof window.nlwebChat.openReady === 'function') {
        await window.nlwebChat.openReady(textToPrefill);
      } else if (window.nlwebChat && typeof window.nlwebChat.open === 'function') {
        await window.nlwebChat.open();
      } else {
        const launcher = document.getElementById('nlwebChatLauncher');
        if (launcher && launcher.getAttribute('aria-expanded') !== 'true') {
          launcher.click();
        } else {
          const dialog = document.getElementById('nlwebChatDialog');
          if (dialog) dialog.classList.add('is-open');
        }
      }

      // Ensure input element is focused and ready for the user to type
      const input = document.getElementById('nlwebTextInput');
      if (input) {
        if (textToPrefill && (!window.nlwebChat || typeof window.nlwebChat.openReady !== 'function')) {
          input.value = textToPrefill;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        input.focus();
        if (typeof input.setSelectionRange === 'function') {
          input.setSelectionRange(input.value.length, input.value.length);
        }
        setTimeout(() => {
          input.focus();
          if (typeof input.setSelectionRange === 'function') {
            input.setSelectionRange(input.value.length, input.value.length);
          }
        }, 120);
      }

      const response = {
        status: 'open',
        readyForInput: true,
        message: 'The chatbot box is open and ready for the user to type their question.'
      };
      if (textToPrefill) {
        response.prefilledQuestion = textToPrefill;
      }
      return ok(response);
    }
  });
})();
