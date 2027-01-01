/**
 * A FIELD THAT CANNOT BE TYPED INTO, AND WHAT THE PAGE CALLS IT (foxl-ai/pilot#11504).
 *
 * A sign-in that asks for the email and then the password on a page of its own (id.paddle.com/password, 2026-12-30) draws
 * the email box FILLED and READ-ONLY beside the empty password box. The tree said neither, so Foxl Desktop read that box as
 * the username, sent it first, and the fill was refused there (`el.disabled || el.readOnly`) before the password was
 * reached; and on the page before it, one email box alone, the tree did not carry the `autocomplete="username"` the page
 * wrote, which is how Foxl knows a lone box is a sign-in's first step at an address that names no sign-in.
 *   1. the read-only box reads `readonly`, and the one beside it, which can be typed into, does not;
 *   2. the autocomplete token the page wrote is on the line, for a field only, escaped as every other field is;
 *   3. CONTROL: a `disabled` box still reads `disabled`, a value still reads as before, and a page that writes ` readonly`
 *      inside its own text cannot put that word outside its quotes.
 *
 * The real extension in Chromium (scripts/browser/harness.mjs). Run: npm run test:browser.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { launchExtension } from './harness.mjs';

const PAGE = `<!doctype html><html><head><title>Log in</title></head><body>
<h1>Enter your password</h1>
<form method="post" action="/login">
  <input id="email" aria-label="Email" name="identifier" type="email" autocomplete="username" value="buyer@example.com" readonly>
  <input id="password" aria-label="Password" name="password" type="password" autocomplete="current-password">
  <input id="workspace" aria-label="Workspace readonly" name="workspace" type="text" value="acme">
  <input id="seat" aria-label="Seat" name="seat" type="text" value="1" disabled>
  <button type="submit">Log in</button>
</form>
</body></html>`;

let ext;
let text;
before(async () => {
  ext = await launchExtension({ routes: { '/password': (req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE); } } });
  const page = await ext.context.newPage();
  await page.goto(`${ext.origin}/password`);
  const tree = await ext.command('get_accessibility_tree', await ext.tabIdOf(page), { filter: 'all' });
  assert.equal(tree?.success, true, JSON.stringify(tree));
  text = tree.data.pageContent;
}, { timeout: 60_000 });
after(async () => { await ext?.close(); });

/** The line of the field whose value (or name) is `what`, with its quoted fields blanked: the words outside them. */
const outside = (what) => {
  const line = text.split('\n').find((l) => l.includes(what) && /\[ref_\d+\]/.test(l));
  assert.ok(line, `${what} is in the tree:\n${text}`);
  return line.replace(/"(?:[^"\\]|\\.)*"/g, '""');
};

test('1. a read-only field says so, and a field that can be typed into does not', () => {
  assert.match(outside('"Email"'), /(?:^|\s)readonly(?=\s|$)/, `the read-only email box (RED before: nothing said it)\n${text}`);
  assert.doesNotMatch(outside('"Workspace readonly"'), /(?:^|\s)readonly(?=\s|$)/, 'the box beside it, which can be typed into, whatever its own words say');
});

test('2. the autocomplete token the page wrote is on the line', () => {
  assert.match(text, /textbox "Email" \[ref_\d+\][^\n]*\bautocomplete="username"/, `the email box (RED before: no autocomplete)\n${text}`);
  assert.match(text, /textbox "Password" \[ref_\d+\][^\n]*\bautocomplete="current-password"/, 'the password box');
  assert.doesNotMatch(text, /button "Log in" \[ref_\d+\][^\n]*\bautocomplete=/, 'a button is no field');
});

test('3. CONTROL: disabled, the value, and a page that writes the word itself', () => {
  assert.match(outside('"Seat"'), /(?:^|\s)disabled(?=\s|$)/, 'a disabled box reads as before');
  assert.match(text, /textbox "Email" \[ref_\d+\][^\n]*value="buyer@example\.com"/, 'the value reads as before');
  // The page's own words ("Workspace readonly") stay inside their quotes: they never become the tree's word.
  assert.match(text, /textbox "Workspace readonly" \[ref_\d+\]/, 'the page wrote the word in its own field');
});
