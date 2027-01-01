/**
 * Foxl Options Page Script
 */
import { loopbackServerUrl, serverUrlHost } from './server-url.js';

const serverUrlInput = document.getElementById('serverUrl');
const saveButton = document.getElementById('saveButton');
const testButton = document.getElementById('testButton');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const messageEl = document.getElementById('message');
const versionEl = document.getElementById('version');

// Set version
versionEl.textContent = chrome.runtime.getManifest().version;

/*
 * DOWNLOAD RECEIPTS (#6245). `downloads` is an optional permission (a required one turns the
 * extension off at update until the person accepts it), so it is asked for here, from the person's
 * click: chrome.permissions.request needs a user gesture, so it is called in the handler itself,
 * before any await. The service worker reads Chrome's download list when asked, so a grant takes
 * effect at once; until then Foxl is told receipts are not allowed, and this row shows that it asked.
 */
const DOWNLOADS = { permissions: ['downloads'] };
const downloadsDot = document.getElementById('downloadsDot');
const downloadsText = document.getElementById('downloadsText');
const downloadsButton = document.getElementById('downloadsButton');
let downloadsGranted = false;

async function showDownloads() {
  downloadsGranted = await chrome.permissions.contains(DOWNLOADS).catch(() => false);
  const { downloadReceiptsAsked } = await chrome.storage.local.get('downloadReceiptsAsked').catch(() => ({}));
  downloadsDot.classList.toggle('connected', downloadsGranted);
  downloadsText.textContent = downloadsGranted ? 'On' : downloadReceiptsAsked ? 'Off. Foxl asked to confirm a download.' : 'Off';
  downloadsButton.textContent = downloadsGranted ? 'Turn off' : 'Allow';
}

downloadsButton.addEventListener('click', () => {
  const change = downloadsGranted ? chrome.permissions.remove(DOWNLOADS) : chrome.permissions.request(DOWNLOADS);
  change.catch(() => false).finally(showDownloads);
});
chrome.permissions.onAdded.addListener(showDownloads);
chrome.permissions.onRemoved.addListener(showDownloads);
showDownloads();

// Populate shortcut list (reads the actual binding Chrome assigned, which may
// differ from the manifest `suggested_key` if there was a conflict at install time)
const COMMAND_LABELS = {
  'toggle-side-panel': 'Toggle Side Panel',
  '_execute_action': 'Open Foxl',
};
const shortcutsList = document.getElementById('shortcutsList');

function openShortcutsTab() {
  // Firefox opens its own shortcuts page by this call (137+) and lets no extension open it by address.
  if (chrome.commands.openShortcutSettings) chrome.commands.openShortcutSettings();
  else chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
}

if (shortcutsList && chrome.commands?.getAll) {
  chrome.commands.getAll((commands) => {
    shortcutsList.innerHTML = '';
    for (const cmd of commands) {
      const label = COMMAND_LABELS[cmd.name] || cmd.description || cmd.name;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'shortcut shortcut-clickable';
      row.title = 'Click to change in your browser\'s shortcut settings';
      row.addEventListener('click', openShortcutsTab);

      const name = document.createElement('span');
      name.textContent = label;
      row.appendChild(name);

      const keys = document.createElement('div');
      keys.className = 'shortcut-keys';
      if (cmd.shortcut) {
        for (const part of cmd.shortcut.split(/\+/)) {
          const key = document.createElement('span');
          key.className = 'key';
          key.textContent = part.trim();
          keys.appendChild(key);
        }
      } else {
        const unset = document.createElement('span');
        unset.className = 'key key-unset';
        unset.textContent = 'Click to set';
        keys.appendChild(unset);
      }
      row.appendChild(keys);
      shortcutsList.appendChild(row);
    }
  });
}

const openShortcutsBtn = document.getElementById('openShortcutsBtn');
if (openShortcutsBtn) {
  openShortcutsBtn.addEventListener('click', openShortcutsTab);
}

/*
 * A saved address that is not on this computer (an earlier build accepted any): the service worker does not use it
 * and finds Foxl Desktop on its own ports (src/server-url.js), and the field says so.
 */
const serverUrlHint = document.getElementById('serverUrlHint');
const defaultServerUrlHint = serverUrlHint.textContent;
function showIgnoredServerUrl(saved) {
  const hint = serverUrlHint;
  const host = serverUrlHost(saved);
  hint.textContent = `The saved address${host ? ` (${host})` : ''} is not on this computer, so Foxl did not use it and finds Foxl Desktop on its own. Clear it, or save a localhost address.`;
}

// Load saved settings
chrome.storage.local.get(['serverUrl', 'appearance'], (result) => {
  if (result.serverUrl) {
    serverUrlInput.value = result.serverUrl;
    document.getElementById('advancedConnection').open = true;
    if (!loopbackServerUrl(result.serverUrl)) showIgnoredServerUrl(result.serverUrl);
  }
  document.getElementById('appearance').value = result.appearance || 'system';
  // If no saved URL, leave empty (auto-detect mode)
  checkConnection();
});

// Check connection status
let desktopRequiresBridge = false;

async function checkConnection() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'GET_SERVER_STATUS' });
    // The desktop still answers its health check while it refuses this extension's socket for lack of the
    // bridge (4004), so `connected` alone would read as working.
    desktopRequiresBridge = Boolean(response.desktopRequiresBridge);
    const connected = Boolean(response.connected) && !desktopRequiresBridge;
    updateStatus(connected, response.serverUrl, response);
    return connected;
  } catch (err) {
    updateStatus(false);
    return false;
  }
}

/**
 * The connection, in the 0.10.0 page's words, with WHICH channel carries it in the tooltip.
 *
 * The two are a real difference in what the user is trusting rather than a detail: over
 * the native bridge Chrome itself vouches for this extension's identity to the desktop,
 * and over the plain local socket the desktop cannot tell this extension from any other
 * program on the machine. The line itself says only what the person can act on: a
 * desktop that refused the socket (4004, it requires the bridge) says where to fix it,
 * Foxl Desktop's own Reinstall button; Foxl Desktop's Settings > Web Access says the rest.
 */
function updateStatus(connected, serverUrl, peer) {
  statusDot.classList.toggle('connected', connected);
  if (peer?.desktopRequiresBridge) {
    statusText.textContent = 'Foxl Desktop needs the verified browser connection: in Foxl Desktop, open Settings > Web Access and choose Reinstall browser connection';
    statusText.removeAttribute('title');
  } else if (connected && peer?.transport === 'native') {
    statusText.textContent = 'Connected to Foxl Desktop';
    statusText.title = 'Over the verified browser connection';
  } else if (connected && serverUrl) {
    statusText.textContent = 'Connected to Foxl Desktop';
    statusText.title = `${serverUrl}, over a local port`;
  } else if (connected) {
    statusText.textContent = 'Connected to Foxl Desktop';
  } else {
    statusText.textContent = 'Open Foxl Desktop to connect';
    statusText.removeAttribute('title');
  }
}

function showMessage(text, type) {
  messageEl.className = `message ${type}`;
  messageEl.textContent = text;
  messageEl.style.display = 'block';
  
  setTimeout(() => {
    messageEl.style.display = 'none';
  }, 5000);
}

// Save settings
saveButton.addEventListener('click', async () => {
  serverUrlInput.setCustomValidity('');
  const typed = serverUrlInput.value.trim();
  // Foxl Desktop on this computer only (src/server-url.js): any other host is refused by name.
  const serverUrl = typed ? loopbackServerUrl(typed) : '';
  if (typed && !serverUrl) {
    const host = /^https?:\/\//i.test(typed) ? serverUrlHost(typed) : null;
    serverUrlInput.setCustomValidity(host
      ? `${host} is not this computer. Foxl connects only to Foxl Desktop here: use localhost, 127.0.0.1 or [::1], for example http://localhost:13847.`
      : 'Use an http:// or https:// address on this computer, for example http://localhost:13847.');
  }
  if (!serverUrlInput.reportValidity()) return;
  saveButton.disabled = true;

  try {
    if (serverUrl) {
      await chrome.storage.local.set({ serverUrl });
      serverUrlInput.value = serverUrl;
      showMessage('Connection saved. Reconnecting…', 'success');
    } else {
      await chrome.storage.local.remove('serverUrl');
      showMessage('Connection saved. Finding Foxl Desktop…', 'success');
    }
    serverUrlHint.textContent = defaultServerUrlHint;
    
    // Reconnect with new URL
    await chrome.runtime.sendMessage({ type: 'CONNECT_TO_SERVER' });
    setTimeout(checkConnection, 1000);
  } catch (err) {
    showMessage('Failed to save settings: ' + err.message, 'error');
  } finally {
    saveButton.disabled = false;
  }
});
serverUrlInput.addEventListener('input', () => serverUrlInput.setCustomValidity(''));

document.getElementById('appearance').addEventListener('change', async (event) => {
  try {
    await chrome.storage.local.set({ appearance: event.target.value });
  } catch (error) {
    showMessage('Could not save appearance: ' + error.message, 'error');
  }
});

// Test connection
testButton.addEventListener('click', async () => {
  testButton.disabled = true;
  testButton.textContent = 'Checking…';
  try {
    await chrome.runtime.sendMessage({ type: 'CONNECT_TO_SERVER' });
    const connected = await checkConnection();
    showMessage(connected ? 'Connected to Foxl Desktop.'
      : desktopRequiresBridge ? 'In Foxl Desktop, open Settings > Web Access and choose Reinstall browser connection.'
        : 'Open Foxl Desktop and try again.', connected ? 'success' : 'error');
  } catch (err) {
    showMessage('Failed to connect: ' + err.message, 'error');
    updateStatus(false);
  } finally {
    testButton.disabled = false;
    testButton.textContent = 'Check connection';
  }
});

// Check connection periodically
setInterval(checkConnection, 10000);
