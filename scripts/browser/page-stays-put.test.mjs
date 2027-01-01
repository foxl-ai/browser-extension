/**
 * THE PAGE STAYS WHERE IT IS WHILE FOXL WORKS IN IT.
 *
 * Four things moved or slowed a page the person was watching (reported on a shopping site), each RED on 0.14.3:
 *   1. every click and every typing scrolled its element to the CENTRE of everything that can scroll, also when it was
 *      already in view, and also boxes a person cannot scroll (`overflow: hidden`: a carousel, a clipped column), which
 *      nobody could put back;
 *   2. the click's highlight was drawn before that scroll, so its frame stood beside the element;
 *   3. the glow animated `box-shadow` over the whole window, which Chrome paints again for every frame;
 *   4. every picture of a background tab attached and detached the debugger, and Chrome's bar for it, which is in every
 *      tab, pushed the page the person was looking at down and let it up again, once per picture.
 *
 * The real extension in Chromium (scripts/browser/harness.mjs), local fixture pages. Run: npm run test:browser.
 * Case 4's page heights need a window, so a display: without one (DISPLAY unset on Linux) only that case is skipped,
 * and never in CI, which runs the suite under xvfb.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { launchExtension } from './harness.mjs';

const html = (res, body) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(body); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A wide shop page: wider than the window, a clipped carousel with slides past its edge, a list of its own scroll.
const SHOP = `<!doctype html><title>Example Shop</title>
<style>
  body { margin: 0; width: 1800px; height: 4000px; position: relative; font: 16px sans-serif; }
  #bar { position: fixed; top: 0; left: 0; width: 100%; height: 60px; background: #eee; z-index: 5; }
  #search { position: absolute; top: 15px; left: 200px; width: 300px; height: 24px; }
  #strip { position: absolute; top: 120px; left: 40px; width: 600px; height: 200px; overflow: hidden; }
  #slides { width: 1800px; height: 400px; position: relative; }
  #slides button { position: absolute; top: 20px; width: 160px; height: 60px; }
  #list { position: absolute; top: 380px; left: 40px; width: 300px; height: 200px; overflow: auto; }
  #list button { display: block; height: 40px; width: 200px; }
  #pick { position: absolute; top: 640px; left: 400px; width: 20px; height: 20px; }
  #pick input, #pick span { position: absolute; inset: 0; margin: 0; width: 20px; height: 20px; background: #fff; }
  #far { position: absolute; top: 3000px; left: 60px; width: 200px; height: 40px; }
  #under { position: absolute; top: 1210px; left: 60px; width: 200px; height: 40px; }
</style>
<div id="bar"><input id="search" aria-label="Search the shop"></div>
<div id="strip"><div id="slides"><button style="left:420px">Slide in view</button><button style="left:1200px">Slide past the edge</button></div></div>
<div id="list">${Array.from({ length: 30 }, (_, i) => `<button>Option ${i + 1}</button>`).join('')}</div>
<button id="under">Under the bar</button>
<button id="far">Far below</button>
<label id="pick"><input type="checkbox" aria-label="Free shipping"><span></span></label>
<script>
  window.clicked = [];
  document.addEventListener('click', (e) => window.clicked.push(e.target.textContent), true);
  window.place = () => ({ x: scrollX, y: scrollY, stripX: strip.scrollLeft, stripY: strip.scrollTop, list: list.scrollTop });
  window.frames = [];
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) {
      if (n.nodeType === 1 && !n.id && n.style.position === 'fixed') window.frames.push(n);
    }
  }).observe(document.body, { childList: true });
</script>`;

// An app whose <body> is the scrolling box, and a page locked behind an open dialog.
const APP = `<!doctype html><title>App</title><style>html { overflow: hidden; height: 100%; } body { margin: 0; height: 100vh; overflow: auto; }</style>
<div style="height:3000px"></div><button id="last">Last row</button><script>window.place = () => document.body.scrollTop;</script>`;
const LOCKED = `<!doctype html><title>Locked</title><style>body { margin: 0; overflow: hidden; }</style>
<div style="height:3000px"></div><button onclick="window.hit = true">Behind the dialog</button>`;

let ext;
let page;
let tabId;
let tree;
const refOf = (name) => {
  const ref = new RegExp(`"${name}" \\[(ref_\\d+)\\]`).exec(tree)?.[1];
  assert.ok(ref, `${name} is not in the tree: ${tree.slice(0, 1500)}`);
  return ref;
};
const place = () => page.evaluate(() => window.place());
const lastClicked = () => page.evaluate(() => window.clicked.at(-1));

before(async () => {
  ext = await launchExtension({ routes: { '/shop': (req, res) => html(res, SHOP), '/app': (req, res) => html(res, APP), '/locked': (req, res) => html(res, LOCKED) } });
  page = await ext.context.newPage();
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto(`${ext.origin}/shop`);
  tabId = await ext.tabIdOf(page);
  const read = await ext.command('get_accessibility_tree', tabId, { filter: 'all', maxChars: 50_000 });
  assert.equal(read.success, true, JSON.stringify(read).slice(0, 300));
  tree = read.data.pageContent;
}, { timeout: 60_000 });
after(async () => { await ext?.close(); });

test('1a. a click or typing on something already in view scrolls nothing', async () => {
  const was = await place();
  for (const name of ['Slide in view', 'Option 3']) {
    const r = await ext.command('click', tabId, { refId: refOf(name) });
    assert.equal(r.success, true, JSON.stringify(r));
    assert.equal(await lastClicked(), name);
    assert.deepEqual(await place(), was, `the click on ${name} moved the page`);
  }
  // A checkbox under the box the page draws for it, as most shops' filters are.
  const picked = await ext.command('click', tabId, { refId: refOf('Free shipping') });
  assert.equal(picked.success, true, JSON.stringify(picked));
  assert.equal(await page.evaluate(() => document.querySelector('#pick input').checked), true);
  assert.deepEqual(await place(), was, 'the click on the filter moved the page');
  const typed = await ext.command('type', tabId, { refId: refOf('Search the shop'), text: 'water' });
  assert.equal(typed.success, true, JSON.stringify(typed));
  assert.deepEqual(await place(), was, 'typing moved the page');
});

test('1b. a box the person cannot scroll is never scrolled, and the click still reaches what it clips', async () => {
  const r = await ext.command('click', tabId, { refId: refOf('Slide past the edge') });
  assert.equal(r.success, true, JSON.stringify(r));
  assert.equal(await lastClicked(), 'Slide past the edge');
  const now = await place();
  assert.deepEqual([now.stripX, now.stripY], [0, 0], 'the carousel was scrolled under its own clip');
});

test('1c. what is out of view is still brought into view: in the page, in a list, and from under a fixed bar', async () => {
  const inView = (id) => page.evaluate((name) => {
    const r = [...document.querySelectorAll('button')].find((b) => b.textContent === name).getBoundingClientRect();
    return { r: [r.left, r.top, r.right, r.bottom], ok: r.left >= 0 && r.top >= 60 && r.right <= innerWidth && r.bottom <= innerHeight };
  }, id);
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const name of ['Option 28', 'Far below']) {
    const r = await ext.command('click', tabId, { refId: refOf(name) });
    assert.equal(r.success, true, JSON.stringify(r));
    assert.equal(await lastClicked(), name);
    const seen = await inView(name);
    assert.ok(seen.ok, `${name} is not in view: ${JSON.stringify(seen)}`);
  }
  await page.evaluate(() => window.scrollTo(0, 1200)); // "Under the bar" is in the window, behind the fixed bar
  const r = await ext.command('click', tabId, { refId: refOf('Under the bar') });
  assert.equal(r.success, true, JSON.stringify(r));
  const seen = await inView('Under the bar');
  assert.ok(seen.ok, `it stayed behind the bar: ${JSON.stringify(seen)}`);
});

test('1d. an app that scrolls its body is scrolled there, and a page locked behind a dialog stays', async () => {
  const open = async (path, name) => {
    const p = await ext.context.newPage();
    await p.goto(`${ext.origin}${path}`);
    const id = await ext.tabIdOf(p);
    const read = await ext.command('get_accessibility_tree', id, { filter: 'all' });
    const ref = new RegExp(`"${name}" \\[(ref_\\d+)\\]`).exec(read?.data?.pageContent ?? '')?.[1];
    assert.ok(ref, JSON.stringify(read).slice(0, 500));
    const r = await ext.command('click', id, { refId: ref });
    assert.equal(r.success, true, JSON.stringify(r));
    return p;
  };
  const app = await open('/app', 'Last row');
  const last = await app.evaluate(() => ({ top: document.getElementById('last').getBoundingClientRect().top, height: innerHeight }));
  assert.ok(last.top >= 0 && last.top < last.height, `the last row is not in view: ${JSON.stringify(last)}`);
  const locked = await open('/locked', 'Behind the dialog');
  assert.deepEqual(await locked.evaluate(() => [scrollY, window.hit]), [0, true]);
  await app.close();
  await locked.close();
});

test('2. the click\'s highlight frame is on the element it clicked', async () => {
  await page.evaluate(() => { window.scrollTo(0, 0); window.frames.length = 0; });
  const r = await ext.command('click', tabId, { refId: refOf('Far below') });
  assert.equal(r.success, true, JSON.stringify(r));
  const at = await page.evaluate(() => {
    const f = window.frames.find((n) => n.isConnected);
    if (!f) return null;
    const a = f.getBoundingClientRect();
    const b = far.getBoundingClientRect();
    return { dx: Math.abs(a.left + a.width / 2 - b.left - b.width / 2), dy: Math.abs(a.top + a.height / 2 - b.top - b.height / 2) };
  });
  assert.ok(at, 'no highlight frame was drawn');
  assert.ok(at.dx < 3 && at.dy < 3, `the frame is ${at.dx}, ${at.dy} px away from the element`);
});

test('3. the overlay animates nothing that Chrome has to paint for every frame', async () => {
  ext.send({ type: 'show_indicators', data: { tabId } });
  await page.waitForSelector('#pilot-agent-glow-border', { state: 'attached', timeout: 5_000 });
  await sleep(500); // past the fade in
  const moving = await page.evaluate(() => document.getAnimations().map((a) => a.effect.getKeyframes()
    .flatMap((k) => Object.keys(k).filter((p) => !['offset', 'computedOffset', 'easing', 'composite'].includes(p)))).flat());
  ext.send({ type: 'hide_indicators', data: { tabId } });
  assert.ok(moving.length > 0, 'the glow no longer moves at all');
  assert.deepEqual([...new Set(moving)].filter((p) => !['opacity', 'transform'].includes(p)), [], 'painted for every frame');
});

const noDisplay = process.platform === 'linux' && !process.env.DISPLAY && !process.env.CI;
test('4. pictures of a background tab move the page the person is looking at once, not once each', { skip: noDisplay && 'no display', timeout: 120_000 }, async () => {
  const shown = await launchExtension({ headed: true, routes: { '/shop': (req, res) => html(res, SHOP), '/mine': (req, res) => html(res, '<!doctype html><title>Mine</title><h1>The person reads this</h1>') } });
  try {
    const mine = await shown.context.newPage();
    await mine.goto(`${shown.origin}/mine`);
    const opened = await shown.command('new_tab', undefined, { url: `${shown.origin}/shop` });
    assert.equal(opened.success, true, JSON.stringify(opened));
    await mine.bringToFront();
    await sleep(1_000);
    await mine.evaluate(() => { window.heights = [innerHeight]; addEventListener('resize', () => window.heights.push(innerHeight)); });
    const started = await mine.evaluate(() => innerHeight);
    for (let i = 0; i < 3; i += 1) {
      const shot = await shown.command(i === 1 ? 'scroll' : 'screenshot', opened.tabId, i === 1 ? { direction: 'down', amount: 300 } : {});
      assert.equal(shot.success, true, JSON.stringify(shot).slice(0, 300));
      if (i !== 1) assert.equal(shot.captureMethod, 'cdp', JSON.stringify(shot).slice(0, 300));
      await sleep(8_000); // longer than the 5 s Chrome keeps its bar after the last detach
    }
    // A move is a change of direction: the bar slides in over several frames.
    const moves = (list) => {
      const turns = [];
      for (let i = 1; i < list.length; i += 1) {
        const way = Math.sign(list[i] - list[i - 1]);
        if (way && way !== turns.at(-1)) turns.push(way);
      }
      return turns;
    };
    const during = await mine.evaluate(() => window.heights.slice());
    assert.ok(Math.min(...during) < started, `Chrome's bar never showed, so this measures nothing: ${during}`);
    assert.deepEqual(moves(during), [-1], `the page moved up and down between pictures: ${during}`);
    // The run ends: the desktop's hide lets the debugger go, and the page gets its height back.
    shown.send({ type: 'hide_indicators', data: { tabId: opened.tabId } });
    for (const end = Date.now() + 20_000; await mine.evaluate(() => innerHeight) !== started && Date.now() < end;) await sleep(250);
    const after = await mine.evaluate(() => window.heights.slice());
    assert.equal(after.at(-1), started, `the bar stayed after the run: ${after}`);
    assert.deepEqual(moves(after), [-1, 1], `more than one move down and one up: ${after}`);
  } finally { await shown.close(); }
});
