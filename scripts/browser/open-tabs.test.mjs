/**
 * A TAB THE PERSON ALREADY HAS OPEN, WHEN THEIR OWN MESSAGE NAMES IT (0.14.3, foxl-ai/pilot open tabs).
 *
 * Foxl acts only in its own tabs (tab-ownership.test.mjs, #7802). Foxl Desktop may now ask, through Chrome's native
 * messaging only, for the person's other open tabs (`list_open_tabs`: each tab's id, host name, title and whether it is
 * selected, never a path) and adopt the one tab its own decision found the person's words name (`adopt_tab`): that tab
 * joins the Foxl tab group in its own window, as a tab handed over from the side panel does, and leaves Foxl's hands
 * when the person removes it from the group. Over the local WebSocket, which any program on the computer can be the
 * other end of, both are refused and name no tab. Every case here is RED on 0.14.2 (main 4dfced7) but the two
 * controls, which say so.
 *
 * The real extension in Chromium (scripts/browser/harness.mjs). Run: npm run test:browser.
 * FOXL_EXTENSION_DIR=<a tree> runs it against that build.
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launchExtension } from './harness.mjs';

const page = (title, body) => (req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html><head><title>${title}</title></head><body>${body}
<script>window.__events = []; for (const t of ['click', 'input', 'keydown']) document.addEventListener(t, (e) => window.__events.push(t), true);</script>
</body></html>`);
};
const LONG_TITLE = `Quarterly travel expenses ${'and receipts '.repeat(20)}`.trim();
const routes = {
  '/task': page('Example Shop', '<h1>Task page</h1>'),
  // The harness routes by path; the tab opens it with a query, which the list must not carry.
  '/expenses/report-42': page('Expense Reports - Emburse', '<h1>Expense report 42</h1><input id="memo" aria-label="Memo">'),
  '/bank': page('Example Bank - Accounts', '<h1>Accounts</h1><p id="secret">Balance 1,234.56</p>'),
  '/long': page(LONG_TITLE, '<h1>Long</h1>'),
  '/pinned': page('Pinned Mail', '<h1>Pinned</h1>'),
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const groupTitleOf = (ext, tabId) => ext.extensionWorker().then((w) => w.evaluate(async (id) => {
  const t = await chrome.tabs.get(id);
  return t.groupId >= 0 ? (await chrome.tabGroups.get(t.groupId)).title : null;
}, tabId));

describe('through the native bridge', () => {
  let ext;
  let foxlTab;
  let expensesPage;
  let expensesTab;
  let bankTab;
  let longTab;
  let pinnedTab;
  before(async () => {
    ext = await launchExtension({ nativeHost: 'relay', refuseSocket: 4004, routes });
    const foxlPage = await ext.context.newPage();
    await foxlPage.goto(`${ext.origin}/task`);
    foxlTab = await ext.tabIdOf(foxlPage);
    expensesPage = await ext.context.newPage();
    await expensesPage.goto(`${ext.origin}/expenses/report-42?draft=1`);
    expensesTab = await ext.tabIdOf(expensesPage, { handOver: false });
    const bank = await ext.context.newPage();
    await bank.goto(`${ext.origin}/bank`);
    bankTab = await ext.tabIdOf(bank, { handOver: false });
    const long = await ext.context.newPage();
    await long.goto(`${ext.origin}/long`);
    longTab = await ext.tabIdOf(long, { handOver: false });
    const pinned = await ext.context.newPage();
    await pinned.goto(`${ext.origin}/pinned`);
    pinnedTab = await ext.tabIdOf(pinned, { handOver: false });
    await (await ext.extensionWorker()).evaluate((id) => chrome.tabs.update(id, { pinned: true }), pinnedTab);
  }, { timeout: 90_000 });
  after(async () => { await ext?.close(); });

  test('the extension announces open-tabs over the native transport', () => {
    assert.equal(ext.announced?.transport, 'native', JSON.stringify(ext.announced));
    assert.ok(ext.announced?.capabilities?.includes('open-tabs'), JSON.stringify(ext.announced));
  });

  test('list_open_tabs lists the person\'s tabs by host and title only: not Foxl\'s, not a pinned one, no path or query', async () => {
    const answer = await ext.command('list_open_tabs');
    assert.equal(answer?.success, true, JSON.stringify(answer));
    const host = new URL(ext.origin).hostname;
    const byId = new Map(answer.tabs.map((t) => [t.id, t]));
    const expenses = byId.get(expensesTab);
    assert.deepEqual(Object.keys(expenses ?? {}).sort(), ['active', 'host', 'id', 'title'], JSON.stringify(answer));
    assert.equal(expenses.host, host);
    assert.equal(expenses.title, 'Expense Reports - Emburse');
    assert.equal(typeof expenses.active, 'boolean');
    assert.equal(byId.get(bankTab)?.title, 'Example Bank - Accounts', JSON.stringify(answer));
    assert.ok(!byId.has(foxlTab), `Foxl's own tab is listed: ${JSON.stringify(answer)}`);
    assert.ok(!byId.has(pinnedTab), `a pinned tab is listed: ${JSON.stringify(answer)}`);
    const shown = byId.get(longTab)?.title ?? '';
    assert.equal(Array.from(shown).length, 120, shown);
    const text = JSON.stringify(answer);
    for (const absent of ['/expenses', 'draft=1', '/bank', 'Balance', ext.origin]) assert.ok(!text.includes(absent), `${absent} is in ${text}`);
  });

  test('CONTROL (green on 0.14.2): adopt_tab on the host the tab does not show changes nothing', async () => {
    const answer = await ext.command('adopt_tab', undefined, { tabId: bankTab, host: 'app.emburse.com' });
    assert.equal(answer?.success, false, JSON.stringify(answer));
    assert.equal(answer.nothingWasDone, true, JSON.stringify(answer));
    assert.equal(await groupTitleOf(ext, bankTab), null, 'the bank tab joined a group');
    const read = await ext.command('get_accessibility_tree', bankTab, { filter: 'all' });
    assert.equal(read?.notFoxlTab, true, JSON.stringify(read));
    assert.ok(!JSON.stringify(read).includes('Balance'));
  });

  test('CONTROL (green on 0.14.2): adopt_tab of a pinned tab changes nothing, so an adoption always shows as the Foxl group', async () => {
    const answer = await ext.command('adopt_tab', undefined, { tabId: pinnedTab, host: new URL(ext.origin).hostname });
    assert.equal(answer?.success, false, JSON.stringify(answer));
    assert.equal(answer.nothingWasDone, true, JSON.stringify(answer));
    const read = await ext.command('get_accessibility_tree', pinnedTab, { filter: 'all' });
    assert.equal(read?.notFoxlTab, true, JSON.stringify(read));
  });

  test('adopt_tab puts the named tab in the Foxl group in its own window, and Foxl may then read and type there', async () => {
    const host = new URL(ext.origin).hostname;
    const answer = await ext.command('adopt_tab', undefined, { tabId: expensesTab, host });
    assert.equal(answer?.success, true, JSON.stringify(answer));
    assert.equal(answer.adopted, true, JSON.stringify(answer));
    assert.equal(answer.tabId, expensesTab);
    assert.equal(await groupTitleOf(ext, expensesTab), 'Foxl', 'the adopted tab is not in the Foxl group');
    const tree = await ext.command('get_accessibility_tree', expensesTab, { filter: 'all' });
    assert.equal(tree?.success, true, JSON.stringify(tree));
    assert.match(tree.data.pageContent, /heading "Expense report 42"/);
    const memo = /textbox "Memo"[^\n]*\[(ref_\d+)\]/.exec(tree.data.pageContent)?.[1];
    assert.ok(memo, tree.data.pageContent);
    const typed = await ext.command('type', expensesTab, { refId: memo, text: 'Team dinner' });
    assert.equal(typed?.success, true, JSON.stringify(typed));
    assert.equal(await expensesPage.evaluate(() => document.getElementById('memo').value), 'Team dinner');
    const tabs = await ext.command('get_tabs');
    assert.ok(tabs.tabs.some((t) => t.id === expensesTab), JSON.stringify(tabs));
    assert.ok(!tabs.tabs.some((t) => t.id === bankTab), JSON.stringify(tabs));
    const listed = await ext.command('list_open_tabs');
    assert.ok(!listed.tabs.some((t) => t.id === expensesTab), `an adopted tab is still listed as the person's: ${JSON.stringify(listed)}`);
    // The other tabs are as they were.
    assert.equal(await groupTitleOf(ext, bankTab), null);
  });

  test('the person takes the tab back by removing it from the group: Foxl is refused there again', async () => {
    await (await ext.extensionWorker()).evaluate((id) => chrome.tabs.ungroup(id), expensesTab);
    await sleep(300);
    const read = await ext.command('get_accessibility_tree', expensesTab, { filter: 'all' });
    assert.equal(read?.success, false, JSON.stringify(read));
    assert.equal(read.notFoxlTab, true, JSON.stringify(read));
    const listed = await ext.command('list_open_tabs');
    assert.ok(listed.tabs.some((t) => t.id === expensesTab), JSON.stringify(listed));
  });
});

describe('over the local WebSocket', () => {
  let ext;
  let personTab;
  before(async () => {
    ext = await launchExtension({ routes });
    const own = await ext.context.newPage();
    await own.goto(`${ext.origin}/task`);
    await ext.tabIdOf(own);
    const person = await ext.context.newPage();
    await person.goto(`${ext.origin}/bank`);
    personTab = await ext.tabIdOf(person, { handOver: false });
  }, { timeout: 60_000 });
  after(async () => { await ext?.close(); });

  test('list_open_tabs and adopt_tab are refused, name no tab, and adopt nothing', async () => {
    assert.equal(ext.announced?.transport, 'websocket', JSON.stringify(ext.announced));
    const listed = await ext.command('list_open_tabs');
    assert.equal(listed?.success, false, JSON.stringify(listed));
    assert.equal(listed.nativeOnly, true, JSON.stringify(listed));
    assert.equal(listed.tabs, undefined, JSON.stringify(listed));
    assert.ok(!JSON.stringify(listed).includes('Example Bank'), JSON.stringify(listed));
    const adopted = await ext.command('adopt_tab', undefined, { tabId: personTab, host: new URL(ext.origin).hostname });
    assert.equal(adopted?.success, false, JSON.stringify(adopted));
    assert.equal(adopted.nativeOnly, true, JSON.stringify(adopted));
    assert.equal(await groupTitleOf(ext, personTab), null, 'a tab was adopted over the socket');
    const read = await ext.command('get_accessibility_tree', personTab, { filter: 'all' });
    assert.equal(read?.notFoxlTab, true, JSON.stringify(read));
  });
});
