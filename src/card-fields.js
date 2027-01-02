/**
 * A PICTURE DOES NOT SHOW A TYPED CARD NUMBER OR CODE, AND IS NEVER LATE OR MISSING FOR IT (`capture-hides-fields`).
 *
 * A screenshot draws what a field holds. While one is taken, the documents of the tab, the payment company's own frame on
 * another site included, hide the text of the fields that hold a card or a one-time code, and show it again right after.
 * Only the characters go: the field's box, the amounts, the buttons and everything else are drawn as they are.
 *
 * ONLY FOR A DESKTOP THAT KNOWS IT, which says so by sending `hideFields`, a list that may be empty. An older one would take
 * a hidden field for an empty one and could fill it in again, so for it a screenshot is what it always was.
 *
 * WHICH FIELDS: the refs in `hideFields` (fields the desktop read on this page), and the ones the page's own code says are a
 * card's: a standard `autocomplete` token (`cc-number`, `cc-csc`, `cc-exp`, `one-time-code`), a name or id that is the word
 * itself (`cardNumber`, `cvc`), or a full card number by its digits, in one field or over several. Nothing of what a field
 * holds leaves the page: each document answers with counts and places.
 *
 * HOW, in one call to each document: a made style sheet, which a page's Content-Security-Policy does not reach (it ignores a
 * <style> without a word), then the field's own inline style where the page's rule still wins, then `visibility: hidden`. The
 * computed result is read each time. `transition: none`, because a transition comes before every `!important`.
 *
 * DRAWN SO, NOT ONLY COMPUTED: a frame on another site is drawn by a process of its own, and a picture of a tab in the
 * background took that frame as it had last been drawn, the number in it, though its style already said transparent
 * (measured). So each document counts its drawn frames (`seen`). Where a field was not drawn hidden in time, or is drawn
 * anew meanwhile, its box is covered in the picture itself (`cover`).
 *
 * NO WAITING: the documents are asked while Foxl's own border is taken off the page, which a screenshot waits for anyway. A
 * frame that has not answered by then is drawn as it is, unless it said before that a card is typed in it (`watchCards`):
 * only that one is waited for, FRAMES_MS at most, and not again while it stays stuck. Whatever fails here, the picture is
 * returned, with how many fields (`shownFields`) or frames (`unreadFrames`) it shows as they are.
 *
 * NOT COVERED: text the page itself draws from what was typed (a card preview).
 */
const MARK = 'data-foxl-hidden-text';
const CLEAR = '-webkit-text-fill-color:transparent!important;-webkit-text-stroke:0 transparent!important;text-shadow:none!important;text-decoration:none!important';
/** Three ids: the rule stands among the page's own, whose `!important` it has to outrank. */
const ON = `[${MARK}]:not(#foxl#foxl#foxl)`;
const HIDE = `${ON}:not([${MARK}="shown"])`;
// The transition stays off while the text comes back too (`clear`), or the page's own would fade it in.
const RULE = `${ON},${ON} *{transition:none!important}`
  + `${HIDE},${HIDE} *{caret-color:transparent!important;-webkit-text-security:disc!important;${CLEAR}}`
  + `${HIDE}::selection,${HIDE} *::selection{background:transparent!important;${CLEAR}}`
  // A background clipped to the text draws the characters' shapes whatever their own colour is.
  + `${ON}[${MARK}="clip"]{background-clip:border-box!important;background-image:none!important}`;

/** A document that can answer does within a few ms. Counted from the question, so it is over before the border is gone; an answer that comes later still covers its fields. */
const ANSWER_MS = 16;
/** The tab's own document, whose border is waited for as long (page-capture.js `hideOverlay`). */
const TOP_MS = 500;
/** A frame that said a card is typed in it. */
const FRAMES_MS = 500;
/** How long a hidden field may take to be drawn so before it is covered in the picture instead. */
const SEEN_MS = 250;
/** In the background, where nothing is drawn by itself: pictures nobody gets, which make the frames draw. */
const DRAWS_MAX = 2;
const ONE_MS = 250;
const REFS_MAX = 200;

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/*
 * Runs in each document, in the extension's own world, where the page cannot reach it. Self-contained: Chrome sends its
 * source. `watch` says whether a card is typed here and tells when one is, `mark` hides the fields, `seen` says whether
 * they were drawn so, `places` where the ones that show are (all of them with `every`), `clear` puts everything back. That
 * also happens by itself after `ttlMs`, so a stopped service worker leaves no field blank.
 */
function cardFields({ phase, mark, rule, refs = [], reread, ttlMs, token, every }) {
  if (phase === 'watch' && window.__foxlCardWatch) return null;
  const roots = [];
  const inner = (el) => {
    if (el.shadowRoot) return el.shadowRoot;
    if (!el.localName.includes('-')) return null;
    // Firefox has it on the element.
    try { return (chrome.dom ? chrome.dom.openOrClosedShadowRoot(el) : el.openOrClosedShadowRoot) ?? null; } catch { return null; }
  };
  const walk = (root) => {
    roots.push(root);
    for (const el of root.querySelectorAll('*')) { const shadow = inner(el); if (shadow) walk(shadow); }
  };
  walk(document);
  const everywhere = (selector) => roots.flatMap((root) => [...root.querySelectorAll(selector)]);
  const ours = (sheet) => { try { return sheet.cssRules[0]?.selectorText?.startsWith(`[${mark}]`) === true; } catch { return false; } };
  const fillOf = (el) => getComputedStyle(el).getPropertyValue('-webkit-text-fill-color');
  const hidden = (el) => getComputedStyle(el).visibility !== 'visible' || /^(?:transparent|rgba\(\d+, \d+, \d+, 0\))$/.test(fillOf(el));
  const shows = (el) => ![el, ...el.querySelectorAll('*')].every(hidden) || (getComputedStyle(el).visibility === 'visible' && getComputedStyle(el).backgroundClip.includes('text'));
  const clear = () => {
    const was = window.__foxlHiddenText;
    delete window.__foxlHiddenText;
    clearTimeout(was?.timer);
    was?.watch.disconnect();
    const all = everywhere(`[${mark}]`);
    for (const el of all) el.setAttribute(mark, 'shown');
    for (const [el, style] of was?.inline ?? []) { if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style); }
    for (const el of all) fillOf(el);
    for (const el of all) el.removeAttribute(mark);
    for (const root of roots) try { if ([...root.adoptedStyleSheets].some(ours)) root.adoptedStyleSheets = [...root.adoptedStyleSheets].filter((sheet) => !ours(sheet)); } catch { /* none was made */ }
  };
  if (phase === 'clear') { clear(); return {}; }
  if (phase === 'seen') {
    const now = window.__foxlHiddenText;
    return { seen: !now || now.frames >= 2, out: !now || [...now.inView].every(([el, inView]) => inView === false || !el.getClientRects().length) };
  }

  const NOT_TEXT = new Set(['hidden', 'checkbox', 'radio', 'submit', 'button', 'image', 'file', 'reset', 'range', 'color']);
  const isField = (el) => (el instanceof HTMLInputElement && !NOT_TEXT.has(el.type)) || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
  const holds = (el) => (isField(el) ? el.value !== '' : el.textContent.trim() !== '');
  const TOKEN = /(?:^|\s)(?:cc-number|cc-csc|cc-exp|cc-exp-month|cc-exp-year|one-time-code)(?:\s|$)/i;
  const NAME = /^(?:credit|debit|payment|encrypted)?(?:card(?:no|num|number)|cc(?:no|num|number)|(?:card|cc)?(?:cvc2?|cvv2?|cvn|csc)|(?:card|cc)?(?:security|verification)code)\d{0,2}$/;
  // `payment[card_number]` is its last part, or all of it read as one word.
  const named = (words) => [words, String(words || '').split(/[[\].:]+/).filter(Boolean).at(-1)]
    .some((w) => NAME.test(String(w || '').toLowerCase().replace(/[^a-z0-9]/g, '')));
  const digits = (el) => {
    const bare = String(el.value).normalize('NFKC').replace(/[\s.\u00b7\u2013-]/g, '');
    return /^\d+$/.test(bare) ? bare : '';
  };
  // A card network's first digits and lengths, and the check digit (ISO/IEC 7812-1).
  const isCard = (number) => {
    if (!/^(?:[4569]\d|2[2-7]|3\d)\d{12,17}$/.test(number)) return false;
    let sum = 0;
    for (let i = 0; i < number.length; i++) {
      let n = Number(number[number.length - 1 - i]);
      if (i % 2) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
    }
    return sum % 10 === 0;
  };
  /** The fields of one document or shadow root that the page's own code, or their digits, say are a card's or a code's. */
  const cardsIn = (root) => {
    const found = [];
    const fields = [...root.querySelectorAll('input,textarea,select')].filter(isField);
    const tokens = (el) => el.getAttribute('autocomplete') || '';
    for (const el of fields) if (TOKEN.test(tokens(el)) || named(el.name) || named(el.id) || isCard(digits(el))) found.push(el);
    // A number typed over several boxes, and a code drawn one box a digit, which has the token on its first box only.
    fields.forEach((el, i) => {
      for (let n = 1, run = digits(el); run && run.length <= 6 * n && n < 5 && fields[i + n]; n++) {
        const next = digits(fields[i + n]);
        if (!next || next.length > 6) break;
        run += next;
        if (isCard(run)) { found.push(...fields.slice(i, i + n + 1)); break; }
      }
      if (el.maxLength === 1 && /(?:^|\s)one-time-code(?:\s|$)/i.test(tokens(el))) for (const box of fields.slice(i, i + 10)) { if (box.maxLength !== 1) break; found.push(box); }
    });
    return found;
  };

  if (phase === 'watch') {
    const watch = window.__foxlCardWatch = { told: false };
    document.addEventListener('input', (event) => {
      if (watch.told) return;
      const el = event.composedPath()[0];
      // In a closed shadow root the event is its host's. Most of what is typed is no digit of a card and no named field.
      const own = el instanceof Element && isField(el);
      if (own && !digits(el) && !TOKEN.test(el.getAttribute('autocomplete') || '') && !named(el.name) && !named(el.id)) return;
      if (!(own ? cardsIn(el.getRootNode()) : roots.flatMap(cardsIn)).some(holds)) return;
      watch.told = true;
      try { chrome.runtime.sendMessage({ type: 'CARD_TYPED' }).catch(() => {}); } catch { /* the extension was updated meanwhile */ }
    }, { capture: true, passive: true });
    return { fields: roots.flatMap(cardsIn).filter(holds).length };
  }

  // A ref names an element of the tab's own document, the one the page reads list. One this document never gave is another page's.
  const found = new Set();
  const gone = [];
  if (window === window.top) for (const ref of refs) {
    const given = window.__pilotElementMap?.[ref];
    const el = given?.deref();
    if (given && !el?.isConnected) gone.push(ref);
    else if (el && (isField(el) || el.isContentEditable)) found.add(el);
  }
  for (const root of roots) for (const el of cardsIn(root)) found.add(el);
  const held = [...found].filter(holds);

  let answer;
  if (phase === 'mark') {
    clear();
    if (!held.length && window.__foxlCardWatch) window.__foxlCardWatch.told = false; // it is told again when one is typed
    answer = { fields: held.length, gone, frames: window.length, top: window === window.top };
    if (held.length && !(reread && gone.length)) {
      const now = { frames: 0, inView: new Map(held.map((el) => [el, null])), inline: new Map() };
      window.__foxlHiddenText = now;
      now.timer = setTimeout(clear, ttlMs);
      for (const el of held) el.setAttribute(mark, getComputedStyle(el).backgroundClip.includes('text') ? 'clip' : '');
      for (const root of new Set(held.map((el) => el.getRootNode()))) try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(rule);
        root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      } catch { /* the inline style below */ }
      for (const el of held.filter(shows)) {
        now.inline.set(el, el.getAttribute('style'));
        const put = (name, value) => el.style.setProperty(name, value, 'important');
        put('transition', 'none'); put('-webkit-text-fill-color', 'transparent'); put('-webkit-text-stroke', '0 transparent');
        put('text-shadow', 'none'); put('text-decoration', 'none'); put('caret-color', 'transparent');
        if (shows(el)) put('visibility', 'hidden');
      }
      now.watch = new IntersectionObserver((entries) => { for (const e of entries) now.inView.set(e.target, e.isIntersecting); });
      for (const el of held) now.watch.observe(el);
      const next = () => { if (++now.frames < 2) requestAnimationFrame(next); };
      requestAnimationFrame(next);
    }
  } else {
    // `places`: boxes in this document's own view, where this document stands among its parent's frames, and where its own frames are.
    const boxOf = (el) => { const at = el.getBoundingClientRect(); return { x: at.left, y: at.top, width: at.width, height: at.height }; };
    const path = [];
    for (let w = window; w !== w.parent; w = w.parent) { let i = 0; while (i < w.parent.length && w.parent[i] !== w) i++; path.unshift(i); }
    const inside = {};
    for (const el of everywhere('iframe,frame')) for (let i = 0; i < window.length; i++) if (window[i] === el.contentWindow) {
      const at = el.getBoundingClientRect(), style = getComputedStyle(el);
      inside[i] = { x: at.left + el.clientLeft + parseFloat(style.paddingLeft), y: at.top + el.clientTop + parseFloat(style.paddingTop) };
    }
    answer = { boxes: held.filter((el) => every || shows(el)).map(boxOf).filter((b) => b.width > 0 && b.height > 0), path, inside };
  }
  // The same answer by message: executeScript answers only once every frame has, and one may be busy.
  if (token) try { chrome.runtime.sendMessage({ type: 'CARD_FIELDS_READ', token, answer }).catch(() => {}); } catch { /* the extension was updated meanwhile */ }
  return answer;
}

const inject = (target, details) => chrome.scripting.executeScript({
  target, injectImmediately: true, func: cardFields, args: [{ ...details, mark: MARK, rule: RULE }],
});

/** One document's answer, or null: it went away, or did not answer in time. */
const askOne = (tabId, documentId, details) => Promise.race([
  inject({ tabId, documentIds: [documentId] }, details).then((results) => results[0]?.result ?? null, () => null),
  sleep(ONE_MS).then(() => null),
]);

/*
 * THE DOCUMENTS A CARD IS TYPED IN, as they said themselves, in Foxl's own tabs only: after each step of Foxl in a tab its
 * documents are given one listener each, and a document that holds a card, then or later, says that much and no more.
 * In memory: a service worker that was restarted learns it again from the next picture. Only for a desktop that says it knows of
 * hidden fields (`hidesFields` beside its command), like the hiding itself.
 */
const typed = new Map(); // tabId -> Map<frameId, documentId>
const watching = new Set(); // tabIds asked, and not all answered
const stuck = new Set(); // documentIds waited for in vain, until they answer
function noteTyped(tabId, frameId, documentId, holds) {
  if (tabId == null || !documentId) return;
  const frames = typed.get(tabId) ?? new Map();
  if (holds) frames.set(frameId, documentId); else if (frames.get(frameId) === documentId) frames.delete(frameId);
  if (frames.size) typed.set(tabId, frames); else typed.delete(tabId);
}

/** After a step of Foxl in this tab; nothing waits for it. */
export function watchCards(tabId) {
  if (watching.has(tabId)) return;
  watching.add(tabId);
  const done = () => watching.delete(tabId);
  inject({ tabId, allFrames: true }, { phase: 'watch' })
    .then((results) => { for (const r of results) if (r.result?.fields) noteTyped(tabId, r.frameId, r.documentId, true); })
    .then(done, done);
}

const questions = new Map(); // token -> (sender, answer)
chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message?.type === 'CARD_TYPED') noteTyped(sender.tab?.id, sender.frameId, sender.documentId, true);
  if (message?.type === 'CARD_FIELDS_READ') questions.get(message.token)?.(sender.documentId, sender.frameId, message.answer);
});
chrome.tabs.onRemoved.addListener((tabId) => { typed.delete(tabId); });

/** A PNG with these boxes of it filled, or null. In its own pixels. */
async function cover(base64, boxes) {
  try {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    context.fillStyle = '#d0d0d0';
    for (const b of boxes) context.fillRect(Math.floor(b.x), Math.floor(b.y), Math.ceil(b.width) + 1, Math.ceil(b.height) + 1);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
    return btoa(text);
  } catch { return null; }
}

/** A desktop that does not know of hidden fields: a screenshot as it always was. */
const AS_IT_IS = { ready: async () => null, finish: async (base64) => ({ base64, said: {} }), end: async () => {} };

/**
 * Starts to hide the tab's card fields, for one picture. Nothing of it throws or keeps a picture from being taken.
 *
 *   ready(draw)            resolves when the picture may be taken. `draw` takes one nobody gets, in a tab that draws nothing
 *                          by itself. Resolves to refs when `reread` was asked for and fields named are gone from the page
 *                          that named them: the desktop then reads the page and asks again, before any picture.
 *   finish(base64, rect)   the picture, fields covered in it that were not drawn hidden, and what the answer says of it.
 *                          `rect` is what it shows, in the page's view.
 *   end()                  everything is shown again.
 */
export function hideCards(tabId, { hideFields, reread = false }, deadline) {
  if (!Array.isArray(hideFields)) return AS_IT_IS;
  const refs = [...new Set(hideFields.filter((r) => typeof r === 'string' && /^ref_\d+$/.test(r)))].slice(0, REFS_MAX);
  const token = crypto.randomUUID();
  const asked = Date.now();
  const answers = new Map(); // documentId -> answer
  const doubtful = new Set(); // documents whose fields may be drawn as they were
  let top = false;
  let settled = false;
  let ready = false;
  let waitedFor = 0;
  const note = (documentId, frameId, answer) => {
    if (!documentId || !answer || answers.has(documentId)) return;
    answers.set(documentId, answer);
    stuck.delete(documentId);
    noteTyped(tabId, frameId, documentId, answer.fields > 0);
    if (frameId === 0) top = true;
    // Too late to be drawn hidden: covered.
    if (ready && answer.fields) doubtful.add(documentId);
  };
  questions.set(token, note);
  const question = inject({ tabId, allFrames: true }, { phase: 'mark', refs, reread, token, ttlMs: Math.max(1_000, deadline - asked + 1_000) })
    .then((results) => { for (const r of results) note(r.documentId, r.frameId, r.result); }, () => {})
    .then(() => { settled = true; });
  const expected = () => [...answers.values()].reduce((n, a) => n + a.frames, 1);
  const all = () => settled || (top && answers.size >= expected());
  const until = async (test, end) => { while (!test() && Date.now() < end) await sleep(4); };
  const withFields = () => [...answers].filter(([, a]) => a.fields > 0).map(([id]) => id);

  return {
    async ready(draw = null) {
      await until(() => all() || (top && Date.now() >= asked + ANSWER_MS), asked + TOP_MS);
      const silent = () => [...typed.get(tabId)?.values() ?? []].filter((id) => !answers.has(id) && !stuck.has(id));
      if (!settled && silent().length) {
        waitedFor = silent().length;
        await until(() => settled || !silent().length, Date.now() + FRAMES_MS);
        if (!settled) for (const id of silent()) stuck.add(id);
      }
      const gone = [...answers.values()].flatMap((a) => a.gone);
      if (reread && gone.length) return gone;
      // The tab's own document is drawn anew for the debugger's picture; another site's frame is not (header).
      const topId = [...answers].find(([, a]) => a.top)?.[0];
      let left = withFields().filter((id) => !draw || id !== topId);
      for (let n = 0, end = Date.now() + SEEN_MS; left.length; n++) {
        const said = await Promise.all(left.map(async (id) => [id, await askOne(tabId, id, { phase: 'seen' })]));
        // Out of view: not in a picture of the view, and covered in one of the whole page.
        for (const [id, a] of said) if (a && !a.seen && a.out) doubtful.add(id);
        left = said.filter(([, a]) => !a?.seen && !a?.out).map(([id]) => id);
        if (!left.length || (draw ? n >= DRAWS_MAX : Date.now() >= end)) break;
        if (draw) await draw().catch(() => {}); else await sleep(8);
      }
      for (const id of left) doubtful.add(id);
      ready = true;
      return null;
    },

    async finish(base64, rect) {
      const said = { hiddenFields: 0, ...(waitedFor ? { waitedFor } : {}) };
      const ids = withFields();
      const boxes = [];
      let shown = 0;
      if (ids.length) {
        const places = new Map(await Promise.all(ids.map(async (id) => [id, await askOne(tabId, id, { phase: 'places', refs, every: doubtful.has(id) })])));
        for (const id of ids) {
          const at = places.get(id), fields = answers.get(id).fields;
          said.hiddenFields += fields;
          if (!at) { if (doubtful.has(id)) shown += fields; continue; }
          if (!at.boxes.length) continue;
          // Where its frame is, from each document around it.
          let x = 0, y = 0, known = true;
          for (let n = 0; n < at.path.length && known; n++) {
            const around = at.path.slice(0, n).join();
            let parent = [...places.values()].find((p) => p?.path.join() === around);
            if (!parent) for (const other of answers.keys()) if (!places.has(other)) {
              places.set(other, await askOne(tabId, other, { phase: 'places' }));
              if (places.get(other)?.path.join() === around) { parent = places.get(other); break; }
            }
            const frame = parent?.inside[at.path[n]];
            if (frame) { x += frame.x; y += frame.y; } else known = false;
          }
          if (known) boxes.push(...at.boxes.map((b) => ({ ...b, x: b.x + x, y: b.y + y }))); else shown += at.boxes.length;
        }
      }
      const inPicture = boxes.filter((b) => b.x < rect.x + rect.width && b.y < rect.y + rect.height && b.x + b.width > rect.x && b.y + b.height > rect.y);
      let picture = base64;
      if (inPicture.length) {
        const width = new DataView(Uint8Array.from(atob(base64.slice(0, 44)), (c) => c.charCodeAt(0)).buffer).getUint32(16);
        const scale = width / rect.width;
        const covered = await cover(base64, inPicture.map((b) => ({ x: (b.x - rect.x) * scale, y: (b.y - rect.y) * scale, width: b.width * scale, height: b.height * scale })));
        if (covered) { picture = covered; said.coveredFields = inPicture.length; } else shown += inPicture.length;
      }
      if (shown) { said.shownFields = shown; said.hiddenFields = Math.max(0, said.hiddenFields - shown); }
      const unread = top ? expected() - answers.size : 1;
      if (unread > 0) said.unreadFrames = unread;
      return { base64: picture, said };
    },

    async end() {
      const close = () => { questions.delete(token); };
      if (settled) close(); else question.then(close);
      const ids = withFields();
      if (ids.length) await Promise.all(ids.map((id) => askOne(tabId, id, { phase: 'clear' })));
    },
  };
}
