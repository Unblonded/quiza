/* Quiza app: storage, views and interaction. Parsers live in parse.js. */

/* ============================== Storage ============================== */
// Guests use GUEST_KEY. A signed-in account gets its own cached copy (see account.js),
// so signing out never mixes one person's quizzes with another's.
const GUEST_KEY = 'quiza.v1';
function safeJSON(s) { try { return JSON.parse(s); } catch (e) { return null; } }
function emptyStore() { return { quizzes: {}, progress: {}, deleted: {} }; }
const cachedAccount = safeJSON(localStorage.getItem('quiza.account'));
let storeKey = cachedAccount ? 'quiza.u.' + cachedAccount.id : GUEST_KEY;
let store = loadStore(storeKey);
let settings = Object.assign({ instant: true }, safeJSON(localStorage.getItem('quiza.settings')));

function loadStore(key) {
  const s = safeJSON(localStorage.getItem(key));
  if (!s || !s.quizzes || !s.progress) return emptyStore();
  s.deleted = s.deleted || {};
  return s;
}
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
  activeId = null;
  if (tab) importTab = tab;
  document.onkeydown = null;
  const ids = Object.keys(store.quizzes).sort((a, b) => (store.progress[b]?.updated || 0) - (store.progress[a]?.updated || 0));
  app.innerHTML = `
    <section class="hero">
      <h1>Practice anything,<br><em>one question</em> at a time.</h1>
      <p>Bring your own multiple-choice questions as a file or pasted text. Your answers and scores save as you go, so you can stop and pick up later.</p>
    </section>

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

    <div class="sec"><h2>Your quizzes</h2><span class="count">${ids.length || ''}</span></div>
    ${ids.length ? `<div class="grid">${ids.map(quizCard).join('')}</div>` : `
      <div class="card empty">
        <strong>No quizzes yet</strong>
        Upload or paste some questions above, or <a href="#" onclick="loadSample();return false">try a sample quiz</a>.
      </div>`}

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
  headerStats();
  window.scrollTo(0, 0);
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
  const best = p.attempts.length ? Math.max(...p.attempts.map(a => a.pct)) : null;
  const status = p.finished ? '<span class="tag done">Finished</span>' : s.answered ? '<span class="tag prog">In progress</span>' : '<span class="tag">New</span>';
  return `<div class="card qcard">
    <div class="head">
      <div style="flex:1;min-width:0">
        <h3>${esc(qz.title)}</h3>
        <div class="meta">${qz.questions.length} question${qz.questions.length === 1 ? '' : 's'}${best !== null ? ` · best ${best}%` : ''}</div>
      </div>
      ${ring(pct, 48, 4.5)}
    </div>
    <div class="row" style="gap:6px">${status}${s.answered && !p.finished ? `<span class="meta">${s.answered}/${s.total} done · ${s.correct} right</span>` : ''}</div>
    <div class="foot">
      <button class="btn primary sm" onclick="openQuiz('${id}')">${p.finished ? 'See results' : s.answered ? 'Resume' : 'Start'}</button>
      <span class="spacer"></span>
      <button class="btn ghost sm icon" title="Rename" onclick="renameQuiz('${id}')">${I.pencil}</button>
      <button class="btn ghost sm icon" title="Share" onclick="shareQuiz('${id}')">${I.share}</button>
      <button class="btn ghost sm icon" title="Restart" onclick="restartQuiz('${id}', false)">${I.restart}</button>
      <button class="btn ghost sm icon danger" title="Delete" onclick="deleteQuiz('${id}')">${I.trash}</button>
    </div>
  </div>`;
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

let lastRenderedKey = null;
function renderQuestion() {
  const id = activeId, quiz = store.quizzes[id], p = store.progress[id];
  const qi = p.order[p.pos], q = quiz.questions[qi];
  const picked = p.answers[qi];
  const revealed = picked !== undefined && settings.instant;
  const s = stats(id);
  const last = p.pos === p.order.length - 1;
  const key = id + ':' + p.pos;
  const fresh = key !== lastRenderedKey;
  lastRenderedKey = key;

  app.innerHTML = `
    <div class="qbar">
      <button class="btn ghost sm" onclick="showLibrary()">${I.back} Library</button>
      <button class="title rename" title="Rename" onclick="renameQuiz(activeId)">${esc(quiz.title)} ${I.pencil}</button>
      <span class="spacer"></span>
      <label class="switch"><input type="checkbox" ${settings.instant ? 'checked' : ''} onchange="settings.instant=this.checked;saveSettings();renderQuestion()"><span class="tr"></span>Instant feedback</label>
      <label class="switch"><input type="checkbox" ${settings.showPct ? 'checked' : ''} onchange="settings.showPct=this.checked;saveSettings();renderQuestion()"><span class="tr"></span>Show score</label>
      <button class="btn ghost sm icon" title="Shuffle & restart" onclick="if(confirm('Shuffle the questions and start over? Current answers will be cleared.')) restartQuiz(activeId, true)">${I.shuffle}</button>
    </div>

    <div class="progress"><div style="width:${s.answered / s.total * 100}%"></div></div>

    <div class="card qcard-main" style="margin-top:16px">
      <div class="eyebrow" style="margin-top:0">
        <span>Question <b>${p.pos + 1}</b> of ${p.order.length}</span>
        <span>${s.answered} answered${settings.instant && s.answered ? ` · ${s.correct} right` : ''}${settings.showPct && s.answered ? ` · <b>${Math.round(s.correct / s.answered * 100)}%</b>` : ''}</span>
      </div>
      <div class="qtext">${esc(q.q)}</div>
      <div class="opts ${fresh ? 'anim' : ''}">
        ${q.options.map((o, i) => {
          let cls = '';
          if (revealed) cls = i === q.answer ? 'correct' : i === picked ? 'wrong' : 'dim';
          else if (i === picked) cls = 'picked';
          const mark = cls === 'correct' ? I.check : cls === 'wrong' ? I.x : '';
          return `<button class="opt ${cls}" onclick="pick(${i})" ${revealed ? 'disabled' : ''}>
            <span class="k">${LETTERS[i]}</span><span class="t">${esc(o)}</span><span class="mark">${mark}</span></button>`;
        }).join('')}
      </div>
      ${revealed ? `<div class="feedback ${picked === q.answer ? 'good' : 'bad'}">
        <b>${picked === q.answer ? 'Correct' : `Not quite. The answer is ${LETTERS[q.answer]}.`}</b>
        ${q.explanation ? `<span>${esc(q.explanation)}</span>` : ''}
      </div>` : ''}
      <div class="qnav">
        <button class="btn" onclick="go(-1)" ${p.pos === 0 ? 'disabled' : ''}>${I.back} Back</button>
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
          return `<button class="${c} ${n === p.pos ? 'cur' : ''}" onclick="jump(${n})" title="Question ${n + 1}">${n + 1}</button>`;
        }).join('')}
      </div>
      <div class="row kbd">
        <span>Answer with <kbd>A</kbd>–<kbd>${LETTERS[q.options.length - 1]}</kbd> or <kbd>1</kbd>–<kbd>${q.options.length}</kbd> · move with <kbd>←</kbd> <kbd>→</kbd></span>
        <span class="spacer"></span>
        ${!last ? `<button class="btn ghost sm" onclick="finish()">Finish early</button>` : ''}
      </div>
    </div>`;

  headerStats();
  document.onkeydown = e => {
    if (/INPUT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toUpperCase();
    if (e.key === 'ArrowRight' || e.key === 'Enter') { if (p.pos < p.order.length - 1) go(1); else if (e.key === 'Enter') finish(); }
    else if (e.key === 'ArrowLeft') go(-1);
    else if (/^[1-9]$/.test(k) && +k <= q.options.length) pick(+k - 1);
    else if (/^[A-Z]$/.test(k) && LETTERS.indexOf(k) < q.options.length) pick(LETTERS.indexOf(k));
  };
}

function pick(i) {
  const p = store.progress[activeId], qi = p.order[p.pos];
  if (settings.instant && p.answers[qi] !== undefined) return; // locked once revealed
  p.answers[qi] = i; p.updated = Date.now(); save(); renderQuestion();
}
function go(d) {
  const p = store.progress[activeId], n = p.pos + d;
  if (n < 0 || n >= p.order.length) return;
  p.pos = n; p.updated = Date.now(); save(); renderQuestion();
}
function jump(n) { const p = store.progress[activeId]; p.pos = n; save(); renderQuestion(); }

function finish() {
  const s = stats(activeId), p = store.progress[activeId];
  if (s.answered < s.total && !confirm(`${s.total - s.answered} question${s.total - s.answered === 1 ? ' is' : 's are'} unanswered. Finish anyway?`)) return;
  p.finished = true; p.updated = Date.now();
  p.attempts.push({ at: Date.now(), correct: s.correct, total: s.total, pct: Math.round(s.correct / s.total * 100) });
  save(); renderResults(); window.scrollTo(0, 0);
}

/* ============================== Results ============================== */
let reviewFilter = 'all';

function renderResults() {
  document.onkeydown = null;
  const id = activeId, quiz = store.quizzes[id], p = store.progress[id], s = stats(id);
  const pct = Math.round(s.correct / s.total * 100);
  const wrong = s.total - s.correct;
  const verdict = pct === 100 ? 'Perfect score.' : pct >= 80 ? 'Great work.' : pct >= 60 ? 'Solid effort.' : pct >= 40 ? 'Getting there.' : 'Keep practicing.';
  const hist = p.attempts.slice(-12);

  const items = p.order.map((qi, n) => ({ qi, n, q: quiz.questions[qi], a: p.answers[qi] }))
    .filter(x => reviewFilter === 'all' || (reviewFilter === 'wrong' ? x.a !== x.q.answer : x.a === x.q.answer));

  app.innerHTML = `
    <div class="qbar">
      <button class="btn ghost sm" onclick="showLibrary()">${I.back} Library</button>
      <button class="title rename" title="Rename" onclick="renameQuiz(activeId)">${esc(quiz.title)} ${I.pencil}</button>
    </div>

    <div class="card result-hero">
      ${ring(pct, 140, 10)}
      <div style="flex:1;min-width:220px">
        <h2>${verdict}</h2>
        <div class="muted">You got ${s.correct} of ${s.total} right.</div>
        <div class="stats">
          <div><b class="good" style="color:var(--good)">${s.correct}</b>correct</div>
          <div><b style="color:var(--bad)">${s.total - s.correct - (s.total - s.answered)}</b>wrong</div>
          ${s.answered < s.total ? `<div><b>${s.total - s.answered}</b>skipped</div>` : ''}
          ${hist.length > 1 ? `<div><span class="history">${hist.map(a => `<i style="height:${Math.max(8, a.pct / 100 * 34)}px" title="${a.pct}%"></i>`).join('')}</span>attempts</div>` : ''}
        </div>
        <div class="row">
          <button class="btn primary" onclick="restartQuiz(activeId, false)">${I.restart} Retake</button>
          <button class="btn" onclick="restartQuiz(activeId, true)">${I.shuffle} Shuffled</button>
          ${wrong ? `<button class="btn accent" onclick="restartQuiz(activeId, true, true)">Practice ${wrong} missed</button>` : ''}
          <button class="btn ghost" onclick="shareQuiz(activeId)">${I.share} Share</button>
        </div>
      </div>
    </div>

    <div class="sec"><h2>Review</h2><span class="spacer"></span>
      <div class="filter">
        ${['all', 'wrong', 'right'].map(f => `<button class="btn sm ${reviewFilter === f ? 'primary' : 'ghost'}" onclick="reviewFilter='${f}';renderResults()">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}
      </div>
    </div>
    <div class="card review" style="margin-top:0">
      ${items.length ? items.map(({ q, a, n }) => {
        const ok = a === q.answer, none = a === undefined;
        return `<div class="review-item">
          <span class="st ${none ? 'n' : ok ? 'g' : 'b'}">${none ? '–' : ok ? '✓' : '✕'}</span>
          <div style="min-width:0">
            <div class="q"><span class="muted">${n + 1}.</span> ${esc(q.q)}</div>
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
  if (typeof pendingShare !== 'undefined' && pendingShare) return renderSharePreview();
  if (activeId && store.quizzes[activeId]) store.progress[activeId].finished ? renderResults() : renderQuestion();
  else showLibrary();
}

showLibrary();
