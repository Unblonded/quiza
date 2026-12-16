/* Quiza accounts (optional).
 * When the page is served by the Quiza Node server, people can sign in with an
 * email and password to sync their library between devices. On a static host
 * (e.g. GitHub Pages) there is no API, so the account UI stays hidden and the
 * site works purely from localStorage.
 */

let serverAvailable = false;
let account = cachedAccount;             // { id, email } or null
const sync = { version: 0, timer: null, running: false, again: false, state: 'idle', lastPull: 0 };

/* ---------------------------- API ---------------------------- */
async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  return { status: res.status, ok: res.ok, data: data || {} };
}

/* ---------------------------- Merge ---------------------------- */
// Union of quizzes from both sides; deletions win; for quiz details and for
// progress the most recently updated copy wins. Same inputs give the same result on every device.
function mergeStores(a, b) {
  a = a || emptyStore(); b = b || emptyStore();
  const out = { quizzes: {}, progress: {}, deleted: { ...(a.deleted || {}) }, activity: { ...(a.activity || {}) } };
  for (const [id, t] of Object.entries(b.deleted || {})) out.deleted[id] = Math.max(out.deleted[id] || 0, t);
  // Daily answer counts: the higher count for each day wins.
  for (const [d, n] of Object.entries(b.activity || {})) out.activity[d] = Math.max(out.activity[d] || 0, n);
  for (const s of [a, b]) {
    for (const [id, q] of Object.entries(s.quizzes || {})) {
      if (out.deleted[id]) continue;
      // Keep the most recently edited copy (e.g. a rename on another device).
      const cur = out.quizzes[id];
      if (!cur || (q.updated || q.created || 0) > (cur.updated || cur.created || 0)) out.quizzes[id] = q;
    }
  }
  for (const id in out.quizzes) {
    const pa = a.progress?.[id], pb = b.progress?.[id];
    out.progress[id] = !pa ? pb : !pb ? pa : ((pb.updated || 0) > (pa.updated || 0) ? pb : pa);
    if (!out.progress[id]) out.progress[id] = freshProgress(out.quizzes[id].questions.length);
  }
  return out;
}
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

/* ---------------------------- Sync ---------------------------- */
function setSyncState(state) {
  sync.state = state;
  const el = document.getElementById('syncState');
  if (!el) return;
  const labels = { idle: 'Synced', pending: 'Saving…', syncing: 'Saving…', offline: 'Offline · saved here', error: 'Sync failed' };
  el.textContent = labels[state] || '';
  el.className = 'sync ' + state;
  el.hidden = !account;
}

// Called by save() in app.js after every local change.
function onStoreSaved() {
  if (!account || !serverAvailable) return;
  setSyncState('pending');
  clearTimeout(sync.timer);
  sync.timer = setTimeout(pushNow, 700);
}

function applyRemote(merged) {
  if (same(merged, store)) return;
  store = merged;
  writeStore();
  // Don't wipe what someone is typing in the paste box.
  const ta = document.getElementById('pasteText');
  if (!activeId && ta && (ta.value || document.activeElement === ta || document.activeElement?.id === 'pasteTitle')) { headerStats(); return; }
  rerender();
}

async function pullNow() {
  if (!account || !serverAvailable) return;
  try {
    const r = await api('GET', '/api/data');
    if (r.status === 401) return sessionLost();
    if (!r.ok) throw new Error(r.data.error);
    sync.version = r.data.version;
    sync.lastPull = Date.now();
    const merged = mergeStores(store, r.data.data);
    applyRemote(merged);
    if (!same(merged, r.data.data)) await pushNow();
    else setSyncState('idle');
  } catch (e) {
    setSyncState(navigator.onLine ? 'error' : 'offline');
  }
}

async function pushNow() {
  if (!account || !serverAvailable) return;
  if (sync.running) { sync.again = true; return; }
  clearTimeout(sync.timer);
  sync.running = true;
  setSyncState('syncing');
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await api('PUT', '/api/data', { data: store, baseVersion: sync.version });
      if (r.status === 401) { sync.running = false; return sessionLost(); }
      if (r.ok) { sync.version = r.data.version; break; }
      if (r.status === 409) {
        // Another device saved first: merge theirs in and try again.
        sync.version = r.data.version;
        applyRemote(mergeStores(store, r.data.data));
        continue;
      }
      throw new Error(r.data.error || 'HTTP ' + r.status);
    }
    setSyncState('idle');
  } catch (e) {
    setSyncState(navigator.onLine ? 'error' : 'offline');
    if (/too large/i.test(e.message)) toast(e.message, true);
  } finally {
    sync.running = false;
    if (sync.again) { sync.again = false; pushNow(); }
  }
}

window.addEventListener('online', () => account && pushNow());
window.addEventListener('focus', () => { if (account && Date.now() - sync.lastPull > 30000) pullNow(); });

/* ---------------------------- Switching stores ---------------------------- */
function useAccount(user) {
  account = user;
  localStorage.setItem('quiza.account', JSON.stringify(user));
  storeKey = 'quiza.u.' + user.id;
  store = loadStore(storeKey);
  sync.version = 0;
}
function useGuest() {
  account = null;
  localStorage.removeItem('quiza.account');
  storeKey = GUEST_KEY;
  store = loadStore(storeKey);
}

function sessionLost() {
  // Keep the account's cached copy so nothing unsynced is lost; it merges back on next sign-in.
  useGuest();
  renderAccount();
  showLibrary();
  toast('Your session ended. Sign in again to keep syncing.', true);
}

/* ---------------------------- Header UI ---------------------------- */
function renderAccount() {
  const el = document.getElementById('acct');
  if (!serverAvailable) { el.innerHTML = ''; return; }
  if (!account) {
    el.innerHTML = `<button class="btn sm" onclick="openAuth('login')">Sign in</button>`;
    return;
  }
  el.innerHTML = `
    <span class="sync" id="syncState"></span>
    <div class="menu-wrap">
      <button class="avatar" onclick="toggleMenu(event)" title="${esc(account.email)}">${esc(account.email[0].toUpperCase())}</button>
      <div class="menu" id="acctMenu" hidden>
        <div class="menu-head"><span class="muted">Signed in as</span><b>${esc(account.email)}</b></div>
        <button onclick="closeMenu();pullNow()">Sync now</button>
        <button onclick="closeMenu();signOut()">Sign out</button>
      </div>
    </div>`;
  setSyncState(sync.state);
}
function toggleMenu(e) {
  e.stopPropagation();
  const m = document.getElementById('acctMenu');
  m.hidden = !m.hidden;
}
function closeMenu() { const m = document.getElementById('acctMenu'); if (m) m.hidden = true; }
document.addEventListener('click', e => { if (!e.target.closest?.('.menu-wrap')) closeMenu(); });

/* ---------------------------- Auth dialog ---------------------------- */
let authMode = 'login';
function openAuth(mode) {
  authMode = mode;
  let dlg = document.getElementById('authDlg');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'authDlg';
    dlg.className = 'card auth';
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); // click backdrop to close
    document.body.appendChild(dlg);
  }
  const login = mode === 'login';
  dlg.innerHTML = `
    <form method="dialog" onsubmit="submitAuth(event)">
      <button type="button" class="btn ghost sm icon close" onclick="document.getElementById('authDlg').close()" aria-label="Close">${I.x}</button>
      <h2>${login ? 'Welcome back' : 'Create an account'}</h2>
      <p class="muted">${login ? 'Sign in to sync your quizzes and progress across devices.' : 'Optional. An account keeps your quizzes and progress in sync across devices.'}</p>
      <label>Email<input type="email" id="authEmail" autocomplete="email" required maxlength="254"></label>
      <label>Password<input type="password" id="authPw" autocomplete="${login ? 'current-password' : 'new-password'}" required minlength="${login ? 1 : 8}" maxlength="200" placeholder="${login ? '' : 'At least 8 characters'}"></label>
      <div class="auth-err" id="authErr" hidden></div>
      <button class="btn accent" style="width:100%;justify-content:center" id="authSubmit">${login ? 'Sign in' : 'Create account'}</button>
      <p class="switch-mode">${login
        ? `New here? <a href="#" onclick="openAuth('register');return false">Create an account</a>`
        : `Already have one? <a href="#" onclick="openAuth('login');return false">Sign in</a>`}</p>
    </form>`;
  if (!dlg.open) dlg.showModal();
  document.getElementById('authEmail').focus();
}

async function submitAuth(e) {
  e.preventDefault();
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPw').value;
  const err = document.getElementById('authErr');
  const btn = document.getElementById('authSubmit');
  err.hidden = true;
  btn.disabled = true;
  try {
    const r = await api('POST', authMode === 'login' ? '/api/auth/login' : '/api/auth/register', { email, password });
    if (!r.ok) throw new Error(r.data.error || 'Something went wrong.');
    document.getElementById('authDlg').close();
    await signedIn(r.data.user);
  } catch (ex) {
    err.textContent = ex.message === 'Failed to fetch' ? "Can't reach the server." : ex.message;
    err.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

async function signedIn(user) {
  const guest = loadStore(GUEST_KEY);
  const guestCount = Object.keys(guest.quizzes).length;
  useAccount(user);
  if (guestCount && confirm(`Add the ${guestCount} quiz${guestCount === 1 ? '' : 'zes'} saved in this browser to your account?`)) {
    store = mergeStores(store, guest);
    writeStore();
    localStorage.setItem(GUEST_KEY, JSON.stringify(emptyStore())); // they live in the account now
  }
  renderAccount();
  rerender();
  await pullNow();
  toast(`Signed in as ${user.email}`);
}

async function signOut() {
  if (sync.timer || sync.state === 'pending') await pushNow();
  if (sync.state === 'error' || sync.state === 'offline') {
    if (!confirm("Some changes haven't synced yet and will stay only on this device. Sign out anyway?")) return;
  } else {
    localStorage.removeItem(storeKey); // synced, so remove this account's copy from the browser
  }
  try { await api('POST', '/api/auth/logout', {}); } catch (e) {}
  useGuest();
  renderAccount();
  activeId = null;
  showLibrary();
  toast('Signed out.');
}

/* ---------------------------- Boot ---------------------------- */
(async function initAccounts() {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const h = await fetch('/api/health', { signal: ctl.signal, credentials: 'same-origin' });
    clearTimeout(t);
    serverAvailable = h.ok && (await h.json()).accounts === true;
  } catch (e) {
    serverAvailable = false;
  }

  if (!serverAvailable) {
    // Static hosting: no accounts. If a cached account somehow exists, fall back to guest.
    if (account) { useGuest(); rerender(); }
    renderAccount();
    return;
  }
  if (typeof renderDiscover === 'function') renderDiscover(); // public search needs the server

  const me = await api('GET', '/api/me').catch(() => null);
  const user = me?.data?.user || null;
  if (user && (!account || account.id !== user.id)) { useAccount(user); rerender(); }
  else if (!user && account) { useGuest(); rerender(); }
  renderAccount();
  if (account) pullNow();
})();
