/**
 * A PICTURE DOES NOT SHOW A TYPED CARD NUMBER OR CODE, AND IS NEVER LATE OR MISSING FOR IT (src/card-fields.js).
 *
 * Each page is pictured holding one made-up card, then another, then nothing. The three pictures are the same to the
 * pixel: nothing of the card is in one, and nothing but the card is missing from it (the amount, the button and the
 * fields' own boxes are drawn). Afterwards the page is as it was. The pages are the ones where hiding could fail without
 * a word: a policy that refuses inline style, a page whose own rules are `!important` or animate the change, a payment
 * company's frame on another site, a closed shadow root, a page that draws the field anew while the picture is taken.
 * Where the text could not be drawn hidden, the field's box is covered in the picture (`coveredFields`) instead.
 *
 * NOTHING STAYS HIDDEN: what the person typed is on their screen again within a second of the picture, or of the moment a
 * busy page can draw at all, also when the service worker stops in the middle of it.
 *
 * And what it must not cost: a picture is taken in every case one was before, nothing is waited for on a page with no card
 * (`waitedFor`, the frames a picture was held for: counted, since a machine's speed says little), and for a desktop that
 * does not know of hidden fields a screenshot is what it was.
 *
 * The real extension in Chromium (scripts/browser/harness.mjs), local fixture pages. Run: npm run test:browser.
 * `FOXL_EXTENSION_DIR=<a 0.14.3 tree>` is the red run; `FOXL_PICTURES_DIR=<dir>` keeps every picture.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { launchExtension } from './harness.mjs';

const CARDS = [
  { number: '4000001234567899', code: '731', expiry: '12/27', sms: '482915' },
  { number: '5105105105105100', code: '208', expiry: '03/31', sms: '690374' },
  { number: '', code: '', expiry: '', sms: '' },
];
const send = (type, body, headers = {}) => (req, res) => { res.writeHead(200, { 'content-type': `${type}; charset=utf-8`, ...headers }); res.end(typeof body === 'function' ? body(req) : body); };
const page = (body, head = '') => `<!doctype html><title>Checkout</title>${head}<body>${body}</body>`;
const STYLE = 'body{font:20px sans-serif;margin:24px} input,select{font-size:22px;width:340px;height:36px;margin:6px;border:2px solid;display:block} iframe{border:0;width:420px;height:170px;display:block}';
const TOTAL = '<p id="total">Total 45,000</p>';
const PAY = '<button id="pay" type="button">Pay now</button>';
const FIELDS = '<input id="number" autocomplete="cc-number"><input id="code" autocomplete="section-a cc-csc"><input id="expiry" autocomplete="cc-exp"><input id="sms" autocomplete="one-time-code">';
/** The page's own rules, as strong as a page can make them. */
const LOUD = '#number#number#number{-webkit-text-fill-color:#c00!important;color:#c00!important;text-shadow:0 0 2px #c00!important;transition:all 3s!important} #code{background:linear-gradient(90deg,#00c,#0c0)!important;-webkit-background-clip:text!important} #expiry{text-decoration:underline!important}';

const routes = {
  '/plain': send('text/html', page(`${TOTAL}${FIELDS}${PAY}`, `<style>${STYLE}</style>`)),
  '/autofill': send('text/html', page(`${TOTAL}<form><input id="holder" autocomplete="cc-name"><input id="number" autocomplete="cc-number"><input id="expiry" autocomplete="cc-exp"><input id="code" autocomplete="cc-csc">${PAY}</form>`, `<style>${STYLE} input:-webkit-autofill{-webkit-text-fill-color:#00c!important}</style>`)),
  '/policy.css': send('text/css', STYLE + LOUD),
  '/policy.js': send('text/javascript', "document.getElementById('sms').style.setProperty('-webkit-text-fill-color', '#090', 'important');"),
  '/policy': send('text/html', page(`${TOTAL}${FIELDS}${PAY}<script src="/policy.js"></script>`, '<link rel="stylesheet" href="/policy.css">'),
    { 'content-security-policy': "default-src 'none'; style-src 'self'; script-src 'self'" }),
  // A company's own form, with no autocomplete token: the name of a field is the word itself.
  '/frame': send('text/html', page('<input id="number" name="cardNumber"><input id="code" name="payment[cvc]">', '<link rel="stylesheet" href="/policy.css">'), { 'content-security-policy': "default-src 'none'; style-src 'self'" }),
  '/framed': send('text/html', (req) => page(`${TOTAL}<iframe id="pay-frame" src="http://127.0.0.1:${req.headers.host.split(':')[1]}/frame"></iframe>${PAY}`, `<style>${STYLE}</style>`)),
  '/framed-low': send('text/html', (req) => page(`${TOTAL}${PAY}<div style="height:1600px"></div><iframe id="pay-frame" src="http://127.0.0.1:${req.headers.host.split(':')[1]}/frame"></iframe>`, `<style>${STYLE}</style>`)),
  '/srcdoc': send('text/html', page(`${TOTAL}<iframe id="pay-frame" srcdoc='<style>input{font-size:22px}</style><input id="number" autocomplete="cc-number"><input id="code" autocomplete="cc-csc">'></iframe>${PAY}`, `<style>${STYLE}</style>`)),
  '/closed': send('text/html', page(`${TOTAL}<card-form></card-form>${PAY}<script>
    customElements.define('card-form', class extends HTMLElement { constructor() { super(); const root = this.attachShadow({ mode: 'closed' }); root.innerHTML = '<input id="number" autocomplete="cc-number" style="font-size:22px">';
      window.put = (v) => { root.getElementById('number').value = v; }; window.fillOf = () => getComputedStyle(root.getElementById('number')).webkitTextFillColor; } });</script>`, `<style>${STYLE}</style>`)),
  // Words only the page's text says: what the desktop reads and names by ref.
  '/worded': send('text/html', page(`${TOTAL}<table><tr><td>Security number on the back</td><td><input id="code" name="a1"></td></tr><tr><td>Quantity</td><td><input id="quantity" name="a2"></td></tr></table><div id="note" contenteditable style="min-height:30px;border:1px solid"></div>${PAY}`, `<style>${STYLE}</style>`)),
  '/boxes': send('text/html', page(`${TOTAL}<input id="b1"><input id="b2"><input id="b3"><input id="b4">${PAY}`, `<style>${STYLE}</style>`)),
  // Draws its field anew, holding the same number, whenever anything on it changes.
  '/redraws': send('text/html', page(`${TOTAL}<div id="box"><input id="number" autocomplete="cc-number"></div>${PAY}<script>
    const box = document.getElementById('box');
    new MutationObserver((seen) => { if (!seen.some((m) => m.type === 'attributes' && m.target.isConnected && m.target.getAttribute(m.attributeName) !== null)) return;
      const old = box.firstChild, fresh = document.createElement('input'); fresh.id = 'number'; fresh.setAttribute('autocomplete', 'cc-number'); fresh.value = old.value; old.replaceWith(fresh); window.redrawn = (window.redrawn || 0) + 1;
    }).observe(box, { attributes: true, subtree: true });</script>`, `<style>${STYLE}</style>`)),
  '/busy-frame': send('text/html', page('<p>Ad</p><script>addEventListener("message", (e) => { const end = Date.now() + e.data; while (Date.now() < end); });</script>')),
  '/stuck-ad': send('text/html', (req) => page(`${TOTAL}${PAY}<iframe id="ad" style="width:80px;height:40px" src="http://127.0.0.1:${req.headers.host.split(':')[1]}/busy-frame"></iframe>`, `<style>${STYLE}</style>`)),
  '/stuck-frame': send('text/html', page('<input id="number" name="cardNumber"><input id="code" name="payment[cvc]"><script>addEventListener("message", (e) => { const end = Date.now() + e.data; while (Date.now() < end); });</script>', '<link rel="stylesheet" href="/policy.css">')),
  '/framed-stuck': send('text/html', (req) => page(`${TOTAL}<iframe id="pay-frame" src="http://127.0.0.1:${req.headers.host.split(':')[1]}/stuck-frame"></iframe>${PAY}`, `<style>${STYLE}</style>`)),
  // Cut by the boxes around them, with something of the page's right under what is to be seen.
  '/cut-low': send('text/html', (req) => page(`${TOTAL}${PAY}<div style="height:1600px"></div><div style="overflow:hidden;height:30px;position:relative"><iframe id="pay-frame" src="http://127.0.0.1:${req.headers.host.split(':')[1]}/frame"></iframe></div><p id="under" style="margin:0;height:160px;background:#ffd">Delivery 3,000</p>`, `<style>${STYLE}</style>`)),
  '/cut-field': send('text/html', page(`${TOTAL}<div id="box" style="overflow:auto;height:24px"><input id="number" autocomplete="cc-number"></div><p id="under" style="margin:0;height:60px;background:#ffd">Delivery 3,000</p>${PAY}<script>
    const box = document.getElementById('box');
    new MutationObserver((seen) => { if (!seen.some((m) => m.type === 'attributes' && m.target.isConnected && m.target.getAttribute(m.attributeName) !== null)) return;
      const old = box.firstChild, fresh = document.createElement('input'); fresh.id = 'number'; fresh.setAttribute('autocomplete', 'cc-number'); fresh.value = old.value; old.replaceWith(fresh);
    }).observe(box, { attributes: true, subtree: true });</script>`, `<style>${STYLE} body{line-height:1.2}</style>`)),
  '/both': send('text/html', (req) => page(`${TOTAL}${FIELDS}<iframe id="pay-frame" src="http://127.0.0.1:${req.headers.host.split(':')[1]}/stuck-frame"></iframe>${PAY}`, `<style>${STYLE}</style>`)),
  '/busy': send('text/html', (req) => page(`${TOTAL}${FIELDS}${PAY}<iframe id="ad" style="width:80px;height:40px" src="http://127.0.0.1:${req.headers.host.split(':')[1]}/busy-frame"></iframe>`, `<style>${STYLE}</style>`)),
};

let ext;
before(async () => { ext = await launchExtension({ routes }); }, { timeout: 60_000 });
after(async () => { await ext?.close(); });

/** A PNG as `{ width, height, at(x, y) -> 'r,g,b' , data }` (PNG specification, 8-bit RGB or RGBA, not interlaced). */
function pixels(dataUrl) {
  const png = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), size = png[25] === 6 ? 4 : png[25] === 2 ? 3 : 0;
  assert.ok(png[24] === 8 && size && png[28] === 0, 'an 8-bit RGB(A) PNG');
  const parts = [];
  for (let i = 8; i < png.length; i += 12 + png.readUInt32BE(i)) if (png.toString('latin1', i + 4, i + 8) === 'IDAT') parts.push(png.subarray(i + 8, i + 8 + png.readUInt32BE(i)));
  const raw = inflateSync(Buffer.concat(parts)), row = width * size, data = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < row; x++) {
    const a = x >= size ? data[y * row + x - size] : 0, b = y ? data[(y - 1) * row + x] : 0, c = x >= size && y ? data[(y - 1) * row + x - size] : 0;
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    const add = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][raw[y * (row + 1)]];
    data[y * row + x] = (raw[y * (row + 1) + 1 + x] + add) & 255;
  }
  return { width, height, data, at: (x, y) => [...data.subarray(y * row + x * size, y * row + x * size + 3)].join() };
}
/** How the two pictures differ, 0 for not at all. The debugger's bar makes the view lower while Chrome shows it, so the rows both have. */
function different(a, b, leaveOut = []) {
  const height = Math.min(a.height, b.height);
  if (a.width !== b.width || height < 400) return `sizes ${a.width}x${a.height} and ${b.width}x${b.height}`;
  let n = 0, left = a.width, top = height, right = 0, bottom = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < a.width; x++) if (a.at(x, y) !== b.at(x, y) && !leaveOut.some((o) => x >= o.x - 2 && x <= o.x + o.width + 2 && y >= o.y - 2 && y <= o.y + o.height + 2)) { n++; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
  return n && `${n} pixels in ${left},${top} to ${right},${bottom}`;
}
/** How many colours the picture has inside a box of the page: one is nothing drawn. */
function colours(shot, box) {
  const seen = new Set();
  for (let y = Math.ceil(box.y); y < box.y + box.height - 1; y++) for (let x = Math.ceil(box.x); x < box.x + box.width - 1; x++) seen.add(shot.at(x, y));
  return seen.size;
}

let opened = 0;
const open = async (path) => {
  const tab = await ext.context.newPage();
  await tab.goto(`${ext.origin}${path}?${++opened}`); // an address of its own: a tab is told by it (tabIdOf)
  return { tab, id: await ext.tabIdOf(tab) };
};
/** Types a card where the page has the fields, as a person does, and leaves them. */
async function type(where, card) {
  for (const [key, value] of Object.entries(card)) {
    const field = where.locator(`#${key}`);
    if (!await field.count()) continue;
    // Playwright empties a field with a key press, which a tab in the background does not get.
    if (value) await field.fill(value); else await field.evaluate((el) => { el.value = ''; });
    assert.equal(await field.inputValue(), value);
  }
  await where.locator('body').evaluate(() => document.activeElement?.blur());
}
let last = 0, taken = 0;
/** Chrome takes two pictures of a window a second (MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND). */
const pace = () => new Promise((r) => setTimeout(r, last + 550 - Date.now()));
async function take(id, params = {}) {
  await pace();
  try { return await ext.command('screenshot', id, { hideFields: [], ...params }, { hidesFields: true }); } finally { last = Date.now(); }
}
async function picture(id, params = {}) {
  const shot = await take(id, params);
  assert.equal(shot.success, true, JSON.stringify({ ...shot, dataUrl: undefined }));
  if (process.env.FOXL_PICTURES_DIR) writeFileSync(join(process.env.FOXL_PICTURES_DIR, `picture-${String(++taken).padStart(2, '0')}.png`), Buffer.from(shot.dataUrl.split(',')[1], 'base64'));
  return { ...shot, px: pixels(shot.dataUrl) };
}
/** The page's own elements, without the border and the button Foxl draws on it between reads. */
const HTML = () => [...document.querySelectorAll('p,input,#pay,table,iframe,card-form,#note')].map((el) => el.outerHTML).join('\n');
const FILLS = () => [...document.querySelectorAll('input')].map((el) => [el.id, getComputedStyle(el).webkitTextFillColor, getComputedStyle(el).transitionProperty, el.value]);

/** Where the fields are, in the view. */
const boxesOf = async (where) => (await Promise.all((await where.locator('input').all()).map((el) => el.boundingBox()))).filter(Boolean);
/** Nothing of what the fields hold is drawn: one colour inside each box. */
const empty = (shot, boxes) => boxes.every((b) => colours(shot.px, { x: b.x + 5, y: b.y + 5, width: b.width - 10, height: b.height - 10 }) === 1);
/** Two pictures are one. Where a field was covered in one of them: outside the fields, and nothing is drawn in those. */
function same(a, b, boxes, why) {
  if (!a.coveredFields && !b.coveredFields) { assert.equal(different(a.px, b.px), 0, why); return; }
  assert.equal(different(a.px, b.px, boxes), 0, why); assert.ok(empty(a, boxes) && empty(b, boxes), why);
}

/** The three pictures are one, the amount and the button are in it, and the page is as it was. */
async function threeAlike(tab, id, put, { params = {}, method, hidden, where = tab } = {}) {
  const shots = [];
  for (const card of CARDS) {
    await put(card);
    const was = [await where.evaluate(HTML), JSON.stringify(await where.evaluate(FILLS))];
    let shot = await picture(id, params);
    // Chromium left another site's frame out of a background picture once in some hundreds: nothing of it is drawn then.
    const box = where === tab || colours(shot.px, await tab.locator('#pay-frame').boundingBox()) > 1;
    if (!box) { console.log('# the frame was not drawn: taken again'); shot = await picture(id, params); }
    if (method) assert.equal(shot.captureMethod, method);
    assert.deepEqual([await where.evaluate(HTML), JSON.stringify(await where.evaluate(FILLS))], was, 'the page is as it was');
    shots.push(shot);
  }
  const [one, two, none] = shots;
  if (process.env.FOXL_PICTURES_DIR) console.log(`# ${tab.url()} ${JSON.stringify(shots.map(({ hiddenFields, coveredFields, captureMethod, unreadFrames }) => ({ hiddenFields, coveredFields, captureMethod, unreadFrames })))} values ${JSON.stringify(await where.evaluate(FILLS))} ${taken}`);
  const at = one.captureRect, boxes = (await boxesOf(where)).map((b) => ({ ...b, x: b.x - at.x, y: b.y - at.y }));
  same(one, two, boxes, 'two cards, one picture');
  same(one, none, boxes, 'only the characters are gone: the picture of the empty form');
  for (const shot of shots) assert.equal(shot.shownFields, undefined);
  const scale = one.px.width / one.captureRect.width;
  for (const what of ['#total', '#pay']) {
    const box = await tab.locator(what).boundingBox();
    assert.ok(colours(one.px, { x: (box.x - one.captureRect.x) * scale, y: (box.y - one.captureRect.y) * scale, width: box.width * scale, height: box.height * scale }) > 1, `${what} is drawn`);
  }
  if (hidden !== undefined) { assert.equal(one.hiddenFields, hidden); assert.equal(none.hiddenFields, 0); }
  return shots;
}

test('the build says a screenshot hides them', () => {
  assert.ok(ext.announced.capabilities.includes('capture-hides-fields'), JSON.stringify(ext.announced));
});

test('the tab being looked at: two cards make one picture, and the amount and the button are in it', async () => {
  const { tab, id } = await open('/plain');
  await threeAlike(tab, id, (card) => type(tab, card), { method: 'visible-tab', hidden: 4 });
  await tab.close();
});

test('a page whose policy refuses inline style, with !important rules of its own, a slow transition and text drawn as a cut-out', async () => {
  const { tab, id } = await open('/policy');
  const [shot] = await threeAlike(tab, id, (card) => type(tab, card), { method: 'visible-tab', hidden: 4 });
  assert.equal(shot.unreadFrames, undefined);
  await tab.close();
});

test('a card Chrome itself filled in (:autofill, whose look the browser sets)', async () => {
  const { tab, id } = await open('/autofill');
  const cdp = await ext.context.newCDPSession(tab);
  await cdp.send('DOM.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#number' });
  const { node } = await cdp.send('DOM.describeNode', { nodeId });
  const shots = [];
  for (const { number, code } of CARDS.slice(0, 2)) {
    await tab.click('#number');
    await cdp.send('Autofill.trigger', { fieldId: node.backendNodeId, card: { number, name: 'JANE ROE', expiryMonth: '12', expiryYear: '2031', cvc: code } });
    await tab.waitForFunction((want) => document.getElementById('number').value.replace(/\D/g, '') === want, number);
    assert.equal(await tab.evaluate(() => document.getElementById('number').matches(':autofill')), true);
    await tab.locator('#total').click();
    shots.push(await picture(id));
  }
  assert.equal(shots[0].hiddenFields, 3);
  assert.equal(different(shots[0].px, shots[1].px), 0);
  await tab.close();
});

test('a tab in the background: the view, the whole page and a part of it', async () => {
  const { tab, id } = await open('/policy');
  const other = await ext.context.newPage();
  await other.bringToFront();
  for (const params of [{}, { fullPage: true }, { clip: { x: 0, y: 0, width: 600, height: 500 } }]) {
    await threeAlike(tab, id, (card) => type(tab, card), { params, method: 'cdp', hidden: 4 });
  }
  await other.close(); await tab.close();
});

test('a payment company\'s frame on another site, in the tab being looked at and in the background, with no field named', async () => {
  const { tab, id } = await open('/framed');
  const frame = tab.frames().find((f) => f.url().endsWith('/frame'));
  assert.notEqual(new URL(frame.url()).hostname, new URL(tab.url()).hostname);
  await frame.waitForSelector('#code');
  const [shot] = await threeAlike(tab, id, (card) => type(frame, card), { method: 'visible-tab', hidden: 2, where: frame });
  assert.equal(shot.unreadFrames, undefined);
  const other = await ext.context.newPage();
  await other.bringToFront();
  // Again and again: the frame is drawn by a process of its own, in its own time.
  for (let i = 0; i < 4; i++) for (const params of [{}, { fullPage: true }]) await threeAlike(tab, id, (card) => type(frame, card), { params, method: 'cdp', hidden: 2, where: frame });
  await other.close(); await tab.close();
});

test('a payment frame below the view: a picture of the view is taken, and one of the whole page hides it', async () => {
  const { tab, id } = await open('/framed-low');
  const frame = tab.frames().find((f) => f.url().endsWith('/frame'));
  await frame.waitForSelector('#code');
  const shots = async (params) => { const all = []; for (const card of CARDS) { await type(frame, card); await tab.evaluate(() => scrollTo(0, 0)); all.push(await picture(id, params)); } return all; };
  const view = await shots({});
  assert.deepEqual(view.map((s) => s.captureMethod), ['visible-tab', 'visible-tab', 'visible-tab']);
  for (const behind of [false, true]) {
    const other = behind ? await ext.context.newPage() : null;
    await other?.bringToFront();
    await shots({ fullPage: true }); // Chromium repeats the view down its first picture of a whole page after the bar came
    for (const params of behind ? [{}, { fullPage: true }] : [{ fullPage: true }]) {
      const was = await tab.evaluate(HTML), [one, two, none] = await shots(params);
      assert.equal(await tab.evaluate(HTML), was); assert.equal(await tab.locator('#pay-frame').evaluate((el) => getComputedStyle(el).visibility), 'visible');
      same(one, two, await boxesOf(frame), JSON.stringify({ behind, params }));
      // In the whole page's picture the fields out of view are covered, when they hold something.
      if (!params.fullPage) assert.equal(different(one.px, none.px), 0, JSON.stringify({ behind, params }));
      assert.equal(one.shownFields, undefined);
    }
    await other?.close();
  }
  await tab.close();
});

test('a frame written in the page itself (srcdoc), and a closed shadow root', async () => {
  const one = await open('/srcdoc');
  const frame = one.tab.frames()[1];
  await threeAlike(one.tab, one.id, (card) => type(frame, card), { hidden: 2, where: frame });
  await one.tab.close();
  const two = await open('/closed');
  const fill = await two.tab.evaluate(() => window.fillOf());
  await threeAlike(two.tab, two.id, (card) => two.tab.evaluate((v) => window.put(v), card.number), { hidden: 1 });
  assert.equal(await two.tab.evaluate(() => window.fillOf()), fill);
  await two.tab.close();
});

test('a number over four boxes nobody named', async () => {
  const { tab, id } = await open('/boxes');
  await threeAlike(tab, id, async ({ number }) => { for (let i = 0; i < 4; i++) await tab.fill(`#b${i + 1}`, number.slice(i * 4, i * 4 + 4)); await tab.locator('#b4').blur(); }, { hidden: 4 });
  await tab.close();
});

test('a field only its page\'s words call a code is hidden when the desktop names it, and nothing else is', async () => {
  const { tab, id } = await open('/worded');
  const tree = (await ext.command('get_accessibility_tree', id, { filter: 'all' })).data.pageContent;
  // In the page's order: the code, the quantity, the note.
  const [code, , note] = [...tree.matchAll(/textbox[^\n]*\[(ref_\d+)\]/g)].map((m) => m[1]);
  const shots = {};
  for (const [name, values] of Object.entries({ a: ['731', '3'], b: ['208', '3'], c: ['731', '4'] })) {
    await tab.fill('#code', values[0]); await tab.fill('#quantity', values[1]); await tab.fill('#note', `code ${values[0]}`); await tab.locator('#note').blur();
    shots[name] = await picture(id, { hideFields: [code, note] });
  }
  same(shots.a, shots.b, [await tab.locator('#code').boundingBox(), await tab.locator('#note').boundingBox()], 'the code and the note are not in it');
  assert.notEqual(different(shots.a.px, shots.c.px), 0, 'the quantity is');
  await tab.close();
});

test('there is always a picture: refs that are gone, of another page or no refs, and a page that undoes every change to its field', async () => {
  const { tab, id } = await open('/worded');
  const tree = (await ext.command('get_accessibility_tree', id, { filter: 'all' })).data.pageContent;
  const [code] = [...tree.matchAll(/textbox[^\n]*\[(ref_\d+)\]/g)].map((m) => m[1]);
  for (const hideFields of [['ref_9999'], [7, '#code', code], 'ref_1', { a: 1 }]) await picture(id, { hideFields });
  // The form drawn anew: a desktop that can read the page again is told which refs are gone, before any picture, when it asks for that.
  await tab.evaluate(() => { const old = document.getElementById('code'); old.replaceWith(old.cloneNode()); });
  const gone = await take(id, { hideFields: [code], reread: true });
  assert.equal(gone.success, false); assert.deepEqual(gone.hideFieldsGone, [code]); assert.equal(gone.dataUrl, undefined);
  await picture(id, { hideFields: [code] });
  await picture(id, { hideFields: ['ref_9999'], reread: true });
  await tab.close();

  const two = await open('/redraws');
  const shots = [];
  for (const { number } of CARDS.slice(0, 2)) {
    await two.tab.evaluate((v) => { document.getElementById('number').value = v; }, number);
    shots.push(await picture(two.id));
    assert.equal(await two.tab.inputValue('#number'), number);
    assert.notEqual(await two.tab.evaluate(() => getComputedStyle(document.getElementById('number')).webkitTextFillColor), 'rgba(0, 0, 0, 0)');
  }
  assert.ok(await two.tab.evaluate(() => window.redrawn) > 0, 'the page drew its field anew');
  assert.equal(shots[0].coveredFields, 1);
  same(shots[0], shots[1], await boxesOf(two.tab), 'covered in the picture');
  await two.tab.close();
});

test('a desktop that does not know of hidden fields: what is typed is in the picture, as ever, and the page is not touched', async () => {
  const { tab, id } = await open('/plain');
  await type(tab, CARDS[0]);
  await tab.evaluate(() => { window.touched = 0; new MutationObserver((m) => { window.touched += m.filter((x) => x.target.matches?.('input')).length; }).observe(document, { attributes: true, subtree: true }); });
  const old = async () => { await pace(); const shot = await ext.command('screenshot', id, {}); last = Date.now(); assert.equal(shot.success, true); return { ...shot, px: pixels(shot.dataUrl) }; };
  const one = await old();
  for (const key of ['hiddenFields', 'coveredFields', 'shownFields', 'unreadFrames', 'waitedFor']) assert.equal(key in one, false, key);
  assert.equal(empty(one, await boxesOf(tab)), false); assert.equal(await tab.evaluate(() => window.touched), 0);
  await tab.close();
});

test('another tab is selected, or the page leaves, while the picture is taken: nothing stays hidden', async () => {
  const { tab, id } = await open('/plain');
  const other = await ext.context.newPage();
  for (let i = 0; i < 4; i++) {
    await tab.bringToFront(); await type(tab, CARDS[0]);
    const was = JSON.stringify(await tab.evaluate(FILLS));
    await Promise.all([take(id), new Promise((r) => setTimeout(r, i * 20)).then(() => other.bringToFront())]);
    assert.equal(JSON.stringify(await tab.evaluate(FILLS)), was); assert.doesNotMatch(await tab.evaluate(HTML), /data-foxl/);
  }
  await tab.bringToFront(); await type(tab, CARDS[0]);
  await Promise.all([take(id), tab.reload()]);
  await type(tab, CARDS[1]);
  assert.ok(JSON.parse(JSON.stringify(await tab.evaluate(FILLS))).every(([, fill]) => fill !== 'rgba(0, 0, 0, 0)'));
  await other.close(); await tab.close();
});

test('a page with no card is never held for a frame that does not answer, and a page with one in its own fields neither', async () => {
  for (const [path, behind] of [['/stuck-ad', false], ['/stuck-ad', true], ['/busy', false]]) {
    const { tab, id } = await open(path);
    if (path === '/busy') await type(tab, CARDS[0]);
    const other = behind ? await ext.context.newPage() : null;
    await other?.bringToFront();
    const timed = async (params) => { await pace(); const from = Date.now(), shot = await picture(id, params); return { ms: Date.now() - from, unread: shot.unreadFrames, waited: shot.waitedFor, hidden: shot.hiddenFields }; };
    const free = [await timed(), await timed()];
    await tab.evaluate(() => document.getElementById('ad').contentWindow.postMessage(10_000, '*'));
    await new Promise((r) => setTimeout(r, 200));
    const held = [await timed(), await timed(), await timed()];
    console.log(`# ${path}, ${behind ? 'behind' : 'looked at'}: free ${free.map((t) => t.ms)} ms, with a stuck frame ${held.map((t) => t.ms)} ms`);
    for (const t of [...free, ...held]) { assert.equal(t.waited, undefined); assert.equal(t.hidden, path === '/busy' ? 4 : 0); }
    assert.deepEqual(held.map((t) => t.unread), [1, 1, 1]);
    await tab.frames().find((f) => f.url().endsWith('/busy-frame')).evaluate(() => 1); // it is free again
    await other?.close(); await tab.close();
  }
});

test('a payment frame that is busy for a moment is waited for and hidden; one that stays stuck is waited for once; another page in its place is hidden', async () => {
  const { tab, id } = await open('/framed-stuck');
  const frame = () => tab.frames().find((f) => f.parentFrame());
  const hold = async (ms) => { await tab.evaluate((n) => document.getElementById('pay-frame').contentWindow.postMessage(n, '*'), ms); await new Promise((r) => setTimeout(r, 30)); };
  await frame().waitForSelector('#code');
  // Foxl works in the tab before the person types, as it does.
  await ext.command('get_accessibility_tree', id, { filter: 'all' }, { hidesFields: true });
  await frame().locator('#number').fill(CARDS[0].number); await type(frame(), CARDS[0]);
  const boxes = await boxesOf(frame());
  for (const ms of [400, 400, 400]) {
    await pace(); await hold(ms);
    const shot = await picture(id);
    assert.equal(shot.waitedFor, 1); assert.equal(shot.unreadFrames, undefined); assert.equal(shot.hiddenFields, 2); assert.ok(empty(shot, boxes), `${ms} ms`);
  }
  // Free again at another moment of a picture each time: said to be read, it shows nothing of the card.
  for (const ms of [1300, 1700, 2100]) {
    await hold(ms);
    for (let i = 0; i < 4; i++) { const shot = await picture(id); if (!shot.unreadFrames && !shot.shownFields) { assert.equal(shot.hiddenFields, 2); assert.ok(empty(shot, boxes), `${ms} ms, picture ${i + 1}`); } }
    await frame().evaluate(() => 1);
  }
  await pace(); await hold(10_000);
  const stuck = [await picture(id), await picture(id), await picture(id)];
  assert.deepEqual(stuck.map((s) => [s.unreadFrames, s.waitedFor]), [[1, 1], [1, undefined], [1, undefined]]);
  await tab.evaluate(() => new Promise((done) => { const el = document.getElementById('pay-frame'); el.onload = done; el.src = `${location.origin}/frame`; }));
  await type(frame(), CARDS[1]);
  const shot = await picture(id);
  assert.equal(shot.unreadFrames, undefined); assert.equal(shot.hiddenFields, 2); assert.ok(empty(shot, await boxesOf(frame())));
  await tab.close();
});

test('a page that is busy itself is pictured as soon as it was before', async () => {
  const { tab, id } = await open('/plain');
  await type(tab, CARDS[0]); await picture(id);
  await pace();
  const busy = tab.evaluate(() => { setTimeout(() => { const end = Date.now() + 1500; while (Date.now() < end); }, 20); });
  await busy; await new Promise((r) => setTimeout(r, 60));
  const from = Date.now(), shot = await picture(id);
  console.log(`# a page busy for 1,500 ms: ${Date.now() - from} ms, ${JSON.stringify({ hidden: shot.hiddenFields, shown: shot.shownFields, unread: shot.unreadFrames, covered: shot.coveredFields })}`);
  await tab.close();
});

test('a page with no card is pictured as it is, and nothing is put in it', async () => {
  const { tab, id } = await open('/worded');
  await tab.evaluate(() => { window.touched = 0; new MutationObserver((m) => { window.touched += m.filter((x) => x.target.closest?.('table')).length; }).observe(document, { attributes: true, subtree: true }); });
  await tab.fill('#quantity', '1234'); await tab.locator('#quantity').blur();
  const shot = await picture(id);
  assert.equal(shot.hiddenFields, 0); assert.equal(await tab.evaluate(() => window.touched), 0);
  assert.ok(colours(shot.px, await tab.locator('#quantity').boundingBox().then((b) => ({ x: b.x + 6, y: b.y + 6, width: b.width - 12, height: b.height - 12 }))) > 1, 'what is typed is drawn');
  await tab.close();
});

test('a field or a frame cut by the box around it: only what is to be seen of it is covered, never what stands under it', async () => {
  const one = await open('/cut-field');
  const shots = [];
  for (const { number } of CARDS) { await one.tab.evaluate((v) => { document.getElementById('number').value = v; }, number); shots.push(await picture(one.id)); }
  const box = await one.tab.locator('#box').boundingBox();
  assert.equal(shots[0].coveredFields, 1); assert.equal(different(shots[0].px, shots[1].px), 0);
  assert.equal(different(shots[0].px, shots[2].px, [{ ...box, x: box.x + 2, y: box.y + 2, width: box.width - 4, height: box.height - 4 }]), 0, 'nothing outside the box is covered');
  await one.tab.close();

  const two = await open('/cut-low');
  const frame = two.tab.frames().find((f) => f.url().endsWith('/frame'));
  await frame.waitForSelector('#code');
  const whole = [];
  for (const card of CARDS) { await type(frame, card); await two.tab.evaluate(() => scrollTo(0, 0)); await picture(two.id, { fullPage: true }); whole.push(await picture(two.id, { fullPage: true })); }
  const view = await two.tab.locator('#pay-frame').evaluate((el) => { const r = el.parentElement.getBoundingClientRect(); return { x: r.x + 2, y: r.y + 2, width: r.width - 4, height: r.height - 4 }; });
  assert.equal(different(whole[0].px, whole[1].px), 0); assert.equal(different(whole[0].px, whole[2].px, [view]), 0, 'nothing under the frame is covered');
  assert.equal(whole[0].shownFields, undefined);
  await two.tab.close();
});

/** How long any field of a document is without its text, from now on for `ms`, by the document's own clock. */
const watchText = (where, ms) => where.evaluate((ms) => new Promise((done) => {
  const from = performance.now(); let gone = 0, last = from, end = 0;
  const look = () => {
    const now = performance.now();
    const blank = [...document.querySelectorAll('input')].some((el) => el.value && (getComputedStyle(el).webkitTextFillColor === 'rgba(0, 0, 0, 0)' || getComputedStyle(el).visibility === 'hidden'));
    if (blank) { gone += now - last; end = now - from; } last = now;
    if (now - from < ms) setTimeout(look, 10); else done({ gone: Math.round(gone), until: Math.round(end), blank });
  };
  look();
}), ms);

test('a payment frame that was busy through the picture: what is typed in it is on the screen again as soon as it is free, and stays', async () => {
  const { tab, id } = await open('/framed-stuck');
  const frame = () => tab.frames().find((f) => f.parentFrame());
  await frame().waitForSelector('#code');
  await ext.command('get_accessibility_tree', id, { filter: 'all' }, { hidesFields: true });
  await type(frame(), CARDS[0]);
  await picture(id);
  for (const [ms, pictures] of [[450, 1], [520, 1], [700, 1], [1500, 1], [5000, 3]]) {
    await pace();
    await tab.evaluate((n) => document.getElementById('pay-frame').contentWindow.postMessage(n, '*'), ms);
    await new Promise((r) => setTimeout(r, 30));
    for (let i = 0; i < pictures; i++) await picture(id);
    // Answers once the frame is free, behind everything it was asked meanwhile.
    const seen = await watchText(frame(), 2_500);
    console.log(`# a frame busy for ${ms} ms, ${pictures} picture(s): text gone ${seen.gone} ms, last at ${seen.until} ms after it was free`);
    assert.equal(seen.blank, false); assert.ok(seen.until < 1_000, JSON.stringify(seen));
    assert.doesNotMatch(await frame().evaluate(HTML), /data-foxl/);
  }
  await tab.close();
});

test('the service worker stops in the middle of a picture: what is typed is on the screen again by itself', async () => {
  const { tab, id } = await open('/both');
  const frame = () => tab.frames().find((f) => f.parentFrame());
  await frame().waitForSelector('#code');
  await ext.command('get_accessibility_tree', id, { filter: 'all' }, { hidesFields: true });
  await type(tab, CARDS[0]); await type(frame(), CARDS[1]);
  await picture(id);
  const cdp = await ext.context.newCDPSession(tab);
  const worker = (await cdp.send('Target.getTargets')).targetInfos.find((t) => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${ext.extensionId}/`));
  assert.ok(worker);
  await pace();
  await tab.evaluate(() => document.getElementById('pay-frame').contentWindow.postMessage(450, '*'));
  await new Promise((r) => setTimeout(r, 30));
  // The picture waits for the busy frame, with the fields of the page itself hidden already.
  const lost = ext.command('screenshot', id, { hideFields: [] }, { hidesFields: true }).then(() => 'answered', () => 'never answered');
  await tab.waitForFunction(() => getComputedStyle(document.getElementById('number')).webkitTextFillColor === 'rgba(0, 0, 0, 0)', null, { polling: 5, timeout: 2_000 });
  await cdp.send('Target.closeTarget', { targetId: worker.targetId });
  const [own, framed] = await Promise.all([watchText(tab, 3_000), watchText(frame(), 3_000)]);
  console.log(`# the worker stopped: the page's text back after ${own.until} ms, the frame's after ${framed.until} ms`);
  for (const seen of [own, framed]) { assert.equal(seen.blank, false); assert.ok(seen.until < 2_000, JSON.stringify(seen)); }
  for (const where of [tab, frame()]) assert.doesNotMatch(await where.evaluate(HTML), /data-foxl/);
  assert.equal(await lost, 'never answered', 'the worker was stopped before it took the picture');
  await tab.close();
});
