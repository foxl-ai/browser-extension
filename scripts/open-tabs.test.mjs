// The person's own open tabs, as Foxl Desktop may ask for them to decide which one the person's message names
// (src/open-tabs.js, foxl-ai/pilot open tabs, 0.14.3). No chrome.* API, so this runs under plain node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPEN_TABS_MAX, OPEN_TAB_TITLE_MAX, adoptRefusal, adoptableHost, openTabsAnswer, shownTitle } from '../src/open-tabs.js';

const PORTS = new Set([13847, 3847]);
const NORMAL = new Set([1, 2]);
const opts = { normalWindows: NORMAL, desktopPorts: PORTS };
const tab = (over) => ({ id: 7, windowId: 1, url: 'https://app.emburse.com/reports/42?draft=1#top', title: 'Expense Reports - Emburse', active: false, pinned: false, incognito: false, lastAccessed: 1000, ...over });

test('a web page in a normal window is adoptable, by its host name only', () => {
  assert.equal(adoptableHost(tab({}), opts), 'app.emburse.com');
  assert.equal(adoptableHost(tab({ url: 'http://Expenses.Example:8080/x' }), opts), 'expenses.example');
});

test('a pinned, incognito or pop-up tab, a browser page, a file and Foxl Desktop\'s own address are not', () => {
  assert.equal(adoptableHost(tab({ pinned: true }), opts), null);
  assert.equal(adoptableHost(tab({ incognito: true }), opts), null);
  assert.equal(adoptableHost(tab({ windowId: 9 }), opts), null, 'a tab in a pop-up window cannot join a group');
  for (const url of ['chrome://settings/', 'file:///Users/me/a.pdf', 'about:blank', 'chrome-extension://abc/sidepanel.html', 'data:text/html,x', '', undefined]) {
    assert.equal(adoptableHost(tab({ url }), opts), null, String(url));
  }
  assert.equal(adoptableHost(tab({ url: 'http://localhost:13847/' }), opts), null);
  assert.equal(adoptableHost(tab({ url: 'http://127.0.0.1:3847/settings' }), opts), null);
  assert.equal(adoptableHost(tab({ pendingUrl: 'http://localhost:13847/' }), opts), null, 'a tab loading the desktop\'s address');
  // Another local port is a page like any other (a dev server).
  assert.equal(adoptableHost(tab({ url: 'http://localhost:5174/' }), opts), 'localhost');
  assert.equal(adoptableHost(null, opts), null);
  assert.equal(adoptableHost(tab({ id: -1 }), opts), null);
});

test('a title is one line, cut at OPEN_TAB_TITLE_MAX characters, never inside a character', () => {
  assert.equal(shownTitle('  Expense\n Reports\t- Emburse '), 'Expense Reports - Emburse');
  const long = 'x'.repeat(OPEN_TAB_TITLE_MAX + 50);
  const shown = shownTitle(long);
  assert.equal(Array.from(shown).length, OPEN_TAB_TITLE_MAX);
  assert.ok(shown.endsWith('…'));
  const emoji = '\u{1F600}'.repeat(OPEN_TAB_TITLE_MAX + 5);
  assert.ok(!/[\uD800-\uDBFF]$/.test(shownTitle(emoji).slice(0, -1)), 'a surrogate pair was cut');
  assert.equal(shownTitle(undefined), '');
});

test('the list holds the person\'s adoptable tabs only, newest first, as { id, host, title, active }, and nothing of a URL past its host', () => {
  const tabs = [
    tab({ id: 1, url: 'https://mail.example/inbox?q=secret', title: 'Inbox', lastAccessed: 10 }),
    tab({ id: 2, url: 'https://shop.example/basket', title: 'Basket', lastAccessed: 30, active: true, windowId: 2 }),
    tab({ id: 3, url: 'https://foxl-task.example/', title: 'Foxl task', lastAccessed: 50 }),
    tab({ id: 4, url: 'https://bank.example/', title: 'Bank', pinned: true, lastAccessed: 40 }),
    tab({ id: 5, url: 'https://news.example/a', title: 'News', lastAccessed: 20, active: true, windowId: 1 }),
  ];
  const foxl = [false, false, true, false, false];
  const answer = openTabsAnswer(tabs, foxl, { ...opts, lastFocusedWindow: 2 });
  assert.equal(answer.success, true);
  assert.deepEqual(answer.tabs, [
    { id: 2, host: 'shop.example', title: 'Basket', active: true },
    { id: 5, host: 'news.example', title: 'News', active: false },
    { id: 1, host: 'mail.example', title: 'Inbox', active: false },
  ]);
  assert.equal(answer.more, 0);
  const text = JSON.stringify(answer);
  for (const absent of ['/inbox', 'q=secret', '/basket', 'Foxl task', 'Bank']) assert.ok(!text.includes(absent), `${absent} is in ${text}`);
});

test('at most OPEN_TABS_MAX tabs are listed; the rest are counted', () => {
  const tabs = Array.from({ length: OPEN_TABS_MAX + 7 }, (_, i) => tab({ id: i + 1, url: `https://site${i}.example/`, lastAccessed: i }));
  const answer = openTabsAnswer(tabs, tabs.map(() => false), { ...opts, lastFocusedWindow: 1 });
  assert.equal(answer.tabs.length, OPEN_TABS_MAX);
  assert.equal(answer.more, 7);
  assert.equal(answer.tabs[0].id, OPEN_TABS_MAX + 7, 'newest first');
});

test('adopt_tab takes only a tab that is still adoptable and still on the host the desktop decided on', () => {
  assert.equal(adoptRefusal(tab({}), 'app.emburse.com', opts), null);
  assert.equal(adoptRefusal(tab({}), 'APP.EMBURSE.COM', opts), null);
  assert.match(adoptRefusal(tab({ url: 'https://bank.example/' }), 'app.emburse.com', opts), /no longer shows app\.emburse\.com/);
  assert.match(adoptRefusal(tab({ pinned: true }), 'app.emburse.com', opts), /cannot join Foxl's tab group/);
  assert.match(adoptRefusal(tab({ url: 'http://localhost:13847/' }), 'localhost', opts), /cannot join Foxl's tab group/);
  assert.match(adoptRefusal(tab({}), '', opts), /needs the host/);
});
