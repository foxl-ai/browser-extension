# Privacy

This page covers the Foxl browser extension. The Foxl desktop app and the Foxl
services have their own policy at <https://foxl.ai/privacy>; that distinction
matters here: the extension hands page data to its configured Foxl server, and the
desktop app decides what context to send to the model or connected service.

Last updated: December 7, 2026.

## The short version

By default, the extension talks to the Foxl desktop app on your own computer:
through Chrome's native messaging to the desktop's own browser bridge (since 0.14.0),
or, when Foxl Desktop has not installed the bridge for this browser, at `http://localhost:13847`, with port `3847`
as a fallback. A custom server URL in the options changes the second destination;
the bridge always reaches the desktop app that installed it. There is no analytics, no telemetry, no
crash reporting, no remote configuration, and no third-party code in this
extension.

You can confirm that rather than believe it. Every network call site in the
source is listed in the [README](README.md#where-your-data-goes), together with
the one-line grep that proves the list is complete.

## What the extension handles

To do its job the extension necessarily touches sensitive things. Being specific
about them is more useful than a reassuring summary:

| Data | Why | Where it goes |
|---|---|---|
| Page content: text, labels, field values, and structure of the pages you point the agent at | So the agent can understand a page and find the element to act on | The configured Foxl server |
| Screenshots of the requested tab, including a rectangle or the full document | Visual confirmation of what the page looks like | The configured Foxl server |
| The URLs and titles of the tabs Foxl works in (your other tabs only as a count) | So a task can move between sites and the agent knows where it is | The configured Foxl server |
| The host name (such as `app.emburse.com`, never the rest of the address) and the title of each of your other open tabs, at most 80, from normal windows only, never a pinned or private tab (0.14.3) | So Foxl Desktop can decide whether your own message names one of them ("in my Emburse tab"). Foxl works in such a tab only when its own site matches what you called it, or it is the tab you are looking at when you say "this tab", and only after it joins Foxl's tab group | Foxl Desktop, only through its browser connection (Chrome's native messaging, never the local socket), and only when a step in your own chat needs a tab. The desktop sends them, for that one decision, to the helper model it uses for its checks: Claude Haiku 5.5 on your own Amazon Bedrock, Claude Sonnet 5.5 on an Anthropic key, otherwise the chat's own model, and on Foxl credits through Foxl's own service. The extension stores none of it |
| Your side-panel messages and recent replies | To answer your request and follow-up questions | The configured Foxl server |
| Actions the agent performs: clicks, typed text, navigation | They are the work itself | Performed in your browser |
| After a click or key press that sent a form or loaded a page: the page's title, first heading and first 300 characters of text, and the form's address, its button's words and up to eight of its answers (its choices, such as boxes ticked, options, amounts and dates, or its words when it has no choices; its stable hidden fields such as a product id, never a per-load token; never a form with a password field, and never a sign-in step: a username, a current password or a one-time code) | So Foxl knows what the step did before it reads the page, and does not send the same form twice by mistake | The configured Foxl server, and the extension's own session storage (below) |
| A sign-in you saved in Foxl Desktop (its username, password or one-time code), only when Foxl signs you in to that site in your own Chrome (0.12.1) | So a task can sign in to the site you asked about without you typing it again | Received from the configured Foxl server and typed into that site's own page, in the tab's top document only and only while the page is on the site the sign-in was saved for. It is never stored by the extension, never sent anywhere else, and no answer to the server carries it. So that no later text read shows it, even where the page draws the field again with the same value (a screenshot shows a username as the page draws it), the extension holds a salted fingerprint of each value (never the value) in Chrome's session memory for ten minutes |
| Your settings: the server URL and appearance preference | So you do not re-enter them | `chrome.storage.local`, on your machine only |

Page content can include whatever is on the page, and that may be personal:
an email in a webmail tab, an order in a shop, a form you have partly filled in.
The extension does not single such things out and does not try to detect them, with
one exception, with a Foxl Desktop that knows of it: while a screenshot is taken it
hides the characters in the page's card and one-time code fields, which it finds by the
page's own code (`autocomplete`, the field's name), by the digits of a full card number,
or because Foxl Desktop names them. It looks inside the page, in its frames too, in the
tabs Foxl works in only. Of a page it keeps, in memory, that a card is typed in it, and
it sends only how many fields and frames there were. A frame that does not answer, or
that Foxl has no site access to, is drawn as it is, and so is text the page itself
writes from what you typed. It reads the tab the agent is working with. A full tree or a full-page screenshot
can include content outside the current viewport. Snapshots include what you have
typed into text fields. Password and hidden field values are omitted from text
snapshots, but this does not redact sensitive text or pixels elsewhere on a page.

The `debugger` permission added in 0.9 has broad browser capabilities. This code
uses it only for `Page.getLayoutMetrics` and `Page.captureScreenshot` on a tab in
the background; it does not request arbitrary CDP commands from the desktop, read
cookies, or record network traffic. Chrome shows a "started debugging this
browser" bar while it is attached. A real scripting call checks Chrome's current site access
before attachment and before returning the image. The debugger is detached
after capture, including on failure.

## What the extension does not do

- It has no analytics or advertising destination. Page data goes to the
  configured server for the task; the default destination is local.
- It does not sell your data.
- It does not use your data for anything unrelated to performing the task you
  asked for.
- It does not use your data to determine creditworthiness or for lending.
- It does not track you across sites, build a profile, or serve advertising.
- It does not run any remotely hosted code.

## Chrome Web Store disclosure

This page is the privacy policy URL for the Chrome Web Store listing, so the answers
that listing gives are restated below in the store's own vocabulary. They are here so
a reviewer can check the form against a document rather than take the form's word for
it, and so the two cannot drift apart quietly.

| Store data category | Collected | Detail |
|---|---|---|
| Website content | **Yes** | Page text, labels, field values, structure, and screenshots are read and handed to the configured Foxl server so it can decide what to read, click or type next. |
| Personally identifiable information | No | Nothing of the kind is extracted, singled out or detected. Page content is passed through as page content; if a name or an address happens to be on the page, it is on the page. |
| Health information | No | Not collected. |
| Financial and payment information | No | Not collected. |
| Authentication information | **Yes, used, not collected** | A sign-in you saved in Foxl Desktop (username, password or one-time code) is received from the configured Foxl server and typed into that site's own page when Foxl signs you in there; the extension stores none of it and sends it nowhere else. Password and hidden field values, and the fields a saved sign-in filled, are omitted from text snapshots. The code calls no cookie or token API. Sensitive information can still be present in website content or screenshots. |
| Personal communications | No | Not extracted or singled out, for the same reason as personally identifiable information above. |
| Location | No | Not collected. No geolocation API is used. |
| Web history | **Yes** (since 0.14.3) | The extension reads the target tab's URL and title. Snapshot baselines temporarily hold the URL in memory; they are not a history database. Since 0.14.3, when Foxl Desktop asks through its browser connection (Chrome's native messaging), the host name and title of each of your other open tabs (at most 80; never the path, query or fragment, never a pinned or private tab) go to Foxl Desktop so it can decide whether your own message names one of them; the extension keeps none of it. Only if you allow download receipts on the options page (the optional `downloads` permission): a download that a tab Foxl is working in starts is reported to the configured Foxl server with its file name (never its folder), size, state and source address without its query, read from Chrome's own download list when Foxl asks. Your other downloads are never read. |
| User activity | No | Your clicks, keystrokes and mouse movement are not recorded. The clicks and typing that do happen are the agent carrying out the instruction you gave it. Only a form sent while one of the agent's own clicks or key presses waits for its answer is described to the configured Foxl server; a form you send yourself at any other time is never recorded or stopped. |

The three certifications the store requires, each true of this code:

- Data is **not sold** to third parties, and is not transferred to any third party for
  a purpose unrelated to the item's single purpose. Page data goes to the
  configured Foxl server for the requested task.
- Data is used **only** for the single purpose stated in the listing, which is
  performing the browser task you asked for.
- Data is **not used** to determine creditworthiness or for lending purposes.

## Retention

The extension keeps up to 32 text snapshot baselines in service-worker memory,
including the corresponding tab and document identity and URL. Baselines expire
for reuse after five minutes and are removed during the next snapshot cleanup.
Closing the tab, disconnecting the desktop, or restarting the service worker also
clears the relevant baselines. They are never written to extension storage.

Screenshots pass through the extension without being written to disk by it.
Settings persist in `chrome.storage.local`; removing the extension deletes those.

So that Foxl knows its own tab group again after Chrome restarts or the extension
updates, `chrome.storage.local` also keeps, for each Foxl group (at most eight), a
fingerprint of the addresses of its tabs in order: a SHA-256 hash of them with a random
value made once for this browser profile, rewritten whenever the group changes. It is
never the addresses themselves, the tabs' titles or the group's name. A group you close
is forgotten; removing the extension deletes them all.

When one of the agent's clicks or key presses sends a form, its description (as above)
and a short key for the Foxl chat are kept in the extension's own session storage, for that
tab and site, so the next step there can still report a form whose answer Foxl did not see.
The site's own page cannot read it. The next step in that tab on that site removes it, and
closing the tab or the browser does too.

The visible side-panel conversation stays in that panel's memory. Follow-up
requests include up to 20 recent messages within a 32 KB text budget. New chat or
closing the panel clears this conversation; it is not written to extension storage.
The current-page control can exclude the selected page's title and URL from the
next request. It does not remove information already present in the conversation.

Anything the desktop app retains after receiving this data is covered by
<https://foxl.ai/privacy>.

## Control

- **Restrict where it works.** In `chrome://extensions`, open Foxl's details and
  set "Site access" to "On specific sites" or "On click". The extension asks for
  access to all sites because an agent limited to a fixed list cannot run your
  errands, but you are not obliged to grant it.
- **See when it acts.** The tabs the agent opens sit in their own tab group
  named "Foxl", and an element it clicks is briefly outlined. The extension knows
  that group by an identifier it keeps in Chrome's session memory, never by its
  name, so a group you name "Foxl" or "Pilot" stays yours. That memory is cleared
  when Chrome restarts or the extension updates. A Foxl group that Chrome brings back
  is then Foxl's again only when its tabs, in order, are exactly the ones Foxl last
  left in it (Retention, below) and no other group has the same tabs; any other group
  is yours, and Foxl starts a new group for its next tab. While the agent
  types into or clicks on a page, and right after it reads or captures one, a border around
  the page and a **Stop Foxl** button show on it, whatever the desktop app sends (since 0.14.1);
  between those steps they stay while the desktop app says a run is under way.
- **Take a tab back.** A tab you already had open joins Foxl's tab group when your own
  message names it (0.14.3). Remove it from the group and Foxl no longer works in it.
- **Cut the connection.** Quit the desktop app. With nothing listening on
  its configured server, the extension receives no new task commands.
- **Stop a task.** Pressing **Stop Foxl** on a page tells Foxl Desktop to stop that
  task, and the extension refuses the task's commands still on their way; your next
  request starts afresh. If the extension is not connected to Foxl Desktop when you
  press it, it tells the desktop when it reconnects within 30 seconds, and not after.
- **Remove it.** Uninstalling from `chrome://extensions` takes its stored
  settings with it.

## Changes

Material changes to this page are noted in [CHANGELOG.md](CHANGELOG.md), which
means the git history of this file is the full record.

## Contact

privacy@foxl.ai, or [open an issue](https://github.com/foxl-ai/browser-extension/issues)
for anything that does not need to be private.
