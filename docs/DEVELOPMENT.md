# Developing the Foxl browser extension

[Back to the README](../README.md)

The working tree is a loadable Manifest V3 extension. There is no transpilation step and no runtime dependency installation.

## Run a checkout

1. Clone the repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the repository root.
4. Run Foxl Desktop and open the extension's side panel.

After an edit, reload the extension from `chrome://extensions`. Reload a test page when you need its content scripts to be reinjected.

Use these debugging surfaces:

| Component | Where to inspect it |
| :--- | :--- |
| Service worker | Foxl's entry in `chrome://extensions` → **Inspect views: service worker** |
| Side panel | Right-click inside the panel → **Inspect** |
| Content scripts | The page's DevTools console |
| Connection | The extension's options page and its connection test |

The server URL defaults to the desktop app's local ports. A custom server URL (`localhost`, `127.0.0.1` or `[::1]` only, `src/server-url.js`) is persisted in `chrome.storage.local`; clear it in the options page to return to discovery. A stored address for any other host is not used: discovery runs, and the options page says so.

## Background capture and snapshot protocol (0.9)

The desktop still sends a `browser_command` with `requestId` and `data: { action, tabId, params }`.
The matching `browser_result` carries the same ID and a `data.success` result.

| Action | Parameters | Result |
| :--- | :--- | :--- |
| `screenshot` | No params for viewport; `clip: { x, y, width, height }` in viewport CSS pixels, or `fullPage: true` | PNG `dataUrl`, `captureMethod` (`"cdp"` for a background tab, `"visible-tab"` for the selected one, `"select-tab"` for the 0.8 fallback), CSS `viewport` and `captureRect`, actual pixel `image: { width, height }`, document ID |
| `get_accessibility_tree` | `snapshot: true`; optional `since`, `filter`, `depth`, `maxChars`, `maxLines` | `snapshotId`, `mode: "full" / "diff"`, text, URL/title/viewport, explicit truncation |
| `scroll` | Existing direction and amount (negative scrolls the other way) | Actual scroll position, without selecting the tab, and `rendered` once a background tab has been drawn |

### Card fields in a screenshot

`capabilities` adds `"capture-hides-fields"`. A `screenshot` that carries `hideFields` hides the characters of the page's card and one-time code fields while the pixels are taken, on every capture path and in every frame Foxl has access to, and shows them again after (`src/card-fields.js`, whose header says which fields and how). Without `hideFields` a screenshot is what it was before: a desktop that does not know of hidden fields would take them for empty ones.

A screenshot is never refused, and a page with no card is never waited for.

| | |
| :--- | :--- |
| `hidesFields: true` beside `action` | On every command of a desktop that knows of hidden fields. After a step in a tab, its documents then note that a card is typed in them, so the next screenshot knows which frame is worth waiting for. |
| Parameter `hideFields: ["ref_15", ...]` | A list, which may be empty, of at most 200 refs of the last tree: fields the desktop knows to hold a card or a code and the page's own code does not say so. Anything in it that is no ref, or no field of this page, is left aside. |
| Parameter `reread: true` | Optional. When a named field was drawn anew and its ref is gone, no picture is taken yet and the answer is `success: false, hideFieldsGone: ["ref_15"]`: read the page again, then send the refs of now, without `reread`. |
| Result `hiddenFields` | How many filled fields were hidden. They look empty, so say that they are filled in. |
| Result `coveredFields` | How many boxes were covered in the picture instead, because the page did not draw the text hidden in time. |
| Result `shownFields`, `unreadFrames` | How many fields could not be hidden, and how many frames did not answer. They are in the picture as they are. |
| Result `waitedFor` | How many frames that said a card is typed in them the picture was held for, half a second at most. |

## What a read cuts, downloads and pop-ups (0.11)

`extension_connected` carries `capabilities: ["read-marks", "read-text", "downloads", "tab-openers"]`
beside `version`; a desktop gates the new actions on these names. Every earlier build sends `{ version }` only.

| Action | Parameters | Result |
| :--- | :--- | :--- |
| `get_accessibility_tree` | As before | Each line shows at most 100 characters of an element's text and 200 of a field's value; a longer one ends on `…` and carries `clipped=100/<total>` or `clipped_value=200/<total>` (counted with whitespace collapsed). Under filter `all` a line not drawn carries `hidden`, one under `aria-hidden` carries `aria-hidden`. The answer adds `readMarks: 1`, `clippedElements: [{ ref, field: "name" / "value" / "option", chars, totalChars }]`, `hiddenElements`, `blockedPopups: [{ url, at }]` (window.open calls Chrome blocked, as the page reports them; the last 10) and, when the tab started any in the last ten minutes, `downloads`. A tab opened before the extension updated runs the old reader until it reloads, and its answer has no `readMarks`. |
| `read_text` | `refId`, optional `offset` (default 0), `maxChars` (default 4000, at most 20000) | `text` (the element's text content exactly, or an input's value; never a password or hidden field's), `offset`, `returnedChars`, `totalChars`, `nextOffset` (null at the end), `hidden` (`"hidden"`, `"aria-hidden"` or null) |
| `get_downloads` | Optional `tabId`, `since` (ms) | `granted: true` and `downloads: [{ id, tabId, file, source, mime, state, bytesReceived, totalBytes, error, danger, startedAt, endedAt }]` from Chrome's list of the last ten minutes, only those started within two minutes after Foxl acted in a tab on their site; the last 20. `downloads` is an optional permission, asked for on the options page: until the person allows it, `{ success: false, granted: false, error }` |
| `get_tabs` | As before | Each tab adds `openerTabId` (the tab that opened it, or null) |
| `switch_tab` | As before | Unchanged: it moves where commands without a `tabId` go (`focusedTabId`) and never selects the tab in Chrome's window |

## What a click or a key press did (0.12)

`capabilities` adds `"step-watch"`. A desktop sends `hold` and `chat` and reads `step` only when it is announced; an older build ignores them and never sends `step`. The design is the desktop's own browser's (foxl-ai/pilot `server/tools/browser-step-watch.ts`, after the train AL review and re-review of #6426).

| Action | Parameters | Result |
| :--- | :--- | :--- |
| `click`, `click_at`, `press_key`, and `type` with `submit: true` | As before, plus optional `hold: ["<digest>", ...]` (the forms the desktop's chat already sent; at most 50 are read) and `chat` (that chat's key) | As before. When the step sent a form or started a page load, the answer waits for it and adds `step: { settled, navigated, submitted, blocked, waitedMs, page }`, and `leftover` when there is one (below). When it did neither there is no wait and no `step`. |

**Only a form being sent, or a page load the step started, is waited for**, and only until its answer comes:
- **A page load.** A read sent here while a page load is under way reaches the old page, so the load is waited out: the tab stops loading, then the page it led to is read (`STEP_PAGE`). That page is a new one, or the same one for a download or a 204. Never more than 8 s.
- **A form the page sends itself with `fetch` / XHR.** Its requests' answers are waited for, then the page's first change after them, then 300 ms of quiet (at most 1.5 s more).
- **Never waited for:** a view a single-page app draws (`history.pushState`, or a link it intercepts with the Navigation API), a request, or a page that keeps changing.

**What counts as sent**: a submit the page let go, a page load that started, or a request with a body to the page's or the form's own origin, whenever in the step it starts. So a payment sent by `fetch` after an `await` counts, and an analytics hit to another host does not. A submit the page took over with nothing seen after it reads `unconfirmed`, never "not sent": its own check may have stopped it, or a payment provider's own frame may have sent it.

- `settled`:
  - `"answered"`: the answer came: a new page, or the page drew it;
  - `"no_page"`: the form was sent and the answer is no page (a download, a 204);
  - `"unconfirmed"` (above);
  - `"still_loading"`: still going at 8 s; read the page again, do not repeat the step;
  - `"blocked"`: a held form, below.
- `navigated`: a page load happened.
- `page`: `{ title, heading, text }` of the page after the step: the title (120 characters), the first `h1` (160) and the start of the page's text (300).
- `submitted` and `blocked`: `{ digest, host, action, label, summary }` for a POST form with no password field that is not a sign-in step (a field whose `autocomplete` holds `username`, `current-password` or `one-time-code`, foxl-ai/pilot #6550). `submitted` is set only for a form that was sent (never an unconfirmed one).
  - `action` is the form's path and `label` the submit control's own words;
  - `summary` holds up to eight `name: value` lines of the form's identity, each value cut at 60 characters, with runs of 12 or more digits shown as `...`.

**A form's identity** is made of these parts:
- its action, and the page it is on (path and query, without a link's tracking parameters);
- the person's choices in it: boxes ticked, options chosen, and amounts, dates and counts typed, or every answer when it holds only words;
- its stable hidden fields: a product id is one on Shopify and Amazon. A per-load token or state, and any value over 64 characters, are left out;
- the submit button's own name and value;
- its place among the page's POST forms to the same action.

The digest is FNV-1a over that identity. It is computed by the same source as the desktop's own browser (`DESCRIBE_FORM_SOURCE`, copied verbatim into `step-watch.js`), so a chat that uses both browsers matches; change both together. Both repositories pin the SHA-256 of that text, each line's surrounding whitespace removed (`scripts/step-watch-describe.test.mjs` here, `tests/step-watch-saved-sign-in.regression.test.mjs` in foxl-ai/pilot).

**The hold** stops a submit whose digest is in `hold` before the page's own handlers run, and reports it as `blocked`. Only a submit during the step is looked at: within 10 s of its start, and before it is read. A step whose action failed is read at once too, which ends it. So a form the person sends outside a step is never described and never stopped.

The service worker waits for a form's answer (`STEP_SETTLE`) at most `STEP_SETTLE_ANSWER_MS` (10.5 s) by its own timer, then reports `still_loading`: the page's loop runs on the page's timers, which do not run while the page shows a dialog and are throttled in a background tab.

**A step whose answer was never read** (the desktop stopped waiting) leaves its form with the service worker (this chat only, same tab and origin, 30 minutes). The next arm on that site holds it and returns it as `leftover`, for the desktop to record. Every described submit sends that record from the page's step watch (`STEP_SENT`, the top frame only), the service worker keeps it in `chrome.storage.session` under the tab and the origin Chrome names for the sender, and the next arm in that tab on that origin takes it; a step read in the page it led to reports it as `submitted`. What an earlier build left in the page's `sessionStorage` is removed.

The page's requests are counted by `request-watch.js`, in the page's own world (`"world": "MAIN"`), because the content scripts' isolated world cannot see the page's `fetch` or `XMLHttpRequest`:
- It wraps them **only from a step's own submit until the step is read** (`foxl-step-requests`: `watch <origin>` / `unwatch`), then puts the page's own back (only if they are still ours).
- It passes every call through unchanged.
- It tells `step-watch.js` when a request starts and ends with a `foxl-request` event (`+<id>`, `+<id>!` for one that sends, `-<id>`).
- Nothing is hidden from the page. A page that dispatches the same events can at worst make a step wait longer, up to the bound.

A tab whose page cannot be armed (one loaded before the extension updated, a page without content scripts) runs the step as 0.11 did, with no `step`.

## The native channel to Foxl Desktop (0.14)

The extension reaches Foxl Desktop through Chrome's native messaging first: `chrome.runtime.connectNative('ai.foxl.browser_bridge')`, the host Foxl Desktop installs (its manifest's `allowed_origins` names this extension's store ID: the store gives its own build that ID, and the manifest's `key` gives it to a copy loaded unpacked from this repository; `scripts/build.mjs` leaves `key` out of the zip the store receives). Frames on that port are objects, not strings; the protocol inside is the WebSocket's, unchanged.

- **Only a `pong` opens the channel.** The extension sends `{ type: "ping" }` and adopts the port only on `{ type: "pong" }`, which the host sends once it has reached the desktop; anything else, or nothing within 3 s, is a bridge that did not open, and the bridge is tried again on the reconnect ladder.
- **The WebSocket is only for a desktop that never installed the bridge.** Chrome's own "Specified native messaging host not found." (no manifest) or "Access to the specified native messaging host is forbidden." (another ID) sends the extension to the WebSocket, as before, unless the bridge has answered in this browser profile (`bridgeAnsweredAt` in `chrome.storage.local`). So does a host that answers `desktop_unreachable` with `no pairing key` or `no server url was configured` (it cannot read its own install, which no listener can cause), under the same condition. Any other host that did not answer `pong` never does, and neither does a missing host once the bridge has answered here: the side panel and the options page then say to choose Reinstall browser connection in Foxl Desktop when its port answers.
- The side panel's message goes over the channel only. Since 0.14.1 there is no HTTP fallback to `/api/chat`.
- `extension_connected` adds `transport: "native" | "websocket"` beside `version` and `capabilities`.
- **A desktop that requires the bridge closes an unpaired socket with `4004 extension_pairing_required`.** Then `GET_SERVER_STATUS` reports `desktopRequiresBridge: true` (and `wsConnected: false`) until a channel opens, and the side panel and the options page say to open Foxl Desktop's Settings > Web Access and choose Reinstall browser connection, instead of reading as connected through the health check.
- A custom server URL changes only the WebSocket's destination; the bridge always reaches the desktop that installed it.

Capture supports HTTP(S) pages, and file pages with "Allow access to file URLs" on. The selected
tab of a window is captured with `tabs.captureVisibleTab`; only a background tab is attached to.
It checks the site-access grant using `scripting.executeScript`, hides its own overlay, and
detaches even on failure. An inaccessible page, navigation during capture, or deadline produces
a failure. A discarded tab is reloaded in the background first. When Chrome refuses the attach
(DevTools policy, another extension's frame in the page, an existing session) or the page is a PDF,
a viewport capture selects the tab briefly, as 0.8 did; a clip or full-page capture fails.
Chrome shows its "started debugging this browser" bar in every tab while attached, and for 5 s after. Crops must fit the viewport; full-page captures are
limited to 16,384 CSS pixels per dimension and 32 million CSS pixels.

The capture's pixel size can differ from both CSS size and `devicePixelRatio`.
If the desktop resizes an image to `W x H`, map image coordinates to viewport CSS
as `x = captureRect.x + imageX * captureRect.width / W` (and likewise for y).
Full-page coordinates outside the viewport require a scroll and fresh observation.

Snapshot defaults are `filter: "visible"`, `depth: 15`, `maxChars: 12000`, and
`maxLines: 200`. Send `since` only for an ID whose text is still in the caller's
context. A diff names `baseSnapshotId` and uses one-based line replacements;
no changes returns `(no changes)`. Another tab or document, changed options,
missing/expired baselines, and an uneconomical diff return full text.
Legacy requests without `snapshot: true` retain their existing response shape.
Old extensions ignore the added snapshot parameters, so desktops must accept
legacy full responses. Region and full-page requests require a 0.9 extension.

Clicks, keys, typing, and hover still use the existing synthetic input queue.
The debugger capture path is not an arbitrary browser-debugging bridge.

For maintainers with a desktop source checkout, its
`foxl/scripts/probe-browser-extension-parity.mjs` loads this real extension in
a temporary Chrome for Testing profile and runs the real desktop tool callback
against a local fixture. It records protocol metadata, page input events, pixels,
tab activation, snapshot differences, and failures after Chrome withholds site
access. Run it with `--extension /absolute/path/to/this/checkout --headed`.
The fixture proxy rejects other destinations, including installed Foxl discovery
ports. The probe changes no installed extension or real desktop data.

## A saved sign-in, and what counts as drawn (0.12.1)

`capabilities` adds `"fill-sign-in"`. A desktop sends `fill_sign_in` only when it is announced; an older build answers "Unknown action".

| Action | Parameters | Result |
| :--- | :--- | :--- |
| `fill_sign_in` | `expectedOrigin` (the https origin, or a loopback http one such as `http://localhost:<port>` or `http://<name>.localhost:<port>`, the sign-in was saved for) and `fields: [{ refId, kind, value }]`, one to three, `kind` one of `username`, `password`, `code`, `refId` a top-document ref (`ref_N`) | `{ success: true, filled: [{ refId, kind }], origin }`, or `{ success: false, refused, error, filled }` with `refused` one of `origin`, `frame`, `field`. Nothing is typed into an embedded frame or into a tab whose page is on another origin: the tab's address is checked first, and the page checks that it is the top document and still on `expectedOrigin` right before each value. A field must be an input of its kind (a password into a password field). No answer and no error carries a value, and the extension keeps none. |

`get_accessibility_tree` measures what an element draws: an HTML element by its layout box, an SVG element by its own box, and a `display: contents` element by the boxes of the children it shows (a hidden child adds nothing); a click or hover on a ref aims at the same box. Before 0.12.1 a drawn `<svg role="button">` and an icon link made `display: contents` read as `hidden` and were left out of a `visible` read; every other drawn SVG element (a chart's labels, an SVG logo) is in a `visible` read since 0.12.1 too.

## What a saved sign-in typed, in later reads (0.12.2)

A field `fill_sign_in` typed into reads `value="filled-by-foxl"` in `get_accessibility_tree` (every filter, snapshots and their diffs), and `read_text` of it answers `text: "filled-by-foxl"` with a `note`; neither carries the value or its length. 0.12.1 withheld only its name (an unlabeled field is named by its value), and the line still carried `value="<what was typed>"`. The mark is the element (`__foxlFilledFields`), so it holds when a single-page app changes its path with `history.pushState` (foxl-ai/pilot #6966). There is no new capability: Foxl Desktop keeps masking the filled refs on its own side (`maskChromeFilled`, the same word) for the builds before 0.12.2.

Since 0.14.1 the mark also follows the value (foxl-ai/pilot #7859): for ten minutes after a fill, the service worker keeps a salted fingerprint of each value it sent for that tab and origin (`src/content-scripts/filled-print.js`, never the value, in `chrome.storage.session`) and sends them with every text read, so a field the page draws again as a new element, holding the same value, still reads `filled-by-foxl`. A screenshot is pixels and still shows the page as drawn. No page handler answers the two messages an older service worker sent (`CLICK_ELEMENT`, `TYPE_IN_ELEMENT`). A typing's read-back (`READ_VALUE`) answers `{ filled: true, holds }` for such a field instead of its value, and an error never quotes it.

## What a page can write in a tree line (0.14.1)

Every page-controlled string in a line (an element's name and value, `href`, `type`, `placeholder`, an option's text and value, an ARIA state) is one quoted field, escaped completely: `\\`, `\"`, `\n`, `\r`, `\t`, and `\uXXXX` for every other control character and for U+2028 and U+2029. A `[` that would open `[ref_` inside a field is written `\u005b`, so a ref token appears only where the extension wrote it, and a role is its attribute's first token (letters, digits, `-`, `_`), else `generic`. A page's ordinary text, brackets included, reads as before.

## Foxl's own tabs (0.14.1)

A command acts only in a tab that is Foxl's: one Foxl opened (`new_tab`, or a `navigate` that had no tab), one in a tab group Foxl made (a person can move a tab there; Foxl knows its groups by id, so a group the person makes is theirs whatever they name it; the ids are kept in `chrome.storage.session`, which a browser restart or an extension update clears; the group from before is then Foxl's again only by its tabs, below, else the person's, and Foxl starts a new one), the tab the person is on when they send a message from Foxl's side panel with Current page on (it joins the Foxl tab group in its window, so the person can take it back by removing it; a tab that cannot join a group, pinned or in a pop-up window, is kept by id for the session), and what one of those opens: a link's new tab joins the Foxl group by itself, and a pop-up window one of them opened (a sign-in pop-up) counts by its `openerTabId`. Any other tab id is answered `{ success: false, notFoxlTab: true, nothingWasDone: true, tabId, error }` and nothing reaches the tab. `switch_tab` focuses only Foxl's tabs, `add_to_group` and `navigate` never adopt another tab, and a `screenshot` with no tab captures the selected tab only when it is Foxl's. `get_tabs` lists only Foxl's tabs; every other tab is counted in `otherTabs` (additive), never named by its URL or title.

**A tab the person already has open (0.14.3).** `capabilities` adds `"open-tabs"`. Foxl Desktop decides, from the person's own words in their chat, which of their open tabs they named, and only then adopts it; neither a page nor the extension chooses (`src/open-tabs.js` has the rules). Both actions are answered only for a frame that came through Chrome's native messaging (the desktop's browser bridge). Over the local WebSocket each answers `{ success: false, nothingWasDone: true, nativeOnly: true, error }` and names no tab.

| Action | Parameters | Result |
| :--- | :--- | :--- |
| `list_open_tabs` | None | `tabs: [{ id, host, title, active }]` for the tabs that are not Foxl's, hold an http(s) page, are in a normal window, are unpinned and not incognito, and are not on Foxl Desktop's own address: the host name only (no path, query or fragment), the title on one line cut at 120 characters, `active` for the selected tab of the normal window used last. Newest first, at most 80; `more` counts the rest. |
| `adopt_tab` | `tabId` and `host`, as `list_open_tabs` answered them | The same checks, and the tab must still show `host`. It then joins the Foxl tab group of its own window (a collapsed one is opened) and answers `{ success: true, adopted: true, tabId, url, title, groupId }`. It is not noted in `tabContexts` or the handed tabs, so it is Foxl's only while it is in the group. A tab that is Foxl's already answers `adopted: false, alreadyFoxl: true`; any refusal is `{ success: false, nothingWasDone: true, tabId, error }`. |

**Foxl's group after a restart or an update** (foxl-ai/pilot #8219). At every change of one of Foxl's groups (a tab joins, leaves, moves, is made in it or opens another address; not a tab closing with its window) the service worker writes the group's fingerprint to `chrome.storage.local` (`foxlGroupPrints`, at most 8): SHA-256 of `JSON.stringify([salt, the ordered tab URLs])`, the salt a random value made once per profile (`foxlGroupPrintSalt`), never the URLs, the title or the colour. Each fingerprint carries the browser session's mark (`foxlSessionMark`, in `chrome.storage.session`). In a session that starts without the id record, a group whose ordered tabs give exactly a fingerprint from an earlier session, when no other open group gives the same one, is recorded as Foxl's; a match by two groups adopts neither. A fingerprint from before is used once: it goes when its group is adopted, when two groups match it, and when Foxl makes a new group. A group of blank tabs has none. Nothing is written into a group's title, so nothing about it reaches the tab strip or a screen reader.

**While Foxl acts in a tab, that tab shows it.** The extension raises the overlay (the glow and Stop Foxl) itself for every command that acts in or captures a tab (a read, `read_text`, a screenshot, a click, typing, a key, a hover, a choice, `fill_sign_in`, a navigation, a scroll), for as long as it runs. For a read (`get_accessibility_tree`, `read_text`, `screenshot`) it goes up once the read has been taken, never before (foxl-ai/pilot #8211): a page that watches for the overlay cannot change what Foxl reads at that moment. `show_indicators` keeps it up between commands as before; `hide_indicators` (and the person's Stop) takes it down at once when no command runs on that tab, else when the last one ends. A command the desktop did not ask the overlay for clears it 0.8 s after it ends. A screenshot still leaves the overlay out of its pixels.

**Stop holds the commands still on their way.** After the person presses Stop Foxl on the page, a command of the stopped run that reaches the extension is answered `{ success: false, nothingWasDone: true, stopped: true, error }`, input or not. A desktop may name each command's run with `data.run` (a string, beside `action`): a command of the stopped run is then refused for as long as it keeps coming, and one with another run id begins a new run. From a desktop that names none (every desktop today), commands are refused until the desktop has answered the Stop (the `hide_indicators` it sends in reply to `stop_agent`) and sent nothing for 1.5 s; the rest of the run is the desktop's own stop. That hold ends 30 s after the press even when the desktop never answered (foxl-ai/pilot #8210). A Stop pressed with no channel open is sent when one opens within 30 s of the press, and never after: by then the desktop's run may not be the one the person stopped.

`navigate` and `new_tab` open an `http://` or `https://` page, or `about:blank` (a `new_tab` with no url). Any other address (`file:`, `data:`, `blob:`, `view-source:`, a browser page, a relative or scheme-less one) is answered `{ success: false, nothingWasDone: true, error }` before a tab is created or changed.

**Never Foxl Desktop's own address** (foxl-ai/pilot #8212, `src/desktop-origin.js`). An address on this computer (`localhost` or a `*.localhost` name, 127.0.0.0/8, `[::1]`, `0.0.0.0`, `[::]`, and those IPv4 addresses written as IPv6) on Foxl Desktop's ports (13847, 3847, the port of the desktop the local socket reached, and a saved server address's) is answered `{ success: false, nothingWasDone: true, desktopOrigin: true, error }` by `navigate` and `new_tab` before a tab is created or changed. A Foxl tab that a page sends there (a redirect, a link) is answered the same way, with its `tabId`, for every command but `navigate` and `close_tab`, and a step that leads there answers `step.page: null` with `step.desktopOrigin: true`. Desktops up to v0.7.27 put their connection key into that page. Any other local port (a dev server) opens as before.

## Audit and build

With Node.js 20 or newer:

```sh
node scripts/audit.mjs
node scripts/build.mjs
```

The [audit](../scripts/audit.mjs) checks declared permissions against API use, network call sites, and remotely hosted executable code. The [build](../scripts/build.mjs) packages an explicit allowlist of extension files, including `LICENSE` and `NOTICE`.

Output:

```text
dist/
  foxl-browser-extension-<version>.zip
  foxl-browser-extension-latest.zip
  SHA256SUMS.txt
```

Versioned and `latest` archives contain the same bytes. Entries have stable ordering and timestamps and use ZIP's stored mode, avoiding compression-version differences. CI builds twice and compares the hashes.

README files and documentation artwork are outside the release allowlist.

## Compare a Chrome Web Store installation

Compare the installed version with its corresponding source revision. A checkout of a newer `main` can legitimately differ from an older installed extension.

First build and unpack the source archive:

```sh
node scripts/build.mjs
source_build="$(mktemp -d)"
unzip -q dist/foxl-browser-extension-latest.zip -d "$source_build"
```

Locate Chrome's installed extension directory. Its name includes the extension ID, `ijlihobebaeangjiacfomjdkhlpbmlhi`, and the installed version:

| OS | Chrome profile root |
| :--- | :--- |
| macOS | `~/Library/Application Support/Google/Chrome/` |
| Linux | `~/.config/google-chrome/` |
| Windows | `%LOCALAPPDATA%\Google\Chrome\User Data\` |

Under the relevant profile, look in `Extensions/<extension-id>/<version>/`. Compare that directory with the unpacked source:

```sh
installed_extension="/absolute/path/to/Extensions/ijlihobebaeangjiacfomjdkhlpbmlhi/version"
diff -ru "$source_build" "$installed_extension"
```

Chrome adds `_metadata/`, and store packaging can add `key` and `update_url` to `manifest.json`. Compare executable files separately from packaging metadata. Investigate differences in `src/`, `styles/`, HTML, or the manifest's permissions against the matching source revision.

This comparison checks an installed package. A reproducible local build alone does not establish what the store distributed.

## Regenerate icons

The editable artwork is [icons/icon.svg](../icons/icon.svg). Icon generation is the only task that needs the development dependency:

```sh
npm install
npm run icons
```

Review the generated sizes and artwork before committing the PNGs.

## Releases

The [release workflow](../.github/workflows/release.yml) owns ZIP packaging and GitHub Release publication. It also contains the Chrome Web Store upload path.

Before dispatching a release:

1. Update `manifest.json` with the intended version.
2. Add a dated `## vX.Y.Z` entry to [CHANGELOG.md](../CHANGELOG.md).
3. Land the change after CI passes.
4. Review the workflow's store-credential requirements before using its upload step.

```sh
gh workflow run release.yml -f version=X.Y.Z
```

The version input is checked against the manifest and changelog. The workflow rejects an existing tag.

Store copy, permission justifications, and data-use disclosure are maintained in [STORE-LISTING.md](../STORE-LISTING.md). Keep them consistent with the source, [README](../README.md), and [privacy details](../PRIVACY.md).
