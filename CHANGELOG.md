# Changelog

Notable changes to the Foxl browser extension.

This extension has its own version line, independent of the Foxl Desktop release
number. It used to ship inside the Foxl monorepo, where a script kept its manifest
version pinned to the app's unified line; the split makes the two independent.

## Unreleased

### Fixed

- **A page no longer jumps or looks broken while Foxl works in it.** A click or typing moves the
  page only when its target is out of view, and never slides a carousel or a clipped column that
  you could not slide back.
- **The frame Foxl draws around what it clicks is on it,** not where it was before the page moved.
- **Scrolling stays smooth under Foxl's border.** Its pulse no longer makes Chrome paint the whole
  page again for every frame.
- **Chrome's "started debugging this browser" bar comes once for a task, not once for every
  picture of a background tab,** so the page you are reading is not pushed down and up again each
  time. Foxl stays attached to its own tab between pictures, and lets go when the task ends, when
  you press Stop or Cancel, when you take the tab out of its group, or a minute after the last one.

## v0.14.3 - December 7, 2026

### Changed

- **Foxl can work in a tab you already have open when your message names its site,** such as
  "in my Emburse tab", or calls it "this tab" while you look at it, with no side panel step. The
  tab joins Foxl's tab group in its window, where you see it; remove it from the group to take it
  back. Foxl Desktop checks the tab's own site against your words, so a page's title, an email or
  anything Foxl reads cannot choose a tab; when the site does not match what you called it, Foxl
  asks you first. This needs an up-to-date Foxl Desktop.
- **To decide, Foxl Desktop now receives the host name (such as `app.emburse.com`) and the title
  of your other open tabs,** never the rest of their addresses, and only through its browser
  connection (Chrome's native messaging), never the local socket. It asks only when a step in
  your own chat needs a tab. See PRIVACY.md.

## v0.14.2 - November 23, 2026

### Changed

- **After Chrome restarts or the extension updates, Foxl keeps working in its tab group from
  before,** when Chrome brings it back with the tabs Foxl last left in it. A group that only
  has Foxl's name is still yours, and so is any group you make.
- **Foxl does not open Foxl Desktop's own page** (`localhost:13847`, or `3847`) in a tab it
  works in, and does not read or act in one that a site sends there. Other local addresses,
  such as a development server's, open as before.
- **When Foxl reads a page or takes a screenshot, the border and Stop Foxl show right after it,**
  not before. While Foxl clicks or types they still show for as long as it works.
- **Stop Foxl pressed while the extension is not connected to Foxl Desktop** reaches the
  desktop if it reconnects within 30 seconds, and not after.

### Fixed

- Security fixes. Update to get them.

## v0.14.1 - November 20, 2026

### Changed

- **Foxl works only in its own tabs:** the ones it opens, the tab group it makes (named Foxl),
  and the tab you send a side panel message from with Current page on, which joins that group.
  Move a tab into Foxl's group to let Foxl work there, or out of it to take it back. A group you
  make is yours, whatever you name it, and so is a Foxl group an earlier version made: Foxl
  starts a group of its own.
- **After Chrome restarts or the extension updates, Foxl starts a new tab group, and the one
  from before is yours.**
- **A custom server address must be on this computer** (`localhost`, `127.0.0.1` or
  `[::1]`). One saved for another computer is no longer used.

### Fixed

- Security fixes. Update to get them.

## v0.14.0 - November 17, 2026

### Changed

- **Foxl connects to Foxl Desktop through Chrome's native messaging.** Over the local
  WebSocket the desktop could identify the extension only by the `Origin` header, which
  any program on the computer can write. Now Chrome starts Foxl Desktop's browser bridge
  itself and lets only this extension reach it, and the bridge presents the desktop's own
  connection key from your home folder. Nothing is stored in the browser and there is no
  code to copy. What this does not stop is in the README ("How the local connection is
  secured").
- **This update asks for one new permission**, `nativeMessaging` ("Communicate with
  cooperating native applications"). Chrome turns Foxl off after an update that adds a
  permission until you accept it: open Chrome's menu and choose "Foxl is disabled", or
  open `chrome://extensions`, and accept.
- **A copy loaded unpacked from this repository has the store build's ID**
  (`ijlihobebaeangjiacfomjdkhlpbmlhi`): `manifest.json` carries the Chrome Web Store item's
  public key, so Chrome starts the bridge for it too. The release zip, which is what the
  store receives, leaves that key out; the store gives its own build the same ID.
- A desktop without the bridge still gets the WebSocket, so browser control keeps working.
- A desktop that requires the bridge, when Chrome could not start it, no longer shows as
  connected or "Reconnecting": the side panel and the options page say to open Foxl
  Desktop's Settings > Web Access and choose Reinstall browser connection.
- There is no 0.13.0. That number belonged to a build that was never released.

## v0.12.2 - November 11, 2026

### Fixed

- A username or one-time code Foxl typed from a sign-in you saved is no longer part of what Foxl
  reads from the page afterwards. Until now the page read still showed it as the field's value,
  and Foxl Desktop hid it only while the page kept its address, so a site that moves to its next
  step without loading a new page could show it again. The field now reads `filled-by-foxl` in
  every page read, and when Foxl reads that field's text.

## v0.12.1 - November 8, 2026

### Added

- Foxl can sign you in to a site in your own Chrome with a sign-in you saved in Foxl. It types
  the saved username, password or one-time code only into the tab's own page (never into an
  embedded frame), and only while that page is on the site the sign-in was saved for. If the
  page moves to another site, nothing more is typed. The extension keeps none of these values.

### Fixed

- A button drawn as an SVG image, and a link styled so it draws no box of its own, are now
  read as shown. Before, Foxl's page read treated them as hidden and left them out of what it
  saw on screen. Everything else an SVG draws is read the same way, so a chart's labels and an
  SVG logo are now part of what Foxl sees on screen too. A click on such a link aims at what it
  draws.

## v0.12.0 - November 6, 2026

### Fixed

- A click or a key press that sends a form now waits for the site's answer before Foxl
  reads the page. Until now a click answered as soon as it was made, before the form's
  page started loading, so a read sent right after it could show the form again; that is
  how one bill dispute was filed twice. The answer now also says what the step sent and
  what the page shows (`step`). Only a form being sent, or a page load the step started,
  is waited for: a click that changes nothing, a single-page app's view change and a page
  that keeps changing answer at once, as before, and a download or a 204 answers as soon
  as the site does.

### Added

- The same form is not sent twice by mistake. When Foxl Desktop says a chat already sent
  a form with the same choices, a submit of it during Foxl's own step is stopped and
  reported, so Foxl looks for the first filing before it sends again. A different item (a
  product in a hidden field or on its button) is another form, and a payment the page
  itself refused is never counted as sent. Only a submit made while one of Foxl's own
  clicks or key presses waits for its answer is looked at, so a form you send yourself at
  any other time is never described or stopped.
- A sign-in step is never described, like a form with a password field: a form whose
  fields ask for a username, a current password or a one-time code (by their autocomplete
  tokens) is left out of the report, so an address or a code typed there is not sent back,
  and trying that step again is never held back.
- The build announces `step-watch`.

## v0.11.0 - November 4, 2026

### Added

- A page read says what it cuts. A line shows at most 100 characters of an element's
  text (200 of a field's value); a longer one now ends on "…" and carries
  `clipped=100/<total>`, and the read lists them in `clippedElements`. Until now the
  rest was dropped with no mark, so a 5,000-character answer read as complete.
- `read_text` reads one element's whole text by its ref, a slice at a time, exactly as
  the page holds it (never a password or hidden field).
- Read with the `all` filter, an element that is not drawn carries `hidden` and one
  hidden from assistive technology `aria-hidden`, so a hidden error message is no
  longer read as the page's state.
- Download receipts: once you choose **Allow** under **Download receipts** on the
  options page, the downloads a Foxl task tab starts are reported with their file name,
  size and state (`get_downloads`, and with the next read of that tab). The `downloads`
  permission is optional, so the update installs without a prompt; until you allow it,
  Foxl is told receipts are not allowed and everything else works as before. Your
  other downloads are never read.
- A pop-up Chrome blocked is reported with the page (`blockedPopups`), and every tab
  names the tab that opened it (`openerTabId`).
- The build announces what it can do (`capabilities`) when it connects.

### Documented

- `switch_tab` moves where the agent's commands go; it never brings that tab to the
  front of your window.

## v0.10.0 - October 27, 2026

### Changed

- Redesigned the side panel and settings with Foxl's Geist typography, neutral
  surfaces, light/dark appearance, and rounded composer with a circular send button.
- Enlarged conversation and input text to 16px. Added editable starter prompts
  and a new-chat action.
- Replaced the unrelated global tab strip with a clearly labelled current-page
  control. It follows the panel's own Chrome window and can be excluded from a request.
- Replaced the store gallery and README images with reviewed native Light-mode
  captures from real Desktop tasks and the actual settings page.

### Fixed

- "This page" requests carry the actual selected page at send time, including its
  tab ID, title and URL, instead of relying on a desktop task's old browser context.
- Responses go back only to the side panel that sent the request. A second panel
  cannot start a conflicting request on the desktop's uncorrelated response channel.
- Enter during Korean/Japanese IME composition no longer submits unfinished text.
- A lost connection ends the waiting indicator with an explicit error.
- Follow-up questions include the recent visible conversation. New chat clears it.
- Saved connection changes reconnect the worker to the new address, and the
  connection check reports the worker's actual connection.
- A completed side-panel request clears the activity indicator on its page.

### Included from v0.9.1

- Preserves the minimized-window screenshot error and the zero-size viewport
  fallback released in v0.9.1.

## v0.9.1 - October 27, 2026

### Fixed

- A screenshot of a tab in a minimized window fails at once with "The tab's window is minimized", instead of waiting up to 20 seconds (0.8.1 did not answer at all). Chrome draws nothing in a minimized window, so there is nothing to capture until it is restored.
- When Chrome reports a tab with no size, a plain screenshot selects the tab for a moment and switches back, as 0.8.1 did, instead of failing with "clip must be a positive rectangle". Seen after a discarded tab reloaded in the background in an automated Chrome without a window size. A clip or full-page screenshot of such a tab says to take a plain screenshot first.

## v0.9.0 - October 26, 2026

### When this update arrives

- This version adds Chrome's `debugger` permission, which Chrome does not allow to be optional. Its new warning, "Access the page debugger backend", makes **Chrome turn Foxl off when it updates until you accept it**. Open Chrome's menu, choose "Foxl is disabled", and accept the new permissions, or switch Foxl back on in `chrome://extensions`. Until then Foxl Desktop reports the extension as not connected.
- To capture a tab in the background without selecting it, Foxl attaches Chrome's debugger to that tab for about half a second. While it does, Chrome shows a bar at the top of every tab in every window, "Foxl" started debugging this browser, with a Cancel button. The bar makes the page you are viewing shorter (57 CSS pixels on macOS) and closes 5 seconds after the last capture. Scrolling a background tab also draws it once this way.
- The tab you are looking at is captured the way 0.8.1 did, without the debugger and without the bar.
- Where Chrome refuses the debugger (DevTools turned off by an administrator, a page that contains another extension's frame, such as a password manager's) or does not draw a background tab (a PDF), a screenshot selects the tab for a moment and switches back, as in 0.8.1.
- Clicks, typing, keys, and hover still use page events. The `debugger` permission does not make them trusted input.

### Added

- Screenshots of a tab in the background, without selecting it. With a desktop that asks for them, a rectangle within the viewport or the full document. Results report the CSS rectangle and the PNG's pixel size.
- With a compatible desktop, page snapshots can return only changes since an explicitly supplied snapshot ID. Limits on text and lines report truncation; a different tab, document, filter, expired baseline, or missing baseline returns a full snapshot.
- Snapshots include the current value of text fields and the checked, disabled, expanded, and selected states. Password and hidden field values are never included, as a value or as a name.

### Fixed

- Scrolling no longer selects the tab and scrolls the full amount. 0.8.1's smooth scroll stopped when it switched back (834 of 1,200 pixels in a test page).
- An unlabelled password field is no longer named by its value in snapshots.
- Back-to-back screenshots of background tabs no longer fail with Chrome's limit of two captures per second.
- Screenshot requests on one tab run in order and detach the debugger when finished. Invalid crops and a page that navigates during capture are refused.
- Snapshot and page-access failures reach the desktop as failures.

## v0.8.1 - October 5, 2026

### Fixed

- **Clicking at a point no longer presses Foxl's own Stop button.** While the agent works,
  the page shows a "Stop Foxl" button at the bottom centre. A click at a point under it
  pressed that button and ended the run. Now the click goes to the page element under the
  button, and the answer says that Foxl's button was drawn there. A point where there is
  nothing but Foxl's own controls is refused.
- Hovering at a point skips Foxl's overlay the same way. A key press never goes to the Stop
  button, even when the button has focus.
- Screenshots no longer show Foxl's border and Stop button. They are hidden while the tab is
  captured and come back right after, so the agent is not shown a button to aim at. If the
  page is too busy to hide them in time, the screenshot is taken with them showing, and they
  are never left hidden: a hide that arrives late is refused, and a hide undoes itself after
  1.5 seconds.
- **A page cannot pass its own elements off as Foxl's.** Foxl tells its own border and Stop
  button apart from the page by remembering the elements it created, where the page cannot
  reach. An id or attribute a page copies from Foxl's overlay does not count. In 0.8.0 a page
  could give its own elements an id like Foxl's to keep them out of the page outline.

## v0.8.0 - October 5, 2026

### Added

- New actions for the agent: click at a point of the page, press a key (Enter, Escape,
  Tab, arrows, or a combination like Control+a), and hover over an element or a point.
  Pressing a key on an element focuses it first; it does not click it.

### Fixed

- **Typing is checked, and a failure is reported.** After typing, the extension reads the
  field back and says so when the text is not there. It used to answer "done" for every
  type, including into fields that ignored it. A field that formats what you type (a phone
  number shown as "(555) 123-4567") counts as holding it.
- **Typing into rich-text editors works.** Text goes in through the browser's own editing
  (`insertText`), which contenteditable editors accept. The old path set `.value`, which
  an editor does not have, so nothing was typed. Plain and React-controlled inputs already
  took the old path's text and still do.
- **Enter submits through the page's own submit handling.** It calls `requestSubmit()`,
  so the page's submit handler and the form's validation run. The old `form.submit()`
  skipped both and reloaded the page, so a React form's `onSubmit` never ran. The result
  now says whether a submit actually happened, or that the form is invalid, or that the
  page handled Enter itself.
- **Clicks, typing, key presses and hovers on a tab run one at a time**, the way one
  keyboard and mouse would. Foxl Desktop can send several at once, and they shared the
  page's focus, so a click could land between typing and its Enter and the Enter went to
  the wrong element. Enter after typing, and a key pressed on an element, now go to that
  element. A tab whose page stops answering (a button that opens a confirm dialog, a hung
  script) holds only its own actions, and for at most 25 seconds: an action that could not
  start in time, or that reaches the page after that, is refused with "nothing was done"
  instead of running later. Stop Foxl cancels the actions still waiting.
- **Clicks send the whole mouse sequence** (pointer and mouse over, down and up, then
  click), for sites that act on mousedown. An element with no box on the page (a hidden
  checkbox behind a styled label) is still clicked the way it was before.
- **Elements inside web components (open shadow roots) appear in the page outline** and
  can be clicked and typed into. Editors (contenteditable) are listed as text boxes.
- **Opening a page no longer waits 30 seconds** when the page finished loading before the
  extension started watching for it, which made fast pages time out in Foxl Desktop.
- Foxl's own "Stop Foxl" button no longer appears in the page outline.
- **The full page outline of a very large page is fast.** Each element's ref was found by
  scanning every ref so far, so a page with 18,000 controls took 21 seconds (37 seconds the
  second time, past Foxl Desktop's 30-second limit). It takes under 50 ms now.
- PRIVACY.md says when the activity border and the Stop Foxl button appear (only when
  Foxl Desktop signals a run), and the store listing and README say what `scripting` is
  used for (scrolling).

### Known limits

- Clicks, key presses and hovers are still page events, not your real mouse and
  keyboard. A key the browser itself acts on (Tab moving focus) does not happen, and a
  site that checks whether input came from a person ignores them.

## v0.7.1 - August 18, 2026

### Fixed

- **The "Get Foxl Desktop" button was invisible.** On the setup screen - the one
  every person who installs this from a store without the desktop app reaches - the
  primary call to action rendered white on white, a 130x33 button occupying space
  with nothing to see. `.setup-cta` set `background: currentColor` and then
  `color: canvas` on the same element, and `currentColor` in `background` resolves
  to that element's own `color`, so both computed to `rgb(255,255,255)`. It now uses
  `var(--primary)` / `var(--primary-fg)`, the pair the send button already used.
  The screen existed specifically to keep a missing desktop app from reading as a
  broken install; with its only download link unclickable it did the opposite.

## v0.7.0 - August 18, 2026

First release from its own public repository, with the source public and Apache-2.0.

The extension's behaviour is unchanged from the last monorepo build. The move is
about distribution and trust, not features:

### Added

- **A real manual install path.** The old instructions told people to load a folder
  from a monorepo checkout, or to find the extension "bundled with the desktop app" -
  which it never was. Releases now publish a downloadable zip with a stable URL, and
  the desktop app's Settings -> Web access panel links to it.
- **Reproducible release zip.** `scripts/build.mjs` writes the archive with a fixed
  entry order, fixed timestamps and no compression, so anyone can rebuild it at a tag
  and get a byte-identical file. Each release publishes `SHA256SUMS.txt` so the
  published zip can be checked against a local build rather than trusted.
- **An audit gate.** `scripts/audit.mjs` (run in CI) asserts every declared
  permission is used, every used `chrome.*` API is declared, no source file names a
  non-local URL, and there is no remotely hosted code or dynamic `innerHTML`.
- **Chrome Web Store listing kept in the repo.** `STORE-LISTING.md` holds the listing
  copy, the per-permission justifications a review asks for, and the data-use
  disclosure, so the listing and the code cannot drift.

### Note on permissions

The manifest requests six permissions (`sidePanel`, `storage`, `scripting`, `tabs`,
`tabGroups`, `alarms`) plus `<all_urls>`. The previously-declared `notifications`,
`webNavigation` and `activeTab` were already removed in the final monorepo builds
because nothing in the source called them; this release inherits that clean set and
the audit gate keeps it that way.

### Versioning

Starts at 0.7.0 rather than 1.0.0: the monorepo manifest had reached 0.6.5, and the
Chrome Web Store only ever accepts an increasing version, so the independent line
picks up just above where the shared one left off.
