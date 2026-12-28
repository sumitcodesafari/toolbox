(() => {
  if (window.__toolboxVaultInjected) return;
  window.__toolboxVaultInjected = true;

  const PROMPT_DURATION_MS = 5000;
  let activeHost = null;
  let hideTimer = null;
  let lastCapturedSig = '';
  let lastCapturedAt = 0;

  function findUsernameNearForm(form) {
    const scope = form || document;
    // 1. Visible or hidden inputs inside the form
    const candidates = scope.querySelectorAll(
      'input[type="email"], input[autocomplete*="username"], input[autocomplete*="email"], input[name*="user" i], input[name*="email" i], input[name*="login" i], input[name*="account" i], input[type="text"]'
    );
    for (const el of candidates) {
      if (el.value && el.value.trim()) return el.value.trim();
    }

    // 2. Hidden inputs with email or login values
    const hiddenInputs = scope.querySelectorAll('input[type="hidden"]');
    for (const el of hiddenInputs) {
      const val = (el.value || '').trim();
      const name = (el.name || '').toLowerCase();
      if (val && (val.includes('@') || /user|login|email|account/.test(name)) && val.length < 80) {
        return val;
      }
    }

    // 3. Site-specific logged-in metadata (GitHub, GitLab, Google, etc.)
    const metaUser =
      document.querySelector('meta[name="user-login"]')?.getAttribute('content') ||
      document.querySelector('meta[name="octolytics-actor-login"]')?.getAttribute('content') ||
      document.querySelector('[data-login]')?.getAttribute('data-login') ||
      document.querySelector('[data-email]')?.getAttribute('data-email');
    if (metaUser && metaUser.trim()) return metaUser.trim();

    // 4. "Change password for @username" or email visible in form/heading text
    const formText = (form?.innerText || document.body?.innerText || '').slice(0, 3000);
    const forMatch = formText.match(/(?:password for|account[:\s]+)\s*@?([A-Za-z0-9._+-]+(?:@[A-Za-z0-9.-]+\.[A-Za-z]{2,})?)/i);
    if (forMatch && forMatch[1]) return forMatch[1];

    const emailMatch = formText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    if (emailMatch) return emailMatch[0];

    return '';
  }

  function isPasswordChangeContext(form, pwInputs) {
    if (pwInputs.length >= 2) return true;
    for (const pw of pwInputs) {
      const ac = (pw.getAttribute('autocomplete') || '').toLowerCase();
      const name = (pw.getAttribute('name') || pw.id || pw.placeholder || '').toLowerCase();
      if (ac.includes('new-password') || /new|confirm|repeat|reset|change|update/.test(name)) {
        return true;
      }
    }
    const text = (form?.innerText || '').toLowerCase();
    return /change password|new password|reset password|update password|create password/.test(text);
  }

  function removeBanner() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (activeHost) {
      activeHost.remove();
      activeHost = null;
    }
  }

  function showPromptBanner(payload) {
    const remainingMs = Math.max(400, payload.expiresAt - Date.now());
    removeBanner();

    const host = document.createElement('div');
    host.id = 'toolbox-vault-prompt-host';
    host.style.cssText =
      'position:fixed;bottom:20px;right:20px;z-index:2147483647;pointer-events:auto;';

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        .card {
          width: 360px;
          background: #0f172a;
          color: #f1f5f9;
          border: 1px solid rgba(59, 130, 246, 0.55);
          border-radius: 14px;
          box-shadow: 0 20px 45px rgba(0, 0, 0, 0.55);
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          overflow: hidden;
          animation: slideIn 0.2s ease-out;
          transition: opacity 0.25s ease, transform 0.25s ease;
        }
        .card.hiding {
          opacity: 0;
          transform: translateY(8px);
        }
        @keyframes slideIn {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .body { padding: 14px 16px; }
        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 8px;
        }
        .brand {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 13px;
          font-weight: 700;
          color: #93c5fd;
        }
        .badge {
          font-size: 10.5px;
          padding: 2px 7px;
          border-radius: 999px;
          background: rgba(59, 130, 246, 0.16);
          color: #93c5fd;
          border: 1px solid rgba(59, 130, 246, 0.35);
          font-weight: 600;
        }
        .close {
          background: none;
          border: none;
          color: #64748b;
          cursor: pointer;
          font-size: 18px;
          line-height: 1;
          padding: 2px 4px;
          border-radius: 6px;
        }
        .close:hover { color: #e2e8f0; background: rgba(255,255,255,0.06); }
        .site-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 9px;
          border-radius: 7px;
          background: #0b0f17;
          border: 1px solid #1e293b;
          font-size: 12px;
          color: #e2e8f0;
          margin-bottom: 8px;
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .msg {
          font-size: 12.5px;
          color: #cbd5e1;
          line-height: 1.45;
          margin-bottom: 12px;
        }
        .status {
          font-size: 11.5px;
          margin-bottom: 10px;
          display: none;
        }
        .actions {
          display: flex;
          gap: 8px;
          justify-content: flex-end;
        }
        button.btn {
          padding: 7px 13px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.15s ease;
        }
        .btn-no {
          background: #1e293b;
          color: #e2e8f0;
          border: 1px solid #334155;
        }
        .btn-no:hover { background: #293548; }
        .btn-yes {
          background: #2563eb;
          color: #ffffff;
          border: none;
        }
        .btn-yes:hover { background: #1d4ed8; }
        .progress-track {
          height: 3px;
          width: 100%;
          background: #1e293b;
        }
        .progress-bar {
          height: 100%;
          width: 100%;
          background: linear-gradient(90deg, #3b82f6, #60a5fa);
          transform-origin: left;
        }
      </style>
      <div class="card" id="card">
        <div class="body">
          <div class="header">
            <div class="brand">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
              <span>Toolbox Vault</span>
              <span class="badge">5s</span>
            </div>
            <button class="close" id="dl-close" title="Hide (keep in extension)">×</button>
          </div>
          <div class="site-pill">
            <strong>${escapeHtml(payload.domain)}</strong>
          </div>
          <div style="margin-bottom:8px;">
            <input
              id="dl-username"
              type="text"
              value="${escapeHtml(payload.username || '')}"
              placeholder="Account / username / email"
              style="width:100%;box-sizing:border-box;padding:6px 9px;border-radius:7px;border:1px solid #253047;background:#0b0f17;color:#f1f5f9;font-size:12px;"
            />
          </div>
          <div class="msg">
            Password change detected. Update this password in your Toolbox Vault?
          </div>
          <div class="status" id="dl-status"></div>
          <div class="actions">
            <button class="btn btn-no" id="dl-no">No (Keep Old)</button>
            <button class="btn btn-yes" id="dl-yes">Yes, Update</button>
          </div>
        </div>
        <div class="progress-track">
          <div class="progress-bar" id="dl-bar"></div>
        </div>
      </div>
    `;

    document.documentElement.appendChild(host);
    activeHost = host;

    const cardEl = shadow.getElementById('card');
    const barEl = shadow.getElementById('dl-bar');
    const statusEl = shadow.getElementById('dl-status');
    const usernameInput = shadow.getElementById('dl-username');

    // Pause auto-hide if user starts typing their username
    usernameInput.addEventListener('focus', () => {
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      barEl.style.transition = 'none';
    });

    // Animate 5s countdown bar smoothly
    requestAnimationFrame(() => {
      barEl.style.transition = `width ${remainingMs}ms linear`;
      barEl.style.width = '0%';
    });

    // Auto-hide after 5 seconds if user didn't answer, keeping it in extension popup
    hideTimer = setTimeout(() => {
      cardEl.classList.add('hiding');
      chrome.runtime.sendMessage({ type: 'DISMISS_BANNER_ONLY', promptId: payload.id });
      setTimeout(removeBanner, 250);
    }, remainingMs);

    const send = (decision) => {
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      statusEl.style.display = 'block';
      statusEl.style.color = '#93c5fd';
      statusEl.textContent = 'Syncing with Toolbox Vault...';
      const chosenUsername = (usernameInput.value || '').trim();
      chrome.runtime.sendMessage(
        {
          type: 'SEND_DECISION',
          payload: {
            promptId: payload.id,
            domain: payload.domain,
            url: payload.url,
            username: chosenUsername,
            newPassword: decision === 'yes' ? payload.newPassword : undefined,
            decision,
          },
        },
        (res) => {
          if (res && res.ok) {
            statusEl.style.color = '#34d399';
            statusEl.textContent =
              decision === 'yes'
                ? 'Updated in Vault & archived old password.'
                : 'Kept old password. Attempt logged with date, time & machine.';
            setTimeout(removeBanner, 1500);
          } else {
            statusEl.style.color = '#fca5a5';
            statusEl.textContent = (res && res.error) || 'Failed to reach Toolbox app.';
          }
        }
      );
    };

    shadow.getElementById('dl-close').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'DISMISS_BANNER_ONLY', promptId: payload.id });
      removeBanner();
    });
    shadow.getElementById('dl-yes').addEventListener('click', () => send('yes'));
    shadow.getElementById('dl-no').addEventListener('click', () => send('no'));
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function captureForm(form) {
    if (!form) return;
    const domain = window.location.hostname.replace(/^www\./, '');
    const detectedUser = findUsernameNearForm(form);
    if (detectedUser) {
      chrome.runtime.sendMessage({ type: 'CACHE_DOMAIN_USER', domain, username: detectedUser });
    }

    const pwInputs = Array.from(form.querySelectorAll('input[type="password"]')).filter(
      (el) => el.value && el.value.length > 0
    );
    if (pwInputs.length === 0) return;
    if (!isPasswordChangeContext(form, pwInputs)) return;

    const newPassword = pwInputs[pwInputs.length - 1].value;
    const sig = `${domain}|${detectedUser}|${newPassword.length}`;
    const now = Date.now();
    if (sig === lastCapturedSig && now - lastCapturedAt < 2500) return;
    lastCapturedSig = sig;
    lastCapturedAt = now;

    const emitPrompt = (resolvedUser) => {
      const payload = {
        id: `p-${now}-${Math.random().toString(36).slice(2, 7)}`,
        domain,
        url: window.location.href,
        username: resolvedUser,
        newPassword,
        detectedAt: now,
        expiresAt: now + PROMPT_DURATION_MS,
        dismissedBanner: false,
      };
      chrome.runtime.sendMessage({ type: 'STORE_PENDING_PROMPT', payload });
      showPromptBanner(payload);
    };

    if (detectedUser) {
      emitPrompt(detectedUser);
    } else {
      chrome.runtime.sendMessage({ type: 'GET_DOMAIN_USER', domain }, (res) => {
        emitPrompt((res && res.username) || '');
      });
    }
  }

  document.addEventListener(
    'submit',
    (event) => {
      if (event.target instanceof HTMLFormElement) {
        captureForm(event.target);
      }
    },
    true
  );

  // Also catch SPA submit button clicks before navigation
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest('button, input[type="submit"]') : null;
      if (!target) return;
      const form = target.closest('form');
      if (form) captureForm(form);
    },
    true
  );

  // Re-display banner if the page navigated within the 5-second window!
  chrome.runtime.sendMessage({ type: 'GET_ACTIVE_PROMPT' }, (res) => {
    if (res && res.prompt && res.prompt.expiresAt > Date.now()) {
      showPromptBanner(res.prompt);
    }
  });
})();
