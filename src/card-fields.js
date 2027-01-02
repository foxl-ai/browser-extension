/**
 * A PICTURE NEVER SHOWS A TYPED CARD NUMBER OR CODE (`capture-hides-fields`).
 *
 * A screenshot draws what a field holds. Just before one is taken, every document of the tab, the payment company's own
 * frame on another site included, hides the text of the fields that hold a card or a one-time code, and shows it again
 * right after. Only the characters go: the field's box, the amounts, the buttons and everything else are drawn as they are.
 *
 * WHICH FIELDS: the refs Foxl Desktop names (`hideFields`, fields it read on this page), and, with no list at all, the ones
 * this page's own code says are a card's: a standard `autocomplete` token (`cc-number`, `cc-csc`, `cc-exp`,
 * `one-time-code`), a name or id that is the word itself (`cardNumber`, `cvc`), or a full card number by its digits, in one
 * field or over several. Nothing of what a field holds leaves the page: each document answers with counts.
 *
 * HOW: `chrome.scripting.insertCSS` with `origin: 'USER'`. A page's Content-Security-Policy does not reach it, and a user
 * rule's `!important` comes before any of the page's own, its inline `style` included (CSS Cascade, "Cascade Sorting
 * Order"). `transition: none`, because a transition comes before every `!important`. It does not reach into a shadow
 * tree (measured in Chromium): there the same rule is a made style sheet, which the policy does not reach either.
 *
 * CHECKED, NOT ASSUMED: the computed fill of each of those characters is read before the picture and again after it (a page
 * can draw a field anew in between). One that is still drawn, or a named field that is no longer there, fails the
 * screenshot with the reason, after one more try.
 *
 * AND DRAWN SO, NOT ONLY COMPUTED: a frame on another site is drawn by a process of its own, and a picture of a tab in
 * the background took that frame as it had last been drawn, the number in it, though its style already said transparent
 * (measured). So each of those documents counts its own drawn frames, and the picture waits for two of them (`seen`); in
 * the background, where nothing is drawn by itself, pictures nobody gets make it draw. Chrome does not draw such a frame
 * at all while it is out of view: a picture of the view leaves it out, and for one of the whole page the frames out of
 * view are left out of it (`cover`).
 *
 * NOT COVERED: text the page itself draws from what was typed (a card preview), and a frame that does not answer within
 * FRAMES_MS or that Foxl has no site access to. The answer then says how many: `unreadFrames`.
 */
const MARK = 'data-foxl-hidden-text';
const CLEAR = '-webkit-text-fill-color:transparent!important;-webkit-text-stroke:0 transparent!important;text-shadow:none!important;text-decoration:none!important';
/** Three ids: in a shadow tree the rule stands among the page's own, whose `!important` it has to outrank. */
const ON = `[${MARK}]:not(#foxl#foxl#foxl)`;
const HIDE = `${ON}:not([${MARK}="shown"])`;
// The transition stays off while the text comes back too (`clear`), or the page's own would fade it in.
const RULE = `${ON},${ON} *{transition:none!important}`
  + `${HIDE},${HIDE} *{caret-color:transparent!important;-webkit-text-security:disc!important;${CLEAR}}`
  + `${HIDE}::selection,${HIDE} *::selection{background:transparent!important;${CLEAR}}`
  + `${ON}[${MARK}="frame"]{visibility:hidden!important}`
  // A background clipped to the text draws the characters' shapes whatever their own colour is.
  + `${ON}[${MARK}="clip"]{background-clip:border-box!important;background-image:none!important}`;

/** How long the tab's own document may take, as for every other page read (page-capture.js). */
const PAGE_MS = 5_000;
/** How much longer than it its frames may take: one busy frame must not hold every picture of its page. */
const FRAMES_MS = 500;
/** And once one was given up on, in the pictures after that, for as long as it is the same frame and still has not answered (`stuck`). */
const STUCK_MS = 50;
const CLEAR_MS = 500;
/** How long a hidden field may take to be drawn so; a tab in the background gets this many pictures for it. */
const DRAWN_MS = 1_500;
const DRAWS_MAX = 8;
const REFS_MAX = 200;
/** Chrome takes two pictures of a window a second. */
const SHOTS_MS = 500;
const NOT_HIDDEN = 'The screenshot was not taken: a card number or a code is typed in this page, and the page draws it whatever is done to hide it. Take a snapshot instead.';

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** A screenshot refused because of a field: `hideFieldsGone` names the refs that are no longer on the page. */
class HideFieldsError extends Error {
  constructor(message, gone = []) {
    super(message);
    if (gone.length) this.hideFieldsGone = gone;
  }
}

/*
 * Runs in each document, in the extension's own world, where the page cannot reach it. Self-contained: Chrome sends its
 * source. `mark` finds the fields and marks them, `check` counts the ones whose text would be drawn and starts to count
 * drawn frames, `seen` says whether two were, `cover` hides the other sites' frames out of view, `after` is `check` once the picture is taken, `clear` takes the marks off.
 * A mark also goes by itself after `ttlMs`, so a stopped service worker leaves no field blank.
 */
async function cardFields({ phase, mark, rule, refs, ttlMs, token }) {
  const roots = [];
  const inner = (el) => {
    if (el.shadowRoot) return el.shadowRoot;
    if (!el.localName.includes('-')) return null;
    // Firefox has it on the element.
    try { return (chrome.dom ? chrome.dom.openOrClosedShadowRoot(el) : el.openOrClosedShadowRoot) ?? null; } catch { return null; }
  };
  (function walk(root) {
    roots.push(root);
    for (const el of root.querySelectorAll('*')) { const shadow = inner(el); if (shadow) walk(shadow); }
  })(document);
  const marked = () => roots.flatMap((root) => [...root.querySelectorAll(`[${mark}]`)]);
  const ours = (sheet) => { try { return sheet.cssRules[0]?.selectorText?.startsWith(`[${mark}]`) === true; } catch { return false; } };
  const clear = () => {
    clearTimeout(window.__foxlHiddenTextTimer);
    window.__foxlDrawnFrames?.watch.disconnect();
    delete window.__foxlDrawnFrames;
    const all = marked();
    for (const el of all) el.setAttribute(mark, 'shown');
    for (const el of all) getComputedStyle(el).getPropertyValue('-webkit-text-fill-color');
    for (const el of all) el.removeAttribute(mark);
    for (const root of roots) if (root !== document && [...root.adoptedStyleSheets].some(ours)) root.adoptedStyleSheets = [...root.adoptedStyleSheets].filter((sheet) => !ours(sheet));
  };
  if (phase === 'clear') { clear(); return { cleared: true }; }
  if (phase === 'seen') {
    const drawn = window.__foxlDrawnFrames;
    return { seen: !drawn || drawn.frames >= 2, out: !drawn || [...drawn.inView].every(([el, inView]) => inView === false || !el.getClientRects().length) };
  }
  if (phase === 'cover') {
    for (const el of roots.flatMap((root) => [...root.querySelectorAll('iframe,frame')])) {
      const at = el.getBoundingClientRect();
      const inView = window === window.top && at.bottom > 0 && at.right > 0 && at.top < innerHeight && at.left < innerWidth;
      if (!el.contentDocument && !inView) el.setAttribute(mark, 'frame');
    }
    return { covered: true };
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

  const found = new Set();
  const gone = [];
  // A ref names an element of the tab's own document, the one the page reads list.
  if (window === window.top) for (const ref of refs) {
    const el = window.__pilotElementMap?.[ref]?.deref();
    if (!el?.isConnected) gone.push(ref);
    else if (isField(el) || el.isContentEditable) found.add(el);
  }
  for (const root of roots) {
    const fields = [...root.querySelectorAll('input,textarea,select')].filter(isField);
    const token = (el) => el.getAttribute('autocomplete') || '';
    for (const el of fields) if (TOKEN.test(token(el)) || named(el.name) || named(el.id) || isCard(digits(el))) found.add(el);
    // A number typed over several boxes, and a code drawn one box a digit, which has the token on its first box only.
    fields.forEach((el, i) => {
      for (let n = 1, run = digits(el); run && run.length <= 6 * n && n < 5 && fields[i + n]; n++) {
        const next = digits(fields[i + n]);
        if (!next || next.length > 6) break;
        run += next;
        if (isCard(run)) { for (const part of fields.slice(i, i + n + 1)) found.add(part); break; }
      }
      if (el.maxLength === 1 && /(?:^|\s)one-time-code(?:\s|$)/i.test(token(el))) for (const box of fields.slice(i, i + 10)) { if (box.maxLength !== 1) break; found.add(box); }
    });
  }
  const held = [...found].filter(holds);

  let answer;
  if (phase === 'mark') {
    clear();
    if (!gone.length) for (const el of held) el.setAttribute(mark, getComputedStyle(el).backgroundClip.includes('text') ? 'clip' : '');
    for (const root of new Set(gone.length ? [] : held.map((el) => el.getRootNode()))) if (root !== document) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(rule);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    }
    if (held.length) window.__foxlHiddenTextTimer = setTimeout(clear, ttlMs);
    // Which frames these are, and how often each was loaded: another frame, or the same one with another page, is waited for anew.
    const numbered = window.__foxlFrameNumbers ??= { of: new WeakMap(), last: 0 };
    const frameOf = (el) => {
      let frame = numbered.of.get(el);
      if (!frame) { frame = { number: ++numbered.last, loads: 0 }; numbered.of.set(el, frame); el.addEventListener('load', () => { frame.loads += 1; }); }
      return `${frame.number}.${frame.loads}`;
    };
    answer = { fields: held.length, gone, frames: window.length, which: roots.flatMap((root) => [...root.querySelectorAll('iframe,frame')]).map(frameOf).join() };
  } else {
    if (phase === 'check') {
      window.__foxlDrawnFrames?.watch.disconnect();
      const drawn = { frames: 0, inView: new Map(held.map((el) => [el, null])) };
      drawn.watch = new IntersectionObserver((entries) => { for (const e of entries) drawn.inView.set(e.target, e.isIntersecting); });
      for (const el of held) drawn.watch.observe(el);
      const next = () => { if (++drawn.frames < 2) requestAnimationFrame(next); };
      requestAnimationFrame(next);
      window.__foxlDrawnFrames = drawn;
    }
    const clearFill = (el) => /^(?:transparent|rgba\(\d+, \d+, \d+, 0\))$/.test(getComputedStyle(el).getPropertyValue('-webkit-text-fill-color'));
    const shows = (el) => ![el, ...el.querySelectorAll('*')].every(clearFill) || getComputedStyle(el).backgroundClip.includes('text');
    // A named field that went away meanwhile was drawn anew, perhaps with what it held.
    answer = { fields: held.length, gone: [], frames: window.length, drawn: gone.length + [...new Set([...held, ...marked().filter(holds)])].filter(shows).length };
  }
  // The same answer by message: executeScript answers only once every frame has, and one may be busy.
  if (token) try { chrome.runtime.sendMessage({ type: 'CARD_FIELDS_READ', token, answer }).catch(() => {}); } catch { /* the extension was updated meanwhile */ }
  return answer;
}

const waiting = new Map(); // token -> (sender, answer)
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === 'CARD_FIELDS_READ' && sender.id === chrome.runtime.id) waiting.get(message.token)?.(sender, message.answer);
});

/*
 * A FRAME THAT DOES NOT ANSWER IS WAITED FOR ONCE. A stuck ad would add FRAMES_MS to every picture of its page. So the tab is
 * remembered with the question that frame never answered: a document answers in the order it is asked, and while that one is
 * open it cannot answer a newer one. Chrome closes it when the frame answers, loads another page or goes away, and then, or
 * when the frames of the page are not the same ones any more, the next picture waits in full again.
 * An answer that still comes while the picture is taken is heard (`late`), and a card in it takes the picture anew.
 */
const stuck = new Map(); // tabId -> { question: Promise, known: Map<documentId, its frames> }

/**
 * Asks the tab's documents (all of them, or `documentIds`). Resolves to `{ answers: Map<documentId, answer>, silent, unread,
 * late }`: `silent` when a frame was left unanswered, `unread` how many were, `late.fields` what such a frame says after all.
 * Throws when the tab's own document, or a named one, did not answer.
 */
async function ask(tabId, details, documentIds = null) {
  const token = documentIds ? null : crypto.randomUUID();
  const answers = new Map();
  const late = { fields: 0 };
  let over = false;
  let onTop;
  const top = new Promise((resolve) => { onTop = resolve; });
  const note = (documentId, frameId, answer) => {
    if (!documentId || !answer) return;
    if (over) { if (!answers.has(documentId)) late.fields += answer.fields ?? 0; return; }
    answers.set(documentId, { ...answer, frameId });
    if (frameId === 0) onTop();
  };
  if (token) waiting.set(token, (sender, answer) => note(sender.documentId, sender.frameId, answer));
  let silent = false;
  const question = chrome.scripting.executeScript({
    target: documentIds ? { tabId, documentIds } : { tabId, allFrames: true },
    injectImmediately: true,
    func: cardFields,
    args: [{ refs: [], ttlMs: 0, ...details, mark: MARK, rule: RULE, token }],
  }).then((results) => { for (const r of results) note(r.documentId, r.frameId, r.result); return 'all'; });
  const closed = () => {
    if (token) waiting.delete(token);
    if (stuck.get(tabId)?.question === question) stuck.delete(tabId);
  };
  /** The frames the last picture heard, and the one it did not, are this picture's too. */
  const sameAsBefore = (before) => stuck.get(tabId) === before && answers.size === before.known.size
    && [...before.known].every(([id, which]) => answers.get(id)?.which === which);
  const frames = async () => {
    await top;
    const end = Date.now() + FRAMES_MS, before = stuck.get(tabId);
    while (!over && Date.now() < end) {
      if (!before || !sameAsBefore(before)) { await sleep(10); continue; }
      await sleep(STUCK_MS);
      if (sameAsBefore(before)) break;
    }
    return 'some';
  };
  try {
    const said = await Promise.race([question, ...(token ? [frames()] : []), sleep(PAGE_MS).then(() => 'none')]);
    over = true;
    silent = said === 'some';
    const missing = documentIds ? documentIds.some((id) => !answers.has(id)) : !answers.size;
    if (said === 'none' || missing) throw new HideFieldsError('The screenshot was not taken: the page did not say whether a card number or a code is typed in it, so it could not be hidden first. Take a snapshot instead, or try again in a moment.');
    if (silent && details.phase === 'mark') stuck.set(tabId, { question: stuck.get(tabId)?.question ?? question, known: new Map([...answers].map(([id, a]) => [id, a.which])) });
    // A frame Chrome did not run this in at all (no site access, still loading) is one its parent counts and nobody answered for.
    const expected = [...answers.values()].reduce((n, a) => n + (a.frames ?? 0), 1);
    return { answers, silent, unread: Math.max(silent ? 1 : 0, expected - answers.size), late };
  } finally {
    over = true;
    if (silent) question.then(closed, closed); else { question.catch(() => {}); closed(); }
  }
}

/** The refs a screenshot command names, or a throw: a list this cannot read must not pass for one it obeyed. */
function refsOf(hideFields) {
  if (hideFields == null) return [];
  if (!Array.isArray(hideFields) || hideFields.length > REFS_MAX || !hideFields.every((r) => typeof r === 'string' && /^ref_\d+$/.test(r))) {
    throw new HideFieldsError(`The screenshot was not taken: hideFields must be a list of at most ${REFS_MAX} refs such as "ref_15".`);
  }
  return [...new Set(hideFields)];
}

/**
 * Takes the picture (`shoot`) with those fields' text hidden. Resolves to `{ picture, hidden }`, `hidden` being what the
 * answer says of it: `hiddenFields`, and `unreadFrames`, how many frames did not answer, when any did not.
 *
 * `draws`: each `shoot` makes the tab draw anew, its own document for that very picture (the debugger's). Without it the
 * picture is a copy of the screen, and a window that draws nothing (another one covers it) resolves to `null`.
 */
export async function withCardsHidden(tabId, hideFields, deadline, shoot, { draws = false, whole = false } = {}) {
  const refs = refsOf(hideFields);
  for (let again = false; ; again = true) {
    const { answers, silent, unread, late } = await ask(tabId, { phase: 'mark', refs, ttlMs: Math.max(1_000, deadline - Date.now() + 1_000) });
    const documentIds = [...answers].filter(([, a]) => a.fields > 0).map(([id]) => id);
    const gone = [...answers.values()].flatMap((a) => a.gone);
    const hidden = { hiddenFields: [...answers.values()].reduce((n, a) => n + a.fields, 0), ...(unread ? { unreadFrames: unread } : {}) };
    if (!documentIds.length && !gone.length) {
      const picture = await shoot();
      if (!late.fields) return { picture, hidden };
      if (again) throw new HideFieldsError(NOT_HIDDEN);
      await sleep(SHOTS_MS);
      continue;
    }
    const touched = new Set(documentIds);
    const style = (ids) => Promise.race([chrome.scripting.insertCSS({ target: { tabId, documentIds: ids }, css: RULE, origin: 'USER' }), sleep(PAGE_MS)]);
    let picture;
    try {
      if (gone.length) throw new HideFieldsError('The screenshot was not taken: a field that was to be hidden in it is no longer on the page. Take a new snapshot, then the screenshot.', gone);
      const drawn = (said) => [...said.answers.values()].some((a) => a.drawn > 0);
      // A document that goes away meanwhile fails either call, and the page is asked again from the start.
      let ready = false;
      try {
        await style(documentIds);
        ready = !drawn(await ask(tabId, { phase: 'check', refs }, documentIds));
        const wait = documentIds.filter((id) => !draws || answers.get(id).frameId !== 0);
        for (let n = 0, end = Date.now() + DRAWN_MS; ready && wait.length; n++) {
          const left = [...(await ask(tabId, { phase: 'seen' }, wait)).answers.values()].filter((a) => !a.seen);
          // Out of view after two pictures that could have drawn it: it is not going to be.
          if (left.every((a) => a.out && (!whole || n > 1))) {
            if (whole && left.length) {
              const all = [...answers.keys()], more = all.filter((id) => !touched.has(id));
              for (const id of more) touched.add(id);
              if (more.length) await style(more);
              await ask(tabId, { phase: 'cover' }, all);
            }
            break;
          }
          if (draws) { if (n < DRAWS_MAX) await shoot(); else ready = false; } else if (Date.now() < end) await sleep(20); else return null;
        }
      } catch (err) { if (again) throw err; ready = false; }
      if (ready) {
        picture = await shoot();
        // Every document again, for a field or a frame the page drew meanwhile; the same ones where a frame is busy.
        ready = await ask(tabId, { phase: 'after', refs }, silent ? documentIds : null).then((said) => !drawn(said) && !late.fields, (err) => { if (again) throw err; return false; });
      }
      if (ready) return { picture, hidden };
      if (again) throw new HideFieldsError(NOT_HIDDEN);
      if (picture) await sleep(SHOTS_MS);
    } finally {
      // One document at a time: a call that names one that went away does nothing in the others.
      await Promise.race([
        Promise.allSettled([...touched].flatMap((id) => {
          const target = { tabId, documentIds: [id] };
          return [
            chrome.scripting.executeScript({ target, injectImmediately: true, func: cardFields, args: [{ phase: 'clear', mark: MARK, refs: [] }] }),
            chrome.scripting.removeCSS({ target, css: RULE, origin: 'USER' }),
          ];
        })),
        sleep(CLEAR_MS),
      ]);
    }
  }
}
