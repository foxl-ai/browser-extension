/**
 * THE REAL FIREFOX BUILD IN THE REAL FIREFOX, DRIVEN THE WAY FOXL DESKTOP DRIVES IT: the twin of
 * scripts/browser/harness.mjs, over the same channel (Firefox starts a native-messaging host, which relays to this
 * process). `dist/firefox` is copied with two names changed, each exactly once or the harness refuses: the desktop's
 * ports and the host, so a run can never reach a real Foxl Desktop on the same machine.
 *
 * Firefox is driven by geckodriver over plain HTTP (W3C WebDriver, plus geckodriver's own `moz/addon/install`:
 * firefox-source-docs.mozilla.org/testing/geckodriver/). Both must be on PATH; GitHub's ubuntu-latest has them.
 *
 * LINUX ONLY: Firefox reads a user's hosts from ~/.mozilla/native-messaging-hosts, a folder no profile can move, so
 * the run writes there, under a name only it uses, and removes it. Elsewhere that is a person's own browser, so the
 * harness refuses.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { FIREFOX_ADDON_ID } from '../firefox-manifest.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sh = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const listen = (server) => new Promise((r) => { server.listen(0, '127.0.0.1', () => r(server.address().port)); });

function replaceOnce(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`expected ${from} exactly once: refusing to run a build that could reach a real desktop`);
  return text.replace(from, to);
}

/** `installHost: false` leaves the browser without a bridge, as a computer without Foxl Desktop. */
export async function launchFirefox({ routes = {}, installHost = true } = {}) {
  if (process.platform !== 'linux') throw new Error('this harness writes a native-messaging host into the user\'s own Firefox folder: it runs on a Linux CI machine only');
  const pairing = randomBytes(16).toString('hex');
  const hostName = `ai.foxl.harness_${randomBytes(4).toString('hex')}`;
  const work = mkdtempSync(join(tmpdir(), 'foxl-firefox-'));
  const sockets = [];
  const waiting = new Map();
  let live = null;
  let onHello;
  const hello = new Promise((r) => { onHello = r; });

  const desktop = createServer((req, res) => {
    const health = new URL(req.url, 'http://localhost').pathname === '/api/health';
    res.writeHead(health ? 200 : 404, { 'content-type': 'application/json' });
    res.end(health ? '{"status":"ok"}' : '{}');
  });
  const wss = new WebSocketServer({ server: desktop, path: '/extension' });
  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    const paired = url.searchParams.get('pairing') === pairing;
    sockets.push({ paired, caller: url.searchParams.get('caller'), origin: req.headers.origin ?? null });
    if (!paired) { ws.close(4004, 'extension_pairing_required'); return; }
    live = ws;
    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
      if (msg.type === 'extension_connected') onHello(msg.data);
      if (msg.type === 'browser_result') { waiting.get(msg.requestId)?.(msg.data); waiting.delete(msg.requestId); }
    });
  });
  const site = createServer((req, res) => {
    const route = routes[new URL(req.url, 'http://localhost').pathname];
    if (route) return route(req, res);
    res.writeHead(404).end();
  });
  const port = await listen(desktop);
  const sitePort = await listen(site);

  const addon = join(work, 'addon');
  cpSync(join(ROOT, 'dist', 'firefox'), addon, { recursive: true });
  const worker = join(addon, 'src', 'service-worker.js');
  let text = readFileSync(worker, 'utf8');
  text = replaceOnce(text, 'const SERVER_PORTS = [13847, 3847];', `const SERVER_PORTS = [${port}];`);
  text = replaceOnce(text, "const NATIVE_HOST_NAME = 'ai.foxl.browser_bridge';", `const NATIVE_HOST_NAME = '${hostName}';`);
  writeFileSync(worker, text);

  const hosts = join(homedir(), '.mozilla', 'native-messaging-hosts');
  const hostManifest = join(hosts, `${hostName}.json`);
  if (installHost) {
    const program = join(work, 'bridge');
    writeFileSync(program, `#!/bin/sh\nFOXL_HARNESS_BRIDGE_URL=${sh(`ws://127.0.0.1:${port}/extension?pairing=${pairing}`)} exec ${sh(process.execPath)} ${sh(join(ROOT, 'scripts', 'browser', 'native-host-relay.mjs'))} "$@"\n`);
    chmodSync(program, 0o755);
    mkdirSync(hosts, { recursive: true });
    writeFileSync(hostManifest, JSON.stringify({
      name: hostName, description: 'Foxl extension test harness bridge', path: program, type: 'stdio', allowed_extensions: [FIREFOX_ADDON_ID],
    }));
  }

  const driverServer = createServer();
  const driverPort = await listen(driverServer);
  await new Promise((r) => { driverServer.close(r); });
  const driver = spawn(process.env.GECKODRIVER || 'geckodriver', ['--port', String(driverPort), '--host', '127.0.0.1'], { stdio: ['ignore', 'inherit', 'inherit'] });
  const wd = async (method, path, body) => {
    const res = await fetch(`http://127.0.0.1:${driverPort}${path}`, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) });
    const { value } = await res.json();
    if (!res.ok) throw new Error(`${method} ${path}: ${JSON.stringify(value)}`);
    return value;
  };

  let session = null;
  const close = async () => {
    if (session) await wd('DELETE', `/session/${session}`).catch(() => {});
    driver.kill();
    for (const ws of wss.clients) ws.terminate();
    wss.close();
    for (const s of [desktop, site]) { s.closeAllConnections(); await new Promise((r) => { s.close(r); }); }
    rmSync(hostManifest, { force: true });
    rmSync(work, { recursive: true, force: true });
  };

  try {
    for (let i = 0; ; i++) {
      try { if ((await wd('GET', '/status')).ready) break; } catch (err) { if (i > 50) throw err; }
      await sleep(200);
    }
    const started = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless'] } } } });
    session = started.sessionId;
    console.log(`[harness] Firefox ${started.capabilities.browserVersion}`);
    await wd('POST', `/session/${session}/moz/addon/install`, { path: addon, temporary: true });
  } catch (err) {
    await close();
    throw err;
  }

  let next = 0;
  const command = (action, tabId, params = {}) => new Promise((resolve, reject) => {
    if (!live) { reject(new Error('no extension socket')); return; }
    const requestId = `f${++next}`;
    const timer = setTimeout(() => { waiting.delete(requestId); reject(new Error(`${action}: no browser_result in 20 s`)); }, 20_000);
    waiting.set(requestId, (data) => { clearTimeout(timer); resolve(data); });
    live.send(JSON.stringify({ type: 'browser_command', requestId, data: { action, ...(tabId ? { tabId } : {}), params } }));
  });
  /** The person opens an address in a tab of their own and looks at it. */
  const personOpens = async (url) => {
    const { handle } = await wd('POST', `/session/${session}/window/new`, { type: 'tab' });
    await wd('POST', `/session/${session}/window`, { handle });
    await wd('POST', `/session/${session}/url`, { url });
    return handle;
  };
  const personSees = () => wd('GET', `/session/${session}/url`);
  const announced = (ms = 20_000) => Promise.race([hello, sleep(ms).then(() => null)]);
  return { origin: `http://localhost:${sitePort}`, sockets, announced, command, personOpens, personSees, close };
}
