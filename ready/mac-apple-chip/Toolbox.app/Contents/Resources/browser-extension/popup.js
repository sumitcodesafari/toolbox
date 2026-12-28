const tokenInput = document.getElementById('token');
const machineInput = document.getElementById('machine');
const connPill = document.getElementById('conn-pill');
const statusMsg = document.getElementById('status-msg');
const emptyPending = document.getElementById('empty-pending');
const promptListEl = document.getElementById('prompt-list');
const pendingCountEl = document.getElementById('pending-count');

function testConnection() {
  connPill.className = 'pill';
  connPill.textContent = 'Checking...';
  chrome.runtime.sendMessage({ type: 'TEST_CONNECTION' }, (res) => {
    if (res && res.ok) {
      if (res.authenticated) {
        connPill.className = 'pill ok';
        connPill.textContent = 'Connected';
        statusMsg.style.color = '#34d399';
        statusMsg.textContent = `Connected to Toolbox on ${res.machineName}`;
      } else {
        connPill.className = 'pill warn';
        connPill.textContent = 'Token Mismatch';
        statusMsg.style.color = '#fbbf24';
        statusMsg.textContent = 'Toolbox app is running, but the pairing token does not match.';
      }
    } else {
      connPill.className = 'pill err';
      connPill.textContent = 'Offline';
      statusMsg.style.color = '#fca5a5';
      statusMsg.textContent = (res && res.error) || 'Toolbox desktop app not reachable.';
    }
  });
}

function renderPending(prompts) {
  const list = Array.isArray(prompts) ? prompts : [];
  pendingCountEl.textContent = String(list.length);

  if (list.length === 0) {
    emptyPending.style.display = 'block';
    promptListEl.style.display = 'none';
    promptListEl.innerHTML = '';
    return;
  }

  emptyPending.style.display = 'none';
  promptListEl.style.display = 'flex';
  promptListEl.innerHTML = '';

  for (const p of list) {
    const card = document.createElement('div');
    card.className = 'prompt-card';

    const head = document.createElement('div');
    head.className = 'prompt-head';

    const site = document.createElement('span');
    site.className = 'prompt-site';
    site.textContent = p.domain || 'Unknown site';

    const time = document.createElement('span');
    time.className = 'prompt-time';
    time.textContent = new Date(p.detectedAt).toLocaleTimeString();

    head.appendChild(site);
    head.appendChild(time);

    const userInput = document.createElement('input');
    userInput.type = 'text';
    userInput.value = p.username || '';
    userInput.placeholder = 'Account / username / email';
    userInput.style.marginBottom = '8px';

    const row = document.createElement('div');
    row.className = 'row';

    const noBtn = document.createElement('button');
    noBtn.className = 'btn-secondary';
    noBtn.textContent = 'No (Log Attempt)';
    noBtn.onclick = () => {
      chrome.runtime.sendMessage(
        {
          type: 'SEND_DECISION',
          payload: {
            promptId: p.id,
            domain: p.domain,
            url: p.url,
            username: userInput.value.trim(),
            decision: 'no',
          },
        },
        (r) => {
          statusMsg.style.color = r && r.ok ? '#fbbf24' : '#fca5a5';
          statusMsg.textContent =
            r && r.ok
              ? `Kept old password for ${p.domain}. Attempt logged.`
              : (r && r.error) || 'Failed to log attempt.';
          refreshPrompts();
        }
      );
    };

    const yesBtn = document.createElement('button');
    yesBtn.className = 'btn-primary';
    yesBtn.textContent = 'Yes, Update';
    yesBtn.onclick = () => {
      chrome.runtime.sendMessage(
        {
          type: 'SEND_DECISION',
          payload: {
            promptId: p.id,
            domain: p.domain,
            url: p.url,
            username: userInput.value.trim(),
            newPassword: p.newPassword,
            decision: 'yes',
          },
        },
        (r) => {
          statusMsg.style.color = r && r.ok ? '#34d399' : '#fca5a5';
          statusMsg.textContent =
            r && r.ok
              ? `Updated ${p.domain} in Toolbox Vault.`
              : (r && r.error) || 'Failed to update Vault.';
          refreshPrompts();
        }
      );
    };

    row.appendChild(noBtn);
    row.appendChild(yesBtn);
    card.appendChild(head);
    card.appendChild(userInput);
    card.appendChild(row);
    promptListEl.appendChild(card);
  }
}

function refreshPrompts() {
  chrome.storage.local.get(['pendingPrompts'], (res) => {
    renderPending(res.pendingPrompts || []);
  });
}

chrome.storage.local.get(['bridgeToken', 'machineName', 'pendingPrompts'], (res) => {
  if (res.bridgeToken) tokenInput.value = res.bridgeToken;
  if (res.machineName) machineInput.value = res.machineName;
  renderPending(res.pendingPrompts || []);
  testConnection();
});

document.getElementById('save').addEventListener('click', () => {
  chrome.storage.local.set(
    {
      bridgeToken: tokenInput.value.trim(),
      machineName: machineInput.value.trim(),
    },
    () => {
      testConnection();
    }
  );
});
