const DEFAULT_PORT = 47832;

async function getConfig() {
  const res = await chrome.storage.local.get(['bridgeToken', 'bridgePort', 'machineName']);
  return {
    bridgeToken: res.bridgeToken || '',
    bridgePort: Number(res.bridgePort) || DEFAULT_PORT,
    machineName: res.machineName || '',
  };
}

async function getPendingPrompts() {
  const res = await chrome.storage.local.get(['pendingPrompts']);
  return Array.isArray(res.pendingPrompts) ? res.pendingPrompts : [];
}

async function setPendingPrompts(list) {
  await chrome.storage.local.set({ pendingPrompts: list });
  const count = list.length;
  await chrome.action.setBadgeText({ text: count > 0 ? String(count) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#f59e0b' });
}

async function getLastUserForDomain(domain) {
  if (!domain) return '';
  const res = await chrome.storage.local.get(['lastUserByDomain']);
  const map = res.lastUserByDomain || {};
  return map[domain] || '';
}

async function setLastUserForDomain(domain, username) {
  if (!domain || !username) return;
  const res = await chrome.storage.local.get(['lastUserByDomain']);
  const map = res.lastUserByDomain || {};
  map[domain] = username;
  await chrome.storage.local.set({ lastUserByDomain: map });
}

async function addPendingPrompt(payload) {
  const list = await getPendingPrompts();
  if (!payload.username) {
    payload.username = await getLastUserForDomain(payload.domain);
  } else {
    await setLastUserForDomain(payload.domain, payload.username);
  }
  // Deduplicate rapid double-triggers for same domain+username within 3 seconds
  const now = Date.now();
  const filtered = list.filter(
    (item) =>
      !(
        item.domain === payload.domain &&
        item.username === payload.username &&
        now - item.detectedAt < 3000
      )
  );
  const next = [payload, ...filtered].slice(0, 20);
  await setPendingPrompts(next);
  return payload;
}

async function removePendingPrompt(promptId) {
  if (!promptId) return;
  const list = await getPendingPrompts();
  const next = list.filter((p) => p.id !== promptId);
  await setPendingPrompts(next);
}

async function sendDecisionToVault(payload) {
  const cfg = await getConfig();
  if (!cfg.bridgeToken) {
    return {
      ok: false,
      error: 'Missing Pairing Token. Open the Toolbox extension popup to paste your token.',
    };
  }
  try {
    const resp = await fetch(`http://127.0.0.1:${cfg.bridgePort}/vault/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-DiskLens-Token': cfg.bridgeToken,
      },
      body: JSON.stringify({
        domain: payload.domain,
        url: payload.url,
        username: payload.username,
        newPassword: payload.decision === 'yes' ? payload.newPassword : undefined,
        decision: payload.decision,
        machineName: cfg.machineName || payload.machineName || undefined,
      }),
    });
    const data = await resp.json();
    if (!resp.ok || !data.ok) {
      return { ok: false, error: data.error || `HTTP ${resp.status}` };
    }
    if (payload.promptId) {
      await removePendingPrompt(payload.promptId);
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error: 'Toolbox desktop app is not running on 127.0.0.1:' + cfg.bridgePort,
    };
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const list = await getPendingPrompts();
  await setPendingPrompts(list);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  if (msg.type === 'CACHE_DOMAIN_USER') {
    setLastUserForDomain(msg.domain, msg.username).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'GET_DOMAIN_USER') {
    getLastUserForDomain(msg.domain).then((username) => sendResponse({ username }));
    return true;
  }

  if (msg.type === 'STORE_PENDING_PROMPT') {
    addPendingPrompt(msg.payload).then((saved) => sendResponse({ ok: true, prompt: saved }));
    return true;
  }

  if (msg.type === 'GET_ACTIVE_PROMPT') {
    getPendingPrompts().then((list) => {
      const now = Date.now();
      const active = list.find((p) => p.expiresAt && p.expiresAt > now && !p.dismissedBanner);
      sendResponse({ prompt: active || null });
    });
    return true;
  }

  if (msg.type === 'DISMISS_BANNER_ONLY') {
    getPendingPrompts().then(async (list) => {
      const next = list.map((p) =>
        p.id === msg.promptId ? { ...p, dismissedBanner: true } : p
      );
      await setPendingPrompts(next);
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'REMOVE_PENDING_PROMPT') {
    removePendingPrompt(msg.promptId).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'SEND_DECISION') {
    sendDecisionToVault(msg.payload).then(sendResponse);
    return true;
  }

  if (msg.type === 'TEST_CONNECTION') {
    getConfig().then(async (cfg) => {
      try {
        const resp = await fetch(`http://127.0.0.1:${cfg.bridgePort}/health`, {
          headers: { 'X-DiskLens-Token': cfg.bridgeToken },
        });
        const data = await resp.json();
        sendResponse({ ok: resp.ok && data.ok, ...data });
      } catch {
        sendResponse({
          ok: false,
          error: 'Cannot reach Toolbox app on 127.0.0.1:' + cfg.bridgePort,
        });
      }
    });
    return true;
  }

  return false;
});
