(() => {
  if (window.__groupshareLoaded) return;
  window.__groupshareLoaded = true;

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const isJoinList = /^\/groups\/joins\/?$/.test(location.pathname);

  function safeDecode(value) {
    try { return decodeURIComponent(value); } catch { return value; }
  }

  // Reserved /groups/<slug> paths Facebook uses for its own pages —
  // these are navigation pages, never joinable groups.
  const RESERVED_SLUGS = new Set(['joins', 'feed', 'discover', 'create', 'search', 'categories', 'pending']);

  function isReservedGroupPath(pathname) {
    const segments = pathname.split('/').filter(Boolean);
    return segments[0] === 'groups' && !!segments[1] && RESERVED_SLUGS.has(segments[1].toLowerCase());
  }

  // The "All groups you've joined (197)." header on /groups/joins → 197,
  // or null when the header can't be found (number may use locale spacing).
  function findJoinedGroupCount() {
    const text = document.body ? document.body.textContent : '';
    const match = text.match(/all groups you['’]ve joined\s*\(\s*([\d][\d\s.,\u00a0\u202f]*?)\s*\)/i);
    if (!match) return null;
    const count = parseInt(match[1].replace(/[^\d]/g, ''), 10);
    return Number.isFinite(count) && count > 0 ? count : null;
  }

  // ------------------------------------------------------------------
  // Joined-groups scan (runs on /groups/joins)
  // ------------------------------------------------------------------
  function collectGroups() {
    const found = new Map();
    for (const anchor of document.querySelectorAll('a[href]')) {
      let url;
      try { url = new URL(anchor.href, location.href); } catch { continue; }
      if (!/(^|\.)facebook\.com$/i.test(url.hostname)) continue;
      const match = url.pathname.match(/^\/groups\/([^/?#]+)\/?$/);
      if (!match || RESERVED_SLUGS.has(match[1].toLowerCase())) continue;
      const clean = `https://www.facebook.com/groups/${match[1]}`;
      const name = (anchor.innerText || anchor.getAttribute('aria-label') || '')
        .trim().replace(/\s+/g, ' ').slice(0, 140)
        || safeDecode(match[1]).replace(/[-_]/g, ' ');
      const previous = found.get(clean);
      if (!previous || name.length > previous.name.length) found.set(clean, { url: clean, name, selected: true });
    }
    return [...found.values()];
  }

  async function scanJoinedGroups() {
    const status = document.createElement('div');
    status.id = 'groupshare-scan-status';
    status.textContent = 'Scanning groups…';
    Object.assign(status.style, {
      position: 'fixed', zIndex: '2147483647', top: '16px', right: '16px',
      padding: '12px 16px', background: '#14243d', color: '#fff', borderRadius: '9px',
      font: '13px -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif', boxShadow: '0 4px 18px #0003'
    });
    document.documentElement.append(status);

    const target = findJoinedGroupCount();
    const collected = new Map();
    const merge = () => {
      for (const group of collectGroups()) if (!collected.has(group.url)) collected.set(group.url, group);
    };
    merge();

    // Scroll until Facebook's "All groups you've joined (N)" count is
    // matched. If it never matches (Facebook stopped rendering), stop
    // after three consecutive scrolls that load nothing new.
    const maxScrolls = target ? Math.min(120, Math.ceil(target / 5) + 12) : 30;
    let stable = 0;
    let lastCount = collected.size;
    for (let i = 0; i < maxScrolls; i++) {
      if (target && collected.size >= target) break;
      if (stable >= 3 && (collected.size > 0 || i >= 6)) break;
      window.scrollTo(0, document.body.scrollHeight);
      await sleep(650);
      merge();
      if (collected.size === lastCount) stable++;
      else stable = 0;
      lastCount = collected.size;
      status.textContent = target
        ? `Scanning groups… ${collected.size} of ${target}`
        : `Scanning groups… ${collected.size} found`;
    }
    merge();

    const scanned = [...collected.values()];
    if (scanned.length) {
      const data = await chrome.storage.local.get('groups');
      // Also prune reserved pages (feed/discover/…) left over from older scans.
      const existing = (Array.isArray(data.groups) ? data.groups : []).filter(group => {
        try { return !isReservedGroupPath(new URL(group.url).pathname); } catch { return true; }
      });
      const byUrl = new Map(existing.map(g => [g.url, g]));
      for (const group of scanned) if (!byUrl.has(group.url)) byUrl.set(group.url, group);
      await chrome.storage.local.set({ groups: [...byUrl.values()] });
      const ofTarget = target ? ` of ${target}` : '';
      const shortfall = target && scanned.length < target ? ' · no more groups loaded' : '';
      status.textContent = `Found ${scanned.length} group${scanned.length === 1 ? '' : 's'}${ofTarget}${shortfall} · saved to GroupShare`;
    } else {
      status.textContent = 'No groups found. Make sure Facebook has loaded your joined groups.';
    }
    setTimeout(() => status.remove(), 5000);
    window.scrollTo(0, 0);
  }

  if (isJoinList) {
    scanJoinedGroups();
    return;
  }

  // ------------------------------------------------------------------
  // Composer fill (semi-auto): open the composer and insert the draft.
  // Never presses Post — review stays with the user.
  // ------------------------------------------------------------------
  const TRIGGER_RE = /^(write something|what['’]?s on your mind|create a post|share something)/i;
  const PLACEHOLDER_RE = /(write something|what['’]?s on your mind|share something)/i;

  function isVisible(el) {
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }

  // The "Write something…" style element that opens the post composer.
  function findTrigger() {
    const candidates = [];
    for (const el of document.querySelectorAll('[role="button"],[role="link"],[aria-label]')) {
      if (!isVisible(el)) continue;
      const text = (el.textContent || '').trim();
      if (text.length > 60) continue;
      const label = (el.getAttribute('aria-label') || '').trim();
      if (TRIGGER_RE.test(text) || TRIGGER_RE.test(label)) candidates.push(el);
    }
    if (!candidates.length) return null;
    // Shortest matching text = the most specific (innermost) element.
    candidates.sort((a, b) => (a.textContent || '').trim().length - (b.textContent || '').trim().length);
    return candidates[0];
  }

  // The main post composer, scored so we never fill a comment/reply box.
  function findComposer() {
    let best = null;
    let bestScore = 0;
    for (const el of document.querySelectorAll('div[contenteditable="true"]')) {
      if (!isVisible(el)) continue;
      const hint = `${el.getAttribute('aria-placeholder') || ''} ${el.getAttribute('aria-label') || ''}`.toLowerCase();
      if (/comment|reply/.test(hint)) continue;
      let score = 1;
      if (el.getAttribute('role') === 'textbox') score += 2;
      if (PLACEHOLDER_RE.test(hint)) score += 3;
      if (el.closest('[role="dialog"]')) score += 2;
      if (score > bestScore) { best = el; bestScore = score; }
    }
    return bestScore >= 2 ? best : null;
  }

  function humanClick(el) {
    for (const type of ['mousedown', 'mouseup', 'click']) {
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    }
  }

  function placeCaretAtEnd(el) {
    try {
      const selection = document.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    } catch { /* selection is best-effort */ }
  }

  // Insert plain text through whichever path Facebook's editor accepts.
  // Tries the most native/structured route first so multi-line drafts and
  // editor state stay in sync; each attempt is skipped if one succeeded.
  async function insertRichText(el, text) {
    const attempts = [
      // Synthetic paste: works in background tabs and keeps line breaks.
      () => {
        const data = new DataTransfer();
        data.setData('text/plain', text);
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      },
      // beforeinput: the event Facebook's editor listens to for typing.
      () => {
        el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: text, bubbles: true, cancelable: true }));
      },
      // Native editing command: reliable while the tab is focused.
      () => {
        document.execCommand('insertText', false, text);
      },
      // Last resort: write plain DOM (text nodes + <br>) and fire input.
      () => {
        const fragment = document.createDocumentFragment();
        text.split('\n').forEach((line, index) => {
          if (index) fragment.appendChild(document.createElement('br'));
          fragment.appendChild(document.createTextNode(line));
        });
        el.textContent = '';
        el.appendChild(fragment);
        el.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: text, bubbles: true }));
      }
    ];
    for (const attempt of attempts) {
      try {
        placeCaretAtEnd(el);
        attempt();
        await sleep(200);
        // The composer started empty, so any text now means we inserted it.
        if (el.textContent.trim()) return true;
      } catch { /* try the next strategy */ }
    }
    return false;
  }

  async function fillComposer(message, timeoutMs = 9000) {
    const deadline = Date.now() + timeoutMs;
    let composer = findComposer();
    let clickedTrigger = false;
    while (!composer && Date.now() < deadline) {
      if (!clickedTrigger) {
        const trigger = findTrigger();
        if (trigger) {
          humanClick(trigger);
          clickedTrigger = true;
        }
      }
      await sleep(300);
      composer = findComposer();
    }
    if (!composer) return { ok: false, reason: clickedTrigger ? 'no-composer' : 'no-trigger' };
    if (composer.textContent.trim()) return { ok: false, reason: 'already-has-text' };
    try { composer.focus({ preventScroll: true }); } catch { composer.focus(); }
    placeCaretAtEnd(composer);
    const inserted = await insertRichText(composer, message);
    if (!inserted) return { ok: false, reason: 'insert-failed' };
    try { composer.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { /* best effort */ }
    return { ok: true };
  }

  function describeFillResult(result) {
    if (result.ok) return { text: 'Composer filled — review it, then press Post.', ok: true };
    const messages = {
      'no-trigger': 'Couldn’t find the post composer — use Copy post text instead.',
      'no-composer': 'The composer didn’t open — use Copy post text instead.',
      'already-has-text': 'The composer already has text — nothing was changed.',
      'insert-failed': 'Couldn’t insert text — copy it and paste manually.'
    };
    return { text: messages[result.reason] || messages['insert-failed'], ok: false };
  }

  // Test seam: only used when a harness injects this hook before loading.
  if (typeof window.__groupshareTestHooks === 'function') {
    window.__groupshareTestHooks({ collectGroups, fillComposer, findComposer, findTrigger, safeDecode, findJoinedGroupCount, isReservedGroupPath });
  }

  // ------------------------------------------------------------------
  // On-page card
  // ------------------------------------------------------------------
  chrome.storage.local.get(['message', 'autoFill'], async ({ message = '', autoFill = false }) => {
    const card = document.createElement('aside');
    card.id = 'groupshare-card';
    card.innerHTML = `<div class="gs-head"><span class="gs-mark">G</span><div><b>GroupShare</b><small>Ready when you are</small></div><button class="gs-close" aria-label="Close">×</button></div>
<p class="gs-copy">Copy your post text or fill Facebook’s composer for you. You review and press Post — GroupShare never posts on its own.</p>
<div class="gs-actions"><button class="gs-button" type="button" data-action="copy">Copy post text</button><button class="gs-button gs-secondary" type="button" data-action="fill">Fill composer</button></div>
<div class="gs-note" role="status"></div>`;
    const style = document.createElement('style');
    style.textContent = `#groupshare-card{position:fixed;z-index:2147483647;right:22px;bottom:22px;width:300px;background:#fff;border:1px solid #e1e8f0;border-radius:13px;box-shadow:0 10px 38px #1223422b;padding:14px;color:#1b2b44;font:13px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}#groupshare-card *{box-sizing:border-box}.gs-head{display:flex;align-items:center;gap:9px}.gs-mark{width:30px;height:30px;border-radius:9px;background:#176be5;color:#fff;font-size:16px;font-weight:800;display:grid;place-items:center}.gs-head b{display:block;font-size:13px}.gs-head small{display:block;color:#8592a4;font-size:10px}.gs-close{margin-left:auto;border:0;background:none;color:#8592a4;font-size:19px;cursor:pointer}.gs-copy{color:#64738a;font-size:11px;margin:13px 0}.gs-actions{display:flex;flex-direction:column;gap:7px}.gs-button{width:100%;border:0;border-radius:7px;padding:10px;background:#176be5;color:white;font-weight:700;cursor:pointer}.gs-button:disabled{opacity:.55;cursor:default}.gs-secondary{background:#eaf2ff;color:#176be5}.gs-note{font-size:10px;color:#178151;text-align:center;min-height:14px;margin-top:6px}.gs-warn{color:#b4690e}`;
    document.documentElement.append(style, card);

    const note = (text, ok = true) => {
      const el = card.querySelector('.gs-note');
      el.textContent = text;
      el.classList.toggle('gs-warn', !ok);
    };
    // Read storage at click time so the card never uses a stale draft.
    const currentMessage = async () => ((await chrome.storage.local.get('message')).message || '').trim();

    card.querySelector('.gs-close').onclick = () => card.remove();

    card.querySelector('[data-action="copy"]').onclick = async () => {
      const text = await currentMessage();
      if (!text) { note('No saved post text yet — add it in the popup.', false); return; }
      try {
        await navigator.clipboard.writeText(text);
        note('Copied. Paste into the post composer.');
      } catch {
        note('Clipboard unavailable — use Fill composer instead.', false);
      }
    };

    card.querySelector('[data-action="fill"]').onclick = async event => {
      const button = event.currentTarget;
      const text = await currentMessage();
      if (!text) { note('No saved post text yet — add it in the popup.', false); return; }
      button.disabled = true;
      note('Filling the composer…');
      const result = describeFillResult(await fillComposer(text));
      note(result.text, result.ok);
      button.disabled = false;
    };

    if (autoFill && message.trim()) {
      note('Auto-filling the composer…');
      fillComposer(message.trim()).then(result => {
        const described = describeFillResult(result);
        note(described.text, described.ok);
      });
    }
  });
})();
