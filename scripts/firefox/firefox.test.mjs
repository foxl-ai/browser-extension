/**
 * Foxl's Firefox build in the real Firefox (harness.mjs): it reaches the desktop through the native bridge, works in
 * its own tab group only, types and presses, and takes pictures of a tab the person is not looking at without
 * touching the one they are. Run: node scripts/build.mjs && npm run test:firefox (Linux, with firefox and geckodriver).
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { FIREFOX_ADDON_ID } from '../firefox-manifest.mjs';
import { launchFirefox } from './harness.mjs';

const html = (body, style = '') => (_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><title>Page</title><style>html,body{margin:0;${style}}</style>${body}`);
};
const sent = [];
const routes = {
  '/form': html('<form action="/done"><label>City <input name="city" id="city"></label><button>Search trains</button></form>'),
  '/done': (req, res) => { sent.push(new URL(req.url, 'http://localhost').searchParams.get('city')); html('<h1>Trains found</h1>')(req, res); },
  // Green for the first 3000 px, blue for the 500 under them.
  '/tall': html('<div style="height:3000px;background:#00ff00"></div><div style="height:500px;background:#0000ff"></div>'),
  '/person': html('<h1>My bank</h1><p>Balance 1,234.56</p>', 'background:#ff0000;'),
};

/** The colour at (x, y) of an 8-bit, non-interlaced PNG (w3.org/TR/png-3, filters 0 to 4), and its size. */
function png(dataUrl) {
  const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  const parts = [];
  let width; let height; let channels;
  for (let at = 8; at < bytes.length;) {
    const size = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    const data = bytes.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); channels = data[9] === 6 ? 4 : 3; assert.equal(data[8], 8); }
    if (type === 'IDAT') parts.push(data);
    at += 12 + size;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? out[y * stride + i - channels] : 0;
      const b = y ? out[(y - 1) * stride + i] : 0;
      const c = y && i >= channels ? out[(y - 1) * stride + i - channels] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const add = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      out[y * stride + i] = raw[y * (stride + 1) + 1 + i] + add;
    }
  }
  return { width, height, at: (x, y) => [...out.subarray(y * stride + x * channels, y * stride + x * channels + 3)].join(',') };
}
const GREEN = '0,255,0';
const BLUE = '0,0,255';

const ok = (answer) => { assert.equal(answer?.success, true, JSON.stringify(answer)?.slice(0, 600)); return answer; };
const treeOf = async (ff, tabId) => ok(await ff.command('get_accessibility_tree', tabId, { filter: 'all' })).data.pageContent;
const refOf = (tree, role, label) => new RegExp(`${role} "${label}"[^\\n]*?\\[(ref_\\d+)\\]`).exec(tree)?.[1] ?? assert.fail(`no ${role} ${label} in ${tree}`);

describe('with Foxl Desktop\'s bridge', () => {
  let ff;
  before(async () => { ff = await launchFirefox({ routes }); }, { timeout: 60_000 });
  after(async () => { await ff?.close(); });

  test('it connects through the bridge, as the add-on the bridge names', async () => {
    const hello = await ff.announced();
    assert.equal(hello?.transport, 'native', JSON.stringify({ hello, sockets: ff.sockets }));
    assert.deepEqual(ff.sockets.map((s) => [s.paired, s.caller]), [[true, FIREFOX_ADDON_ID]]);
  });

  test('it opens a tab in the Foxl group, reads it, types, and sends its form', async () => {
    const opened = ok(await ff.command('new_tab', undefined, { url: `${ff.origin}/form` }));
    assert.ok(Number.isInteger(opened.groupId) && opened.groupId >= 0, JSON.stringify(opened));
    let tree = await treeOf(ff, opened.tabId);
    ok(await ff.command('type', opened.tabId, { refId: refOf(tree, 'textbox', 'City'), text: 'Busan' }));
    tree = await treeOf(ff, opened.tabId);
    ok(await ff.command('click', opened.tabId, { refId: refOf(tree, 'button', 'Search trains') }));
    assert.match(await treeOf(ff, opened.tabId), /Trains found/);
    assert.deepEqual(sent, ['Busan']);
  });

  test('pictures of a background tab are of that tab, and the person\'s tab stays selected', async () => {
    const { tabId } = ok(await ff.command('new_tab', undefined, { url: `${ff.origin}/tall` }));
    await ff.personOpens(`${ff.origin}/person`);

    const view = ok(await ff.command('screenshot', tabId, {}));
    assert.equal(view.captureMethod, 'capture-tab');
    const seen = png(view.dataUrl);
    assert.equal(seen.at(20, 20), GREEN);
    const scale = seen.width / view.viewport.width;
    assert.equal(seen.height, Math.round(view.viewport.height * scale));

    const whole = ok(await ff.command('screenshot', tabId, { fullPage: true }));
    assert.equal(whole.captureRect.height, 3500, JSON.stringify(whole.captureRect));
    const all = png(whole.dataUrl);
    assert.equal(all.height, Math.round(3500 * scale));
    assert.equal(all.at(20, Math.round(2990 * scale)), GREEN);
    assert.equal(all.at(20, Math.round(3010 * scale)), BLUE);

    ok(await ff.command('scroll', tabId, { direction: 'down', amount: 10_000 }));
    const clip = ok(await ff.command('screenshot', tabId, { clip: { x: 10, y: 5, width: 100, height: 40 } }));
    const cut = png(clip.dataUrl);
    assert.deepEqual([cut.width, cut.height], [Math.round(100 * scale), Math.round(40 * scale)]);
    assert.equal((await ff.command('screenshot', tabId, { clip: { x: 0, y: 0, width: 99_999, height: 1 } })).success, false);

    assert.equal(await ff.personSees(), `${ff.origin}/person`);
    assert.equal((await ff.command('get_tabs')).tabs.find((t) => t.id === tabId)?.active, false);
  });

  test('the person\'s own tab is neither read nor named, and only its host and title are listed', async () => {
    const listed = ok(await ff.command('list_open_tabs')).tabs.find((t) => t.active);
    assert.deepEqual(Object.keys(listed ?? {}).sort(), ['active', 'host', 'id', 'title'], JSON.stringify(listed));
    const read = await ff.command('get_accessibility_tree', listed.id, { filter: 'all' });
    assert.equal(read?.notFoxlTab, true, JSON.stringify(read)?.slice(0, 300));
    assert.ok(!JSON.stringify(await ff.command('get_tabs')).includes('/person'));
  });
});

test('without the bridge it asks the desktop\'s socket, which refuses it, and it says so by no error of its own', async () => {
  const ff = await launchFirefox({ routes, installHost: false });
  try {
    assert.equal(await ff.announced(8_000), null);
    assert.ok(ff.sockets.length >= 1, 'Firefox\'s "No such native application" was not read as "no bridge here"');
    for (const s of ff.sockets) {
      assert.equal(s.paired, false);
      assert.match(s.origin, /^moz-extension:\/\//);
    }
  } finally {
    await ff.close();
  }
});
