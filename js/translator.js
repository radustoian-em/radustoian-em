const SOURCE_LANG = 'en';
const STORAGE_KEY = 'siteTranslateLang';
const CACHE_VERSION = 1;
const ATTR_NAMES = ['placeholder', 'aria-label', 'title', 'data-query'];
const RTL_LANGS = new Set(['ar', 'he', 'fa', 'ur']);
const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'SVG',
  'CODE',
  'PRE',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
]);
const ATTR_SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'CODE', 'PRE']);
const SKIP_SELECTOR =
  '[translate="no"], .notranslate, #askAnswerBody, .nlweb-panel, .nlweb-launcher, .nlweb-messages, #translateControl, #translatePopover, #translateAutoToast';
const STRUCTURAL_BLOCK_SELECTOR =
  'p, li, blockquote, h1, h2, h3, h4, h5, h6, .mission-line, .talk-format, .cert-meta, .location';

// Ordered longest-first, case-sensitive; AI, AS, IS, AVAILABLE remain translatable
const PROTECTED_TERMS = [
  'radustoian.com/mcp',
  'Google for Jobs',
  'Radu Stoian',
  'Enhance Media',
  'radustoian.com',
  'BrightonSEO',
  'BigQuery',
  'JSON-RPC',
  'ChatGPT',
  'Claude',
  'NLWeb',
  'Radu',
  'LLMs',
  'OJCP',
  'HTTP',
  'POST',
  'REST',
  'GEO',
  'SEO',
  'AEO',
  'AIO',
  'MCP',
  'GTM',
  'PPC',
  'CRO',
  'EVP',
  'GFJ',
  'JLP',
  'CNN',
  'TRS',
  'API',
  'CDN',
  'SSE',
  'GPT',
  'HR',
  'TA',
  'IT',
];

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PROTECTED_PATTERN = `(?<![A-Za-z0-9])(?:${PROTECTED_TERMS.map(escapeRegex).join('|')})(?![A-Za-z0-9])`;
const makeProtectedRegex = () => new RegExp(PROTECTED_PATTERN, 'g');

const blockSnapshots = []; // { el, originalChildNodes, runs }
const orphanTextNodes = []; // { node, orig }
const allTextSnapshots = new Map(); // Text -> original string
const originalAttrs = []; // { el, attr, value }
const orderedWorkItems = []; // { kind: 'block'|'orphan'|'attr', index, sortNode }
let originalTitle = '';
let contentHash = '';
let captured = false;

let activeTranslator = null;
let activeController = null;

function saveSessionLang(lang) {
  try {
    sessionStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Ignore storage restrictions
  }
}

function clearSessionLang() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

function pageCacheKey(lang) {
  return `siteTranslateCache:${lang}:${location.pathname}`;
}

function readPageCache(lang) {
  try {
    const raw = sessionStorage.getItem(pageCacheKey(lang));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writePageCache(lang, payload) {
  try {
    sessionStorage.setItem(pageCacheKey(lang), JSON.stringify(payload));
  } catch {
    // Ignore QuotaExceededError or restricted storage
  }
}

function computeContentHash() {
  let hash = 0x811c9dc5;
  const feed = (str) => {
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    hash ^= 0xff;
    hash = Math.imul(hash, 0x01000193);
  };

  feed(originalTitle);
  for (const b of blockSnapshots) feed(b.el.textContent || '');
  for (const o of orphanTextNodes) feed(o.orig);
  for (const a of originalAttrs) feed(`${a.attr}=${a.value}`);
  return (hash >>> 0).toString(16);
}

function setStatus(targetEl, msg) {
  if (!targetEl) return;
  targetEl.textContent = msg;
  targetEl.hidden = !msg;
}

const delay = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason || new DOMException('Aborted', 'AbortError'));
      return;
    }
    const id = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(id);
        reject(signal.reason || new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });

function isSkippedElement(el) {
  while (el) {
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.matches(SKIP_SELECTOR)) return true;
    el = el.parentElement;
  }
  return false;
}

function isSkippedAttrElement(el) {
  if (el.closest(SKIP_SELECTOR)) return true;
  while (el) {
    if (ATTR_SKIP_TAGS.has(el.tagName)) return true;
    el = el.parentElement;
  }
  return false;
}

function isSkippedNode(node) {
  return isSkippedElement(node.parentElement);
}

function extractVisibleText(el) {
  let out = '';
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      let cur = node.parentElement;
      while (cur && cur !== el) {
        if (SKIP_TAGS.has(cur.tagName)) return NodeFilter.FILTER_REJECT;
        cur = cur.parentElement;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let n;
  while ((n = walker.nextNode())) {
    out += n.nodeValue;
  }
  return out;
}

function findSingleTextNode(el) {
  const nodes = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      let cur = node.parentElement;
      while (cur && cur !== el) {
        if (SKIP_TAGS.has(cur.tagName)) return NodeFilter.FILTER_REJECT;
        cur = cur.parentElement;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let n;
  while ((n = walker.nextNode())) {
    nodes.push(n);
    if (nodes.length > 1) return null;
  }
  return nodes.length === 1 ? nodes[0] : null;
}

function collectFallbackTextNodes(runNodes) {
  const list = [];
  for (const node of runNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.nodeValue && node.nodeValue.trim() && !isSkippedNode(node)) {
        list.push(node);
      }
    } else if (node.nodeType === Node.ELEMENT_NODE && !isSkippedElement(node)) {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          return isSkippedNode(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        },
      });
      let n;
      while ((n = walker.nextNode())) list.push(n);
    }
  }
  return list;
}

function snapshotTextNodesInside(rootEl) {
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    if (!allTextSnapshots.has(n)) {
      allTextSnapshots.set(n, n.nodeValue);
    }
  }
}

function extractRunSlots(runNodes) {
  const slots = [];
  for (const node of runNodes) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const visText = extractVisibleText(node);
      const singleTextNode = findSingleTextNode(node);
      const isNoTranslate = isSkippedElement(node);
      const preserveVerbatim =
        isNoTranslate || !singleTextNode || isOnlyProtectedContent(visText.trim());
      slots.push({
        el: node,
        visText,
        preserveVerbatim,
        textNode: singleTextNode,
        origInnerText: singleTextNode ? singleTextNode.nodeValue : '',
      });
    }
  }
  return slots;
}

function splitIntoBrRuns(childNodes) {
  const runs = [];
  let current = [];
  for (const child of childNodes) {
    if (child.nodeType === Node.ELEMENT_NODE && child.tagName === 'BR') {
      runs.push({ type: 'run', nodes: current, slots: extractRunSlots(current) });
      runs.push({ type: 'br', node: child });
      current = [];
    } else {
      current.push(child);
    }
  }
  if (current.length > 0) {
    runs.push({ type: 'run', nodes: current, slots: extractRunSlots(current) });
  }
  return runs;
}

function captureOriginals() {
  if (captured) return;
  captured = true;
  originalTitle = document.title;

  const capturedBlockSet = new Set();

  for (const el of document.body.querySelectorAll(STRUCTURAL_BLOCK_SELECTOR)) {
    if (isSkippedElement(el)) continue;
    if (el.querySelector(STRUCTURAL_BLOCK_SELECTOR)) continue;
    if (el.parentElement?.closest(STRUCTURAL_BLOCK_SELECTOR)) {
      let ancestor = el.parentElement.closest(STRUCTURAL_BLOCK_SELECTOR);
      let insideCaptured = false;
      while (ancestor) {
        if (capturedBlockSet.has(ancestor)) {
          insideCaptured = true;
          break;
        }
        ancestor = ancestor.parentElement?.closest(STRUCTURAL_BLOCK_SELECTOR);
      }
      if (insideCaptured) continue;
    }

    capturedBlockSet.add(el);
    snapshotTextNodesInside(el);
    const originalChildNodes = Array.from(el.childNodes);
    const runs = splitIntoBrRuns(originalChildNodes);
    const idx = blockSnapshots.length;
    blockSnapshots.push({ el, originalChildNodes, runs });
    orderedWorkItems.push({ kind: 'block', index: idx, sortNode: el });
  }

  const isInsideCapturedBlock = (node) => {
    let cur = node.parentElement;
    while (cur) {
      if (capturedBlockSet.has(cur)) return true;
      cur = cur.parentElement;
    }
    return false;
  };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      if (isSkippedNode(node)) return NodeFilter.FILTER_REJECT;
      if (isInsideCapturedBlock(node)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let node;
  while ((node = walker.nextNode())) {
    const idx = orphanTextNodes.length;
    orphanTextNodes.push({ node, orig: node.nodeValue });
    allTextSnapshots.set(node, node.nodeValue);
    orderedWorkItems.push({ kind: 'orphan', index: idx, sortNode: node });
  }

  for (const el of document.querySelectorAll('[placeholder], [aria-label], [title], [data-query]')) {
    if (isSkippedAttrElement(el)) continue;
    for (const attr of ATTR_NAMES) {
      const val = el.getAttribute(attr);
      if (val && val.trim()) {
        const idx = originalAttrs.length;
        originalAttrs.push({ el, attr, value: val });
        orderedWorkItems.push({ kind: 'attr', index: idx, sortNode: el });
      }
    }
  }

  // Sort once before any DOM mutation for smooth top-to-bottom progressive rendering
  orderedWorkItems.sort((a, b) => {
    if (a.sortNode === b.sortNode) return a.index - b.index;
    const pos = a.sortNode.compareDocumentPosition(b.sortNode);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return a.index - b.index;
  });

  contentHash = computeContentHash();
}

function restoreEnglishDom() {
  if (!captured) return;
  document.title = originalTitle;
  document.documentElement.lang = SOURCE_LANG;
  document.documentElement.dir = 'ltr';

  for (const { el, originalChildNodes } of blockSnapshots) {
    if (el.isConnected) {
      el.replaceChildren(...originalChildNodes);
    }
  }
  for (const [node, text] of allTextSnapshots) {
    if (node.isConnected) {
      node.nodeValue = text;
    }
  }
  for (const { el, attr, value } of originalAttrs) {
    if (el.isConnected) {
      el.setAttribute(attr, value);
    }
  }
}

function isOnlyProtectedContent(text) {
  const remainder = text.replace(makeProtectedRegex(), '').replace(/[\s/&,.:;·\-–—()]+/g, '');
  return remainder.length === 0;
}

function preserveInitialCase(original, translated, targetLanguage) {
  if (!original || !translated) return translated;
  const origTrim = original.trim();
  const transTrim = translated.trim();
  if (!origTrim || !transTrim) return translated;
  const origFirst = origTrim[0];
  const transFirst = transTrim[0];
  if (
    origFirst === origFirst.toLocaleUpperCase('en') &&
    origFirst !== origFirst.toLocaleLowerCase('en') &&
    transFirst === transFirst.toLocaleLowerCase(targetLanguage) &&
    transFirst !== transFirst.toLocaleUpperCase(targetLanguage)
  ) {
    const idx = translated.indexOf(transFirst);
    return (
      translated.slice(0, idx) +
      transFirst.toLocaleUpperCase(targetLanguage) +
      translated.slice(idx + 1)
    );
  }
  return translated;
}

function maskProtectedTerms(text, protectedTerms) {
  return text.replace(makeProtectedRegex(), (term) => {
    const idx = protectedTerms.length;
    protectedTerms.push(term);
    return `<p${idx}>${term}</p${idx}>`;
  });
}

function restoreProtectedTags(text, protectedTerms) {
  if (protectedTerms.length === 0) return { ok: true, text };
  const seen = new Set();
  const restored = text.replace(/<p(\d+)>[\s\S]*?<\/p\1>/gi, (full, idxStr) => {
    const idx = Number(idxStr);
    if (idx >= 0 && idx < protectedTerms.length) {
      seen.add(idx);
      return protectedTerms[idx];
    }
    return full;
  });
  const hasLeakedTag = /<\/?p\d+>/i.test(restored);
  return { ok: !hasLeakedTag && seen.size === protectedTerms.length, text: restored };
}

async function translatePlainText(translator, rawText, signal, cache, targetLanguage, normalizeCase) {
  const match = rawText.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match || !match[2]) return rawText;
  const [, lead, core, trail] = match;

  const cacheKey = `${normalizeCase ? '1' : '0'}:${core}`;
  if (cache.has(cacheKey)) return lead + cache.get(cacheKey) + trail;

  if (isOnlyProtectedContent(core)) {
    cache.set(cacheKey, core);
    return rawText;
  }

  const protectedTerms = [];
  const masked = maskProtectedTerms(core, protectedTerms);

  let out;
  if (protectedTerms.length === 0) {
    out = await translator.translate(core, { signal });
  } else {
    const rawTranslated = await translator.translate(masked, { signal });
    const restored = restoreProtectedTags(rawTranslated, protectedTerms);
    if (restored.ok) {
      out = restored.text;
    } else {
      const regex = makeProtectedRegex();
      const parts = [];
      let lastIndex = 0;
      let m;
      while ((m = regex.exec(core)) !== null) {
        if (m.index > lastIndex) {
          const seg = core.slice(lastIndex, m.index);
          parts.push(seg.trim() ? await translator.translate(seg, { signal }) : seg);
        }
        parts.push(m[0]);
        lastIndex = regex.lastIndex;
      }
      if (lastIndex < core.length) {
        const seg = core.slice(lastIndex);
        parts.push(seg.trim() ? await translator.translate(seg, { signal }) : seg);
      }
      out = parts.join('');
    }
  }

  if (normalizeCase) {
    out = preserveInitialCase(core, out, targetLanguage);
  }

  cache.set(cacheKey, out);
  return lead + out + trail;
}

/**
 * Serializes a <br>-delimited run into a JSON-serializable payload so it can
 * be both applied progressively to the DOM and cached in sessionStorage.
 */
async function translateBlockRun(translator, run, signal, cache, targetLanguage) {
  const { nodes: runNodes, slots } = run;
  const protectedTerms = [];
  let serialized = '';
  let hasTranslatableText = false;
  let slotCursor = 0;

  for (const node of runNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const val = node.nodeValue || '';
      if (val.trim()) hasTranslatableText = true;
      serialized += maskProtectedTerms(val, protectedTerms);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const slot = slots[slotCursor];
      const idx = slotCursor;
      slotCursor += 1;

      if (slot.visText.trim() && !isSkippedElement(slot.el)) {
        hasTranslatableText = true;
      }

      const innerForPrompt = slot.preserveVerbatim
        ? slot.visText
        : maskProtectedTerms(slot.visText, protectedTerms);
      serialized += `<x${idx}>${innerForPrompt}</x${idx}>`;
    }
  }

  const trimmedMatch = serialized.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!trimmedMatch || !trimmedMatch[2] || !hasTranslatableText) {
    return { mode: 'noop' };
  }

  const [, lead, core, trail] = trimmedMatch;

  if (slots.length === 0) {
    const rawRunText = runNodes.map((n) => n.nodeValue || '').join('');
    const out = await translatePlainText(translator, rawRunText, signal, cache, targetLanguage, false);
    return { mode: 'replace', text: out };
  }

  let translatedCore;
  const cacheKey = `run:${core}`;
  if (cache.has(cacheKey)) {
    translatedCore = cache.get(cacheKey);
  } else {
    translatedCore = await translator.translate(core, { signal });
    cache.set(cacheKey, translatedCore);
  }

  const restoredProtected = restoreProtectedTags(translatedCore, protectedTerms);
  if (restoredProtected.ok) {
    const parts = [];
    const plainChunks = [];
    if (lead) parts.push({ t: 'text', v: lead });

    const slotRegex = /<x(\d+)>([\s\S]*?)<\/x\1>/gi;
    const seenSlots = new Set();
    let lastIndex = 0;
    let m;
    let validSlots = true;

    while ((m = slotRegex.exec(restoredProtected.text)) !== null) {
      if (m.index > lastIndex) {
        const between = restoredProtected.text.slice(lastIndex, m.index);
        plainChunks.push(between);
        parts.push({ t: 'text', v: between });
      }
      const idx = Number(m[1]);
      if (
        idx < 0 ||
        idx >= slots.length ||
        seenSlots.has(idx) ||
        /<\/?[xp]\d+>/i.test(m[2])
      ) {
        validSlots = false;
        break;
      }
      seenSlots.add(idx);
      parts.push({ t: 'slot', i: idx, v: m[2] });
      lastIndex = slotRegex.lastIndex;
    }

    if (validSlots && seenSlots.size === slots.length) {
      if (lastIndex < restoredProtected.text.length) {
        const tailText = restoredProtected.text.slice(lastIndex);
        plainChunks.push(tailText);
        parts.push({ t: 'text', v: tailText });
      }
      if (!plainChunks.some((chunk) => /<\/?[xp]\d+>/i.test(chunk))) {
        if (trail) parts.push({ t: 'text', v: trail });
        return { mode: 'hydrated', parts };
      }
    }
  }

  // Graceful fallback: translate individual text nodes inside this run
  const values = [];
  for (const textNode of collectFallbackTextNodes(runNodes)) {
    if (signal.aborted) return { mode: 'noop' };
    const orig = allTextSnapshots.get(textNode) ?? textNode.nodeValue;
    values.push(
      await translatePlainText(translator, orig, signal, cache, targetLanguage, false)
    );
  }
  return { mode: 'textUpdates', values };
}

function applyBlockPayload(block, runPayloads, targetLanguage) {
  if (!block.el.isConnected) return;
  const newChildren = [];
  let usedReplace = false;
  let runIdx = 0;

  for (const item of block.runs) {
    if (item.type === 'br') {
      newChildren.push(item.node);
      continue;
    }

    const payload = runPayloads[runIdx++];
    if (!payload || payload.mode === 'noop') {
      newChildren.push(...item.nodes);
    } else if (payload.mode === 'replace') {
      usedReplace = true;
      newChildren.push(document.createTextNode(payload.text));
    } else if (payload.mode === 'hydrated') {
      usedReplace = true;
      for (const part of payload.parts) {
        if (part.t === 'text') {
          newChildren.push(document.createTextNode(part.v));
        } else {
          const slot = item.slots[part.i];
          if (!slot) continue;
          if (!slot.preserveVerbatim && slot.textNode) {
            const origMatch = slot.origInnerText.match(/^(\s*)([\s\S]*?)(\s*)$/);
            const lead = origMatch ? origMatch[1] : '';
            const trail = origMatch ? origMatch[3] : '';
            let nextInner = part.v.trim();
            if (slot.el.closest('nav, #quick-labels')) {
              nextInner = preserveInitialCase(slot.origInnerText, nextInner, targetLanguage);
            }
            slot.textNode.nodeValue = lead + nextInner + trail;
          }
          newChildren.push(slot.el);
        }
      }
    } else if (payload.mode === 'textUpdates') {
      const fallbackNodes = collectFallbackTextNodes(item.nodes);
      for (let i = 0; i < fallbackNodes.length && i < payload.values.length; i++) {
        if (fallbackNodes[i].isConnected) {
          fallbackNodes[i].nodeValue = payload.values[i];
        }
      }
    }
  }

  if (usedReplace) {
    block.el.replaceChildren(...newChildren);
  }
}

function setControlsDisabled(ctx, disabled) {
  if (ctx.select) ctx.select.disabled = disabled;
  if (ctx.consent) ctx.consent.disabled = disabled;
  if (ctx.applyBtn) {
    if (disabled) {
      ctx.applyBtn.disabled = true;
    } else if (typeof ctx.syncConsentAndApply === 'function') {
      ctx.syncConsentAndApply();
    } else {
      ctx.applyBtn.disabled = !ctx.select?.value;
    }
  }
}

function setTranslatedButtonState(ctx, translated) {
  if (!ctx.trigger || !ctx.triggerLabel) return;
  if (translated) {
    ctx.trigger.dataset.translated = 'true';
    ctx.trigger.classList.add('is-translated');
    ctx.trigger.removeAttribute('popovertarget');
    ctx.triggerLabel.textContent = 'Revert to English';
  } else {
    delete ctx.trigger.dataset.translated;
    ctx.trigger.classList.remove('is-translated');
    ctx.trigger.setAttribute('popovertarget', 'translatePopover');
    ctx.triggerLabel.textContent = 'Translate';
  }
}

async function createTranslatorWithRetry(targetLanguage, signal, progressTarget, initialAvailability) {
  const createOptions = {
    sourceLanguage: SOURCE_LANG,
    targetLanguage,
    signal,
    monitor(m) {
      m.addEventListener('downloadprogress', (e) => {
        const pct = Math.round((e.loaded || 0) * 100);
        setStatus(progressTarget, `Downloading AI translation pack… ${pct}%`);
      });
    },
  };

  try {
    return await Translator.create(createOptions);
  } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'NotAllowedError') {
      throw err;
    }

    if ((err?.name === 'NotSupportedError' || err?.name === 'UnknownError') && !signal?.aborted) {
      await delay(350, signal);
      let postState = await Translator.availability({
        sourceLanguage: SOURCE_LANG,
        targetLanguage,
      });

      if (postState === 'downloading') {
        await delay(600, signal);
        postState = await Translator.availability({
          sourceLanguage: SOURCE_LANG,
          targetLanguage,
        });
      }

      if (
        postState === 'available' ||
        (initialAvailability !== 'unavailable' && postState === 'downloadable')
      ) {
        return Translator.create({
          sourceLanguage: SOURCE_LANG,
          targetLanguage,
          signal,
        });
      }
    }

    throw err;
  }
}

export async function translatePage(ctx) {
  const { targetLanguage, popover, select, statusEl, autoToast, isAutoResume } = ctx;
  const progressTarget = autoToast || statusEl;

  activeController?.abort();
  activeController = new AbortController();
  const { signal } = activeController;

  if (activeTranslator) {
    try {
      activeTranslator.destroy();
    } catch {
      // Ignore cleanup errors
    }
    activeTranslator = null;
  }

  captureOriginals();
  setControlsDisabled(ctx, true);

  let translator = null;

  try {
    // Fast path: instant synchronous hydration from sessionStorage cache
    const cached = readPageCache(targetLanguage);
    if (
      cached &&
      cached.v === CACHE_VERSION &&
      cached.hash === contentHash &&
      Array.isArray(cached.blocks) &&
      Array.isArray(cached.orphans) &&
      Array.isArray(cached.attrs) &&
      cached.blocks.length === blockSnapshots.length &&
      cached.orphans.length === orphanTextNodes.length &&
      cached.attrs.length === originalAttrs.length
    ) {
      if (popover && typeof popover.hidePopover === 'function' && popover.matches(':popover-open')) {
        popover.hidePopover();
      }
      setStatus(statusEl, '');
      setStatus(autoToast, '');

      document.documentElement.lang = targetLanguage;
      document.documentElement.dir = RTL_LANGS.has(targetLanguage) ? 'rtl' : 'ltr';
      document.title = cached.title;
      for (let i = 0; i < blockSnapshots.length; i++) {
        applyBlockPayload(blockSnapshots[i], cached.blocks[i], targetLanguage);
      }
      for (let i = 0; i < orphanTextNodes.length; i++) {
        const { node } = orphanTextNodes[i];
        if (node.isConnected) node.nodeValue = cached.orphans[i];
      }
      for (let i = 0; i < originalAttrs.length; i++) {
        const { el, attr } = originalAttrs[i];
        if (el.isConnected) el.setAttribute(attr, cached.attrs[i]);
      }

      saveSessionLang(targetLanguage);
      setTranslatedButtonState(ctx, true);
      return;
    }

    const availability = await Translator.availability({
      sourceLanguage: SOURCE_LANG,
      targetLanguage,
    });

    if (availability === 'unavailable') {
      setStatus(autoToast, '');
      setStatus(statusEl, 'This language pack is unavailable in your browser.');
      select?.querySelector(`option[value="${CSS.escape(targetLanguage)}"]`)?.remove();
      if (isAutoResume) {
        clearSessionLang();
      } else if (popover && !popover.matches(':popover-open') && typeof popover.showPopover === 'function') {
        popover.showPopover();
      }
      return;
    }

    if (availability !== 'available') {
      setStatus(progressTarget, 'Downloading AI translation pack… 0%');
    } else {
      setStatus(progressTarget, 'Translating page… 0%');
    }

    try {
      translator = await createTranslatorWithRetry(
        targetLanguage,
        signal,
        progressTarget,
        availability
      );
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        setStatus(autoToast, '');
        setStatus(
          statusEl,
          "Download permission timed out while loading. Click 'Translate page' again to start the download."
        );
        if (!isAutoResume && popover && !popover.matches(':popover-open') && typeof popover.showPopover === 'function') {
          popover.showPopover();
        }
        return;
      }
      throw err;
    }

    activeTranslator = translator;

    const activeOption = select?.querySelector(`option[value="${CSS.escape(targetLanguage)}"]`);
    if (activeOption) {
      activeOption.dataset.availability = 'available';
    }

    // Ensure popover is closed before progressive DOM mutations begin
    if (popover && typeof popover.hidePopover === 'function' && popover.matches(':popover-open')) {
      popover.hidePopover();
    }
    setStatus(statusEl, '');

    document.documentElement.lang = targetLanguage;
    document.documentElement.dir = RTL_LANGS.has(targetLanguage) ? 'rtl' : 'ltr';

    const totalWork = 1 + orderedWorkItems.length;
    let completed = 0;
    let lastShownPct = -2;

    const reportProgress = () => {
      const pct = totalWork > 0 ? Math.min(100, Math.round((completed / totalWork) * 100)) : 100;
      if (pct === 100 || pct - lastShownPct >= 2) {
        lastShownPct = pct;
        setStatus(progressTarget, `Translating page… ${pct}%`);
      }
    };

    reportProgress();

    const cache = new Map();
    const blockPayloads = new Array(blockSnapshots.length);
    const orphanPayloads = new Array(orphanTextNodes.length);
    const attrPayloads = new Array(originalAttrs.length);

    const translatedTitle = await translatePlainText(
      translator,
      originalTitle,
      signal,
      cache,
      targetLanguage,
      false
    );
    if (signal.aborted) return;
    document.title = translatedTitle;
    completed += 1;
    reportProgress();

    // Progressive top-to-bottom translation and immediate DOM rendering
    for (const item of orderedWorkItems) {
      if (signal.aborted) return;

      if (item.kind === 'block') {
        const block = blockSnapshots[item.index];
        const runPayloads = [];
        for (const runItem of block.runs) {
          if (signal.aborted) return;
          if (runItem.type === 'run') {
            runPayloads.push(
              await translateBlockRun(translator, runItem, signal, cache, targetLanguage)
            );
          }
        }
        if (signal.aborted) return;
        blockPayloads[item.index] = runPayloads;
        applyBlockPayload(block, runPayloads, targetLanguage);
      } else if (item.kind === 'orphan') {
        const { node, orig } = orphanTextNodes[item.index];
        let translated = orig;
        if (node.isConnected) {
          const sourceOverride = node.parentElement
            ?.closest('[data-translate-source]')
            ?.getAttribute('data-translate-source');
          let textToTranslate = orig;
          if (sourceOverride) {
            const wsMatch = orig.match(/^(\s*)[\s\S]*?(\s*)$/);
            textToTranslate = (wsMatch ? wsMatch[1] : '') + sourceOverride + (wsMatch ? wsMatch[2] : '');
          }
          translated = await translatePlainText(
            translator,
            textToTranslate,
            signal,
            cache,
            targetLanguage,
            true
          );
          if (signal.aborted) return;
          if (node.isConnected) node.nodeValue = translated;
        }
        orphanPayloads[item.index] = translated;
      } else if (item.kind === 'attr') {
        const { el, attr, value } = originalAttrs[item.index];
        let translated = value;
        if (el.isConnected) {
          translated = await translatePlainText(
            translator,
            value,
            signal,
            cache,
            targetLanguage,
            false
          );
          if (signal.aborted) return;
          if (el.isConnected) el.setAttribute(attr, translated);
        }
        attrPayloads[item.index] = translated;
      }

      completed += 1;
      reportProgress();
    }

    if (signal.aborted) return;

    setStatus(autoToast, '');
    setStatus(statusEl, '');

    writePageCache(targetLanguage, {
      v: CACHE_VERSION,
      hash: contentHash,
      title: translatedTitle,
      blocks: blockPayloads,
      orphans: orphanPayloads,
      attrs: attrPayloads,
    });

    saveSessionLang(targetLanguage);
    setTranslatedButtonState(ctx, true);
  } catch (err) {
    if (err?.name === 'AbortError') return;
    console.error('Translation failed:', err);
    setStatus(autoToast, '');
    if (isAutoResume) {
      setStatus(statusEl, '');
      clearSessionLang();
    } else {
      setStatus(statusEl, 'Translation could not be completed. Please try again.');
      if (popover && !popover.matches(':popover-open') && typeof popover.showPopover === 'function') {
        popover.showPopover();
      }
    }
    restoreEnglishDom();
    setTranslatedButtonState(ctx, false);
  } finally {
    if (translator) {
      try {
        translator.destroy();
      } catch {
        // Ignore cleanup errors if already destroyed
      }
      if (activeTranslator === translator) {
        activeTranslator = null;
      }
    }
    setControlsDisabled(ctx, false);
  }
}

export function revertToEnglish(ctx) {
  activeController?.abort();
  activeController = null;

  if (activeTranslator) {
    try {
      activeTranslator.destroy();
    } catch {
      // Ignore cleanup errors
    }
    activeTranslator = null;
  }

  clearSessionLang();
  restoreEnglishDom();
  setTranslatedButtonState(ctx, false);
  setStatus(ctx.statusEl, '');
  setStatus(ctx.autoToast, '');
  ctx.syncConsentAndApply?.();
}

window.addEventListener('pagehide', () => {
  activeController?.abort();
  if (activeTranslator) {
    try {
      activeTranslator.destroy();
    } catch {
      // Ignore cleanup errors
    }
    activeTranslator = null;
  }
});
