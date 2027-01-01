/**
 * THE MANIFEST FIREFOX RECEIVES, made from manifest.json so the two builds cannot drift: one source, every other
 * file of the extension byte for byte the same.
 *
 * What differs, and the source of each (Firefox's own schemas, `chrome/{toolkit,browser}/content/.../schemas/*.json`
 * inside Firefox 156.0.1's omni.ja, and MDN's browser-compat-data 8.1.14, both read 2027-01-02):
 *   - no `key` and no `minimum_chrome_version`: an add-on is named by `browser_specific_settings.gecko.id`;
 *   - `background.scripts` instead of `service_worker`: "not for service_worker yet, see bug 1775574" (manifest.json);
 *   - `sidebar_action` instead of `side_panel`: Firefox has no `sidePanel`, so that permission goes too;
 *   - no `debugger`: Firefox has none. A tab in the background is captured with `tabs.captureTab` (tabs.json),
 *     which needs no permission beyond the sites' (src/page-capture.js);
 *   - a content security policy of its own: Firefox's default for Manifest V3 adds `upgrade-insecure-requests`, which
 *     turns the health check of Foxl Desktop on http://localhost into https
 *     (developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/Content_Security_Policy);
 *   - `data_collection_permissions`: required of a new add-on, and it counts what goes to a native application
 *     (extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/). The two named are the two
 *     PRIVACY.md answers "Yes, collected" to: the pages Foxl reads, and the addresses and titles of tabs.
 *
 * `strict_min_version` is the version that first gives a message and an injected script their `documentId`, which the
 * captures and the saved sign-ins are bound to (browser-compat-data: runtime.MessageSender.documentId, Firefox 153).
 */

/** The add-on's id. PERMANENT: addons.mozilla.org ties the listing to it, and Foxl Desktop's bridge admits exactly it. */
export const FIREFOX_ADDON_ID = 'extension@foxl.ai';
export const FIREFOX_MIN_VERSION = '153.0';

/** Chrome's permissions Firefox does not have. */
const CHROME_ONLY = ['sidePanel', 'debugger'];

/** manifest.json's text in, the Firefox build's manifest text out. Throws on a field it has no rule for. */
export function firefoxManifest(text) {
  const { key: _key, minimum_chrome_version: _min, background, side_panel, options_page, permissions, ...rest } = JSON.parse(text);
  if (!background?.service_worker || background.type !== 'module') throw new Error('manifest.json: expected a module service worker to turn into background.scripts');
  if (!side_panel?.default_path || !options_page) throw new Error('manifest.json: expected side_panel.default_path and options_page');
  for (const name of CHROME_ONLY) {
    if (!permissions.includes(name)) throw new Error(`manifest.json no longer asks for "${name}": drop it from CHROME_ONLY`);
  }
  return `${JSON.stringify({
    ...rest,
    background: { scripts: [background.service_worker], type: 'module' },
    sidebar_action: { default_title: rest.name, default_panel: side_panel.default_path, default_icon: rest.icons, open_at_install: false },
    options_ui: { page: options_page, open_in_tab: true },
    permissions: permissions.filter((p) => !CHROME_ONLY.includes(p)),
    content_security_policy: { extension_pages: "script-src 'self'" },
    browser_specific_settings: {
      gecko: {
        id: FIREFOX_ADDON_ID,
        strict_min_version: FIREFOX_MIN_VERSION,
        data_collection_permissions: { required: ['websiteContent', 'browsingActivity'] },
      },
    },
  }, null, 2)}\n`;
}
