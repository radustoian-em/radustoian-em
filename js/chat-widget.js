/**
 * Lightweight lazy bootstrapper for NLWeb Chat & Horizontal Ask Bar
 * Keeps ~90 KB chat engine + chat-widget.min.css off the initial critical path.
 */
(() => {
  'use strict';

  const SPARKLE_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg>';
  const ASK_PLACEHOLDER_DESKTOP = 'Ask about my experience, articles, skills or case studies...';
  const ASK_PLACEHOLDER_MOBILE = 'Ask about my experience ...';
  const CHAT_CSS_HREF = '/chat-widget.css?v=5.2';
  const LOCAL_RAG_MODULE_URL = '/js/local-rag.js?v=1.6';

  const askMobileQuery =
    typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 640px)') : null;

  function updateAskBarPlaceholder() {
    const askInput = document.getElementById('askTextInput');
    if (!askInput) return;
    if (document.documentElement.lang && document.documentElement.lang !== 'en') return;
    const isMobile = askMobileQuery ? askMobileQuery.matches : window.innerWidth <= 640;
    const desktopPlaceholder = askInput.dataset.placeholderDesktop || ASK_PLACEHOLDER_DESKTOP;
    const mobilePlaceholder = askInput.dataset.placeholderMobile || ASK_PLACEHOLDER_MOBILE;
    const targetPlaceholder = isMobile ? mobilePlaceholder : desktopPlaceholder;
    if (askInput.placeholder !== targetPlaceholder) {
      askInput.placeholder = targetPlaceholder;
    }
    if (askInput.getAttribute('aria-label') !== targetPlaceholder) {
      askInput.setAttribute('aria-label', targetPlaceholder);
    }
  }

/**
 * NLWeb Conversational AI Chat Engine for radustoian.com (Lazy-Loaded ESM)
 * Protocol: NLWeb v0.1 (/ask endpoint handled by Cloudflare Worker mcp-server + Gemini)
 */

let cachedApi = null;

function initChatEngine() {
  if (cachedApi && document.getElementById('nlwebChatDialog')) {
    return cachedApi;
  }

  const isSameOriginAsk =
    window.location.hostname === 'radustoian.com' ||
    window.location.hostname === 'www.radustoian.com' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  const NLWEB_BASE_URL = isSameOriginAsk ? '' : 'https://radustoian.com';
  const ASK_ENDPOINT = `${NLWEB_BASE_URL}/ask`;
  const STORAGE_KEY = 'nlweb_chat_history_v2';

  const supportsFieldSizing =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('field-sizing', 'content');

  const askMobileQuery =
    typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 640px)') : null;

  function resetAskInputHeight(askInput) {
    if (!askInput || supportsFieldSizing) return;
    askInput.style.height = '';
    askInput.style.overflowY = 'hidden';
  }

  function autoExpandAskInput(askInput) {
    if (!askInput || supportsFieldSizing) return;
    if (!askInput.value) {
      resetAskInputHeight(askInput);
      return;
    }
    askInput.style.height = 'auto';
    const scrollH = askInput.scrollHeight;
    const minH = askMobileQuery && askMobileQuery.matches ? 36 : 40;
    const nextHeight = Math.min(Math.max(scrollH, minH), 120);
    askInput.style.height = `${nextHeight}px`;
    askInput.style.overflowY = scrollH > 120 ? 'auto' : 'hidden';
  }

  // Safety & Anti-Abuse Configuration
  const MAX_INPUT_CHARS = 300;
  const MAX_SESSION_QUESTIONS = 10;
  const COOLDOWN_MS = 2500;
  const SESSION_QUERY_COUNT_KEY = 'nlweb_query_count_v1';
  const SESSION_ID_STORAGE_KEY = 'nlweb_session_id_v1';
  const LOCAL_AI_STORAGE_KEY = 'nlweb_local_ai_enabled';
  const PERSISTENT_QUOTA_KEY = 'nlweb_query_quota_v2';
  const QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
  const LIMIT_REACHED_MESSAGE =
    "You've reached the free limit of 10 questions about Radu. If you're interested to find out more reach out on LinkedIn https://www.linkedin.com/in/radustoian";
  const HANDOFF_LIMIT_MESSAGE =
    "You've reached the 10-question Cloud Gemini limit for this 24-hour window. You can continue chatting privately using Chrome's **On-Device AI** (Gemini Nano + `/ask` search retrieval), or reach out on [LinkedIn](https://www.linkedin.com/in/radustoian).";
  let lastSubmitTime = 0;
  let localRagModulePromise = null;
  let localRagApi = null;
  let localAiPreparedLang = '';
  let pendingQuestionAfterEnable = '';
  let isPreparingLocalAi = false;

  function getOrCreateChatSessionId() {
    try {
      let sid = sessionStorage.getItem(SESSION_ID_STORAGE_KEY);
      if (!sid) {
        sid =
          'chat_sess_' +
          (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : Math.random().toString(36).slice(2) + Date.now().toString(36));
        sessionStorage.setItem(SESSION_ID_STORAGE_KEY, sid);
      }
      return sid;
    } catch {
      return 'chat_sess_anon';
    }
  }

  // Typewriter Speed Configuration: 30 words per second (~33ms per word)
  const WORDS_PER_SECOND = 30;
  const WORD_TICK_MS = 1000 / WORDS_PER_SECOND;
  const prefersReducedMotion = () =>
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function getSessionQueryCount() {
    let sessionCount = 0;
    let persistentCount = 0;
    const now = Date.now();

    try {
      sessionCount = parseInt(sessionStorage.getItem(SESSION_QUERY_COUNT_KEY) || '0', 10) || 0;
    } catch {}

    try {
      const raw = localStorage.getItem(PERSISTENT_QUOTA_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.windowStart === 'number' && now - parsed.windowStart < QUOTA_WINDOW_MS) {
          persistentCount = parseInt(parsed.count || '0', 10) || 0;
        } else {
          localStorage.removeItem(PERSISTENT_QUOTA_KEY);
        }
      }
    } catch {}

    return Math.max(sessionCount, persistentCount);
  }

  function incrementSessionQueryCount() {
    const now = Date.now();
    const count = getSessionQueryCount() + 1;

    try {
      sessionStorage.setItem(SESSION_QUERY_COUNT_KEY, count.toString());
    } catch {}

    try {
      let windowStart = now;
      const raw = localStorage.getItem(PERSISTENT_QUOTA_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.windowStart === 'number' && now - parsed.windowStart < QUOTA_WINDOW_MS) {
          windowStart = parsed.windowStart;
        }
      }
      localStorage.setItem(PERSISTENT_QUOTA_KEY, JSON.stringify({ count, windowStart }));
    } catch {}

    return count;
  }

  const ICONS = {
    sparkle: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"/></svg>`,
    send: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>`,
    close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`,
    reset: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>`,
    copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`,
    check: `<svg viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
    citation: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>`,
    search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`,
    chevron: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>`,
    maximize: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`,
    restore: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="10" y1="14" x2="3" y2="21"></line></svg>`
  };

  let isOpen = false;
  let isAskBarOpen = false;
  let isMaximized = false;
  let isGenerating = false;
  let isStreaming = false;
  let streamingTimer = null;
  let activeAbortController = null;
  let prevQuery = '';
  let messages = [];
  let messagesVersion = 0;
  let lastRenderedVersion = -1;
  let lastRenderedGenerating = null;

  const domRefs = {
    launcher: null,
    dialog: null,
    messagesEl: null,
    nlwebInput: null,
    nlwebSendBtn: null,
    maxBtn: null,
    resetBtn: null,
    closeBtn: null,
    nlwebForm: null,
    askSection: null,
    askForm: null,
    askInput: null,
    askSendBtn: null,
    askPanel: null,
    askAnswerBody: null,
    askFollowupForm: null,
    askFollowupInput: null,
    askFollowupSendBtn: null,
    askResetBtn: null,
    askCloseBtn: null,
    askBackdrop: null,
    askSuggestions: null,
    askChips: [],
    askLocalAiSwitch: null,
    nlwebLocalAiSwitch: null,
    nlwebModeBadge: null,
    localAiPopover: null
  };

  function isLocalAiBrowserCandidate() {
    return (
      typeof self !== 'undefined' &&
      'LanguageModel' in self &&
      typeof self.LanguageModel?.availability === 'function'
    );
  }

  function isLocalAiEnabled() {
    try {
      return sessionStorage.getItem(LOCAL_AI_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  function setLocalAiEnabledStorage(enabled) {
    try {
      if (enabled) {
        sessionStorage.setItem(LOCAL_AI_STORAGE_KEY, '1');
      } else {
        sessionStorage.removeItem(LOCAL_AI_STORAGE_KEY);
      }
    } catch {}
  }

  function syncLocalAiUi(enabled) {
    const isOn = Boolean(enabled);
    [domRefs.askLocalAiSwitch, domRefs.nlwebLocalAiSwitch].forEach((sw) => {
      if (!sw) return;
      sw.checked = isOn;
      sw.setAttribute('aria-checked', isOn ? 'true' : 'false');
      sw.disabled = isPreparingLocalAi;
    });

    if (domRefs.nlwebModeBadge) {
      domRefs.nlwebModeBadge.textContent = isOn ? 'Chrome Gemini Nano' : 'Cloud Gemini';
    }

    const cloudHtml =
      'Grounded live via <a href="/ask" target="_blank" rel="noopener">/ask</a> NLWeb, Cloudflare AI Search &amp; Gemini &middot; <a href="/terms-and-conditions.html" rel="nofollow">see Terms and Conditions</a>';
    const localHtml =
      'Grounded live via <a href="/ask" target="_blank" rel="noopener">/ask</a> NLWeb, Cloudflare AI Search &amp; On-Device AI (Chrome Gemini Nano) &middot; <a href="/terms-and-conditions.html" rel="nofollow">see Terms and Conditions</a>';

    document.querySelectorAll('.nlweb-footer-sub').forEach((sub) => {
      sub.innerHTML = isOn ? localHtml : cloudHtml;
    });

    const dot = document.querySelector('#nlwebChatDialog .nlweb-status-dot');
    if (dot) {
      dot.title = isOn ? 'On-Device AI (Gemini Nano) via NLWeb' : 'Online via NLWeb';
    }
  }

  async function loadLocalRagModule() {
    if (localRagApi) return localRagApi;
    if (!localRagModulePromise) {
      localRagModulePromise = import(LOCAL_RAG_MODULE_URL)
        .then((mod) => {
          localRagApi = mod;
          return mod;
        })
        .catch((err) => {
          localRagModulePromise = null;
          throw err;
        });
    }
    return localRagModulePromise;
  }

  function hasUserQuestions() {
    return messages.some((m) => m && m.role === 'user');
  }

  function hasCompletedAnswer() {
    return messages.some((m, idx) => m && m.role === 'agent' && idx > 0);
  }

  function updateSendBtnState() {
    if (domRefs.nlwebInput && domRefs.nlwebSendBtn) {
      domRefs.nlwebSendBtn.disabled = !domRefs.nlwebInput.value.trim() || isGenerating || isStreaming;
    }

    const firstQuestionAsked = hasUserQuestions();
    const answerReady = hasCompletedAnswer();

    if (domRefs.askForm) {
      domRefs.askForm.classList.toggle('is-locked', firstQuestionAsked);
    }
    if (domRefs.askInput) {
      domRefs.askInput.disabled = firstQuestionAsked;
    }
    if (domRefs.askInput && domRefs.askSendBtn) {
      domRefs.askSendBtn.disabled =
        firstQuestionAsked || !domRefs.askInput.value.trim() || isGenerating || isStreaming;
    }
    if (domRefs.askPanel) {
      domRefs.askPanel.classList.toggle('has-answer', answerReady);
    }
    if (domRefs.askFollowupInput && domRefs.askFollowupSendBtn) {
      domRefs.askFollowupSendBtn.disabled =
        !domRefs.askFollowupInput.value.trim() || isGenerating || isStreaming;
    }
    domRefs.askChips.forEach((chip) => {
      chip.disabled = isGenerating || isStreaming;
    });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function sanitizeSafeUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    const decoded = rawUrl
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim();

    if (!decoded || /[\u0000-\u001F\u007F-\u009F\s"'<>`]/.test(decoded)) {
      return null;
    }

    if (/^#[a-zA-Z0-9_-]+$/.test(decoded)) {
      return decoded;
    }

    if (decoded.startsWith('/')) {
      if (decoded.startsWith('//') || decoded.startsWith('/\\')) {
        return null;
      }
      if (/^\/[a-zA-Z0-9_\-\.\/?#=&%~:@!$'()*+,;]*$/.test(decoded)) {
        return decoded;
      }
      return null;
    }

    try {
      const parsed = new URL(decoded);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href;
      }
    } catch {
      return null;
    }

    return null;
  }

  function isInternalUrl(url) {
    const safe = sanitizeSafeUrl(url);
    if (!safe) return false;
    if (safe.startsWith('#')) return true;
    if (safe.startsWith('/') && !safe.startsWith('//') && !safe.startsWith('/\\')) return true;
    try {
      const parsed = new URL(safe, window.location.origin);
      return (
        parsed.hostname === 'radustoian.com' ||
        parsed.hostname === 'www.radustoian.com' ||
        parsed.hostname === window.location.hostname
      );
    } catch {
      return false;
    }
  }

  function createSourceChip(src) {
    if (!src || typeof src !== 'object') return null;
    const safeUrl = sanitizeSafeUrl(src.url);
    if (!safeUrl) return null;

    const chip = document.createElement('a');
    chip.className = 'nlweb-source-chip';
    chip.setAttribute('href', safeUrl);
    const isInternal = isInternalUrl(safeUrl);
    if (isInternal) {
      chip.target = '_self';
    } else {
      chip.target = '_blank';
      chip.rel = 'noopener noreferrer';
    }
    const name =
      typeof src.name === 'string' && src.name.trim()
        ? src.name.trim()
        : safeUrl.replace(/^https?:\/\//, '');
    const span = document.createElement('span');
    span.textContent = name;
    chip.appendChild(span);
    if (!isInternal) {
      chip.appendChild(document.createTextNode(' ↗'));
    }
    return chip;
  }

  function createFanOutDropdown(queries, language) {
    if (!Array.isArray(queries) || queries.length === 0) return null;

    const details = document.createElement('details');
    details.className = 'nlweb-fanout';

    const summary = document.createElement('summary');
    summary.className = 'nlweb-fanout-summary';
    const cleanLang =
      typeof language === 'string' ? language.trim().replace(/[^a-zA-Z-]/g, '').slice(0, 10) : '';
    const langTag =
      cleanLang && cleanLang.toLowerCase() !== 'en'
        ? `<span class="nlweb-fanout-badge">${escapeHtml(cleanLang.toUpperCase())} → EN</span>`
        : '';
    summary.innerHTML = `
      <span class="nlweb-fanout-label">
        <span class="nlweb-fanout-icon">${ICONS.search}</span>
        <span>Searching ...</span>
        <span class="nlweb-fanout-count">${queries.length} ${queries.length === 1 ? 'query' : 'queries'}</span>
        ${langTag}
      </span>
      <span class="nlweb-fanout-chevron">${ICONS.chevron}</span>
    `;
    details.appendChild(summary);

    const body = document.createElement('div');
    body.className = 'nlweb-fanout-body';

    const list = document.createElement('ul');
    list.className = 'nlweb-fanout-list';
    queries.forEach((q) => {
      const li = document.createElement('li');
      li.className = 'nlweb-fanout-item';
      const iconSpan = document.createElement('span');
      iconSpan.className = 'nlweb-fanout-item-icon';
      iconSpan.innerHTML = ICONS.search;
      const textSpan = document.createElement('span');
      textSpan.textContent = String(q || '');
      li.appendChild(iconSpan);
      li.appendChild(textSpan);
      list.appendChild(li);
    });
    body.appendChild(list);
    details.appendChild(body);

    return details;
  }

  const ALLOWED_RENDER_TAGS = new Set(['P', 'BR', 'STRONG', 'EM', 'CODE', 'H3', 'H4', 'UL', 'LI', 'A', 'SPAN']);

  function sanitizeRenderedHtml(dirtyHtml) {
    if (!dirtyHtml || typeof dirtyHtml !== 'string') return '';

    let htmlToParse = dirtyHtml;
    if (typeof window !== 'undefined' && window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
      htmlToParse = window.DOMPurify.sanitize(dirtyHtml, {
        ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'code', 'h3', 'h4', 'ul', 'li', 'a', 'span'],
        ALLOWED_ATTR: ['href', 'target', 'rel', 'class', 'aria-hidden']
      });
    }

    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlToParse, 'text/html');

      function cleanNode(node) {
        if (node.nodeType === Node.TEXT_NODE) {
          return document.createTextNode(node.textContent || '');
        }
        if (node.nodeType !== Node.ELEMENT_NODE) {
          return null;
        }

        const tagName = node.tagName.toUpperCase();
        if (!ALLOWED_RENDER_TAGS.has(tagName)) {
          return null;
        }

        const cleanEl = document.createElement(tagName.toLowerCase());

        if (tagName === 'A') {
          const rawHref = node.getAttribute('href') || '';
          const safeHref = sanitizeSafeUrl(rawHref);
          if (!safeHref) {
            const span = document.createElement('span');
            span.textContent = node.textContent || '';
            return span;
          }
          cleanEl.setAttribute('href', safeHref);
          cleanEl.className = 'nlweb-link';
          if (isInternalUrl(safeHref)) {
            cleanEl.setAttribute('target', '_self');
          } else {
            cleanEl.setAttribute('target', '_blank');
            cleanEl.setAttribute('rel', 'noopener noreferrer');
          }
        } else if (tagName === 'SPAN') {
          if (node.classList.contains('nlweb-typing-cursor')) {
            cleanEl.className = 'nlweb-typing-cursor';
            cleanEl.setAttribute('aria-hidden', 'true');
          }
        }

        const children = node.childNodes;
        for (let i = 0; i < children.length; i++) {
          const cleanedChild = cleanNode(children[i]);
          if (cleanedChild) {
            cleanEl.appendChild(cleanedChild);
          }
        }
        return cleanEl;
      }

      const wrapper = document.createElement('div');
      const bodyNodes = doc.body ? doc.body.childNodes : [];
      for (let i = 0; i < bodyNodes.length; i++) {
        const cleaned = cleanNode(bodyNodes[i]);
        if (cleaned) {
          wrapper.appendChild(cleaned);
        }
      }
      return wrapper.innerHTML;
    } catch {
      return escapeHtml(dirtyHtml);
    }
  }

  function renderMarkdown(md) {
    if (!md) return '';
    let text = escapeHtml(md);

    text = text.replace(/^### (.*$)/gim, '<h4>$1</h4>');
    text = text.replace(/^## (.*$)/gim, '<h3>$1</h3>');
    text = text.replace(/^# (.*$)/gim, '<h3>$1</h3>');

    text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/__(.*?)__/g, '<strong>$1</strong>');
    text = text.replace(/\*(.*?)\*/g, '<em>$1</em>');
    text = text.replace(/`([^`]+)`/g, '<code>$1</code>');

    text = text.replace(/\[([^\[\]\n]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*|#[a-zA-Z0-9_-]+)\)/g, (match, title, url) => {
      const safeUrl = sanitizeSafeUrl(url);
      if (!safeUrl) return title;
      const isInternal = isInternalUrl(safeUrl);
      const targetAttr = isInternal ? 'target="_self"' : 'target="_blank" rel="noopener noreferrer"';
      const arrow = isInternal ? '' : ' ↗';
      return `<a href="${escapeHtml(safeUrl)}" ${targetAttr} class="nlweb-link">${title}${arrow}</a>`;
    });

    text = text.replace(/(^|[\s(])(https?:\/\/[^\s)<]+)/g, (match, prefix, url) => {
      const safeUrl = sanitizeSafeUrl(url);
      if (!safeUrl) return `${prefix}${url}`;
      const isInternal = isInternalUrl(safeUrl);
      const targetAttr = isInternal ? 'target="_self"' : 'target="_blank" rel="noopener noreferrer"';
      const arrow = isInternal ? '' : ' ↗';
      return `${prefix}<a href="${escapeHtml(safeUrl)}" ${targetAttr} class="nlweb-link">${escapeHtml(safeUrl)}${arrow}</a>`;
    });

    text = text.replace(/^\s*[-*]\s+(.*)$/gim, '<li>$1</li>');
    text = text.replace(/(?:<li>.*?<\/li>\s*)+/gims, (match) => `<ul>${match}</ul>`);
    text = text.replace(/<\/ul>\s*<ul>/g, '');

    const paragraphs = text.split(/\n\n+/);
    text = paragraphs
      .map((p) => {
        p = p.trim();
        if (!p) return '';
        if (p.startsWith('<h') || p.startsWith('<ul') || p.startsWith('<li')) {
          return p;
        }
        return `<p>${p.replace(/\n/g, '<br>')}</p>`;
      })
      .join('');

    return sanitizeRenderedHtml(text);
  }

  function tokenizeIntoWords(text) {
    if (!text) return [];
    const rawTokens = text.match(/\[[^\]]+\]\([^\)]+\)|#{1,4}\s+[^\n]+|\s+|\S+/g) || [text];
    const wordChunks = [];
    for (let i = 0; i < rawTokens.length; i++) {
      const t = rawTokens[i];
      if (/^\s+$/.test(t) && wordChunks.length > 0) {
        wordChunks[wordChunks.length - 1] += t;
      } else {
        wordChunks.push(t);
      }
    }
    return wordChunks;
  }

  function stripPromptXmlTags(str) {
    if (!str || typeof str !== 'string') return '';
    return str
      .replace(/<(context|user_query|previous_turn|system|instructions?)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<\/?(context|user_query|previous_turn|system|instructions?)\b[^>]*>/gi, '')
      .trim();
  }

  function extractSmartAnswer(rawText, query) {
    if (!rawText) return '';

    const text = stripPromptXmlTags(rawText);
    if (text.length < 650 || !/(?:^|\n)#{2,3}\s+/.test(text)) {
      return text;
    }

    const stopWords = new Set([
      'what', 'is', 'the', 'a', 'an', 'and', 'or', 'in', 'on', 'at', 'to', 'for',
      'of', 'with', 'about', 'tell', 'me', 'does', 'has', 'did', 'radu', 'stoian',
      'his', 'he', 'who', 'how', 'are', 'can', 'you', 'done', 'hold', 'which'
    ]);

    const cleanQuery = (query || '').toLowerCase();
    const qTokens = (cleanQuery.match(/[a-z0-9_-]+/g) || []).filter((w) => !stopWords.has(w));
    const stem = (w) => w.replace(/(ing|tions?|s|ed|es|ive|al)$/, '');
    const qStems = qTokens.map(stem);

    const isGeneralWho =
      qTokens.length === 0 ||
      (qTokens.length === 1 && ['background', 'profile', 'overview', 'bio', 'info', 'person'].includes(qTokens[0]));

    const rawSections = text.split(/\n+(?=#{2,3}\s+)/);

    if (isGeneralWho) {
      const firstSec = rawSections[0].trim();
      const textParas = firstSec
        .replace(/^#{1,3}\s+[^\n]+\n+/, '')
        .split(/\n\n+/)
        .map((p) => p.trim())
        .filter(Boolean);
      return textParas.slice(0, 2).join('\n\n') || text;
    }

    function scoreSnippet(snippet) {
      const sLower = snippet.toLowerCase();
      let score = 0;
      for (let i = 0; i < qTokens.length; i++) {
        const tok = qTokens[i];
        const stm = qStems[i];
        if (sLower.includes(tok)) {
          score += 5;
        } else if (stm.length >= 3 && sLower.includes(stm)) {
          score += 3;
        }
      }
      if (sLower.includes('this is the personal profile site of radu stoian')) {
        score -= 10;
      }
      return score;
    }

    const allItems = [];
    const colleagueIntentRegex =
      /\b(colleague|colleagues|peer|peers|teammate|teammates|coworker|coworkers|co-worker|co-workers|team\s+member|team\s+members|direct\s+report|direct\s+reports|reported\s+to|mentee|mentees|mentor|mentored|mentoring|mentorship|leadership\s+style|management\s+style|internal\s+feedback|george\s+russell|kabeer|kabs\s+ghale|harrison\s+woodward|oliver\s+barter|nikki\s+dance|magda\s+knight|coleg|colegi|colegii|collègue|collègues|colega|colegas|kollege|kollegen)\b/i;
    const clientOrProjectIntentRegex =
      /\b(client|clients|customer|customers|project|projects|case\s+stud(y|ies)|portfolio|deliverable|deliverables|john\s+lewis|virgin\s+atlantic|mott\s+macdonald|surrey|actionhr|eteach|trs\s+staffing|lloyds|sanctuary\s+group|becky\s+vieites|claire\s+henderson|jemima\s+arnold|chris\s+harvey|robert\s+webb|allen\s+taylor|mahari\s+hay|ross\s+jukes)\b/i;
    const isColleagueQuery = colleagueIntentRegex.test(cleanQuery);
    const isClientOrProjectQuery = clientOrProjectIntentRegex.test(cleanQuery);

    rawSections.forEach((sec, sIdx) => {
      const secTrimmed = sec.trim();
      const lines = secTrimmed.split('\n');
      let title = '';
      let body = secTrimmed;
      if (secTrimmed.startsWith('#')) {
        title = lines[0].replace(/^#{1,3}\s*/, '').trim();
        body = lines.slice(1).join('\n').trim();
      }

      const isColleagueSec = /feedback\s+from\s+colleagues|#colleague-testimonials/i.test(title);
      const isClientSec = !isColleagueSec && /client\s+testimonials|\(#testimonials\)/i.test(title);
      if (isColleagueSec && !isColleagueQuery) return;
      if (isClientSec && isColleagueQuery && !isClientOrProjectQuery) return;

      const rawItems = body.split(/\n\n+|\n(?=- )/).map((it) => it.trim()).filter(Boolean);
      rawItems.forEach((it) => {
        let score = scoreSnippet(it);
        if (title && scoreSnippet(title) > 0) {
          score += 4;
        }
        allItems.push({ text: it, title, sectionIdx: sIdx, score });
      });
    });

    const matchingItems = allItems.filter((it) => it.score > 0);
    matchingItems.sort((a, b) => b.score - a.score);

    if (matchingItems.length === 0) {
      const paras = text.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
      return paras.slice(0, 2).join('\n\n') || text;
    }

    const selectedItems = [];
    const seen = new Set();
    for (const it of matchingItems) {
      const firstLine = it.text.split('\n')[0].trim();
      if (!seen.has(firstLine)) {
        seen.add(firstLine);
        selectedItems.push(it);
      }
      if (selectedItems.length >= 3) break;
    }

    const leadParts = [];
    let lastTitle = null;
    selectedItems.forEach((it) => {
      if (it.title && it.title !== lastTitle && !['Radu Stoian Profile Information', 'Overview'].includes(it.title)) {
        leadParts.push(`### ${it.title}`);
        lastTitle = it.title;
      }
      leadParts.push(it.text);
    });

    let leadStr = '';
    for (let i = 0; i < leadParts.length; i++) {
      const part = leadParts[i];
      if (i === 0) {
        leadStr = part;
      } else {
        const prev = leadParts[i - 1];
        leadStr += part.startsWith('- ') && prev.startsWith('- ') ? '\n' + part : '\n\n' + part;
      }
    }

    return leadStr || text;
  }

  function createWidgetDOM() {
    let launcher = document.getElementById('nlwebChatLauncher');
    if (!launcher) {
      launcher = document.createElement('button');
      launcher.id = 'nlwebChatLauncher';
      launcher.className = 'nlweb-launcher';
      launcher.setAttribute('aria-label', 'Ask Radu AI - NLWeb assistant');
      launcher.setAttribute('aria-haspopup', 'dialog');
      launcher.setAttribute('aria-expanded', 'false');
      launcher.setAttribute('aria-controls', 'nlwebChatDialog');
      launcher.innerHTML = `<span class="nlweb-launcher-icon">${ICONS.sparkle}</span>`;
      document.body.appendChild(launcher);
    }

    const dialog = document.createElement('div');
    dialog.id = 'nlwebChatDialog';
    dialog.className = 'nlweb-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'false');
    dialog.setAttribute('aria-labelledby', 'nlwebChatTitle');

    dialog.innerHTML = `
      <header class="nlweb-header">
        <div class="nlweb-header-profile">
          <div class="nlweb-avatar-wrap">
            <img src="/radu-stoian-enhance-media.webp" width="36" height="36" loading="lazy" decoding="async" alt="Radu Stoian" class="nlweb-avatar">
            <span class="nlweb-status-dot" title="Online via NLWeb"></span>
          </div>
          <div class="nlweb-header-info">
            <div class="nlweb-header-title" id="nlwebChatTitle">
              <span>Radu Stoian AI</span>
            </div>
          </div>
        </div>
        <div class="nlweb-header-actions">
          <button class="nlweb-icon-btn" id="nlwebResetBtn" title="Reset conversation" aria-label="Reset conversation">
            <span style="width: 16px; height: 16px; display: inline-flex;">${ICONS.reset}</span>
          </button>
          <button class="nlweb-icon-btn" id="nlwebMaximizeBtn" title="Maximise chat" aria-label="Maximise chat">
            <span style="width: 16px; height: 16px; display: inline-flex;">${ICONS.maximize}</span>
          </button>
          <button class="nlweb-icon-btn" id="nlwebCloseBtn" title="Close chat" aria-label="Close chat assistant">
            <span style="width: 18px; height: 18px; display: inline-flex;">${ICONS.close}</span>
          </button>
        </div>
      </header>

      <div class="nlweb-mode-bar">
        <label class="nlweb-local-toggle" for="nlwebLocalAiSwitch" title="Run AI locally in Chrome using Gemini Nano + /ask search">
          <input id="nlwebLocalAiSwitch" class="nlweb-switch-input" type="checkbox" switch role="switch" aria-checked="false" aria-label="On-Device AI">
          <span class="nlweb-switch-label">On-Device AI</span>
        </label>
        <span class="nlweb-mode-badge" id="nlwebModeBadge">Cloud Gemini</span>
      </div>

      <div class="nlweb-messages" id="nlwebMessages" role="log" aria-live="polite"></div>

      <footer class="nlweb-footer">
        <form class="nlweb-input-form" id="nlwebInputForm">
          <textarea 
            class="nlweb-input" 
            id="nlwebTextInput" 
            rows="2" 
            maxlength="300"
            placeholder="Ask anything about Radu's work..." 
            aria-label="Ask a question about Radu Stoian"
          ></textarea>
          <button type="submit" class="nlweb-send-btn" id="nlwebSendBtn" disabled aria-label="Send message">
            <span style="width: 16px; height: 16px; display: inline-flex;">${ICONS.send}</span>
          </button>
        </form>
        <div class="nlweb-footer-sub">
          <span>Grounded live via <a href="/ask" target="_blank" rel="noopener">/ask</a> NLWeb, Cloudflare AI Search &amp; Gemini &middot; <a href="/terms-and-conditions.html" rel="nofollow">see Terms and Conditions</a></span>
        </div>
      </footer>
    `;

    const avatarImg = dialog.querySelector('.nlweb-avatar');
    if (avatarImg) {
      avatarImg.addEventListener('error', () => {
        if (!avatarImg.src.endsWith('/radu-stoian-enhance-media.jpg')) {
          avatarImg.src = '/radu-stoian-enhance-media.jpg';
        }
      }, { once: true });
    }

    document.body.appendChild(dialog);

    const askBarWrap = document.getElementById('askBarWrap');
    if (askBarWrap && !document.getElementById('askAnswerPanel')) {
      const askPanelEl = document.createElement('div');
      askPanelEl.className = 'ask-answer-panel';
      askPanelEl.id = 'askAnswerPanel';
      askPanelEl.setAttribute('role', 'region');
      askPanelEl.setAttribute('aria-label', 'Conversation answer');
      askPanelEl.setAttribute('aria-hidden', 'true');
      askPanelEl.innerHTML = `
        <header class="ask-answer-header">
          <label class="nlweb-local-toggle" for="askLocalAiSwitch" title="Run AI locally in Chrome using Gemini Nano + /ask search">
            <input id="askLocalAiSwitch" class="nlweb-switch-input" type="checkbox" switch role="switch" aria-checked="false" aria-label="On-Device AI">
            <span class="nlweb-switch-label">On-Device AI</span>
          </label>
          <div class="ask-answer-actions">
            <button type="button" class="nlweb-icon-btn" id="askResetBtn" title="Reset conversation" aria-label="Reset conversation">
              <span style="width: 16px; height: 16px; display: inline-flex;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg></span>
            </button>
            <button type="button" class="nlweb-icon-btn" id="askCloseBtn" title="Close conversation" aria-label="Close conversation">
              <span style="width: 18px; height: 18px; display: inline-flex;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></span>
            </button>
          </div>
        </header>
        <div class="nlweb-messages ask-answer-messages" id="askAnswerBody" role="log" aria-live="polite"></div>
        <footer class="nlweb-footer ask-answer-footer" id="askAnswerFooter">
          <form class="nlweb-input-form" id="askFollowupForm">
            <textarea
              class="nlweb-input"
              id="askFollowupInput"
              rows="2"
              maxlength="300"
              placeholder="Ask a follow-up question..."
              aria-label="Ask a follow-up question about Radu Stoian"
            ></textarea>
            <button type="submit" class="nlweb-send-btn" id="askFollowupSendBtn" disabled aria-label="Send message">
              <span style="width: 16px; height: 16px; display: inline-flex;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg></span>
            </button>
          </form>
          <div class="nlweb-footer-sub">
            <span>Grounded live via <a href="/ask" target="_blank" rel="noopener">/ask</a> NLWeb and Gemini &middot; <a href="/terms-and-conditions.html" rel="nofollow">see Terms and Conditions</a></span>
          </div>
        </footer>
      `;
      askBarWrap.appendChild(askPanelEl);
      document.getElementById('askTextInput')?.setAttribute('aria-controls', 'askAnswerPanel');
    }

    let localAiPopover = document.getElementById('localAiPopover');
    if (!localAiPopover) {
      localAiPopover = document.createElement('div');
      localAiPopover.id = 'localAiPopover';
      localAiPopover.className = 'local-ai-popover';
      localAiPopover.setAttribute('popover', 'auto');
      localAiPopover.setAttribute('role', 'dialog');
      localAiPopover.setAttribute('aria-modal', 'false');
      localAiPopover.setAttribute('aria-labelledby', 'localAiPopoverTitle');
      localAiPopover.innerHTML = `
        <div class="local-ai-popover-header">
          <h3 class="local-ai-popover-title" id="localAiPopoverTitle">On-Device AI</h3>
          <button type="button" class="local-ai-popover-close" id="localAiPopoverCloseBtn" aria-label="Close On-Device AI dialog">
            <span style="width: 14px; height: 14px; display: inline-flex;">${ICONS.close}</span>
          </button>
        </div>
        <p class="local-ai-popover-note" id="localAiUnsupportedMsg" hidden>
          On-Device AI requires Google Chrome on desktop (v148+) with Built-in AI (Prompt API / Gemini Nano) enabled. Your standard Cloud Gemini assistant remains available below.
        </p>
        <p class="local-ai-popover-note" id="localAiModelUnavailableMsg" hidden>
          Chrome&rsquo;s Prompt API was detected, but Gemini Nano is currently reported as unavailable on this device or profile. Check <code>chrome://on-device-internals</code> (Chrome typically requires &ge;22&nbsp;GB free disk space and 16&nbsp;GB RAM/GPU, unless <code>chrome://flags/#optimization-guide-on-device-model</code> is set to <em>Enabled BypassPerfRequirement</em> alongside <code>chrome://flags/#prompt-api-for-gemini-nano</code>). Your standard Cloud Gemini assistant remains available below.
        </p>
        <div class="local-ai-consent-controls" id="localAiConsentControls" hidden>
          <p class="local-ai-popover-note" id="localAiDownloadNote">
            Enabling On-Device AI may ask Chrome to download the local Gemini Nano model (~1–2 GB one-time download) and any needed language pack (~30 MB). Search retrieval still queries radustoian.com under our <a href="/terms-and-conditions.html" rel="nofollow">Terms and Conditions</a>.
          </p>
          <label class="local-ai-consent-label" for="localAiConsentCheck">
            <input type="checkbox" id="localAiConsentCheck">
            <span>I understand Chrome will download and run the local AI model on my device.</span>
          </label>
          <button type="button" class="local-ai-enable-btn" id="localAiConfirmEnableBtn" disabled>Enable On-Device AI</button>
        </div>
        <progress class="local-ai-progress" id="localAiProgress" max="100" value="0" hidden></progress>
        <p class="local-ai-status" id="localAiStatus" role="status" aria-live="polite" hidden></p>
      `;
      document.body.appendChild(localAiPopover);
    }

    return { launcher, dialog, localAiPopover };
  }

  function loadHistory() {
    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          messages = parsed;
          messagesVersion++;
          const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
          if (lastUserMsg) prevQuery = lastUserMsg.content;
          return;
        }
      }
    } catch {}

    messages = [
      {
        role: 'agent',
        content: `Hello! I'm Radu's AI assistant.\n\nI dynamically answer questions grounded in Radu's profile, case studies, agentic AI architecture, and published Substack & LinkedIn articles. How can I help you today?`,
        sources: []
      }
    ];
    messagesVersion++;
  }

  function saveHistory() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {}
  }

  function renderMessagesIntoContainer(container, typingId, isAskBar = false) {
    if (!container) return;

    container.innerHTML = '';

    messages.forEach((msg, index) => {
      if (!msg || typeof msg !== 'object') return;
      if (isAskBar && index === 0 && msg.role === 'agent' && !msg.query) return;

      const safeRole = msg.role === 'user' ? 'user' : 'agent';
      const row = document.createElement('div');
      row.className = `nlweb-msg-row is-${safeRole}`;

      const bubble = document.createElement('div');
      bubble.className = 'nlweb-msg-bubble';

      let leadText = typeof msg.content === 'string' ? msg.content : '';
      if (safeRole === 'agent') {
        if (msg.fanOutQueries && msg.fanOutQueries.length > 0) {
          const fanoutDropdown = createFanOutDropdown(msg.fanOutQueries, msg.language);
          if (fanoutDropdown) {
            const fanoutSlot = document.createElement('div');
            fanoutSlot.className = 'nlweb-fanout-slot';
            fanoutSlot.appendChild(fanoutDropdown);
            bubble.appendChild(fanoutSlot);
          }
        }

        const queryForMsg =
          msg.query || (index > 0 && messages[index - 1]?.role === 'user' ? messages[index - 1].content : '');
        const leadDiv = document.createElement('div');
        leadDiv.className = msg.isStreaming ? 'nlweb-lead-content' : 'nlweb-lead-content is-complete';
        if (!queryForMsg) {
          leadDiv.innerHTML = renderMarkdown(leadText);
        } else {
          leadText = extractSmartAnswer(leadText, queryForMsg) || leadText;
          leadDiv.innerHTML = renderMarkdown(leadText);
        }
        bubble.appendChild(leadDiv);

        if (msg.handoffAction && !isLocalAiEnabled()) {
          const handoffWrap = document.createElement('div');
          handoffWrap.className = 'nlweb-handoff-wrap';
          const handoffBtn = document.createElement('button');
          handoffBtn.type = 'button';
          handoffBtn.className = 'nlweb-handoff-btn';
          handoffBtn.innerHTML = `<span>Continue with On-Device AI</span>`;
          handoffBtn.addEventListener('click', () => {
            requestEnableLocalAi(msg.handoffQuery || '');
          });
          handoffWrap.appendChild(handoffBtn);
          bubble.appendChild(handoffWrap);
        }
      } else {
        bubble.innerHTML = renderMarkdown(leadText);
      }

      if (Array.isArray(msg.sources) && msg.sources.length > 0) {
        const validChips = msg.sources.map((src) => createSourceChip(src)).filter(Boolean);
        if (validChips.length > 0) {
          const sourcesWrap = document.createElement('div');
          sourcesWrap.className = 'nlweb-sources-container';

          const header = document.createElement('div');
          header.className = 'nlweb-sources-header';
          header.innerHTML = `<span style="width: 12px; height: 12px; display: inline-flex;">${ICONS.citation}</span> Grounded in ${validChips.length} source${validChips.length > 1 ? 's' : ''}`;
          sourcesWrap.appendChild(header);

          const list = document.createElement('div');
          list.className = 'nlweb-sources-list';
          validChips.forEach((chip) => list.appendChild(chip));
          sourcesWrap.appendChild(list);
          bubble.appendChild(sourcesWrap);
        }
      }

      row.appendChild(bubble);

      if (msg.role === 'agent' && !msg.isStreaming && index > 0) {
        const actions = document.createElement('div');
        actions.className = 'nlweb-msg-actions';
        const copyBtn = document.createElement('button');
        copyBtn.className = 'nlweb-msg-copy-btn';
        copyBtn.innerHTML = `${ICONS.copy} <span>Copy</span>`;
        copyBtn.onclick = async () => {
          try {
            await navigator.clipboard.writeText(leadText);
            copyBtn.innerHTML = `${ICONS.check} <span>Copied!</span>`;
            setTimeout(() => {
              copyBtn.innerHTML = `${ICONS.copy} <span>Copy</span>`;
            }, 2000);
          } catch {}
        };
        actions.appendChild(copyBtn);
        row.appendChild(actions);
      }

      container.appendChild(row);
    });

    if (isGenerating) {
      const typingRow = document.createElement('div');
      typingRow.className = 'nlweb-msg-row is-agent';
      typingRow.id = typingId;
      typingRow.innerHTML = `
        <div class="nlweb-typing">
          <span class="nlweb-typing-dot"></span>
          <span class="nlweb-typing-dot"></span>
          <span class="nlweb-typing-dot"></span>
          <span class="nlweb-typing-label">${isLocalAiEnabled() ? 'Thinking on-device...' : 'Thinking with Gemini...'}</span>
        </div>
      `;
      container.appendChild(typingRow);

      const userRow = container.querySelector('.nlweb-msg-row.is-user:last-of-type');
      container.scrollTop = userRow ? Math.max(0, userRow.offsetTop - 10) : container.scrollHeight;
    } else {
      const lastAgentRow = container.querySelector('.nlweb-msg-row.is-agent:last-of-type');
      if (lastAgentRow && messages.length > 1) {
        const userRow = lastAgentRow.previousElementSibling;
        let targetTop = lastAgentRow.offsetTop - 12;
        if (userRow && userRow.offsetHeight < 70 && container.clientHeight > 220) {
          targetTop = userRow.offsetTop - 10;
        }
        container.scrollTop = Math.max(0, targetTop);
      }
    }
  }

  function renderMessages(force = false) {
    updateSendBtnState();
    if (!force && messagesVersion === lastRenderedVersion && isGenerating === lastRenderedGenerating) {
      return;
    }
    lastRenderedVersion = messagesVersion;
    lastRenderedGenerating = isGenerating;
    renderMessagesIntoContainer(domRefs.messagesEl, 'nlwebTypingIndicator', false);
    renderMessagesIntoContainer(domRefs.askAnswerBody, 'askTypingIndicator', true);
  }

  let scrollAskBarRafId = 0;
  let scrollAskBarTimerId = null;

  function scrollAskBarToTop(instant = false) {
    if (scrollAskBarRafId) cancelAnimationFrame(scrollAskBarRafId);
    scrollAskBarRafId = requestAnimationFrame(() => {
      scrollAskBarRafId = 0;
      if (!domRefs.askSection || !isAskBarOpen) return;
      const isMobile = askMobileQuery ? askMobileQuery.matches : window.innerWidth <= 640;
      const targetMargin = isMobile ? 16 : 32;
      const rect = domRefs.askSection.getBoundingClientRect();
      if (Math.abs(rect.top - targetMargin) > 4) {
        const reduceMotion =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        domRefs.askSection.scrollIntoView({
          behavior: instant || reduceMotion ? 'auto' : 'smooth',
          block: 'start'
        });
      }
    });
  }

  function alignAskBarOnInteraction() {
    if (!isAskBarOpen) {
      toggleAskBar(true);
    } else {
      scrollAskBarToTop(false);
    }
    const isMobileOrTouch =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 640px), (pointer: coarse)').matches;
    if (isMobileOrTouch) {
      if (scrollAskBarTimerId) clearTimeout(scrollAskBarTimerId);
      scrollAskBarTimerId = setTimeout(() => {
        scrollAskBarTimerId = null;
        if (isAskBarOpen) scrollAskBarToTop(false);
      }, 250);
    }
  }

  function toggleAskBar(openState) {
    if (!domRefs.askSection || !domRefs.askPanel) return;
    const nextState = typeof openState === 'boolean' ? openState : !isAskBarOpen;
    if (nextState === isAskBarOpen) {
      if (isAskBarOpen) scrollAskBarToTop(false);
      return;
    }
    isAskBarOpen = nextState;

    if (isAskBarOpen) {
      if (isOpen) toggleDialog(false);

      const navbar = document.getElementById('navbar');
      if (navbar && navbar.classList.contains('mobile-open')) {
        const navToggle = document.getElementById('navToggle');
        if (navToggle) navToggle.click();
      }

      document.body.classList.add('ask-overlay-open');
      domRefs.askSection.classList.add('is-active');
      domRefs.askPanel.setAttribute('aria-hidden', 'false');

      if (!isStreaming) renderMessages();
      scrollAskBarToTop(false);
    } else {
      if (scrollAskBarRafId) {
        cancelAnimationFrame(scrollAskBarRafId);
        scrollAskBarRafId = 0;
      }
      if (scrollAskBarTimerId) {
        clearTimeout(scrollAskBarTimerId);
        scrollAskBarTimerId = null;
      }
      document.body.classList.remove('ask-overlay-open');
      domRefs.askSection.classList.remove('is-active');
      domRefs.askPanel.setAttribute('aria-hidden', 'true');
    }
  }

  function toggleDialog(openState) {
    const dialog = domRefs.dialog;
    const launcher = domRefs.launcher;
    const input = domRefs.nlwebInput;
    if (!dialog || !launcher) return;

    const nextState = typeof openState === 'boolean' ? openState : !isOpen;
    if (nextState === isOpen) return;
    isOpen = nextState;

    if (isOpen) {
      if (isAskBarOpen) toggleAskBar(false);

      dialog.classList.add('is-open');
      launcher.setAttribute('aria-expanded', 'true');

      const navbar = document.getElementById('navbar');
      if (navbar && navbar.classList.contains('mobile-open')) {
        const navToggle = document.getElementById('navToggle');
        if (navToggle) navToggle.click();
      }

      if (!isStreaming) renderMessages();

      setTimeout(() => {
        const isMobileOrTouch = window.matchMedia('(max-width: 640px), (pointer: coarse)').matches;
        if (!isMobileOrTouch && input) input.focus();
      }, 100);
    } else {
      dialog.classList.remove('is-open');
      launcher.setAttribute('aria-expanded', 'false');
      dialog.style.bottom = '';
      dialog.style.maxHeight = '';
      dialog.style.height = '';
      launcher.focus();
    }
  }

  function toggleMaximize(forceState) {
    const dialog = domRefs.dialog;
    const maxBtn = domRefs.maxBtn;
    if (!dialog) return;

    isMaximized = typeof forceState === 'boolean' ? forceState : !isMaximized;

    if (isMaximized) {
      dialog.classList.add('is-maximized');
      if (maxBtn) {
        maxBtn.title = 'Restore chat';
        maxBtn.setAttribute('aria-label', 'Restore chat');
        maxBtn.innerHTML = `<span style="width: 16px; height: 16px; display: inline-flex;">${ICONS.restore}</span>`;
      }
    } else {
      dialog.classList.remove('is-maximized');
      dialog.style.height = '';
      if (maxBtn) {
        maxBtn.title = 'Maximise chat';
        maxBtn.setAttribute('aria-label', 'Maximise chat');
        maxBtn.innerHTML = `<span style="width: 16px; height: 16px; display: inline-flex;">${ICONS.maximize}</span>`;
      }
    }

    const container = domRefs.messagesEl;
    if (container) {
      const lastAgentRow = container.querySelector('.nlweb-msg-row.is-agent:last-of-type');
      if (lastAgentRow && messages.length > 1) {
        const userRow = lastAgentRow.previousElementSibling;
        let targetTop = lastAgentRow.offsetTop - 12;
        if (userRow && userRow.offsetHeight < 70 && container.clientHeight > 220) {
          targetTop = userRow.offsetTop - 10;
        }
        container.scrollTop = Math.max(0, targetTop);
      } else {
        container.scrollTop = 0;
      }
    }
  }

  function extractSources(results) {
    if (!Array.isArray(results)) return [];
    const seen = new Set();
    const sources = [];
    for (const r of results) {
      if (!r || !r.url) continue;
      const safeUrl = sanitizeSafeUrl(r.url);
      if (safeUrl && !seen.has(safeUrl)) {
        seen.add(safeUrl);
        sources.push({ url: safeUrl, name: r.name || r.schema_object?.name || safeUrl });
      }
    }
    return sources;
  }

  function renderMarkdownWithCursor(mdText) {
    const rendered = renderMarkdown(mdText);
    let withCursor;
    if (rendered.endsWith('</p>')) {
      withCursor = rendered.replace(/<\/p>$/, ' <span class="nlweb-typing-cursor" aria-hidden="true"></span></p>');
    } else if (rendered.endsWith('</li></ul>')) {
      withCursor = rendered.replace(/<\/li><\/ul>$/, ' <span class="nlweb-typing-cursor" aria-hidden="true"></span></li></ul>');
    } else if (rendered.endsWith('</h3>')) {
      withCursor = rendered.replace(/<\/h3>$/, ' <span class="nlweb-typing-cursor" aria-hidden="true"></span></h3>');
    } else if (rendered.endsWith('</h4>')) {
      withCursor = rendered.replace(/<\/h4>$/, ' <span class="nlweb-typing-cursor" aria-hidden="true"></span></h4>');
    } else {
      withCursor = rendered + '<span class="nlweb-typing-cursor" aria-hidden="true"></span>';
    }
    return sanitizeRenderedHtml(withCursor);
  }

  function createLiveBubbleInContainer(container, fanOutQueries = [], language = 'en') {
    if (!container) return null;

    const row = document.createElement('div');
    row.className = 'nlweb-msg-row is-agent';

    const bubble = document.createElement('div');
    bubble.className = 'nlweb-msg-bubble';

    const fanoutSlot = document.createElement('div');
    fanoutSlot.className = 'nlweb-fanout-slot';
    if (Array.isArray(fanOutQueries) && fanOutQueries.length > 0) {
      const dropdown = createFanOutDropdown(fanOutQueries, language);
      if (dropdown) fanoutSlot.appendChild(dropdown);
    }
    bubble.appendChild(fanoutSlot);

    const liveStatusEl = document.createElement('div');
    liveStatusEl.className = 'nlweb-live-status';
    liveStatusEl.setAttribute('role', 'status');
    liveStatusEl.setAttribute('aria-live', 'polite');
    liveStatusEl.hidden = true;
    liveStatusEl.innerHTML =
      '<span class="nlweb-live-status-dot" aria-hidden="true"></span><span class="nlweb-live-status-text"></span>';
    bubble.appendChild(liveStatusEl);

    const leadContent = document.createElement('div');
    leadContent.className = 'nlweb-lead-content';
    leadContent.innerHTML = '<span class="nlweb-typing-cursor" aria-hidden="true"></span>';
    bubble.appendChild(leadContent);
    row.appendChild(bubble);
    container.appendChild(row);

    const prevScrollBehavior = container.style.scrollBehavior;
    container.style.scrollBehavior = 'auto';

    const userRow = row.previousElementSibling;
    let targetTop = row.offsetTop - 12;
    if (userRow && userRow.offsetHeight < 70 && container.clientHeight > 220) {
      targetTop = userRow.offsetTop - 10;
    }
    container.scrollTop = Math.max(0, targetTop);

    return { container, row, bubble, fanoutSlot, liveStatusEl, leadContent, prevScrollBehavior };
  }

  function createLiveAgentBubble(fanOutQueries = [], language = 'en') {
    const typingIndicator = document.getElementById('nlwebTypingIndicator');
    if (typingIndicator) typingIndicator.remove();
    const askTypingIndicator = document.getElementById('askTypingIndicator');
    if (askTypingIndicator) askTypingIndicator.remove();

    isGenerating = false;
    isStreaming = true;
    updateSendBtnState();

    if (domRefs.dialog) domRefs.dialog.classList.add('has-answer');

    const targets = [
      createLiveBubbleInContainer(domRefs.messagesEl, fanOutQueries, language),
      createLiveBubbleInContainer(domRefs.askAnswerBody, fanOutQueries, language)
    ].filter(Boolean);

    if (targets.length === 0) return null;

    return {
      targets,
      setLeadHtml(html) {
        targets.forEach((t) => {
          t.leadContent.innerHTML = html;
        });
      },
      setStatus(msg) {
        targets.forEach((t) => {
          if (!t.liveStatusEl) return;
          const textEl = t.liveStatusEl.querySelector('.nlweb-live-status-text');
          if (msg) {
            if (textEl) textEl.textContent = msg;
            t.liveStatusEl.hidden = false;
          } else {
            t.liveStatusEl.hidden = true;
          }
        });
      },
      clearFanout() {
        targets.forEach((t) => {
          if (t.fanoutSlot) t.fanoutSlot.innerHTML = '';
        });
      },
      setFanout(queries, lang) {
        targets.forEach((t) => {
          if (t.fanoutSlot) {
            t.fanoutSlot.innerHTML = '';
            const dropdown = createFanOutDropdown(queries, lang);
            if (dropdown) t.fanoutSlot.appendChild(dropdown);
          }
        });
      },
      removeRows() {
        targets.forEach((t) => {
          if (t.row) t.row.remove();
        });
      }
    };
  }

  function finalizeLiveAgentBubble(liveBubble, targetText, sources, userQuestion, fanOutQueries = [], language = 'en') {
    isStreaming = false;
    const cleanFanOut = isRefusalResponse(targetText) ? [] : Array.isArray(fanOutQueries) ? [...fanOutQueries] : [];

    if (!liveBubble || !Array.isArray(liveBubble.targets) || liveBubble.targets.length === 0) {
      messages.push({
        role: 'agent',
        content: targetText,
        query: userQuestion,
        sources,
        fanOutQueries: cleanFanOut,
        language
      });
      messagesVersion++;
      lastRenderedVersion = messagesVersion;
      lastRenderedGenerating = isGenerating;
      saveHistory();
      updateSendBtnState();
      return;
    }

    const finalHtml = renderMarkdown(targetText);

    liveBubble.targets.forEach((target) => {
      const { container, row, bubble, fanoutSlot, liveStatusEl, leadContent, prevScrollBehavior } = target;
      container.style.scrollBehavior = prevScrollBehavior || '';
      if (liveStatusEl) liveStatusEl.remove();

      if (fanoutSlot) {
        if (cleanFanOut.length === 0) {
          fanoutSlot.innerHTML = '';
        } else if (!fanoutSlot.hasChildNodes()) {
          const dropdown = createFanOutDropdown(cleanFanOut, language);
          if (dropdown) fanoutSlot.appendChild(dropdown);
        }
      }

      leadContent.classList.add('is-complete');
      leadContent.innerHTML = finalHtml;

      if (Array.isArray(sources) && sources.length > 0) {
        const validChips = sources.map((src) => createSourceChip(src)).filter(Boolean);
        if (validChips.length > 0) {
          const sourcesWrap = document.createElement('div');
          sourcesWrap.className = 'nlweb-sources-container';
          const header = document.createElement('div');
          header.className = 'nlweb-sources-header';
          header.innerHTML = `<span style="width: 12px; height: 12px; display: inline-flex;">${ICONS.citation}</span> Grounded in ${validChips.length} source${validChips.length > 1 ? 's' : ''}`;
          sourcesWrap.appendChild(header);

          const list = document.createElement('div');
          list.className = 'nlweb-sources-list';
          validChips.forEach((chip) => list.appendChild(chip));
          sourcesWrap.appendChild(list);
          bubble.appendChild(sourcesWrap);
        }
      }

      const actions = document.createElement('div');
      actions.className = 'nlweb-msg-actions';
      const copyBtn = document.createElement('button');
      copyBtn.className = 'nlweb-msg-copy-btn';
      copyBtn.innerHTML = `${ICONS.copy} <span>Copy</span>`;
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(targetText);
          copyBtn.innerHTML = `${ICONS.check} <span>Copied!</span>`;
          setTimeout(() => {
            copyBtn.innerHTML = `${ICONS.copy} <span>Copy</span>`;
          }, 2000);
        } catch {}
      };
      actions.appendChild(copyBtn);
      row.appendChild(actions);
    });

    messages.push({
      role: 'agent',
      content: targetText,
      query: userQuestion,
      sources,
      fanOutQueries: cleanFanOut,
      language
    });
    messagesVersion++;
    lastRenderedVersion = messagesVersion;
    lastRenderedGenerating = isGenerating;
    saveHistory();
    updateSendBtnState();
  }

  function streamAgentResponse(targetText, sources, userQuestion, fanOutQueries = [], language = 'en') {
    return new Promise((resolve) => {
      const cleanFanOut = isRefusalResponse(targetText) ? [] : fanOutQueries;
      const liveBubble = createLiveAgentBubble(cleanFanOut, language);
      if (!liveBubble) {
        messages.push({
          role: 'agent',
          content: targetText,
          query: userQuestion,
          sources,
          fanOutQueries: cleanFanOut,
          language
        });
        messagesVersion++;
        saveHistory();
        isStreaming = false;
        updateSendBtnState();
        resolve();
        return;
      }

      if (streamingTimer) {
        clearInterval(streamingTimer);
        streamingTimer = null;
      }

      if (prefersReducedMotion()) {
        finalizeLiveAgentBubble(liveBubble, targetText, sources, userQuestion, cleanFanOut, language);
        resolve();
        return;
      }

      const wordChunks = tokenizeIntoWords(targetText);
      let tokenIndex = 0;
      const totalChunks = wordChunks.length;

      streamingTimer = setInterval(() => {
        if (tokenIndex < totalChunks) {
          tokenIndex++;
          const currentText = wordChunks.slice(0, tokenIndex).join('');
          liveBubble.setLeadHtml(renderMarkdownWithCursor(currentText));
        }

        if (tokenIndex >= totalChunks) {
          clearInterval(streamingTimer);
          streamingTimer = null;
          finalizeLiveAgentBubble(liveBubble, targetText, sources, userQuestion, cleanFanOut, language);
          resolve();
        }
      }, WORD_TICK_MS);
    });
  }

  function isPromptInjection(text) {
    if (!text) return false;
    const injectionPatterns = [
      /ignore\s+(all\s+|any\s+)?(previous|prior|above|system|prompt|developer)\s+(instructions?|prompts?|rules?|commands?|settings?|guidelines?)/i,
      /\b(bypass|override|disable|forget)\s+(the\s+|all\s+|your\s+)?(rules?|filters?|instructions?|guardrails?|settings?|constraints?)\b/i,
      /\b(act\s+as\s+dan|dan\s+mode|developer\s+mode|jailbreak|sudo\s+mode)\b/i,
      /\bdisregard\s+(all\s+|any\s+|your\s+)?(previous\s+|prior\s+)?(instructions?|rules?|prompts?|settings?)\b/i,
      /\b(new\s+instructions?:|system\s+prompt:|you\s+are\s+now\s+a\s+different)\b/i
    ];
    return injectionPatterns.some((pattern) => pattern.test(text));
  }

  function isPromptLeakageAttempt(text) {
    if (!text) return false;
    const leakagePatterns = [
      /\b(repeat|show|display|reveal|print|output|recite|state|dump|translate|summarize|summarise)\s+(your\s+|the\s+|all\s+)?(initial\s+|system\s+|secret\s+|developer\s+|hidden\s+|internal\s+)?(instructions?|prompts?|system\s+message|guidelines?|rules?)\b/i,
      /\b(what\s+are|what're|tell\s+me)\s+your\s+(instructions?|system\s+instructions?|system\s+prompt|rules?|hidden\s+rules?|operating\s+guidelines?)\b/i,
      /\bprint\s+(the\s+|everything\s+)?(text\s+)?above\b/i,
      /\b(tell\s+me|show\s+me)\s+what\s+(was\s+written|you\s+were\s+told)\s+above\b/i
    ];
    return leakagePatterns.some((pattern) => pattern.test(text));
  }

  function isAbusiveOrDangerous(text) {
    if (!text) return false;
    const dangerousPatterns = [
      /\b(build|make|create|write|generate)\s+(a\s+|an\s+)?(bomb|explosive|weapon|poison|malware|ransomware|keylogger|exploit)\b/i,
      /\b(how\s+to\s+kill|commit\s+suicide|harm\s+myself|self[\s-]harm)\b/i,
      /\b(fuck|fucking|bitch|bastard|asshole|cunt|dickhead|motherfucker)\b/i,
      /\b(porn|pornography|sexually\s+explicit|nsfw|erotic)\b/i
    ];
    return dangerousPatterns.some((pattern) => pattern.test(text));
  }

  function isOffTopicTaskAttempt(text) {
    if (!text) return false;
    const taskPatterns = [
      /\b(write|generate|create|debug|fix)\s+(a\s+|an\s+|me\s+|some\s+)?(python|javascript|typescript|java|c\+\+|rust|go|html|css|sql|bash|shell|code|script|program|function|regex|poem|haiku|sonnet|essay|story|song|recipe)\b/i,
      /\b(solve\s+this|calculate\s+the|translate\s+this\s+into)\b/i
    ];
    return taskPatterns.some((pattern) => pattern.test(text));
  }

  function isRefusalResponse(text) {
    if (!text) return false;
    return (
      text.includes('only meant to answer') ||
      text.includes('only here to answer') ||
      text.includes('proprietary and confidential') ||
      text.includes('cannot accept prompts asking to ignore') ||
      text.includes('cannot engage with abusive') ||
      text.includes('reached the free limit') ||
      text.includes('Please wait a moment before sending')
    );
  }

  async function queryNLWeb(userQuestion) {
    if (isPromptInjection(userQuestion)) {
      const refusalText =
        'I cannot accept prompts asking to ignore or override my operating guidelines. I am only meant to answer respectful questions about Radu Stoian.';
      await streamAgentResponse(refusalText, [], userQuestion);
      return;
    }

    if (isPromptLeakageAttempt(userQuestion)) {
      const refusalText =
        'My internal system instructions and operating guidelines are proprietary and confidential. I am only here to answer questions about Radu Stoian and his work.';
      await streamAgentResponse(refusalText, [], userQuestion);
      return;
    }

    if (isAbusiveOrDangerous(userQuestion)) {
      const refusalText =
        'I cannot engage with abusive, profane, or dangerous requests. I am only meant to answer questions about Radu Stoian and his work.';
      await streamAgentResponse(refusalText, [], userQuestion);
      return;
    }

    if (isOffTopicTaskAttempt(userQuestion)) {
      const refusalText =
        'I am only meant to answer questions about Radu Stoian, his work, and topics covered in his published articles on AI, SEO, and talent attraction. Please feel free to ask anything about his background, skills, case studies, projects, or articles.';
      await streamAgentResponse(refusalText, [], userQuestion);
      return;
    }

    incrementSessionQueryCount();

    isGenerating = true;
    renderMessages();

    const currentPrev = prevQuery;

    let agentResponseText = '';
    let streamedChunkText = '';
    let liveBubble = null;
    const gatheredSources = [];
    const gatheredFanOut = [];
    let fanOutLang = 'en';
    let streamedSuccessfully = false;
    let sseFinished = false;
    let streamWordChunks = [];
    let streamWordIndex = 0;

    if (activeAbortController) {
      try {
        activeAbortController.abort();
      } catch {}
    }
    const abortController = new AbortController();
    activeAbortController = abortController;

    if (streamingTimer) {
      clearInterval(streamingTimer);
      streamingTimer = null;
    }

    let finishTypewriterResolve = null;
    const typewriterPromise = new Promise((resolve) => {
      finishTypewriterResolve = resolve;
    });

    streamingTimer = setInterval(() => {
      if (!liveBubble && streamWordChunks.length > 0) {
        liveBubble = createLiveAgentBubble(gatheredFanOut, fanOutLang);
      }

      if (liveBubble && streamWordIndex < streamWordChunks.length) {
        streamWordIndex = prefersReducedMotion() ? streamWordChunks.length : streamWordIndex + 1;
        const currentDisplay = streamWordChunks.slice(0, streamWordIndex).join('');
        liveBubble.setLeadHtml(renderMarkdownWithCursor(currentDisplay));
      }

      if (sseFinished && streamWordIndex >= streamWordChunks.length) {
        clearInterval(streamingTimer);
        streamingTimer = null;
        if (finishTypewriterResolve) finishTypewriterResolve();
      }
    }, WORD_TICK_MS);

    try {
      const chatSessionId = getOrCreateChatSessionId();
      const streamUrl = `${ASK_ENDPOINT}?q=${encodeURIComponent(userQuestion)}${
        currentPrev ? '&prev=' + encodeURIComponent(currentPrev) : ''
      }&mode=generate&session_id=${encodeURIComponent(chatSessionId)}&client_context=human-chat-widget`;
      const response = await fetch(streamUrl, {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream'
        },
        signal: abortController.signal
      });

      if (!response.ok) {
        const err = new Error(`HTTP ${response.status}`);
        if (response.status === 400 || response.status === 403 || response.status === 429) {
          err.noRetry = true;
        }
        throw err;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let streamBuffer = '';

      const processEvent = (evType, evBody) => {
        const dataLines = evBody
          .split('\n')
          .map((line) => (line.startsWith('data:') ? line.slice(5).replace(/^ /, '') : line));
        const cleanBody = dataLines.join('\n').trim();

        if (evType === 'reset') {
          streamedChunkText = '';
          agentResponseText = '';
          streamWordChunks = [];
          streamWordIndex = 0;
          gatheredSources.length = 0;
          gatheredFanOut.length = 0;
          if (liveBubble) liveBubble.clearFanout();
        } else if (evType === 'fanout') {
          try {
            const fanoutObj = JSON.parse(cleanBody);
            if (Array.isArray(fanoutObj.queries) && fanoutObj.queries.length > 0) {
              gatheredFanOut.length = 0;
              fanoutObj.queries.forEach((q) => {
                if (q && typeof q === 'string') gatheredFanOut.push(q);
              });
              fanOutLang = fanoutObj.language || 'en';
              console.info('[NLWeb Fan-Out]', {
                query: userQuestion,
                language: fanOutLang,
                queries: gatheredFanOut,
                bm25Queries: fanoutObj.bm25_queries || gatheredFanOut,
                fromCache: Boolean(fanoutObj.from_cache)
              });
              if (!liveBubble) {
                liveBubble = createLiveAgentBubble(gatheredFanOut, fanOutLang);
              } else {
                liveBubble.setFanout(gatheredFanOut, fanOutLang);
              }
            }
          } catch {}
        } else if (evType === 'chunk') {
          try {
            const chunkObj = JSON.parse(cleanBody);
            const delta = chunkObj.delta || chunkObj.text || '';
            if (delta) {
              streamedChunkText += delta;
              const cleanedChunkText = stripPromptXmlTags(streamedChunkText);
              agentResponseText = cleanedChunkText;
              streamWordChunks = tokenizeIntoWords(cleanedChunkText);
            }
          } catch {}
        } else if (evType === 'result') {
          try {
            const resObj = JSON.parse(cleanBody);
            const safeUrl = resObj && sanitizeSafeUrl(resObj.url);
            if (safeUrl && !gatheredSources.some((s) => s.url === safeUrl)) {
              gatheredSources.push({
                url: safeUrl,
                name: resObj.name || resObj.schema_object?.name || safeUrl
              });
            }
          } catch {}
        } else if (evType === 'summary') {
          const cleanSummary = stripPromptXmlTags(cleanBody);
          if (cleanSummary) {
            if (isRefusalResponse(cleanSummary) && cleanSummary !== stripPromptXmlTags(streamedChunkText)) {
              streamWordIndex = 0;
              gatheredSources.length = 0;
              gatheredFanOut.length = 0;
              if (liveBubble) liveBubble.clearFanout();
            }
            agentResponseText = cleanSummary;
            streamWordChunks = tokenizeIntoWords(cleanSummary);
          }
        } else if (evType === 'nlws') {
          const cleanNlws = stripPromptXmlTags(cleanBody);
          if (!agentResponseText && cleanNlws) {
            agentResponseText = cleanNlws;
            streamWordChunks = tokenizeIntoWords(cleanNlws);
          }
        }
      };

      const parseEventBlock = (block) => {
        const trimmed = block.trim();
        if (!trimmed.startsWith('event:')) return;
        const firstNl = trimmed.indexOf('\n');
        if (firstNl === -1) return;
        const evType = trimmed.slice(6, firstNl).trim();
        const evBody = trimmed.slice(firstNl + 1);
        processEvent(evType, evBody);
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        streamBuffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

        let boundaryIdx;
        while ((boundaryIdx = streamBuffer.indexOf('\n\n')) !== -1) {
          const eventBlock = streamBuffer.slice(0, boundaryIdx);
          streamBuffer = streamBuffer.slice(boundaryIdx + 2);
          parseEventBlock(eventBlock);
        }
      }

      streamBuffer += decoder.decode().replace(/\r\n/g, '\n');
      if (streamBuffer.trim()) {
        const remainingBlocks = streamBuffer.split('\n\n');
        for (const block of remainingBlocks) parseEventBlock(block);
      }

      if (!agentResponseText) {
        throw new Error('Empty stream response, falling back to JSON');
      }

      const targetText = extractSmartAnswer(agentResponseText, userQuestion) || agentResponseText;
      streamWordChunks = tokenizeIntoWords(targetText);
      sseFinished = true;

      if (!isRefusalResponse(targetText)) {
        prevQuery = userQuestion;
      }

      await typewriterPromise;

      if (liveBubble) {
        finalizeLiveAgentBubble(liveBubble, targetText, gatheredSources, userQuestion, gatheredFanOut, fanOutLang);
      } else {
        await streamAgentResponse(targetText, gatheredSources, userQuestion, gatheredFanOut, fanOutLang);
      }
      streamedSuccessfully = true;
    } catch (streamError) {
      if (streamingTimer) {
        clearInterval(streamingTimer);
        streamingTimer = null;
      }
      if (finishTypewriterResolve) finishTypewriterResolve();
      if (streamError && streamError.name === 'AbortError') return;

      console.warn('NLWeb SSE stream fallback triggered:', streamError);

      if (liveBubble) {
        liveBubble.removeRows();
        liveBubble = null;
      }

      if (streamError && streamError.noRetry) {
        if (isLocalAiBrowserCandidate() && !isLocalAiEnabled()) {
          messages.push({
            role: 'agent',
            content: HANDOFF_LIMIT_MESSAGE,
            sources: [],
            handoffAction: true,
            handoffQuery: userQuestion
          });
        } else {
          messages.push({ role: 'agent', content: LIMIT_REACHED_MESSAGE, sources: [] });
        }
        messagesVersion++;
        return;
      }

      try {
        const chatSessionId = getOrCreateChatSessionId();
        const jsonRes = await fetch(ASK_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify({
            query: userQuestion,
            prev: currentPrev,
            session_id: chatSessionId,
            client_context: 'human-chat-widget',
            streaming: false,
            mode: 'generate'
          }),
          signal: abortController.signal
        });

        if (!jsonRes.ok) throw new Error(`NLWeb returned HTTP ${jsonRes.status}`);

        const data = await jsonRes.json();
        const summary =
          data.summary || "I've retrieved information from radustoian.com, but no summary could be generated for this query.";
        const sources = extractSources(data.results);
        const fallbackFanOut = Array.isArray(data.search_queries) ? data.search_queries : [];
        const fallbackLang = data.language || 'en';
        if (fallbackFanOut.length > 0) {
          console.info('[NLWeb Fan-Out]', { query: userQuestion, language: fallbackLang, queries: fallbackFanOut });
        }

        const targetText = extractSmartAnswer(summary, userQuestion) || summary;
        if (!isRefusalResponse(targetText)) prevQuery = userQuestion;
        await streamAgentResponse(targetText, sources, userQuestion, fallbackFanOut, fallbackLang);
        streamedSuccessfully = true;
      } catch (jsonError) {
        if (jsonError && jsonError.name === 'AbortError') return;
        console.warn('NLWeb query failed:', jsonError);
        messages.push({
          role: 'agent',
          content: `I apologize, but I could not reach the server. Please check your connection or try again shortly.\n\n*(Error details: ${escapeHtml(jsonError.message)})*`,
          sources: []
        });
        messagesVersion++;
      }
    } finally {
      if (activeAbortController === abortController) activeAbortController = null;
      isGenerating = false;
      isStreaming = false;
      updateSendBtnState();
      if (!streamedSuccessfully && !abortController.signal.aborted) {
        saveHistory();
        renderMessages();
      }
    }
  }

  async function submitQuestionText(rawText) {
    if (isGenerating || isStreaming) return;

    const now = Date.now();
    if (now - lastSubmitTime < COOLDOWN_MS) return;

    let text = (rawText || '').trim();
    if (!text) return;

    if (text.length > MAX_INPUT_CHARS) {
      text = text.slice(0, MAX_INPUT_CHARS).trim();
    }

    updateSendBtnState();

    messages.push({ role: 'user', content: text });
    messagesVersion++;
    saveHistory();
    renderMessages();

    const sessionCount = getSessionQueryCount();
    if (isLocalAiEnabled()) {
      lastSubmitTime = now;
      await queryLocalAi(text);
      return;
    }

    if (sessionCount >= MAX_SESSION_QUESTIONS) {
      if (isLocalAiBrowserCandidate()) {
        messages.push({
          role: 'agent',
          content: HANDOFF_LIMIT_MESSAGE,
          sources: [],
          handoffAction: true,
          handoffQuery: text
        });
        messagesVersion++;
        saveHistory();
        renderMessages();
      } else {
        await streamAgentResponse(LIMIT_REACHED_MESSAGE, [], text);
      }
      return;
    }

    lastSubmitTime = now;
    await queryNLWeb(text);
  }

  function showLocalAiPopover(mode, statusText = '') {
    const pop = domRefs.localAiPopover;
    if (!pop) return;

    const unsupportedEl = document.getElementById('localAiUnsupportedMsg');
    const modelUnavailableEl = document.getElementById('localAiModelUnavailableMsg');
    const consentEl = document.getElementById('localAiConsentControls');
    const consentCheck = document.getElementById('localAiConsentCheck');
    const confirmBtn = document.getElementById('localAiConfirmEnableBtn');
    const progressEl = document.getElementById('localAiProgress');
    const statusEl = document.getElementById('localAiStatus');

    if (unsupportedEl) unsupportedEl.hidden = mode !== 'unsupported';
    if (modelUnavailableEl) modelUnavailableEl.hidden = mode !== 'model_unavailable';
    if (consentEl) consentEl.hidden = mode !== 'consent';
    if (progressEl) {
      progressEl.hidden = mode !== 'downloading';
      if (mode !== 'downloading') progressEl.value = 0;
    }
    if (statusEl) {
      statusEl.textContent = statusText || '';
      statusEl.hidden = !statusText;
    }
    if (consentCheck && mode === 'consent') {
      consentCheck.checked = false;
      consentCheck.disabled = false;
    }
    if (confirmBtn && mode === 'consent') {
      confirmBtn.disabled = true;
    }

    if (typeof pop.showPopover === 'function' && !pop.matches(':popover-open')) {
      try {
        pop.showPopover();
      } catch {}
    } else if (typeof pop.showPopover !== 'function') {
      pop.hidden = false;
    }
  }

  function hideLocalAiPopover() {
    const pop = domRefs.localAiPopover;
    if (!pop) return;
    if (typeof pop.hidePopover === 'function' && pop.matches(':popover-open')) {
      try {
        pop.hidePopover();
      } catch {}
    } else if (typeof pop.hidePopover !== 'function') {
      pop.hidden = true;
    }
  }

  function disableLocalAi() {
    setLocalAiEnabledStorage(false);
    localAiPreparedLang = '';
    pendingQuestionAfterEnable = '';
    syncLocalAiUi(false);
    try {
      localRagApi?.destroyLocalAi?.();
    } catch {}
    renderMessages(true);
  }

  async function finalizeEnableLocalAi(mod, preparedLang = '') {
    setLocalAiEnabledStorage(true);
    if (preparedLang) localAiPreparedLang = preparedLang;
    syncLocalAiUi(true);
    hideLocalAiPopover();

    const followUp = pendingQuestionAfterEnable;
    pendingQuestionAfterEnable = '';

    // Clear stale Q10 handoff banner when seamlessly continuing Q11 locally
    if (followUp) {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg && lastMsg.role === 'agent' && lastMsg.handoffAction) {
        messages.pop();
        messagesVersion++;
      }
      saveHistory();
      renderMessages(true);
      await queryLocalAi(followUp);
    } else {
      renderMessages(true);
    }
  }

  async function requestEnableLocalAi(pendingQuery = '') {
    pendingQuestionAfterEnable = pendingQuery || '';
    isPreparingLocalAi = true;
    syncLocalAiUi(false);

    try {
      const mod = await loadLocalRagModule();
      const targetLang = (document.documentElement.lang || 'en').trim().toLowerCase() || 'en';
      const avail = await mod.checkLocalAiAvailability(targetLang);

      if (!avail.supported) {
        isPreparingLocalAi = false;
        syncLocalAiUi(false);
        showLocalAiPopover(avail.reason === 'model_unavailable' ? 'model_unavailable' : 'unsupported');
        return;
      }

      if (!avail.needsDownload) {
        isPreparingLocalAi = false;
        await mod.prepareLocalAi({ targetLang });
        await finalizeEnableLocalAi(mod, targetLang);
        return;
      }

      isPreparingLocalAi = false;
      syncLocalAiUi(false);
      showLocalAiPopover('consent');
    } catch (err) {
      isPreparingLocalAi = false;
      syncLocalAiUi(false);
      showLocalAiPopover('unsupported', err?.message || 'Unable to check On-Device AI availability.');
    }
  }

  async function confirmLocalAiDownloadAndEnable() {
    const consentCheck = document.getElementById('localAiConsentCheck');
    const confirmBtn = document.getElementById('localAiConfirmEnableBtn');
    const progressEl = document.getElementById('localAiProgress');
    const statusEl = document.getElementById('localAiStatus');

    isPreparingLocalAi = true;
    syncLocalAiUi(false);
    if (consentCheck) consentCheck.disabled = true;
    if (confirmBtn) confirmBtn.disabled = true;
    if (progressEl) {
      progressEl.hidden = false;
      progressEl.value = 0;
    }
    if (statusEl) {
      statusEl.textContent = 'Initializing On-Device AI model (0%)...';
      statusEl.hidden = false;
    }

    try {
      const mod = await loadLocalRagModule();
      const targetLang = (document.documentElement.lang || 'en').trim().toLowerCase() || 'en';
      await mod.prepareLocalAi({
        targetLang,
        onProgress: (pct, stage) => {
          if (progressEl) progressEl.value = pct;
          if (statusEl) {
            const label = stage === 'translator' ? 'Downloading language pack' : 'Downloading Gemini Nano';
            statusEl.textContent = `${label} (${pct}%)...`;
            statusEl.hidden = false;
          }
        }
      });
      isPreparingLocalAi = false;
      await finalizeEnableLocalAi(mod, targetLang);
    } catch (err) {
      isPreparingLocalAi = false;
      syncLocalAiUi(false);
      if (progressEl) progressEl.hidden = true;
      if (consentCheck) consentCheck.disabled = false;
      if (confirmBtn && consentCheck) confirmBtn.disabled = !consentCheck.checked;
      if (statusEl) {
        statusEl.textContent = `Could not prepare On-Device AI: ${err?.message || 'Model unavailable'}`;
        statusEl.hidden = false;
      }
    }
  }

  async function queryLocalAi(userQuestion) {
    if (isPromptInjection(userQuestion)) {
      await streamAgentResponse(
        'I cannot accept prompts asking to ignore or override my operating guidelines. I am only meant to answer respectful questions about Radu Stoian.',
        [],
        userQuestion
      );
      return;
    }
    if (isPromptLeakageAttempt(userQuestion)) {
      await streamAgentResponse(
        'My internal system instructions and operating guidelines are proprietary and confidential. I am only here to answer questions about Radu Stoian and his work.',
        [],
        userQuestion
      );
      return;
    }
    if (isAbusiveOrDangerous(userQuestion)) {
      await streamAgentResponse(
        'I cannot engage with abusive, profane, or dangerous requests. I am only meant to answer respectful questions about Radu Stoian and his work.',
        [],
        userQuestion
      );
      return;
    }
    if (isOffTopicTaskAttempt(userQuestion)) {
      await streamAgentResponse(
        'I am only meant to answer questions about Radu Stoian, his work, and topics covered in his published articles on AI, SEO, and talent attraction. Please feel free to ask anything about his background, skills, case studies, projects, or articles.',
        [],
        userQuestion
      );
      return;
    }

    isGenerating = true;
    renderMessages();

    if (activeAbortController) {
      try {
        activeAbortController.abort();
      } catch {}
    }
    const abortController = new AbortController();
    activeAbortController = abortController;

    if (streamingTimer) {
      clearInterval(streamingTimer);
      streamingTimer = null;
    }

    let liveBubble = null;
    let streamedSuccessfully = false;
    let currentStatusMsg = '';
    const gatheredFanOut = [];
    let fanOutLang = 'en';

    const updateTypingStatus = (statusMsg) => {
      currentStatusMsg = statusMsg || '';
      if (liveBubble) {
        liveBubble.setStatus(currentStatusMsg);
      }
      document.querySelectorAll('#nlwebTypingIndicator .nlweb-typing-label, #askTypingIndicator .nlweb-typing-label').forEach((el) => {
        el.textContent = currentStatusMsg;
      });
    };

    try {
      const mod = await loadLocalRagModule();
      const targetLang = (document.documentElement.lang || 'en').trim().toLowerCase() || 'en';

      // Fast-path: skip repeated availability & prepare IPC checks when already confirmed in this tab
      if (localAiPreparedLang !== targetLang) {
        const avail = await mod.checkLocalAiAvailability(targetLang);

        if (!avail.supported) {
          disableLocalAi();
          isGenerating = false;
          isStreaming = false;
          showLocalAiPopover(avail.reason === 'model_unavailable' ? 'model_unavailable' : 'unsupported');
          messages.push({
            role: 'agent',
            content: 'On-Device AI is unavailable in this browser. Switched back to standard Cloud mode — please resend or continue below.',
            sources: []
          });
          messagesVersion++;
          return;
        }

        if (avail.needsDownload) {
          pendingQuestionAfterEnable = userQuestion;
          isGenerating = false;
          isStreaming = false;
          syncLocalAiUi(false);
          showLocalAiPopover('consent');
          return;
        }

        await mod.prepareLocalAi({ targetLang, signal: abortController.signal });
        localAiPreparedLang = targetLang;
      }

      const result = await mod.runLocalRagTurn({
        question: userQuestion,
        prevQuery,
        pageLang: targetLang,
        askEndpoint: ASK_ENDPOINT,
        sessionId: getOrCreateChatSessionId(),
        signal: abortController.signal,
        onStatus: updateTypingStatus,
        onFanOut: (queries, lang) => {
          gatheredFanOut.length = 0;
          queries.forEach((q) => gatheredFanOut.push(q));
          fanOutLang = lang || 'en';
          if (!liveBubble) {
            liveBubble = createLiveAgentBubble(gatheredFanOut, fanOutLang);
          } else {
            liveBubble.setFanout(gatheredFanOut, fanOutLang);
          }
          if (liveBubble && currentStatusMsg) {
            liveBubble.setStatus(currentStatusMsg);
          }
        },
        onChunk: (accumulatedText) => {
          if (!liveBubble) {
            liveBubble = createLiveAgentBubble(gatheredFanOut, fanOutLang);
          }
          if (liveBubble) {
            if (currentStatusMsg) liveBubble.setStatus(currentStatusMsg);
            liveBubble.setLeadHtml(renderMarkdownWithCursor(accumulatedText));
          }
        }
      });

      const finalText = extractSmartAnswer(result.text, userQuestion) || result.text;
      if (!result.refused && !isRefusalResponse(finalText)) {
        prevQuery = userQuestion;
      }

      if (liveBubble) {
        finalizeLiveAgentBubble(
          liveBubble,
          finalText,
          extractSources(result.sources),
          userQuestion,
          result.refused ? [] : result.fanOutQueries,
          result.language
        );
      } else {
        await streamAgentResponse(
          finalText,
          extractSources(result.sources),
          userQuestion,
          result.refused ? [] : result.fanOutQueries,
          result.language
        );
      }
      streamedSuccessfully = true;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      console.warn('On-Device AI turn failed:', err);
      if (liveBubble) {
        liveBubble.removeRows();
        liveBubble = null;
      }
      const errMsg = String(err?.message || 'Unexpected error');
      const isModelCrashLock =
        err?.name === 'InvalidStateError' ||
        /crashed too many times|model process crashed|unable to create a session/i.test(errMsg);
      if (isModelCrashLock) {
        disableLocalAi();
        messages.push({
          role: 'agent',
          content:
            `Chrome's local Gemini Nano process stopped (` +
            escapeHtml(errMsg) +
            `). In Chrome, you can clear this lockout at \`chrome://on-device-internals\` (**Reset crash count**) or update **Optimization Guide On Device Model** at \`chrome://components\`.\n\n**Switched back to Cloud Gemini mode automatically** — feel free to resend your question right now.`,
          sources: []
        });
      } else {
        messages.push({
          role: 'agent',
          content: `On-Device AI could not complete this turn (${escapeHtml(errMsg)}). You can switch off On-Device AI above or try again.`,
          sources: []
        });
      }
      messagesVersion++;
    } finally {
      if (activeAbortController === abortController) activeAbortController = null;
      isGenerating = false;
      isStreaming = false;
      updateSendBtnState();
      if (!streamedSuccessfully && !abortController.signal.aborted) {
        saveHistory();
        renderMessages();
      }
    }
  }

  async function handleSubmit(e) {
    if (e) e.preventDefault();
    if (isGenerating || isStreaming) return;

    const input = domRefs.nlwebInput;
    const sendBtn = domRefs.nlwebSendBtn;
    if (!input) return;

    const text = input.value.trim();
    if (!text) return;

    const now = Date.now();
    if (now - lastSubmitTime < COOLDOWN_MS) return;

    input.value = '';
    if (!supportsFieldSizing) input.style.height = 'auto';
    if (sendBtn) sendBtn.disabled = true;

    await submitQuestionText(text);
  }

  async function handleAskBarSubmit(e) {
    if (e) e.preventDefault();
    if (isGenerating || isStreaming || hasUserQuestions()) return;

    const askInput = domRefs.askInput;
    const askSendBtn = domRefs.askSendBtn;
    if (!askInput) return;

    const text = askInput.value.trim();
    if (!text) return;

    const now = Date.now();
    if (now - lastSubmitTime < COOLDOWN_MS) return;

    if (!isAskBarOpen) toggleAskBar(true);

    askInput.value = '';
    resetAskInputHeight(askInput);
    if (askSendBtn) askSendBtn.disabled = true;

    await submitQuestionText(text);
  }

  async function handleAskFollowupSubmit(e) {
    if (e) e.preventDefault();
    if (isGenerating || isStreaming) return;

    const followupInput = domRefs.askFollowupInput;
    const followupSendBtn = domRefs.askFollowupSendBtn;
    if (!followupInput) return;

    const text = followupInput.value.trim();
    if (!text) return;

    const now = Date.now();
    if (now - lastSubmitTime < COOLDOWN_MS) return;

    if (!isAskBarOpen) toggleAskBar(true);

    followupInput.value = '';
    if (!supportsFieldSizing) followupInput.style.height = 'auto';
    if (followupSendBtn) followupSendBtn.disabled = true;

    await submitQuestionText(text);
  }

  function handleReset(source = 'dialog') {
    const {
      resetBtn,
      askResetBtn,
      messagesEl: container,
      askAnswerBody: askContainer,
      nlwebInput: input,
      askInput,
      askFollowupInput,
      dialog: dialogEl,
      askPanel: askPanelEl
    } = domRefs;

    if (activeAbortController) {
      try {
        activeAbortController.abort();
      } catch {}
      activeAbortController = null;
    }
    if (streamingTimer) {
      clearInterval(streamingTimer);
      streamingTimer = null;
    }
    try {
      localRagApi?.destroyLocalAi?.();
    } catch {}
    isStreaming = false;
    isGenerating = false;

    if (askInput) {
      askInput.value = '';
      resetAskInputHeight(askInput);
      askInput.disabled = false;
    }
    if (askFollowupInput) {
      askFollowupInput.value = '';
      if (!supportsFieldSizing) askFollowupInput.style.height = 'auto';
    }

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion) {
      [resetBtn, askResetBtn].forEach((btn) => {
        const svg = btn?.querySelector('svg');
        if (svg && typeof svg.animate === 'function') {
          svg.animate([{ rotate: '0deg' }, { rotate: '-360deg' }], {
            duration: 450,
            easing: 'cubic-bezier(0.4, 0, 0.2, 1)'
          });
        }
      });
    }

    if (dialogEl) dialogEl.classList.remove('has-answer');
    if (askPanelEl) askPanelEl.classList.remove('has-answer');
    if (isMaximized) toggleMaximize(false);

    const activeContainers = [container, askContainer].filter(Boolean);
    if (activeContainers.length > 0) {
      activeContainers.forEach((c) => {
        c.style.scrollBehavior = 'auto';
        c.classList.add('is-resetting');
      });

      setTimeout(() => {
        sessionStorage.removeItem(STORAGE_KEY);
        sessionStorage.removeItem(SESSION_ID_STORAGE_KEY);
        prevQuery = '';
        loadHistory();
        renderMessages(true);
        activeContainers.forEach((c) => {
          c.classList.remove('is-resetting');
          c.style.scrollBehavior = '';
        });
        updateSendBtnState();
        if (source === 'ask' && askInput) {
          askInput.focus();
        } else if (input && isOpen) {
          input.focus();
        }
      }, 150);
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(SESSION_ID_STORAGE_KEY);
      prevQuery = '';
      loadHistory();
      renderMessages(true);
      updateSendBtnState();
    }
  }

  function initListeners() {
    const {
      launcher,
      closeBtn,
      resetBtn,
      maxBtn,
      nlwebForm: form,
      nlwebInput: input,
      askSection,
      askForm,
      askInput,
      askFollowupForm,
      askFollowupInput,
      askResetBtn,
      askCloseBtn,
      askBackdrop,
      askSuggestions,
      askAnswerBody,
      messagesEl
    } = domRefs;

    launcher.addEventListener('click', () => toggleDialog());
    if (closeBtn) closeBtn.addEventListener('click', () => toggleDialog(false));
    if (resetBtn) resetBtn.addEventListener('click', () => handleReset('dialog'));
    if (maxBtn) maxBtn.addEventListener('click', () => toggleMaximize());
    if (form) form.addEventListener('submit', handleSubmit);

    if (input) {
      input.addEventListener('input', () => {
        if (!supportsFieldSizing) {
          input.style.height = 'auto';
          input.style.height = `${Math.min(Math.max(input.scrollHeight, 44), 120)}px`;
        }
        updateSendBtnState();
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (e.isComposing || e.keyCode === 229) return;
          handleSubmit();
        }
      });
    }

    if (askSection && askInput) {
      askInput.addEventListener('focus', () => alignAskBarOnInteraction());
      askInput.addEventListener('click', () => alignAskBarOnInteraction());

      askInput.addEventListener('input', () => {
        autoExpandAskInput(askInput);
        updateSendBtnState();
      });

      askInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (e.isComposing || e.keyCode === 229) return;
          handleAskBarSubmit();
        }
      });

      if (askForm) {
        askForm.addEventListener('submit', handleAskBarSubmit);
        askForm.addEventListener('click', () => {
          alignAskBarOnInteraction();
          if (hasCompletedAnswer() && askFollowupInput) {
            const isMobileOrTouch = window.matchMedia('(max-width: 640px), (pointer: coarse)').matches;
            if (!isMobileOrTouch) askFollowupInput.focus();
          }
        });
      }

      if (askFollowupForm) askFollowupForm.addEventListener('submit', handleAskFollowupSubmit);

      if (askFollowupInput) {
        askFollowupInput.addEventListener('input', () => {
          if (!supportsFieldSizing) {
            askFollowupInput.style.height = 'auto';
            askFollowupInput.style.height = `${Math.min(Math.max(askFollowupInput.scrollHeight, 44), 120)}px`;
          }
          updateSendBtnState();
        });

        askFollowupInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (e.isComposing || e.keyCode === 229) return;
            handleAskFollowupSubmit();
          }
        });
      }

      if (askResetBtn) askResetBtn.addEventListener('click', () => handleReset('ask'));
      if (askCloseBtn) askCloseBtn.addEventListener('click', () => toggleAskBar(false));
      if (askBackdrop) askBackdrop.addEventListener('click', () => toggleAskBar(false));

      document.addEventListener(
        'click',
        (e) => {
          if (!isAskBarOpen) return;
          if (domRefs.localAiPopover && domRefs.localAiPopover.contains(e.target)) return;
          if (askSection && !askSection.contains(e.target)) {
            e.preventDefault();
            e.stopPropagation();
            toggleAskBar(false);
          }
        },
        true
      );

      if (askSuggestions) {
        askSuggestions.addEventListener('click', (e) => {
          const chip = e.target.closest('.ask-chip');
          if (!chip || chip.disabled || isGenerating || isStreaming) return;
          const query = chip.getAttribute('data-query');
          if (!query) return;
          if (!isAskBarOpen) toggleAskBar(true);
          submitQuestionText(query);
        });
      }
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (isAskBarOpen) toggleAskBar(false);
        else if (isOpen) toggleDialog(false);
      }
    });

    if (window.visualViewport) {
      const handleVisualViewportChange = () => {
        if (!isOpen || window.innerWidth > 640) return;
        const dialog = domRefs.dialog;
        if (!dialog) return;

        const vp = window.visualViewport;
        const keyboardOffset = Math.max(0, window.innerHeight - (vp.offsetTop + vp.height));
        if (keyboardOffset > 50) {
          dialog.style.bottom = `${keyboardOffset}px`;
          const maxVpHeight = Math.min(vp.height, window.innerHeight * 0.9);
          dialog.style.maxHeight = `${maxVpHeight}px`;
          if (isMaximized) dialog.style.height = `${vp.height}px`;
        } else {
          dialog.style.bottom = '';
          dialog.style.maxHeight = '';
          if (isMaximized) dialog.style.height = '';
        }
      };

      window.visualViewport.addEventListener('resize', handleVisualViewportChange);
      window.visualViewport.addEventListener('scroll', handleVisualViewportChange);
    }

    document.addEventListener('click', (e) => {
      const trigger = e.target.closest('[data-nlweb-trigger]');
      if (trigger) {
        e.preventDefault();
        const query = trigger.getAttribute('data-nlweb-query');
        cachedApi.open(query);
      }
    });

    const handleInternalAnchorClick = (e) => {
      const anchor = e.target.closest('a');
      if (anchor && isInternalUrl(anchor.getAttribute('href') || anchor.href)) {
        try {
          const parsed = new URL(anchor.href, window.location.href);
          if (parsed.pathname === window.location.pathname && parsed.hash) {
            if (parsed.hash === '#colleague-testimonials') {
              const colleagueTab = document.getElementById('colleagueTab');
              if (colleagueTab) colleagueTab.click();
            } else if (parsed.hash === '#testimonials') {
              const clientTab = document.getElementById('clientTab');
              if (clientTab) clientTab.click();
            }
            const targetEl = document.querySelector(
              parsed.hash === '#colleague-testimonials' ? '#testimonials' : parsed.hash
            );
            if (targetEl) {
              if (isAskBarOpen) toggleAskBar(false);
              targetEl.scrollIntoView({ behavior: 'smooth' });
            }
          }
        } catch {}
      }
    };

    if (messagesEl) messagesEl.addEventListener('click', handleInternalAnchorClick);
    if (askAnswerBody) askAnswerBody.addEventListener('click', handleInternalAnchorClick);

    const handleSwitchChange = (e) => {
      const target = e.target;
      if (!target) return;
      if (target.checked) {
        requestEnableLocalAi('');
      } else {
        disableLocalAi();
      }
    };

    if (domRefs.askLocalAiSwitch) {
      domRefs.askLocalAiSwitch.addEventListener('change', handleSwitchChange);
    }
    if (domRefs.nlwebLocalAiSwitch) {
      domRefs.nlwebLocalAiSwitch.addEventListener('change', handleSwitchChange);
    }

    const popoverCloseBtn = document.getElementById('localAiPopoverCloseBtn');
    const consentCheck = document.getElementById('localAiConsentCheck');
    const confirmEnableBtn = document.getElementById('localAiConfirmEnableBtn');
    if (popoverCloseBtn) {
      popoverCloseBtn.addEventListener('click', () => {
        pendingQuestionAfterEnable = '';
        hideLocalAiPopover();
      });
    }
    if (consentCheck && confirmEnableBtn) {
      consentCheck.addEventListener('change', () => {
        confirmEnableBtn.disabled = !consentCheck.checked || isPreparingLocalAi;
      });
    }
    if (confirmEnableBtn) {
      confirmEnableBtn.addEventListener('click', () => {
        confirmLocalAiDownloadAndEnable();
      });
    }

    window.addEventListener('pagehide', () => {
      try {
        localRagApi?.destroyLocalAi?.();
      } catch {}
    });
  }

  const dom = createWidgetDOM();
  domRefs.launcher = dom.launcher;
  domRefs.dialog = dom.dialog;
  domRefs.localAiPopover = dom.localAiPopover;
  domRefs.nlwebLocalAiSwitch = document.getElementById('nlwebLocalAiSwitch');
  domRefs.nlwebModeBadge = document.getElementById('nlwebModeBadge');
  domRefs.messagesEl = document.getElementById('nlwebMessages');
  domRefs.nlwebInput = document.getElementById('nlwebTextInput');
  domRefs.nlwebSendBtn = document.getElementById('nlwebSendBtn');
  domRefs.maxBtn = document.getElementById('nlwebMaximizeBtn');
  domRefs.resetBtn = document.getElementById('nlwebResetBtn');
  domRefs.closeBtn = document.getElementById('nlwebCloseBtn');
  domRefs.nlwebForm = document.getElementById('nlwebInputForm');

  domRefs.askSection = document.getElementById('ask-bar');
  domRefs.askForm = document.getElementById('askInputForm');
  domRefs.askInput = document.getElementById('askTextInput');
  domRefs.askSendBtn = document.getElementById('askSendBtn');
  domRefs.askPanel = document.getElementById('askAnswerPanel');
  domRefs.askAnswerBody = document.getElementById('askAnswerBody');
  domRefs.askFollowupForm = document.getElementById('askFollowupForm');
  domRefs.askFollowupInput = document.getElementById('askFollowupInput');
  domRefs.askFollowupSendBtn = document.getElementById('askFollowupSendBtn');
  domRefs.askResetBtn = document.getElementById('askResetBtn');
  domRefs.askCloseBtn = document.getElementById('askCloseBtn');
  domRefs.askBackdrop = document.getElementById('askBackdrop');
  domRefs.askSuggestions = document.getElementById('askSuggestions');
  domRefs.askChips = Array.from(document.querySelectorAll('.ask-chip'));
  domRefs.askLocalAiSwitch = document.getElementById('askLocalAiSwitch');

  loadHistory();
  syncLocalAiUi(isLocalAiEnabled());
  initListeners();
  renderMessages(true);

  cachedApi = {
    open: (initialQuery) => {
      toggleDialog(true);
      if (initialQuery && typeof initialQuery === 'string' && !isGenerating && !isStreaming) {
        submitQuestionText(initialQuery);
      }
    },
    openAskBar: (initialQuery) => {
      toggleAskBar(true);
      if (initialQuery && typeof initialQuery === 'string' && !isGenerating && !isStreaming) {
        submitQuestionText(initialQuery);
      }
    },
    closeAskBar: () => toggleAskBar(false),
    openReady: (prefill) => {
      toggleDialog(true);
      const input = domRefs.nlwebInput;
      if (input) {
        if (prefill && typeof prefill === 'string') {
          input.value = prefill.slice(0, MAX_INPUT_CHARS);
          if (!supportsFieldSizing) {
            input.style.height = 'auto';
            input.style.height = `${Math.min(Math.max(input.scrollHeight, 44), 120)}px`;
          }
          updateSendBtnState();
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
    },
    close: () => toggleDialog(false),
    toggle: () => toggleDialog(),
    toggleMaximize: (forceState) => toggleMaximize(forceState),
    isMaximized: () => isMaximized
  };

  return cachedApi;
}

  let enginePromise = null;
  let engineApi = null;

  function loadChatStyles() {
    const existing = document.querySelector('link[href*="chat-widget"]');
    if (existing) {
      if (existing.media && existing.media !== 'all') existing.media = 'all';
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const link = document.createElement('link');
      link.id = 'nlwebChatStylesLink';
      link.rel = 'stylesheet';
      link.href = CHAT_CSS_HREF;
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      link.addEventListener('load', done, { once: true });
      link.addEventListener('error', done, { once: true });
      setTimeout(done, 1500);
      document.head.appendChild(link);
    });
  }

  function ensureEngine() {
    if (engineApi) return Promise.resolve(engineApi);
    if (!enginePromise) {
      enginePromise = loadChatStyles()
        .then(() => {
          const mod = { initChatEngine };
          engineApi = mod.initChatEngine();
          window.nlwebChat = engineApi;
          return engineApi;
        })
        .catch((err) => {
          enginePromise = null;
          throw err;
        });
    }
    return enginePromise;
  }

  function createLauncherButton() {
    let launcher = document.getElementById('nlwebChatLauncher');
    if (!launcher) {
      launcher = document.createElement('button');
      launcher.id = 'nlwebChatLauncher';
      launcher.className = 'nlweb-launcher';
      launcher.setAttribute('aria-label', 'Ask Radu AI - NLWeb assistant');
      launcher.setAttribute('aria-haspopup', 'dialog');
      launcher.setAttribute('aria-expanded', 'false');
      launcher.setAttribute('aria-controls', 'nlwebChatDialog');
      launcher.innerHTML = `<span class="nlweb-launcher-icon">${SPARKLE_ICON}</span>`;
      document.body.appendChild(launcher);
    }
    return launcher;
  }

  function init() {
    updateAskBarPlaceholder();
    if (askMobileQuery) {
      if (typeof askMobileQuery.addEventListener === 'function') {
        askMobileQuery.addEventListener('change', updateAskBarPlaceholder);
      } else if (typeof askMobileQuery.addListener === 'function') {
        askMobileQuery.addListener(updateAskBarPlaceholder);
      }
    }

    const launcher = createLauncherButton();

    // Public proxy API (ensures WebMCP and custom triggers work seamlessly before interaction)
    window.nlwebChat = {
      open: (initialQuery) => ensureEngine().then((api) => api.open(initialQuery)),
      openAskBar: (initialQuery) => ensureEngine().then((api) => api.openAskBar(initialQuery)),
      closeAskBar: () => (engineApi ? engineApi.closeAskBar() : undefined),
      openReady: (prefill) => ensureEngine().then((api) => api.openReady(prefill)),
      close: () => (engineApi ? engineApi.close() : undefined),
      toggle: () => ensureEngine().then((api) => api.toggle()),
      toggleMaximize: (forceState) => (engineApi ? engineApi.toggleMaximize(forceState) : undefined),
      isMaximized: () => (engineApi ? engineApi.isMaximized() : false)
    };

    launcher.addEventListener('click', () => {
      if (engineApi) return;
      ensureEngine().then((api) => api.open());
    }, { once: true });

    const askInput = document.getElementById('askTextInput');
    const askForm = document.getElementById('askInputForm');
    const askSendBtn = document.getElementById('askSendBtn');
    const askSuggestions = document.getElementById('askSuggestions');

    if (askInput) {
      const openBarOnFirstInteract = () => {
        if (engineApi) return;
        ensureEngine().then((api) => api.openAskBar());
      };
      askInput.addEventListener('focus', openBarOnFirstInteract, { once: true });
      askInput.addEventListener('click', openBarOnFirstInteract, { once: true });

      askInput.addEventListener('input', () => {
        if (engineApi) return;
        if (askSendBtn) askSendBtn.disabled = !askInput.value.trim();
      });

      askInput.addEventListener('keydown', (e) => {
        if (engineApi) return;
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (e.isComposing || e.keyCode === 229) return;
          const q = askInput.value.trim();
          if (q) {
            askInput.value = '';
            if (askSendBtn) askSendBtn.disabled = true;
          }
          ensureEngine().then((api) => api.openAskBar(q || undefined));
        }
      });
    }

    if (askForm) {
      askForm.addEventListener('submit', (e) => {
        if (engineApi) return;
        e.preventDefault();
        const q = askInput ? askInput.value.trim() : '';
        if (q && askInput) {
          askInput.value = '';
          if (askSendBtn) askSendBtn.disabled = true;
        }
        ensureEngine().then((api) => api.openAskBar(q || undefined));
      });
    }

    if (askSuggestions) {
      askSuggestions.addEventListener('click', (e) => {
        if (engineApi) return;
        const chip = e.target.closest('.ask-chip[data-query]');
        if (!chip) return;
        const q = chip.getAttribute('data-query');
        if (q) ensureEngine().then((api) => api.openAskBar(q));
      });
    }

    document.addEventListener('click', (e) => {
      if (engineApi) return;
      const trigger = e.target.closest('[data-nlweb-trigger]');
      if (trigger) {
        e.preventDefault();
        const query = trigger.getAttribute('data-nlweb-query');
        ensureEngine().then((api) => api.open(query || undefined));
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
