/* Quiza app: storage, views and interaction. Parsers live in parse.js. */

/* ============================== Storage ============================== */
// Guests use GUEST_KEY. A signed-in account gets its own cached copy (see account.js),
// so signing out never mixes one person's quizzes with another's.
const GUEST_KEY = 'quiza.v1';
function safeJSON(s) { try { return JSON.parse(s); } catch (e) { return null; } }
// activity: { 'YYYY-MM-DD': questions answered that day }, for streaks and the heatmap.
function emptyStore() { return { quizzes: {}, progress: {}, deleted: {}, activity: {} }; }
const cachedAccount = safeJSON(localStorage.getItem('quiza.account'));
let storeKey = cachedAccount ? 'quiza.u.' + cachedAccount.id : GUEST_KEY;
let store = loadStore(storeKey);
let settings = Object.assign(
  { instant: true, autoNext: true, showPct: false, timer: true, sound: false, theme: 'auto', goal: 20, confetti: true },
  safeJSON(localStorage.getItem('quiza.settings')));

function loadStore(key) {
  const s = safeJSON(localStorage.getItem(key));
  if (!s || !s.quizzes || !s.progress) return emptyStore();
  s.deleted = s.deleted || {};
  s.activity = s.activity || {};
  return s;
}

function applyTheme() {
  if (settings.theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = settings.theme;
}
applyTheme();
function writeStore() {
  try { localStorage.setItem(storeKey, JSON.stringify(store)); }
  catch (e) { toast('Could not save progress (storage may be full): ' + e.message, true); }
}
function save() {
  writeStore();
  if (typeof onStoreSaved === 'function') onStoreSaved(); // account sync, if signed in
}
const saveSettings = () => localStorage.setItem('quiza.settings', JSON.stringify(settings));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffleArr = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ============================== Icons ============================== */
const I = {
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3m0 0L7 8m5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>',
  paste: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>',
  restart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4m0 0h13l-2 4 2 4H4"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1Z"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-5-5m5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>',
  auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor"/></svg>',
  bulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2Z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  dice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
  scissors: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>',
  keyboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>',
};

function ring(pct, size = 52, stroke = 5, label) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle class="bg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>
    <circle class="fg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, pct / 100))}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="50%" text-anchor="middle" dominant-baseline="central">${label ?? Math.round(pct) + '%'}</text>
  </svg>`;
}

let toastTimer;
function toast(text, err) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.className = 'toast' + (err ? ' err' : ''), err ? 6000 : 3200);
}

/* ============================== Activity & streaks ============================== */
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function logActivity() { const k = dayKey(); store.activity[k] = (store.activity[k] || 0) + 1; }
function dayStreak() {
  const d = new Date();
  if (!store.activity[dayKey(d)]) d.setDate(d.getDate() - 1); // today doesn't break it until it's over
  let n = 0;
  while (store.activity[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function overallStats() {
  let answered = 0, correct = 0, finished = 0, mastered = 0;
  for (const id in store.quizzes) {
    const s = stats(id), p = store.progress[id];
    answered += s.answered; correct += s.correct;
    if (p.attempts.length) finished++;
    if (p.attempts.some(a => a.pct === 100)) mastered++;
  }
  const allTime = Object.values(store.activity).reduce((a, b) => a + b, 0);
  return { answered, correct, finished, mastered, allTime, today: store.activity[dayKey()] || 0, streak: dayStreak() };
}

// The last year as a GitHub-style grid, Monday at the top.
function heatmap() {
  const weeks = 53, end = new Date(), start = new Date();
  start.setDate(start.getDate() - (weeks - 1) * 7);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7); // back to Monday
  const max = Math.max(4, ...Object.values(store.activity));
  let cells = '';
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const n = store.activity[dayKey(d)] || 0;
    const lvl = n ? Math.min(4, Math.ceil(n / max * 4)) : 0;
    cells += `<i class="l${lvl}" title="${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${n} answered"></i>`;
  }
  return `<div class="heat">${cells}</div>`;
}

const fmtTime = ms => { const s = Math.round(ms / 1000); return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// Stable per-quiz color from its id, used for the card stripe.
const hueOf = str => { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

/* ============================== Sound & confetti ============================== */
let audioCtx;
function blip(good) {
  if (!settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = good ? [660, 880] : [220, 180];
    notes.forEach((f, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + i * 0.09;
      o.type = good ? 'sine' : 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + 0.2);
    });
  } catch (e) {}
}

function confetti(amount = 140) {
  if (!settings.confetti || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  c.className = 'confetti';
  document.body.appendChild(c);
  const ctx = c.getContext('2d'), dpr = devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr; ctx.scale(dpr, dpr);
  const colors = ['#4b3fd6', '#8f85ff', '#1e8e52', '#f5a524', '#e5484d', '#3e9bf5'];
  const bits = Array.from({ length: amount }, () => ({
    x: innerWidth / 2 + (Math.random() - .5) * 120, y: innerHeight * .35,
    vx: (Math.random() - .5) * 14, vy: -Math.random() * 13 - 4,
    r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3,
    w: 6 + Math.random() * 6, h: 4 + Math.random() * 4, c: colors[Math.floor(Math.random() * colors.length)],
  }));
  let frame = 0;
  (function tick() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const b of bits) {
      b.vy += .32; b.vx *= .99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r);
      ctx.fillStyle = b.c; ctx.globalAlpha = Math.max(0, 1 - frame / 160);
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
    }
    if (++frame < 160) requestAnimationFrame(tick); else c.remove();
  })();
}

/* ============================== Settings ============================== */
function cycleTheme() {
  settings.theme = { auto: 'light', light: 'dark', dark: 'auto' }[settings.theme] || 'auto';
  saveSettings(); applyTheme(); renderThemeBtn();
  toast({ auto: 'Theme follows your system', light: 'Light theme', dark: 'Dark theme' }[settings.theme]);
}
function renderThemeBtn() {
  const b = document.getElementById('themeBtn');
  if (b) { b.innerHTML = I[settings.theme === 'light' ? 'sun' : settings.theme === 'dark' ? 'moon' : 'auto']; b.title = 'Theme: ' + settings.theme; }
}

function openSettings() {
  const sw = (key, label, hint) => `<label class="switch row-switch"><span><b>${label}</b><small>${hint}</small></span>
    <input type="checkbox" ${settings[key] ? 'checked' : ''} onchange="settings['${key}']=this.checked;saveSettings();settingsChanged()"><span class="tr"></span></label>`;
  modal(`<h2>Settings</h2>
    <p class="muted">Saved in this browser.</p>
    <div class="settings">
      ${sw('instant', 'Instant feedback', 'Show the answer as soon as you pick one.')}
      ${sw('autoNext', 'Skip ahead when right', 'With instant feedback, jump to the next question after a correct answer.')}
      ${sw('showPct', 'Running score', 'Show your percentage while you work.')}
      ${sw('timer', 'Timer', 'Track how long each attempt takes.')}
      ${sw('sound', 'Sounds', 'A soft chime for right and wrong answers.')}
      ${sw('confetti', 'Celebrations', 'Confetti for great scores.')}
      <label class="row-switch"><span><b>Daily goal</b><small>Questions to answer each day.</small></span>
        <select onchange="settings.goal=+this.value;saveSettings();settingsChanged()">
          ${[5, 10, 20, 30, 50, 100].map(n => `<option ${settings.goal === n ? 'selected' : ''}>${n}</option>`).join('')}
        </select></label>
      <div class="row-switch"><span><b>Theme</b><small>Light, dark, or follow your system.</small></span>
        <div class="seg">${['auto', 'light', 'dark'].map(t => `<button class="${settings.theme === t ? 'on' : ''}" onclick="settings.theme='${t}';saveSettings();applyTheme();renderThemeBtn();openSettings()">${I[t === 'light' ? 'sun' : t === 'dark' ? 'moon' : 'auto']}${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
      </div>
    </div>`);
}
function settingsChanged() { if (activeId || document.getElementById('dash')) rerender(); }

function showShortcuts() {
  const k = (keys, what) => `<div class="sc"><span>${keys.map(x => `<kbd>${x}</kbd>`).join(' ')}</span>${what}</div>`;
  modal(`<h2>Keyboard shortcuts</h2>
    <div class="shortcuts">
      ${k(['A', '–', 'D'], 'Pick an answer')}
      ${k(['1', '–', '4'], 'Pick an answer')}
      ${k(['←', '→'], 'Previous / next question')}
      ${k(['Enter'], 'Next, or finish on the last question')}
      ${k(['F'], 'Flag the question for review')}
      ${k(['H'], 'Use a 50/50 hint')}
      ${k(['Esc'], 'Back to the library')}
      ${k(['/'], 'Search the library')}
      ${k(['?'], 'Show this list')}
    </div>`);
}

/* ============================== Import ============================== */
// sources: [{ name, text, title? }]
function importSources(sources) {
  const results = [];
  for (const src of sources) {
    try {
      const parsed = parseFile(src.name, src.text);
      const id = uid();
      const title = (src.title || '').trim() || parsed.title || src.fallbackTitle || src.name.replace(/\.[^.]+$/, '');
      store.quizzes[id] = { id, title, questions: parsed.questions, created: Date.now(), source: src.name };
      store.progress[id] = freshProgress(parsed.questions.length);
      let line = `✓ ${title}: ${parsed.questions.length} question${parsed.questions.length === 1 ? '' : 's'} imported`;
      if (parsed.warnings && parsed.warnings.length) line += `\n  ⚠ ${parsed.warnings.length} skipped:\n  ` + parsed.warnings.slice(0, 5).join('\n  ');
      results.push({ ok: true, line, id });
    } catch (e) {
      results.push({ ok: false, line: `✗ ${src.name}: ${e.message}` });
    }
  }
  save();
  return results;
}

async function importFiles(files) {
  const sources = await Promise.all(files.map(async f => ({ name: f.name, text: await f.text() })));
  const results = importSources(sources);
  showLibrary();
  showImportMsg(results);
}

function pastedTitle() {
  return 'Pasted quiz · ' + new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function importPastedText(text, title) {
  if (!text || !text.trim()) { toast('Nothing to import: the text is empty.', true); return false; }
  const results = importSources([{ name: 'pasted text', text, title, fallbackTitle: pastedTitle() }]);
  showLibrary(results.every(r => r.ok) ? 'file' : 'paste');
  if (!results.every(r => r.ok)) { const ta = document.getElementById('pasteText'); if (ta) ta.value = text; }
  showImportMsg(results);
  return results.every(r => r.ok);
}

function showImportMsg(results) {
  const el = document.getElementById('importMsg');
  if (!el) return;
  el.textContent = results.map(r => r.line).join('\n');
  el.className = 'msg ' + (results.every(r => r.ok) ? 'ok' : 'err');
  const ok = results.filter(r => r.ok);
  if (ok.length === 1 && results.length === 1) {
    el.innerHTML = esc(el.textContent) + ` · <a href="#" onclick="openQuiz('${ok[0].id}');return false">Start now →</a>`;
  }
}

async function pasteFromClipboard() {
  const ta = document.getElementById('pasteText');
  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) { toast('Your clipboard is empty.', true); return; }
    ta.value = text;
    ta.focus();
  } catch (e) {
    ta.focus();
    toast('Clipboard access was blocked. Click the box and press Ctrl+V instead.', true);
  }
}

function freshProgress(n, order) {
  return { order: order || [...Array(n).keys()], answers: {}, pos: 0, finished: false, updated: Date.now(), attempts: [] };
}

/* ============================== AI prompt ============================== */
const AI_PROMPT = `You are an expert teacher writing a multiple-choice practice quiz. Your reply will be imported by a program, so it must be valid JSON in exactly this shape:

{
  "title": "Short quiz title",
  "questions": [
    {
      "question": "Question text goes here?",
      "options": ["First option", "Second option", "Third option", "Fourth option"],
      "answer": "B",
      "explanation": "One or two sentences on why B is right and why the most tempting wrong option is wrong."
    }
  ]
}

JSON RULES
- Reply with the JSON only: no text before or after it, no markdown, no code fences.
- Use double quotes for every key and string, and escape any double quotes inside text as \\".
- No trailing commas and no comments.
- "options" holds exactly 4 strings, without "A)" or "B." labels in front.
- "answer" is the letter of the correct option: "A", "B", "C" or "D".
- Every question has an "explanation".

QUIZ RULES
- Exactly one option is correct.
- Spread the correct letters evenly across A, B, C and D. Don't favor one letter.
- Make the wrong options plausible: use common mistakes and misconceptions, not obviously silly answers.
- Keep the options similar in length and style, so the right one doesn't stand out.
- The correct answer must NOT usually be the longest or most detailed option. AI-written quizzes often make it so, which gives the answer away. Across the quiz, the correct option should be the longest no more often than any other option. Often make a wrong option the longest, or make the correct one short and plain.
- Before replying, check each question: if the correct option is clearly the longest or the most precisely worded, rewrite the options to fix it.
- Avoid "All of the above", "None of the above" and trick wording.
- Mix question types: recall facts, understand concepts, apply ideas to short scenarios, and spot errors.
- Order the questions from easier to harder.

MY QUIZ
Topic: [WRITE YOUR TOPIC HERE, e.g. "Year 10 biology: cell structure and transport"]
Number of questions: [e.g. 20]
Difficulty: [beginner / intermediate / advanced]
Extra notes (optional): [e.g. focus on chapter 3, include calculations, exam board, use these notes: ...]`;

async function copyPrompt() {
  const btn = document.getElementById('copyPromptBtn');
  try {
    await navigator.clipboard.writeText(AI_PROMPT);
  } catch (e) {
    // Fallback: select the text so the user can copy it themselves.
    const r = document.createRange(); r.selectNodeContents(document.getElementById('aiPrompt'));
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    toast('Press Ctrl+C to copy the selected prompt.');
    return;
  }
  btn.innerHTML = `${I.check} Copied`;
  toast('Prompt copied. Paste it into your AI chat.');
  setTimeout(() => { btn.innerHTML = `${I.paste} Copy prompt`; }, 2000);
}

/* ============================== Library ============================== */
const app = document.getElementById('app');
let activeId = null;
let editingId = null; // quiz open in the editor (edit.js)
let importTab = 'file';

function stats(id) {
  const quiz = store.quizzes[id], p = store.progress[id];
  let answered = 0, correct = 0;
  p.order.forEach(i => {
    if (p.answers[i] !== undefined) { answered++; if (p.answers[i] === quiz.questions[i].answer) correct++; }
  });
  return { answered, correct, total: p.order.length };
}

function headerStats() {
  const n = Object.keys(store.quizzes).length;
  let ans = 0;
  for (const id in store.quizzes) ans += stats(id).answered;
  document.getElementById('hdrStats').textContent = n ? `${n} quiz${n === 1 ? '' : 'zes'} · ${ans} answered` : 'No quizzes yet';
}

function showLibrary(tab) {
  stopTimer(); // before clearing activeId, so the time spent is saved to that quiz
  activeId = null;
  editingId = null;
  if (tab) importTab = tab;
  document.onkeydown = null;
  const ids = Object.keys(store.quizzes);
  const o = overallStats();
  const goalPct = Math.min(100, o.today / settings.goal * 100);
  const greet = (h => h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')(new Date().getHours());
  app.innerHTML = `
    <section class="hero">
      ${ids.length || o.allTime ? `<div class="eyebrow-pill">${greet}${o.streak ? ` · <b>${o.streak}-day streak</b> 🔥` : ''}</div>` : ''}
      <h1>Practice anything,<br><em>one question</em> at a time.</h1>
      <p>Bring your own multiple-choice questions as a file or pasted text. Your answers and scores save as you go, so you can stop and pick up later.</p>
    </section>

    ${ids.length || o.allTime ? `
    <div class="dash" id="dash">
      <div class="card tile goal">
        ${ring(goalPct, 64, 6, o.today >= settings.goal ? '✓' : `${o.today}`)}
        <div><b>${o.today >= settings.goal ? 'Goal reached' : `${settings.goal - o.today} to go`}</b><span>Daily goal · ${settings.goal}</span></div>
      </div>
      <div class="card tile"><div class="big">${o.streak}<small>${o.streak === 1 ? 'day' : 'days'}</small></div><span>Current streak</span></div>
      <div class="card tile"><div class="big">${o.answered ? Math.round(o.correct / o.answered * 100) : 0}<small>%</small></div><span>Accuracy now</span></div>
      <div class="card tile"><div class="big">${o.mastered}<small>/ ${ids.length}</small></div><span>Quizzes aced</span></div>
      <div class="card tile wide">
        <div class="heat-head"><span>Activity</span><span class="muted">${o.allTime} answered all time</span></div>
        ${heatmap()}
      </div>
    </div>` : ''}

    <div class="card import">
      <div class="tabs" role="tablist">
        <button class="tab ${importTab === 'file' ? 'on' : ''}" onclick="switchTab('file')">${I.upload} Upload file</button>
        <button class="tab ${importTab === 'paste' ? 'on' : ''}" onclick="switchTab('paste')">${I.paste} Paste text</button>
      </div>
      <div class="pane" id="paneFile" ${importTab === 'file' ? '' : 'hidden'}>
        <div class="drop" id="drop">
          <div class="ico">${I.upload}</div>
          <strong>Drop quiz files here</strong>
          <span>or click to browse · .json, .txt, .csv</span>
        </div>
        <div class="hint">Tip: press <kbd>Ctrl</kbd> + <kbd>V</kbd> anywhere on this page to import copied questions.</div>
      </div>
      <div class="pane" id="paneText" ${importTab === 'paste' ? '' : 'hidden'}>
        <input class="title" id="pasteTitle" placeholder="Quiz title (optional)" autocomplete="off">
        <textarea class="paste" id="pasteText" spellcheck="false" placeholder="1. What is the capital of France?
A) Berlin
B) Paris
C) Madrid
Answer: B

Plain text, JSON or CSV all work."></textarea>
        <div class="row" style="margin-top:10px">
          <button class="btn" onclick="pasteFromClipboard()">${I.paste} Paste from clipboard</button>
          <span class="spacer"></span>
          <button class="btn ghost sm" onclick="document.getElementById('pasteText').value='';document.getElementById('pasteTitle').value=''">Clear</button>
          <button class="btn accent" onclick="importPastedText(document.getElementById('pasteText').value, document.getElementById('pasteTitle').value)">Import questions</button>
        </div>
      </div>
      <div id="importMsg" class="msg"></div>
    </div>

    <div class="sec"><h2>Your quizzes</h2><span class="count">${ids.length || ''}</span>
      <span class="spacer"></span>
      ${ids.length > 1 ? `<button class="btn sm" onclick="openMix()" title="Practice random questions from several quizzes">${I.dice} Mix &amp; practice</button>` : ''}
    </div>
    ${ids.length ? `
      ${ids.length > 2 ? `<div class="toolbar">
        <label class="search">${I.search}<input id="libSearch" placeholder="Search quizzes and questions" value="${esc(lib.q)}" oninput="lib.q=this.value;renderGrid()" autocomplete="off"><kbd>/</kbd></label>
        <div class="chips">${[['all', 'All'], ['star', 'Starred'], ['new', 'New'], ['prog', 'In progress'], ['done', 'Finished']].map(([k, l]) =>
          `<button class="chip ${lib.filter === k ? 'on' : ''}" onclick="lib.filter='${k}';document.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on',c===this));renderGrid()">${l}</button>`).join('')}</div>
        <select class="sort" onchange="lib.sort=this.value;renderGrid()">
          ${[['recent', 'Recent'], ['az', 'A–Z'], ['best', 'Best score'], ['worst', 'Needs work'], ['size', 'Most questions']].map(([k, l]) => `<option value="${k}" ${lib.sort === k ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>` : ''}
      <div class="grid" id="grid"></div>` : `
      <div class="card empty">
        <strong>No quizzes yet</strong>
        Upload or paste some questions above, or <a href="#" onclick="loadSample();return false">try a sample quiz</a>.
      </div>`}

    <div id="discover"></div>

    <div class="sec"><h2>Make a quiz with AI</h2></div>
    <div class="card aiprompt">
      <p>Copy this prompt into ChatGPT, Claude, Gemini or any other AI chat. Replace the placeholders at the bottom with your topic, then paste the reply into the <a href="#" onclick="switchTab('paste');window.scrollTo({top:0,behavior:'smooth'});return false">Paste text</a> box.</p>
      <div class="prompt-wrap">
        <pre class="prompt" id="aiPrompt">${esc(AI_PROMPT).replace(/\[[A-Za-z][^\]\n]*\]/g, m => `<mark>${m}</mark>`)}</pre>
        <button class="btn sm copy" id="copyPromptBtn" onclick="copyPrompt()">${I.paste} Copy prompt</button>
      </div>
    </div>

    <div class="sec"><h2>File formats</h2></div>
    <div class="card formats">
      <details>
        <summary>Plain text <span class="tag">.txt</span></summary>
        <p>One question per block, with a blank line between blocks. Mark the right option with <code>*</code> or an <code>Answer:</code> line (a letter, a number, or the option text). <code>Explanation:</code> is optional, and a first line <code># Title</code> names the quiz.</p>
<pre># Geography Basics

1. What is the capital of France?
A) Berlin
B) Paris
C) Madrid
D) Rome
Answer: B
Explanation: Paris has been the capital since 987.

Q: Which ocean is the largest?
A. Atlantic
*B. Pacific
C. Indian</pre>
      </details>
      <details>
        <summary>JSON <span class="tag">.json</span></summary>
        <p>An array of questions, or <code>{"title": …, "questions": […]}</code>. <code>answer</code> can be a 0-based index, a letter, or the exact option text.</p>
<pre>{
  "title": "Geography Basics",
  "questions": [
    {
      "question": "What is the capital of France?",
      "options": ["Berlin", "Paris", "Madrid", "Rome"],
      "answer": 1,
      "explanation": "Paris has been the capital since 987."
    },
    {
      "question": "Which ocean is the largest?",
      "options": ["Atlantic", "Pacific", "Indian"],
      "answer": "B"
    }
  ]
}</pre>
      </details>
      <details>
        <summary>Spreadsheet <span class="tag">.csv</span></summary>
        <p>Each row: question, options…, answer (a letter, a 1-based number, or the option text). The header row is optional; if it ends in <code>explanation</code>, the last column is read as one.</p>
<pre>question,a,b,c,d,answer,explanation
What is the capital of France?,Berlin,Paris,Madrid,Rome,B,Since 987
Which ocean is the largest?,Atlantic,Pacific,Indian,,B,</pre>
      </details>
    </div>

    <div class="row footer">
      <span>${typeof account !== 'undefined' && account ? `Synced to your account (${esc(account.email)}).` : 'Everything stays in this browser.'}</span><span class="spacer"></span>
      <button class="btn ghost sm" onclick="exportData()">Back up progress</button>
      <button class="btn ghost sm" onclick="document.getElementById('restoreInput').click()">Restore backup</button>
      <input type="file" id="restoreInput" accept=".json" hidden onchange="restoreData(this.files[0]); this.value=''">
    </div>`;

  const drop = document.getElementById('drop');
  const input = document.getElementById('fileInput');
  drop.onclick = () => input.click();
  input.onchange = () => { if (input.files.length) importFiles([...input.files]); input.value = ''; };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); importFiles([...e.dataTransfer.files]); };
  if (ids.length) renderGrid();
  const heat = app.querySelector('.heat');
  if (heat) heat.scrollLeft = heat.scrollWidth; // on narrow screens, show the most recent weeks
  if (typeof renderDiscover === 'function') renderDiscover();
  headerStats();
  window.scrollTo(0, 0);
  document.onkeydown = e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.key === '/') { const s = document.getElementById('libSearch'); if (s) { e.preventDefault(); s.focus(); } }
    else if (e.key === '?') showShortcuts();
  };
}

const lib = { q: '', filter: 'all', sort: 'recent' };
const bestPct = id => { const a = store.progress[id].attempts; return a.length ? Math.max(...a.map(x => x.pct)) : null; };

function renderGrid() {
  const el = document.getElementById('grid');
  if (!el) return;
  const q = lib.q.trim().toLowerCase();
  let ids = Object.keys(store.quizzes).filter(id => {
    const qz = store.quizzes[id], p = store.progress[id], s = stats(id);
    if (lib.filter === 'star' && !qz.starred) return false;
    if (lib.filter === 'new' && (s.answered || p.attempts.length)) return false;
    if (lib.filter === 'prog' && (!s.answered || p.finished)) return false;
    if (lib.filter === 'done' && !p.finished) return false;
    return !q || qz.title.toLowerCase().includes(q) || qz.questions.some(x => x.q.toLowerCase().includes(q));
  });
  const by = {
    recent: (a, b) => (store.progress[b]?.updated || 0) - (store.progress[a]?.updated || 0),
    az: (a, b) => store.quizzes[a].title.localeCompare(store.quizzes[b].title, undefined, { numeric: true }),
    best: (a, b) => (bestPct(b) ?? -1) - (bestPct(a) ?? -1),
    worst: (a, b) => (bestPct(a) ?? 101) - (bestPct(b) ?? 101),
    size: (a, b) => store.quizzes[b].questions.length - store.quizzes[a].questions.length,
  }[lib.sort];
  ids.sort((a, b) => (!!store.quizzes[b].starred - !!store.quizzes[a].starred) || by(a, b));
  el.innerHTML = ids.length ? ids.map(quizCard).join('') : `<div class="card empty" style="grid-column:1/-1"><strong>No matches</strong>Try a different search or filter.</div>`;
}

function toggleCardMenu(btn) {
  const m = btn.nextElementSibling, open = m.hidden;
  closeCardMenus();
  m.hidden = !open;
}
function closeCardMenus() { document.querySelectorAll('.card-menu .menu').forEach(m => m.hidden = true); }
document.addEventListener('click', closeCardMenus);

function toggleStar(id) {
  const qz = store.quizzes[id];
  qz.starred = !qz.starred;
  qz.updated = Date.now();
  save(); renderGrid();
}

/* ============================== Mix practice ============================== */
function openMix() {
  const ids = Object.keys(store.quizzes);
  modal(`<h2>Mix &amp; practice</h2>
    <p class="muted">Build a new quiz from random questions across your library.</p>
    <form onsubmit="event.preventDefault(); makeMix()">
      <div class="mix-list">${ids.map(id => `<label class="check"><input type="checkbox" name="mixq" value="${id}" checked>
        <span>${esc(store.quizzes[id].title)}</span><small>${store.quizzes[id].questions.length}</small></label>`).join('')}</div>
      <label class="row-switch"><span><b>How many questions</b></span>
        <select id="mixN">${[10, 20, 30, 50].map(n => `<option ${n === 20 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" id="mixMissed"><span>Prefer questions I've gotten wrong</span></label>
      <div class="row" style="margin-top:16px"><span class="spacer"></span>
        <button type="button" class="btn ghost" onclick="this.closest('dialog').close()">Cancel</button>
        <button class="btn accent">${I.dice} Build quiz</button>
      </div>
    </form>`);
}

function makeMix() {
  const picked = [...document.querySelectorAll('input[name=mixq]:checked')].map(i => i.value);
  const n = +document.getElementById('mixN').value, missedFirst = document.getElementById('mixMissed').checked;
  let pool = [];
  for (const id of picked) {
    const p = store.progress[id], qs = store.quizzes[id].questions;
    qs.forEach((q, i) => pool.push({ q, missed: p.answers[i] !== undefined && p.answers[i] !== q.answer }));
  }
  if (!pool.length) { toast('Pick at least one quiz.', true); return; }
  pool = shuffleArr(pool);
  if (missedFirst) pool.sort((a, b) => b.missed - a.missed);
  const questions = pool.slice(0, n).map(x => x.q);
  const id = uid();
  store.quizzes[id] = { id, title: 'Mix · ' + new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), questions: shuffleArr(questions), created: Date.now(), source: 'mix' };
  store.progress[id] = freshProgress(questions.length);
  save();
  document.getElementById('modalDlg').close();
  openQuiz(id);
  toast(`Mixed ${questions.length} questions from ${picked.length} quiz${picked.length === 1 ? '' : 'zes'}.`);
}

/* ============================== Export as text ============================== */
function quizToText(quiz) {
  return `# ${quiz.title}\n\n` + quiz.questions.map((q, n) =>
    `${n + 1}. ${q.q}\n${q.options.map((o, i) => `${LETTERS[i]}) ${o}`).join('\n')}${q.answer >= 0 ? `\nAnswer: ${LETTERS[q.answer]}` : ''}${q.explanation ? `\nExplanation: ${q.explanation}` : ''}`
  ).join('\n\n') + '\n';
}
function downloadQuiz(id) {
  const quiz = store.quizzes[id];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([quizToText(quiz)], { type: 'text/plain' }));
  a.download = (quiz.title.replace(/[^\w\- ]+/g, '').trim() || 'quiz') + '.txt';
  a.click();
  URL.revokeObjectURL(a.href);
}

function switchTab(tab) {
  importTab = tab;
  document.querySelectorAll('.tab').forEach((b, i) => b.classList.toggle('on', (i === 0) === (tab === 'file')));
  document.getElementById('paneFile').hidden = tab !== 'file';
  document.getElementById('paneText').hidden = tab !== 'paste';
  if (tab === 'paste') document.getElementById('pasteText').focus();
}

function quizCard(id) {
  const qz = store.quizzes[id], p = store.progress[id], s = stats(id);
  const pct = s.total ? s.answered / s.total * 100 : 0;
  const best = bestPct(id);
  const status = p.finished ? '<span class="tag done">Finished</span>' : s.answered ? '<span class="tag prog">In progress</span>' : '<span class="tag">New</span>';
  const aced = p.attempts.some(a => a.pct === 100);
  const spark = p.attempts.slice(-8);
  return `<div class="card qcard" style="--h:${hueOf(id)}">
    <div class="head">
      <div style="flex:1;min-width:0">
        <h3>${esc(qz.title)}</h3>
        <div class="meta">${qz.questions.length} question${qz.questions.length === 1 ? '' : 's'}${best !== null ? ` · best ${best}%` : ''}${p.attempts.length ? ` · ${p.attempts.length} attempt${p.attempts.length === 1 ? '' : 's'}` : ''}</div>
      </div>
      <button class="star ${qz.starred ? 'on' : ''}" title="${qz.starred ? 'Unstar' : 'Star'}" onclick="toggleStar('${id}')">${I.star}</button>
    </div>
    <div class="qcard-mid">
      ${ring(pct, 48, 4.5)}
      <div class="row" style="gap:6px;flex:1">${status}${aced ? '<span class="tag aced">Aced</span>' : ''}${qz.isPublic ? '<span class="tag pub" title="Listed in Discover">Public</span>' : ''}${s.answered && !p.finished ? `<span class="meta">${s.answered}/${s.total} · ${s.correct} right</span>` : ''}</div>
      ${spark.length > 1 ? `<span class="history sm" title="Recent attempts">${spark.map(a => `<i style="height:${Math.max(4, a.pct / 100 * 22)}px" title="${a.pct}%"></i>`).join('')}</span>` : ''}
    </div>
    <div class="foot">
      <button class="btn primary sm" onclick="openQuiz('${id}')">${p.finished ? 'See results' : s.answered ? 'Resume' : 'Start'} ${I.next}</button>
      <span class="spacer"></span>
      <button class="btn ghost sm icon" title="Edit questions" onclick="editQuiz('${id}')">${I.pencil}</button>
      <button class="btn ghost sm icon" title="Share" onclick="shareQuiz('${id}')">${I.share}</button>
      <div class="menu-wrap card-menu">
        <button class="btn ghost sm icon" title="More" onclick="event.stopPropagation();toggleCardMenu(this)">${I.more}</button>
        <div class="menu" hidden>
          <button onclick="renameQuiz('${id}')">${I.pencil} Rename</button>
          <button onclick="openTrim('${id}')">${I.scissors} Trim questions</button>
          <button onclick="downloadQuiz('${id}')">${I.download} Download as text</button>
          <button onclick="restartQuiz('${id}', false)">${I.restart} Start over</button>
          <button class="danger" onclick="deleteQuiz('${id}')">${I.trash} Delete</button>
        </div>
      </div>
    </div>
  </div>`;
}

/* ============================== Trim ============================== */
// Remove questions from a quiz. Progress is keyed by question index, so it's remapped to the new positions.
let trimSel = null; // Set of question indexes marked for removal
function openTrim(id, keepSel) {
  const quiz = store.quizzes[id], p = store.progress[id];
  if (!keepSel) trimSel = new Set();
  const n = quiz.questions.length, removing = trimSel.size;
  const seen = new Map(); let dupes = 0;
  quiz.questions.forEach((q, i) => { const k = q.q.trim().toLowerCase(); if (seen.has(k)) dupes++; else seen.set(k, i); });
  const dlg = modal(`<h2>Trim quiz</h2>
    <p class="muted"><b style="color:var(--ink)">${esc(quiz.title)}</b> · tick the questions to remove.</p>
    <div class="trim-tools">
      <button class="btn sm" onclick="trimPick('${id}','none')">Select none</button>
      <button class="btn sm" onclick="trimPick('${id}','right')">Ones I got right</button>
      ${dupes ? `<button class="btn sm" onclick="trimPick('${id}','dupes')">${dupes} duplicate${dupes === 1 ? '' : 's'}</button>` : ''}
      <span class="spacer"></span>
      <label class="keep">Keep <input type="number" id="trimKeep" min="1" max="${n}" value="${Math.min(n, 20)}"> <button class="btn sm" onclick="trimPick('${id}','first')">first</button><button class="btn sm" onclick="trimPick('${id}','random')">random</button></label>
    </div>
    <div class="trim-list">
      ${quiz.questions.map((q, i) => {
        const a = p.answers[i], st = a === undefined ? '' : a === q.answer ? 'g' : 'b';
        return `<label class="trim-item ${trimSel.has(i) ? 'out' : ''}"><input type="checkbox" ${trimSel.has(i) ? 'checked' : ''} onchange="trimSel[this.checked?'add':'delete'](${i});this.parentNode.classList.toggle('out',this.checked);trimCount(${n})">
          <span class="n ${st}">${i + 1}</span><span class="t">${esc(q.q)}</span></label>`;
      }).join('')}
    </div>
    <div class="row" style="margin-top:16px">
      <span class="muted" id="trimCount"></span><span class="spacer"></span>
      <button class="btn ghost" onclick="this.closest('dialog').close()">Cancel</button>
      <button class="btn" onclick="applyTrim('${id}', true)" title="Keep the original and save a trimmed copy">Save as copy</button>
      <button class="btn accent" onclick="applyTrim('${id}')">${I.scissors} Remove</button>
    </div>`);
  dlg.classList.add('wide');
  trimCount(n);
}
function trimCount(n) {
  const el = document.getElementById('trimCount');
  if (el) el.textContent = trimSel.size ? `${trimSel.size} removed · ${n - trimSel.size} left` : `${n} questions`;
}
function trimPick(id, how) {
  const quiz = store.quizzes[id], p = store.progress[id], n = quiz.questions.length;
  const keep = Math.max(1, Math.min(n, +document.getElementById('trimKeep').value || n));
  trimSel = new Set();
  if (how === 'right') quiz.questions.forEach((q, i) => { if (p.answers[i] === q.answer) trimSel.add(i); });
  if (how === 'dupes') { const seen = new Set(); quiz.questions.forEach((q, i) => { const k = q.q.trim().toLowerCase(); if (seen.has(k)) trimSel.add(i); else seen.add(k); }); }
  if (how === 'first') for (let i = keep; i < n; i++) trimSel.add(i);
  if (how === 'random') shuffleArr([...Array(n).keys()]).slice(keep).forEach(i => trimSel.add(i));
  openTrim(id, true);
}
function applyTrim(id, asCopy) {
  const quiz = store.quizzes[id], old = store.progress[id];
  if (!trimSel.size && !asCopy) { document.getElementById('modalDlg').close(); return; }
  if (trimSel.size >= quiz.questions.length) { toast('A quiz needs at least one question.', true); return; }
  const map = new Map(); // old index -> new index
  const questions = quiz.questions.filter((q, i) => { if (trimSel.has(i)) return false; map.set(i, map.size); return true; });
  document.getElementById('modalDlg').close();
  if (asCopy) {
    const nid = uid();
    store.quizzes[nid] = { id: nid, title: quiz.title + ' (trimmed)', questions, created: Date.now(), source: 'trim' };
    store.progress[nid] = freshProgress(questions.length);
    save(); rerender();
    toast(`Saved a copy with ${questions.length} questions.`);
    return;
  }
  const remap = obj => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => map.has(+k)).map(([k, v]) => [map.get(+k), v]));
  const order = old.order.filter(i => map.has(i)).map(i => map.get(i));
  const pos = Math.min(order.length - 1, old.order.slice(0, old.pos).filter(i => map.has(i)).length);
  store.progress[id] = { ...old, order, pos: Math.max(0, pos), answers: remap(old.answers), flags: remap(old.flags), hints: remap(old.hints), updated: Date.now() };
  quiz.questions = questions;
  quiz.updated = Date.now();
  save(); rerender();
  toast(`Removed ${trimSel.size} question${trimSel.size === 1 ? '' : 's'}. ${questions.length} left.`);
}

function renameQuiz(id) {
  const quiz = store.quizzes[id];
  modal(`<h2>Rename quiz</h2>
    <form onsubmit="event.preventDefault(); saveRename('${id}')">
      <label>Name<input id="renameInput" maxlength="200" required value="${esc(quiz.title)}"></label>
      <div class="row"><span class="spacer"></span>
        <button type="button" class="btn ghost" onclick="this.closest('dialog').close()">Cancel</button>
        <button class="btn accent">Save</button>
      </div>
    </form>`);
  const input = document.getElementById('renameInput');
  input.focus(); input.select();
}

function saveRename(id) {
  const title = document.getElementById('renameInput').value.trim().slice(0, 200);
  if (!title) return;
  const quiz = store.quizzes[id];
  document.getElementById('modalDlg').close();
  if (!quiz || title === quiz.title) return;
  quiz.title = title;
  quiz.updated = Date.now(); // newest name wins when syncing between devices
  save();
  rerender();
}

function deleteQuiz(id) {
  if (!confirm(`Delete "${store.quizzes[id].title}" and its progress?`)) return;
  delete store.quizzes[id]; delete store.progress[id];
  store.deleted[id] = Date.now(); // tombstone so a sync doesn't bring it back
  save(); showLibrary();
}

function restartQuiz(id, shuffle, onlyWrong) {
  const quiz = store.quizzes[id], old = store.progress[id];
  let order = [...Array(quiz.questions.length).keys()];
  if (onlyWrong) order = old.order.filter(i => old.answers[i] !== quiz.questions[i].answer);
  if (shuffle) order = shuffleArr(order);
  store.progress[id] = { ...freshProgress(order.length, order), attempts: old.attempts };
  save();
  openQuiz(id);
}

/* ============================== Quiz ============================== */
function openQuiz(id) {
  activeId = id;
  store.progress[id].finished ? renderResults() : renderQuestion();
  window.scrollTo(0, 0);
}

// Time on a quiz accumulates in progress.elapsed while its question screen is open and visible.
let timerTick = null, timerFrom = 0;
function startTimer() {
  if (timerTick) return;
  timerFrom = Date.now();
  timerTick = setInterval(() => {
    const el = document.getElementById('clock');
    if (el && activeId) el.textContent = fmtTime(elapsedNow());
  }, 1000);
}
function stopTimer() {
  if (!timerTick) return;
  clearInterval(timerTick); timerTick = null;
  const p = activeId && store.progress[activeId];
  if (p && !p.finished) { p.elapsed = (p.elapsed || 0) + (Date.now() - timerFrom); writeStore(); }
}
const elapsedNow = () => (store.progress[activeId]?.elapsed || 0) + (timerTick ? Date.now() - timerFrom : 0);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopTimer();
  else if (activeId && settings.timer && !store.progress[activeId]?.finished && document.getElementById('clock')) startTimer();
});

// Answer streak: correct answers in a row, counting back from the newest along the question order.
function answerStreak(p, quiz) {
  let n = 0;
  for (let k = p.order.length - 1; k >= 0; k--) {
    const qi = p.order[k], a = p.answers[qi];
    if (a === undefined) continue;
    if (a !== quiz.questions[qi].answer) break;
    n++;
  }
  return n;
}

let lastRenderedKey = null;
function renderQuestion() {
  const id = activeId, quiz = store.quizzes[id], p = store.progress[id];
  p.flags = p.flags || {}; p.hints = p.hints || {};
  const qi = p.order[p.pos], q = quiz.questions[qi];
  const picked = p.answers[qi];
  const revealed = picked !== undefined && settings.instant;
  const s = stats(id);
  const last = p.pos === p.order.length - 1;
  const key = id + ':' + p.pos;
  const fresh = key !== lastRenderedKey;
  lastRenderedKey = key;
  const gone = p.hints[qi] || [];
  const flagged = !!p.flags[qi];
  const streak = settings.instant ? answerStreak(p, quiz) : 0;
  const canHint = !revealed && !gone.length && q.options.length > 2;

  app.innerHTML = `
    <div class="qbar">
      <button class="btn ghost sm" onclick="showLibrary()">${I.back} Library</button>
      <button class="title rename" title="Rename" onclick="renameQuiz(activeId)">${esc(quiz.title)} ${I.pencil}</button>
      <span class="spacer"></span>
      ${settings.timer ? `<span class="clock">${I.clock}<span id="clock">${fmtTime(elapsedNow())}</span></span>` : ''}
      <label class="switch"><input type="checkbox" ${settings.instant ? 'checked' : ''} onchange="settings.instant=this.checked;saveSettings();renderQuestion()"><span class="tr"></span>Instant feedback</label>
      ${settings.instant ? `<label class="switch" title="Jump to the next question after a correct answer"><input type="checkbox" ${settings.autoNext ? 'checked' : ''} onchange="settings.autoNext=this.checked;saveSettings()"><span class="tr"></span>Auto-next</label>` : ''}
      <button class="btn ghost sm icon" title="Shuffle & restart" onclick="if(confirm('Shuffle the questions and start over? Current answers will be cleared.')) restartQuiz(activeId, true)">${I.shuffle}</button>
      <button class="btn ghost sm icon" title="Edit questions" onclick="editQuiz(activeId)">${I.pencil}</button>
      <button class="btn ghost sm icon" title="Settings" onclick="openSettings()">${I.gear}</button>
    </div>

    <div class="progress"><div style="width:${s.answered / s.total * 100}%"></div></div>

    <div class="card qcard-main ${fresh ? 'enter' : ''}" style="margin-top:16px">
      <div class="eyebrow" style="margin-top:0">
        <span>Question <b>${p.pos + 1}</b> of ${p.order.length}${streak >= 3 ? ` <span class="combo ${streak >= 10 ? 'hot' : ''}">🔥 ${streak} in a row</span>` : ''}</span>
        <span>${s.answered} answered${settings.instant && s.answered ? ` · ${s.correct} right` : ''}${settings.showPct && s.answered ? ` · <b>${Math.round(s.correct / s.answered * 100)}%</b>` : ''}</span>
      </div>
      <div class="qtext">${esc(q.q)}</div>
      <div class="opts ${fresh ? 'anim' : ''}">
        ${q.options.map((o, i) => {
          let cls = '';
          if (revealed) cls = i === q.answer ? 'correct' : i === picked ? 'wrong' : 'dim';
          else if (i === picked) cls = 'picked';
          else if (gone.includes(i)) cls = 'gone';
          const mark = cls === 'correct' ? I.check : cls === 'wrong' ? I.x : '';
          return `<button class="opt ${cls}" onclick="pick(${i})" ${revealed || cls === 'gone' ? 'disabled' : ''}>
            <span class="k">${LETTERS[i]}</span><span class="t">${esc(o)}</span><span class="mark">${mark}</span></button>`;
        }).join('')}
      </div>
      ${revealed ? `<div class="feedback ${picked === q.answer ? 'good' : 'bad'}">
        <b>${picked === q.answer ? ['Correct', 'Nice one', 'Spot on', 'Exactly right'][qi % 4] : `Not quite. The answer is ${LETTERS[q.answer]}.`}</b>
        ${q.explanation ? `<span>${esc(q.explanation)}</span>` : ''}
      </div>` : ''}
      <div class="qnav">
        <button class="btn" onclick="go(-1)" ${p.pos === 0 ? 'disabled' : ''}>${I.back} Back</button>
        <button class="btn ghost sm ${flagged ? 'flagged' : ''}" onclick="toggleFlag()" title="Flag for review (F)">${I.flag} ${flagged ? 'Flagged' : 'Flag'}</button>
        ${canHint ? `<button class="btn ghost sm" onclick="useHint()" title="Remove two wrong options (H)">${I.bulb} 50/50</button>` : ''}
        <span class="spacer"></span>
        ${last
          ? `<button class="btn accent" onclick="finish()">${I.flag} Finish</button>`
          : `<button class="btn ${picked !== undefined ? 'primary' : ''}" onclick="go(1)">${picked !== undefined ? 'Next' : 'Skip'} ${I.next}</button>`}
      </div>
    </div>

    <div class="card map">
      <div class="map-grid">
        ${p.order.map((qIdx, n) => {
          const a = p.answers[qIdx];
          let c = '';
          if (a !== undefined) c = settings.instant ? (a === quiz.questions[qIdx].answer ? 'g' : 'b') : 'a';
          return `<button class="${c} ${n === p.pos ? 'cur' : ''} ${p.flags[qIdx] ? 'fl' : ''}" onclick="jump(${n})" title="Question ${n + 1}${p.flags[qIdx] ? ' (flagged)' : ''}">${n + 1}</button>`;
        }).join('')}
      </div>
      <div class="row kbd">
        <span>Answer with <kbd>A</kbd>–<kbd>${LETTERS[q.options.length - 1]}</kbd> · move with <kbd>←</kbd> <kbd>→</kbd> · <a href="#" onclick="showShortcuts();return false">all shortcuts</a></span>
        <span class="spacer"></span>
        ${!last ? `<button class="btn ghost sm" onclick="finish()">Finish early</button>` : ''}
      </div>
    </div>`;

  headerStats();
  if (settings.timer) startTimer(); else stopTimer();
  document.onkeydown = e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    const k = e.key.toUpperCase();
    if (e.key === 'ArrowRight' || e.key === 'Enter') { if (p.pos < p.order.length - 1) go(1); else if (e.key === 'Enter') finish(); }
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'Escape') showLibrary();
    else if (e.key === '?') showShortcuts();
    else if (k === 'F') toggleFlag();
    else if (k === 'H') { if (canHint) useHint(); }
    else if (/^[1-9]$/.test(k) && +k <= q.options.length) pick(+k - 1);
    else if (/^[A-Z]$/.test(k) && LETTERS.indexOf(k) < q.options.length) pick(LETTERS.indexOf(k));
  };
}

function pick(i) {
  const p = store.progress[activeId], quiz = store.quizzes[activeId], qi = p.order[p.pos], q = quiz.questions[qi];
  if (settings.instant && p.answers[qi] !== undefined) return; // locked once revealed
  if ((p.hints?.[qi] || []).includes(i)) return;
  if (p.answers[qi] === undefined) logActivity();
  p.answers[qi] = i; p.updated = Date.now();
  if (settings.instant) {
    blip(i === q.answer);
    const run = answerStreak(p, quiz);
    if (i === q.answer && [10, 25, 50].includes(run)) toast(`🔥 ${run} in a row!`);
    // Auto-next: after a right answer, move on once the green has had a moment to show.
    if (i === q.answer && settings.autoNext && p.pos < p.order.length - 1) {
      const id = activeId, pos = p.pos;
      setTimeout(() => {
        if (activeId === id && store.progress[id]?.pos === pos && !document.querySelector('dialog[open]')) go(1);
      }, 650);
    }
  }
  save(); renderQuestion();
}
function go(d) {
  const p = store.progress[activeId], n = p.pos + d;
  if (n < 0 || n >= p.order.length) return;
  p.pos = n; p.updated = Date.now(); save(); renderQuestion();
}
function jump(n) { const p = store.progress[activeId]; p.pos = n; save(); renderQuestion(); }

function toggleFlag() {
  const p = store.progress[activeId], qi = p.order[p.pos];
  p.flags = p.flags || {};
  if (p.flags[qi]) delete p.flags[qi]; else p.flags[qi] = 1;
  p.updated = Date.now(); save(); renderQuestion();
}

// 50/50: hide two wrong options (always leaving at least two to choose from).
function useHint() {
  const p = store.progress[activeId], qi = p.order[p.pos], q = store.quizzes[activeId].questions[qi];
  p.hints = p.hints || {};
  if (p.hints[qi]) return;
  const wrong = shuffleArr(q.options.map((_, i) => i).filter(i => i !== q.answer && i !== p.answers[qi]));
  p.hints[qi] = wrong.slice(0, Math.min(2, q.options.length - 2));
  p.updated = Date.now(); save(); renderQuestion();
}

function finish() {
  const s = stats(activeId), p = store.progress[activeId];
  if (s.answered < s.total && !confirm(`${s.total - s.answered} question${s.total - s.answered === 1 ? ' is' : 's are'} unanswered. Finish anyway?`)) return;
  stopTimer();
  const prevBest = p.attempts.length ? Math.max(...p.attempts.map(a => a.pct)) : null;
  const pct = Math.round(s.correct / s.total * 100);
  p.finished = true; p.updated = Date.now();
  p.attempts.push({ at: Date.now(), correct: s.correct, total: s.total, pct, ms: p.elapsed || 0, hints: Object.keys(p.hints || {}).length });
  p.newBest = prevBest !== null && pct > prevBest;
  save(); renderResults(); window.scrollTo(0, 0);
  if (pct === 100) confetti(220); else if (pct >= 80) confetti(110);
}

/* ============================== Results ============================== */
let reviewFilter = 'all';

function renderResults() {
  stopTimer();
  document.onkeydown = e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) showLibrary(); };
  const id = activeId, quiz = store.quizzes[id], p = store.progress[id], s = stats(id);
  const pct = Math.round(s.correct / s.total * 100);
  const wrong = s.total - s.correct;
  const verdict = pct === 100 ? 'Perfect score.' : pct >= 80 ? 'Great work.' : pct >= 60 ? 'Solid effort.' : pct >= 40 ? 'Getting there.' : 'Keep practicing.';
  const hist = p.attempts.slice(-12);
  const lastAttempt = p.attempts[p.attempts.length - 1];
  const flags = p.flags || {}, nFlags = p.order.filter(qi => flags[qi]).length;
  if (reviewFilter === 'flag' && !nFlags) reviewFilter = 'all';

  const items = p.order.map((qi, n) => ({ qi, n, q: quiz.questions[qi], a: p.answers[qi] }))
    .filter(x => reviewFilter === 'all' || (reviewFilter === 'flag' ? flags[x.qi] : reviewFilter === 'wrong' ? x.a !== x.q.answer : x.a === x.q.answer));

  app.innerHTML = `
    <div class="qbar">
      <button class="btn ghost sm" onclick="showLibrary()">${I.back} Library</button>
      <button class="title rename" title="Rename" onclick="renameQuiz(activeId)">${esc(quiz.title)} ${I.pencil}</button>
    </div>

    <div class="card result-hero ${pct >= 80 ? 'win' : ''}">
      ${ring(pct, 140, 10)}
      <div style="flex:1;min-width:220px">
        ${p.newBest ? '<span class="tag best">★ New personal best</span>' : ''}
        <h2>${verdict}</h2>
        <div class="muted">You got ${s.correct} of ${s.total} right.</div>
        <div class="stats">
          <div><b class="good" style="color:var(--good)">${s.correct}</b>correct</div>
          <div><b style="color:var(--bad)">${s.total - s.correct - (s.total - s.answered)}</b>wrong</div>
          ${s.answered < s.total ? `<div><b>${s.total - s.answered}</b>skipped</div>` : ''}
          ${lastAttempt?.ms ? `<div><b>${fmtTime(lastAttempt.ms)}</b>${fmtTime(lastAttempt.ms / s.total)} / question</div>` : ''}
          ${lastAttempt?.hints ? `<div><b>${lastAttempt.hints}</b>hint${lastAttempt.hints === 1 ? '' : 's'}</div>` : ''}
          ${hist.length > 1 ? `<div><span class="history">${hist.map(a => `<i style="height:${Math.max(6, a.pct / 100 * 34)}px" title="${a.pct}% · ${new Date(a.at).toLocaleDateString()}"></i>`).join('')}</span>last ${hist.length} attempts</div>` : ''}
        </div>
        <div class="row">
          <button class="btn primary" onclick="restartQuiz(activeId, false)">${I.restart} Retake</button>
          <button class="btn" onclick="restartQuiz(activeId, true)">${I.shuffle} Shuffled</button>
          ${wrong ? `<button class="btn accent" onclick="restartQuiz(activeId, true, true)">Practice ${wrong} missed</button>` : ''}
          <button class="btn ghost" onclick="shareQuiz(activeId)">${I.share} Share</button>
          <button class="btn ghost" onclick="editQuiz(activeId)">${I.pencil} Edit</button>
        </div>
      </div>
    </div>

    <div class="sec"><h2>Review</h2><span class="spacer"></span>
      <div class="filter">
        ${[['all', 'All'], ['wrong', 'Wrong'], ['right', 'Right'], ...(nFlags ? [['flag', `Flagged · ${nFlags}`]] : [])].map(([f, l]) => `<button class="btn sm ${reviewFilter === f ? 'primary' : 'ghost'}" onclick="reviewFilter='${f}';renderResults()">${l}</button>`).join('')}
      </div>
    </div>
    <div class="card review" style="margin-top:0">
      ${items.length ? items.map(({ q, a, n, qi }) => {
        const ok = a === q.answer, none = a === undefined;
        return `<div class="review-item">
          <span class="st ${none ? 'n' : ok ? 'g' : 'b'}">${none ? '–' : ok ? '✓' : '✕'}</span>
          <div style="min-width:0">
            <div class="q"><span class="muted">${n + 1}.</span> ${esc(q.q)}${flags[qi] ? ` <span class="flag-dot" title="Flagged">${I.flag}</span>` : ''}</div>
            <div class="a">
              ${none ? '<span class="e">Not answered</span>' : ok ? '' : `<span class="y">Your answer: ${LETTERS[a]}. ${esc(q.options[a])}</span>`}
              <span class="c">Correct: ${LETTERS[q.answer]}. ${esc(q.options[q.answer])}</span>
              ${q.explanation ? `<span class="e">${esc(q.explanation)}</span>` : ''}
            </div>
          </div>
        </div>`;
      }).join('') : '<div class="empty">Nothing here.</div>'}
    </div>`;
  headerStats();
}

/* ============================== Backup ============================== */
function exportData() {
  const blob = new Blob([JSON.stringify({ quiza: 1, ...store }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `quiza-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
async function restoreData(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data.quizzes || !data.progress) throw new Error('Not a Quiza backup file.');
    if (!confirm('Merge this backup into your library? Quizzes with the same ID will be overwritten.')) return;
    Object.assign(store.quizzes, data.quizzes);
    Object.assign(store.progress, data.progress);
    for (const [d, n] of Object.entries(data.activity || {})) store.activity[d] = Math.max(store.activity[d] || 0, n);
    for (const id in data.quizzes) delete store.deleted[id];
    save(); showLibrary(); toast('Backup restored.');
  } catch (e) { toast('Restore failed: ' + e.message, true); }
}

/* ============================== Sample ============================== */
function loadSample() {
  const text = `# Sample: General Knowledge

1. What is the capital of France?
A) Berlin
B) Paris
C) Madrid
D) Rome
Answer: B
Explanation: Paris has been France's capital for most of its history.

2. Which planet is known as the Red Planet?
A) Venus
*B) Mars
C) Jupiter
D) Saturn

3. What is 7 × 8?
A) 54
B) 56
C) 64
D) 48
Answer: 56

4. Which gas do plants absorb from the air?
A) Oxygen
B) Nitrogen
C) Carbon dioxide
D) Helium
Answer: C
Explanation: Plants use CO2 for photosynthesis.`;
  const results = importSources([{ name: 'sample.txt', text }]);
  showLibrary();
  showImportMsg(results);
}

/* ============================== Global paste ============================== */
// Ctrl+V anywhere on the library page (outside a text field) imports the clipboard.
document.addEventListener('paste', e => {
  if (activeId) return;
  if (/INPUT|TEXTAREA/.test(e.target.tagName) || e.target.isContentEditable) return;
  const files = [...(e.clipboardData?.files || [])].filter(f => /\.(json|txt|csv|md)$/i.test(f.name) || /^text\/|json/.test(f.type));
  if (files.length) { e.preventDefault(); importFiles(files); return; }
  const text = e.clipboardData?.getData('text/plain');
  if (!text || !text.trim()) return;
  e.preventDefault();
  if (importPastedText(text)) toast('Imported from clipboard.');
});

// Re-draw whatever screen is showing (used after a sync brings in changes).
function rerender() {
  if (editingId) return; // never wipe an open editor; it saves against the latest store
  if (typeof pendingShare !== 'undefined' && pendingShare) return renderSharePreview();
  if (activeId && store.quizzes[activeId]) store.progress[activeId].finished ? renderResults() : renderQuestion();
  else showLibrary();
}

renderThemeBtn();
document.getElementById('kbdBtn').innerHTML = I.keyboard;
document.getElementById('gearBtn').innerHTML = I.gear;
window.addEventListener('pagehide', stopTimer);
showLibrary();
