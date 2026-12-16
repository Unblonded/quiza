/* Quiza sharing.
 *
 * Two kinds of link, neither of which lets storage grow unchecked:
 *  - #q=…  The quiz itself, compressed into the URL fragment. Nothing is stored
 *          anywhere, and the fragment is never sent to a server. Works on any host,
 *          including GitHub Pages.
 *  - #s=…  A short link. Only when the Node server is running and you're signed in.
 *          The server stores one copy per unique quiz (identical shares reuse it),
 *          caps the size and the number per account, and drops links nobody has
 *          opened in 180 days.
 * Either way only the questions are shared, never anyone's progress.
 */

const SHARE_MAX_QUESTIONS = 300;
const SHARE_MAX_OPTIONS = 10;
const SHARE_MAX_TEXT = 2000;       // characters per question / option / explanation
const LONG_LINK_WARN = 8000;       // characters: some chat apps cut links longer than this

/* ---------------------------- Payload ---------------------------- */
// Compact form: { v: 1, t: title, q: [[question, [options], answerIndex, explanation?], ...] }
function toSharePayload(quiz) {
  return {
    v: 1,
    t: quiz.title,
    q: quiz.questions.map(x => x.explanation ? [x.q, x.options, x.answer, x.explanation] : [x.q, x.options, x.answer]),
  };
}

// Shared data is untrusted: check every field before it goes anywhere near the library.
function fromSharePayload(p) {
  const bad = msg => { throw new Error('This share link is damaged or invalid (' + msg + ').'); };
  if (!p || typeof p !== 'object' || p.v !== 1 || !Array.isArray(p.q)) bad('format');
  if (!p.q.length) bad('no questions');
  if (p.q.length > SHARE_MAX_QUESTIONS) bad(`more than ${SHARE_MAX_QUESTIONS} questions`);
  const str = (s, max = SHARE_MAX_TEXT) => typeof s === 'string' && s.length <= max;
  const title = str(p.t, 200) && p.t.trim() ? p.t.trim() : 'Shared quiz';
  const questions = p.q.map((row, i) => {
    if (!Array.isArray(row)) bad(`question ${i + 1}`);
    const [q, options, answer, explanation] = row;
    if (!str(q) || !q.trim()) bad(`question ${i + 1} text`);
    if (!Array.isArray(options) || options.length < 2 || options.length > SHARE_MAX_OPTIONS || !options.every(o => str(o))) bad(`question ${i + 1} options`);
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) bad(`question ${i + 1} answer`);
    if (explanation !== undefined && !str(explanation)) bad(`question ${i + 1} explanation`);
    return { q, options, answer, explanation: explanation || '' };
  });
  return { title, questions };
}

function checkShareable(quiz) {
  if (quiz.questions.length > SHARE_MAX_QUESTIONS) {
    return `Shared quizzes can have at most ${SHARE_MAX_QUESTIONS} questions. This one has ${quiz.questions.length}.`;
  }
  const q = quiz.questions.find(x => x.options.length > SHARE_MAX_OPTIONS || [x.q, x.explanation, ...x.options].some(s => (s || '').length > SHARE_MAX_TEXT));
  if (q) return `A question is too long to share: "${q.q.slice(0, 50)}…". Questions, options and explanations can each be up to ${SHARE_MAX_TEXT} characters, with up to ${SHARE_MAX_OPTIONS} options.`;
  return null;
}

/* ---------------------------- Encoding ---------------------------- */
const b64url = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64url = str => {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};
async function pipeBytes(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

// "z" prefix = deflate-compressed JSON, "j" = plain JSON (browsers without CompressionStream).
async function encodeShare(payload) {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream === 'function') return 'z' + b64url(await pipeBytes(json, new CompressionStream('deflate-raw')));
  return 'j' + b64url(json);
}
async function decodeShare(code) {
  let bytes = unb64url(code.slice(1));
  if (code[0] === 'z') {
    if (typeof DecompressionStream !== 'function') throw new Error('This browser is too old to open compressed share links.');
    // Cap the decompressed size so a malicious link can't eat memory.
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const chunks = []; let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > 4 * 1024 * 1024) { reader.cancel(); throw new Error('This share link is too large.'); }
      chunks.push(value);
    }
    bytes = new Uint8Array(total);
    let o = 0; for (const c of chunks) { bytes.set(c, o); o += c.length; }
  } else if (code[0] !== 'j') {
    throw new Error('This share link is damaged or invalid.');
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Cheap stable fingerprint (FNV-1a) so saving the same shared quiz twice is detected.
function fingerprint(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + str.length.toString(36);
}

const baseUrl = () => location.origin + location.pathname;

/* ---------------------------- Share dialog ---------------------------- */
function modal(html) {
  let dlg = document.getElementById('modalDlg');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'modalDlg';
    dlg.className = 'card auth';
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    document.body.appendChild(dlg);
  }
  dlg.innerHTML = `<button type="button" class="btn ghost sm icon close" onclick="this.closest('dialog').close()" aria-label="Close">${I.x}</button>` + html;
  if (!dlg.open) dlg.showModal();
  return dlg;
}

async function shareQuiz(id) {
  const quiz = store.quizzes[id];
  const problem = checkShareable(quiz);
  if (problem) {
    modal(`<h2>Can't share this quiz</h2><p class="muted">${esc(problem)}</p>
      <button class="btn primary" onclick="this.closest('dialog').close()">OK</button>`);
    return;
  }
  const dlg = modal(`<h2>Share quiz</h2>
    <p class="muted"><b style="color:var(--ink)">${esc(quiz.title)}</b> · ${quiz.questions.length} question${quiz.questions.length === 1 ? '' : 's'}</p>
    <div id="shareBody"><p class="muted">Creating link…</p></div>`);

  const payload = toSharePayload(quiz);
  let link, kind, note = '';
  if (canShortLink()) {
    try {
      const id = await ensureShortLink(quiz);
      link = baseUrl() + '#s=' + id; kind = 'short';
    } catch (e) {
      note = `Couldn't make a short link (${esc(e.message || 'server error')}), so here's a full one instead.`;
    }
  }
  if (!link) {
    link = baseUrl() + '#q=' + await encodeShare(payload);
    kind = 'full';
    if (!quiz.sharedFull) { quiz.sharedFull = true; save(); } // so the editor can warn that sent full links won't change
  }
  if (!dlg.open) return;

  const hint = kind === 'short'
    ? 'Short link, saved on this server. Links nobody opens for 180 days are removed.'
    : `The whole quiz is packed into the link itself, so nothing is stored anywhere.${link.length > LONG_LINK_WARN ? ` It's a long link (${Math.round(link.length / 1000)}k characters), and some chat apps may cut it off.` : ''}${typeof serverAvailable !== 'undefined' && serverAvailable && !account ? ' Sign in to get a short link instead.' : ''}`;
  document.getElementById('shareBody').innerHTML = `
    <p class="muted" style="margin-top:-6px">Anyone with the link can take this quiz and save their own copy. Your answers and scores aren't shared.</p>
    <div class="share-link">
      <input id="shareLink" readonly value="${esc(link)}" onclick="this.select()">
      <button class="btn accent" id="shareCopy" onclick="copyShareLink()">${I.paste} Copy</button>
    </div>
    ${note ? `<p class="share-note bad">${note}</p>` : ''}
    <p class="share-note">${hint}</p>
    ${kind === 'short' ? `<label class="switch row-switch publish-row"><span><b>List in Discover</b><small>Anyone can find this quiz by searching. Edits you save show up there too.</small></span>
      <input type="checkbox" ${quiz.isPublic ? 'checked' : ''} onchange="setPublic('${id}', this.checked, this)"><span class="tr"></span></label>`
      : typeof serverAvailable !== 'undefined' && serverAvailable && !account ? '<p class="share-note">Sign in to list quizzes in Discover, the public quiz search.</p>' : ''}`;
  document.getElementById('shareLink').select();
}

/* ---------------------------- Short links that follow edits ---------------------------- */
const canShortLink = () => typeof serverAvailable !== 'undefined' && serverAvailable && !!account;

// The quiz remembers its short link (quiz.shareId), so sharing again, or saving an edit,
// updates that link's content instead of making a new one. Returns the link id.
async function ensureShortLink(quiz, previousPayload) {
  const payload = toSharePayload(quiz);
  if (!quiz.shareId) {
    // Links made before quizzes remembered them: find one by the content it was made from.
    for (const p of [previousPayload, payload]) {
      if (!p) continue;
      const r = await api('POST', '/api/shares/lookup', { quiz: p });
      if (r.ok) { rememberShare(quiz, r.data.id, r.data.public); break; }
    }
  }
  if (quiz.shareId) {
    const r = await api('PUT', '/api/shares/' + quiz.shareId, { quiz: payload });
    if (r.ok) { rememberShare(quiz, quiz.shareId, r.data.public); return quiz.shareId; }
    // A bare "Not found." is the API's unknown-route reply: the server predates editable links.
    // Keep the link we have rather than treating it as expired and making a new one.
    if (r.status === 404 && r.data.error === 'Not found.') throw new Error("the server is running an older version of Quiza and needs a restart");
    if (r.status !== 404 && r.status !== 403) throw new Error(r.data.error || 'HTTP ' + r.status);
    rememberShare(quiz, null, false); // expired, or not ours: make a fresh one below
  }
  const r = await api('POST', '/api/shares', { quiz: payload });
  if (!r.ok) throw new Error(r.data.error);
  rememberShare(quiz, r.data.id, false);
  return r.data.id;
}

function rememberShare(quiz, id, isPublic) {
  if (quiz.shareId === (id || undefined) && !!quiz.isPublic === !!isPublic) return;
  if (id) quiz.shareId = id; else delete quiz.shareId;
  if (isPublic) quiz.isPublic = true; else delete quiz.isPublic;
  quiz.updated = Date.now();
  save();
}

async function setPublic(quizId, on, input) {
  const quiz = store.quizzes[quizId];
  input.disabled = true;
  try {
    const r = await api('PUT', `/api/shares/${quiz.shareId}/public`, { public: on });
    if (r.status === 404 && r.data.error === 'Not found.') throw new Error('the server is running an older version of Quiza and needs a restart');
    if (!r.ok) throw new Error(r.data.error || 'HTTP ' + r.status);
    rememberShare(quiz, quiz.shareId, on);
    toast(on ? 'Listed in Discover. Anyone can find it by searching.' : 'Removed from Discover. The link still works.');
    if (!activeId && !editingId) renderGrid();
  } catch (e) {
    input.checked = !on;
    toast("Couldn't change that: " + e.message, true);
  } finally {
    input.disabled = false;
  }
}

async function copyShareLink() {
  const input = document.getElementById('shareLink');
  try { await navigator.clipboard.writeText(input.value); }
  catch (e) { input.select(); document.execCommand('copy'); }
  const btn = document.getElementById('shareCopy');
  btn.innerHTML = `${I.check} Copied`;
  setTimeout(() => { if (btn.isConnected) btn.innerHTML = `${I.paste} Copy`; }, 2000);
}

/* ---------------------------- Opening a link ---------------------------- */
let pendingShare = null;
let openedFromDiscover = false; // counts the open toward the quiz's popularity in Discover

async function openShareFromHash() {
  const m = location.hash.match(/^#([qs])=([A-Za-z0-9_-]+)$/);
  if (!m) return false;
  activeId = null;
  document.onkeydown = null;
  app.innerHTML = `<div class="card share-view"><p class="muted">Opening shared quiz…</p></div>`;
  try {
    let quiz, key;
    if (m[1] === 's') {
      const res = await fetch('/api/shares/' + m[2] + (openedFromDiscover ? '?from=discover' : '')).catch(() => null);
      openedFromDiscover = false;
      if (!res || res.status === 404) throw new Error(res ? 'This share link has expired or doesn\'t exist.' : 'Short links only work on the Quiza server.');
      if (!res.ok) throw new Error('Couldn\'t load the shared quiz. Try again later.');
      quiz = fromSharePayload((await res.json()).quiz);
      key = 's:' + m[2];
    } else {
      let payload;
      try { payload = await decodeShare(m[2]); }
      catch (e) {
        throw new Error(/too (large|old)/.test(e.message) ? e.message
          : "This link is damaged or incomplete. It may have been cut off when it was sent, so ask for it again.");
      }
      quiz = fromSharePayload(payload);
      key = 'q:' + fingerprint(m[2]);
    }
    pendingShare = { quiz, key };
    renderSharePreview();
  } catch (e) {
    app.innerHTML = `<div class="card share-view">
      <h2>Couldn't open this quiz</h2>
      <p class="muted">${esc(e.message || 'The link is damaged or invalid.')}</p>
      <button class="btn primary" onclick="leaveShare()">Go to my quizzes</button>
    </div>`;
  }
  return true;
}

function savedCopyOf(key) {
  return Object.values(store.quizzes).find(q => q.shareKey === key);
}

function renderSharePreview() {
  const { quiz, key } = pendingShare;
  const existing = savedCopyOf(key);
  const sample = quiz.questions.slice(0, 3);
  app.innerHTML = `
    <div class="card share-view">
      <span class="tag prog">Shared quiz</span>
      <h2>${esc(quiz.title)}</h2>
      <p class="muted">${quiz.questions.length} multiple-choice question${quiz.questions.length === 1 ? '' : 's'}</p>
      <ol class="share-sample">
        ${sample.map(q => `<li>${esc(q.q.length > 140 ? q.q.slice(0, 140) + '…' : q.q)}</li>`).join('')}
        ${quiz.questions.length > 3 ? `<li class="more">and ${quiz.questions.length - 3} more</li>` : ''}
      </ol>
      <div class="row">
        ${existing
          ? `<button class="btn accent" onclick="openSavedShare('${existing.id}')">Open your saved copy</button>
             <button class="btn" onclick="saveShare(true)">Save another copy</button>`
          : `<button class="btn accent" onclick="saveShare()">Save to my quizzes &amp; start</button>`}
        <span class="spacer"></span>
        <button class="btn ghost" onclick="leaveShare()">Not now</button>
      </div>
      ${existing ? '<p class="share-note">You already saved this quiz, so your progress is in that copy.</p>' : ''}
    </div>`;
}

function saveShare(force) {
  const { quiz, key } = pendingShare;
  if (!force) { const ex = savedCopyOf(key); if (ex) return openSavedShare(ex.id); }
  const id = uid();
  store.quizzes[id] = { id, title: quiz.title, questions: quiz.questions, created: Date.now(), source: 'shared link', shareKey: key };
  store.progress[id] = freshProgress(quiz.questions.length);
  save();
  openSavedShare(id);
  toast('Saved to your quizzes.');
}

function clearShareHash() {
  pendingShare = null;
  history.replaceState(null, '', location.pathname + location.search);
}
function openSavedShare(id) { clearShareHash(); openQuiz(id); }
function leaveShare() { clearShareHash(); showLibrary(); }

window.addEventListener('hashchange', () => { openShareFromHash(); });
openShareFromHash();
