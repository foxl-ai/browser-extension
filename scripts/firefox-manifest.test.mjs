/** The Firefox build (scripts/firefox-manifest.mjs): what differs from Chrome's, and that nothing else does. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FIREFOX_ADDON_ID, firefoxManifest } from './firefox-manifest.mjs';

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'manifest.json'), 'utf8');
const chrome = JSON.parse(source);
const firefox = JSON.parse(firefoxManifest(source));

test('Firefox gets its own id, background, sidebar and policy, and nothing of Chrome\'s it cannot read', () => {
  assert.equal(firefox.browser_specific_settings.gecko.id, FIREFOX_ADDON_ID);
  assert.deepEqual(firefox.background, { scripts: [chrome.background.service_worker], type: 'module' });
  assert.equal(firefox.sidebar_action.default_panel, chrome.side_panel.default_path);
  assert.equal(firefox.options_ui.page, chrome.options_page);
  assert.ok(!firefox.content_security_policy.extension_pages.includes('upgrade-insecure-requests'), 'localhost stays http');
  for (const gone of ['key', 'minimum_chrome_version', 'side_panel', 'options_page']) assert.ok(!(gone in firefox), gone);
});

test('it asks for what Chrome\'s build asks for, minus the two permissions Firefox does not have', () => {
  assert.deepEqual(firefox.permissions, chrome.permissions.filter((p) => p !== 'sidePanel' && p !== 'debugger'));
  for (const same of ['version', 'name', 'content_scripts', 'host_permissions', 'optional_permissions', 'icons', 'commands', 'action']) {
    assert.deepEqual(firefox[same], chrome[same], same);
  }
});

test('a manifest it has no rule for is refused, never guessed', () => {
  assert.throws(() => firefoxManifest(JSON.stringify({ ...chrome, permissions: ['storage'] })), /sidePanel/);
  assert.throws(() => firefoxManifest(JSON.stringify({ ...chrome, background: { scripts: ['a.js'] } })), /service worker/);
});
