/**
 * THE PERSON'S OWN OPEN TABS, FOR FOXL DESKTOP'S DECISION ONLY (0.14.3, foxl-ai/pilot "open tabs").
 *
 * Foxl acts only in its own tabs (service-worker.js, FOXL ACTS ONLY IN ITS OWN TABS, foxl-ai/pilot #7802). Since
 * 0.14.3 a person's own message can also name a tab they already have open ("in my Emburse tab"): Foxl Desktop asks
 * for the list below (`list_open_tabs`), decides from the person's own words which tab they named, if any, and asks
 * for that one tab (`adopt_tab`). The tab then joins the Foxl tab group in its own window, as a tab handed over from
 * the side panel does, and the person takes it back by removing it from the group. The decision is the desktop's
 * alone: neither a page nor this extension chooses a tab.
 *
 * WHAT IS LISTED: a tab that is not Foxl's, holding an http(s) page, in a normal window (a pop-up's tab cannot join a
 * group), unpinned (a pinned tab cannot join one either, and an adoption must show in the tab strip), not incognito,
 * and not on Foxl Desktop's own address (desktop-origin.js). Each as `{ id, host, title, active }`: the host name only
 * (never the path, query or fragment), the title on one line and cut at OPEN_TAB_TITLE_MAX characters, `active` for
 * the selected tab of the window the person used last. Newest first, at most OPEN_TABS_MAX; `more` counts the rest.
 *
 * WHO MAY ASK: Foxl Desktop through Chrome's native messaging only (its browser bridge, which presents the desktop's
 * own key). Over the local WebSocket any program on the computer can be the other end, so both actions are refused
 * there (service-worker.js `NATIVE_ONLY_ACTIONS`).
 *
 * No chrome.* API here, so scripts/open-tabs.test.mjs runs it under plain node.
 */
import { isDesktopAddress } from './desktop-origin.js';

export const OPEN_TAB_TITLE_MAX = 120;
export const OPEN_TABS_MAX = 80;

/**
 * The host name a tab may be adopted on, or null when it may not be (above). `normalWindows`: the ids of the normal
 * windows; `desktopPorts`: service-worker.js `desktopPorts()`.
 */
export function adoptableHost(tab, { normalWindows, desktopPorts }) {
  if (!tab || !Number.isSafeInteger(tab.id) || tab.id < 0) return null;
  if (tab.pinned || tab.incognito || !normalWindows.has(tab.windowId)) return null;
  let url;
  try { url = new URL(String(tab.url ?? '')); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (isDesktopAddress(url.href, desktopPorts) || (tab.pendingUrl && isDesktopAddress(tab.pendingUrl, desktopPorts))) return null;
  return url.hostname.toLowerCase() || null;
}

/** A title on one line, at most OPEN_TAB_TITLE_MAX characters (code points, so a character is never cut in two). */
export function shownTitle(title) {
  const chars = Array.from(String(title ?? '').replace(/\s+/g, ' ').trim());
  return chars.length > OPEN_TAB_TITLE_MAX ? `${chars.slice(0, OPEN_TAB_TITLE_MAX - 1).join('')}…` : chars.join('');
}

/**
 * The answer to `list_open_tabs`: `tabs` is chrome.tabs.query({}), `foxl` says which of them are Foxl's
 * (service-worker.js `foxlTabsAmong`), `lastFocusedWindow` the id of the normal window the person used last.
 */
export function openTabsAnswer(tabs, foxl, { normalWindows, desktopPorts, lastFocusedWindow }) {
  const listed = [];
  tabs.forEach((tab, i) => {
    if (foxl[i]) return;
    const host = adoptableHost(tab, { normalWindows, desktopPorts });
    if (host) listed.push({ tab, host });
  });
  listed.sort((a, b) => (b.tab.lastAccessed ?? 0) - (a.tab.lastAccessed ?? 0));
  return {
    success: true,
    tabs: listed.slice(0, OPEN_TABS_MAX).map(({ tab, host }) => ({
      id: tab.id,
      host,
      title: shownTitle(tab.title),
      active: tab.active === true && tab.windowId === lastFocusedWindow,
    })),
    more: Math.max(0, listed.length - OPEN_TABS_MAX),
  };
}

/**
 * Why `adopt_tab` refuses this tab, or null when it may join Foxl's group: it must still be one the list could hold,
 * on the host the desktop decided on (a page that sent itself to another site since is not the tab the person named).
 */
export function adoptRefusal(tab, host, opts) {
  const wanted = typeof host === 'string' ? host.trim().toLowerCase() : '';
  if (!wanted) return 'adopt_tab needs the host list_open_tabs answered for the tab';
  const now = adoptableHost(tab, opts);
  if (!now) return 'That tab cannot join Foxl\'s tab group (it is pinned, in a pop-up or private window, not a web page, or Foxl Desktop\'s own address)';
  if (now !== wanted) return `That tab no longer shows ${wanted}`;
  return null;
}
