/**
 * WebMCP tool declarations for article pages on radustoian.com
 * Spec: https://webmachinelearning.github.io/webmcp/
 *
 * Load with defer after js/script.js:
 *   <script src="/js/webmcp-article.js?v=1.0" defer fetchpriority="low"></script>
 */
(function initArticleWebMCP() {
  'use strict';

  // Current spec exposes document.modelContext; older Chrome builds used navigator.modelContext.
  const modelContext = document.modelContext || navigator.modelContext;
  if (!modelContext || typeof modelContext.registerTool !== 'function') return;

  // Keep tools alive across bfcache restores; do NOT abort on beforeunload.
  const controller = new AbortController();

  const ok = (data) => data;
  const fail = (message) => ({ isError: true, error: String(message) });
  const clean = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

  const scrollBehavior = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';

  const waitFor = (target, eventName, timeoutMs) =>
    new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        target.removeEventListener(eventName, finish);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      target.addEventListener(eventName, finish, { once: true });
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
      await ('onscrollend' in window
        ? waitFor(window, 'scrollend', 1200)
        : new Promise((r) => setTimeout(r, 700)));
    }
  };

  const ARTICLE_SECTION_IDS = Array.from(
    document.querySelectorAll('article section.article-section[id]')
  ).map((el) => el.id);

  const EXTRA_NAV_IDS = [
    'author-bio',
    'additional-insights',
    'explore-more',
    'ask-bar'
  ].filter((id) => Boolean(document.getElementById(id)));

  const NAVIGATION_SECTION_IDS = ['top', ...ARTICLE_SECTION_IDS, ...EXTRA_NAV_IDS];

  const extractSection = (sectionEl, fallbackPosition) => {
    const posMeta = sectionEl.querySelector('meta[itemprop="position"]');
    const headingEl = sectionEl.querySelector('h2, h3');
    const textEl = sectionEl.querySelector('[itemprop="text"]') || sectionEl;

    return {
      id: sectionEl.id,
      position: posMeta ? Number(posMeta.content) || fallbackPosition : fallbackPosition,
      title: clean(headingEl),
      text: clean(textEl)
    };
  };

  const register = (toolDef) => {
    modelContext.registerTool(toolDef, { signal: controller.signal });
  };

  register({
    name: 'getArticleContent',
    description:
      'Extract structured content from this article, including headline, subtitle, author, canonical URL, and either all sections or one specific section.',
    inputSchema: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          enum: ['all', ...ARTICLE_SECTION_IDS],
          description: 'Optional section ID to extract, or "all" for the full article.'
        }
      },
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        subtitle: { type: 'string' },
        author: { type: 'string' },
        url: { type: 'string' },
        sections: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              position: { type: 'number' },
              title: { type: 'string' },
              text: { type: 'string' }
            },
            required: ['id', 'position', 'title', 'text']
          }
        }
      },
      required: ['headline', 'subtitle', 'author', 'url', 'sections']
    },
    annotations: { readOnlyHint: true },
    execute: async ({ section = 'all' } = {}) => {
      if (section !== 'all' && !ARTICLE_SECTION_IDS.includes(section)) {
        return fail(`Unknown section "${section}". Valid options: all, ${ARTICLE_SECTION_IDS.join(', ')}.`);
      }

      const headline = clean(document.querySelector('h1[itemprop~="headline"]'));
      const subtitle = clean(document.querySelector('.article-subtitle'));
      const author = clean(document.querySelector('.article-author-name'));
      const canonical = document.querySelector('link[rel="canonical"]');
      const url = canonical ? canonical.href : window.location.href;

      const sectionEls = ARTICLE_SECTION_IDS
        .map((id) => document.getElementById(id))
        .filter((el) => el && el.matches('section.article-section[id]') && el.id !== 'explore-more');

      const filteredEls = section === 'all'
        ? sectionEls
        : sectionEls.filter((el) => el.id === section);

      if (section !== 'all' && filteredEls.length === 0) {
        return fail(`Section "${section}" was not found on this page.`);
      }

      return ok({
        headline,
        subtitle,
        author,
        url,
        sections: filteredEls.map((el, idx) => extractSection(el, section === 'all' ? idx + 1 : ARTICLE_SECTION_IDS.indexOf(el.id) + 1))
      });
    }
  });

  register({
    name: 'navigateToArticleSection',
    description:
      'Scroll smoothly to a specific section of the article page (or top / ask-bar) and return its heading.',
    inputSchema: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          enum: NAVIGATION_SECTION_IDS,
          description: 'Target section ID on the article page.'
        }
      },
      required: ['section'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        section: { type: 'string' },
        heading: { type: 'string' },
        scrolled: { type: 'boolean' }
      },
      required: ['section', 'heading', 'scrolled']
    },
    annotations: { readOnlyHint: true },
    execute: async ({ section } = {}) => {
      if (!NAVIGATION_SECTION_IDS.includes(section)) {
        return fail(`Unknown section "${section}". Valid options: ${NAVIGATION_SECTION_IDS.join(', ')}.`);
      }

      const target = section === 'top' ? document.body : document.getElementById(section);
      if (!target) {
        return fail(`Target element for section "${section}" was not found.`);
      }

      await scrollToElement(target);

      const headingEl = section === 'top'
        ? document.querySelector('h1')
        : target.querySelector('h1, h2, h3');
      const heading = clean(headingEl) || target.getAttribute('aria-label') || section;

      return ok({
        section,
        heading,
        scrolled: true
      });
    }
  });

  register({
    name: 'askChatbot',
    description:
      'Open the site\'s AI assistant chatbot grounded in Radu Stoian\'s published articles, LinkedIn insights, and client case studies—optionally pre-filling a question for the user.',
    inputSchema: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description: 'Optional recruitment marketing, talent acquisition strategy, or Radu Stoian question to pre-fill in the chat input box for the user.'
        }
      },
      additionalProperties: false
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
