/* Quiza quiz editor.
 *
 * Edits a quiz in place, so it keeps its id, its progress, and its short share link:
 * saving pushes the new version to that link (see ensureShortLink in share.js).
 * Three ways to change the questions, all working on a draft until "Save changes":
 *  - manual: edit each question, its options, the correct answer and explanation
 *  - text:   the whole quiz in the plain-text import format, edited as one block
 *  - file:   upload or paste questions to add to the end or replace everything
 */

let draft = null;        // { title, questions: [{ q, options, answer, explanation }] }
let draftDirty = false;
let editTab = 'manual';
let editErrors = {};     // question index -> message, shown after a failed save

function editQuiz(id) {
  const quiz = store.quizzes[id];
  if (!quiz) return;
  stopTimer();
  activeId = null;
  editingId = id;
  document.onkeydown = null;
  draft = { title: quiz.title, questions: quiz.questions.map(q => ({ q: q.q, options: [...q.options], answer: q.answer, explanation: q.explanation || '' })) };
  draftDirty = false;
  editTab = 'manual';
  editErrors = {};
  renderEditor();
  window.scrollTo(0, 0);
}

const dirty = () => { draftDirty = true; };

// Leaving with unsaved changes asks first. Used by the logo and the Library button.
function goHome() {
  if (editingId && draftDirty && !confirm('Discard your unsaved changes to this quiz?')) return;
  showLibrary();
}
function cancelEdit() {
  if (draftDirty && !confirm('Discard your unsaved changes to this quiz?')) return;
  const id = editingId;
  editingId = null;
  store.quizzes[id] ? openQuiz(id) : showLibrary();
}
window.addEventListener('beforeunload', e => { if (editingId && draftDirty) e.preventDefault(); });

/* ---------------------------- Rendering ---------------------------- */
function renderEditor() {
  const quiz = store.quizzes[editingId];
  const linkNote = quiz.shareId
    ? `<div class="ed-note good">${I.share}<span>This quiz has a short link${quiz.isPublic ? ' and is listed in Discover' : ''}. Saving updates it, so anyone who opens the link gets the new version.</span></div>`
    : quiz.sharedFull
      ? `<div class="ed-note">${I.share}<span>Full links you've already sent contain the quiz itself, so they keep the old version. Share again after saving to send the new one${typeof serverAvailable !== 'undefined' && serverAvailable && !account ? ', or sign in to get a short link that follows your edits' : ''}.</span></div>`
      : '';
  app.innerHTML = `
    <div class="qbar">
      <button class="btn ghost sm" onclick="goHome()">${I.back} Library</button>
      <span class="title">Edit quiz</span>
      <span class="spacer"></span>
      <button class="btn ghost" onclick="cancelEdit()">Cancel</button>
      <button class="btn accent" onclick="saveEdit()">${I.check} Save changes</button>
    </div>

    <div class="card ed-head">
      <label class="ed-label" for="edTitle">Title</label>
      <input class="title ed-title" id="edTitle" maxlength="200" value="${esc(draft.title)}" oninput="draft.title=this.value;dirty()" autocomplete="off">
      ${linkNote}
      <div class="tabs" role="tablist">
        ${[['manual', I.pencil, 'Questions'], ['text', I.paste, 'Edit as text'], ['file', I.upload, 'Import file']].map(([t, ic, l]) =>
          `<button class="tab ${editTab === t ? 'on' : ''}" onclick="switchEditTab('${t}')">${ic} ${l}</button>`).join('')}
      </div>
    </div>

    <div id="edBody"></div>`;
  renderEditBody();
}

function switchEditTab(tab) {
  if (editTab === 'text' && tab !== 'text' && textDirty()) {
    if (!confirm('Apply your text changes first? Choose Cancel to discard them.')) textDirtyFlag = false;
    else if (!applyEditText()) return;
  }
  editTab = tab;
  document.querySelectorAll('.ed-head .tab').forEach((b, i) => b.classList.toggle('on', ['manual', 'text', 'file'][i] === tab));
  renderEditBody();
}

function renderEditBody() {
  const el = document.getElementById('edBody');
  if (editTab === 'manual') {
    el.innerHTML = `
      <div class="ed-count">${draft.questions.length} question${draft.questions.length === 1 ? '' : 's'}</div>
      <div id="edList">${draft.questions.map(questionEditor).join('')}</div>
      <button class="btn ed-add" onclick="addQuestion()">+ Add question</button>`;
    el.querySelectorAll('textarea').forEach(autoGrow);
  } else if (editTab === 'text') {
    textDirtyFlag = false;
    el.innerHTML = `
      <div class="card ed-pane">
        <p class="muted">The whole quiz in the plain-text format. Edit anything, add or delete blocks, then apply. Mark the right option with an <code>Answer:</code> line or a <code>*</code> before it.</p>
        <textarea class="paste ed-textall" id="edText" spellcheck="false" oninput="textDirtyFlag=true">${esc(quizToText(draft))}</textarea>
        <div class="row" style="margin-top:10px"><span class="muted" id="edTextMsg"></span><span class="spacer"></span>
          <button class="btn accent" onclick="if(applyEditText()) switchEditTab('manual')">Apply text</button></div>
      </div>`;
  } else {
    el.innerHTML = `
      <div class="card ed-pane">
        <div class="seg ed-mode">
          <button class="${importMode === 'add' ? 'on' : ''}" onclick="importMode='add';renderEditBody()">Add to the end</button>
          <button class="${importMode === 'replace' ? 'on' : ''}" onclick="importMode='replace';renderEditBody()">Replace all questions</button>
        </div>
        <div class="drop" id="edDrop">
          <div class="ico">${I.upload}</div>
          <strong>Drop a quiz file here</strong>
          <span>or click to browse · .json, .txt, .csv</span>
        </div>
        <p class="ed-or">or paste questions</p>
        <textarea class="paste" id="edPaste" spellcheck="false" placeholder="Plain text, JSON or CSV, in any of the import formats."></textarea>
        <div class="row" style="margin-top:10px"><span class="spacer"></span>
          <button class="btn accent" onclick="importIntoDraft([{ name: 'pasted text', text: document.getElementById('edPaste').value }])">${importMode === 'add' ? 'Add questions' : 'Replace questions'}</button></div>
        <div id="edImportMsg" class="msg"></div>
      </div>`;
    const drop = document.getElementById('edDrop'), input = document.getElementById('fileInput');
    drop.onclick = () => { input.onchange = () => { if (input.files.length) readIntoDraft([...input.files]); input.value = ''; }; input.click(); };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); readIntoDraft([...e.dataTransfer.files]); };
  }
}

function questionEditor(q, i) {
  const n = draft.questions.length;
  return `<div class="card ed-q ${editErrors[i] ? 'err' : ''}" id="edq${i}">
    <div class="ed-q-head">
      <span class="ed-num">${i + 1}</span>
      ${editErrors[i] ? `<span class="ed-err">${esc(editErrors[i])}</span>` : ''}
      <span class="spacer"></span>
      <button class="btn ghost sm icon" title="Move up" onclick="moveQuestion(${i},-1)" ${i === 0 ? 'disabled' : ''}>${I.up}</button>
      <button class="btn ghost sm icon" title="Move down" onclick="moveQuestion(${i},1)" ${i === n - 1 ? 'disabled' : ''}>${I.down}</button>
      <button class="btn ghost sm icon" title="Duplicate" onclick="duplicateQuestion(${i})">${I.copy}</button>
      <button class="btn ghost sm icon danger" title="Delete question" onclick="deleteQuestion(${i})">${I.trash}</button>
    </div>
    <textarea class="ed-text" rows="1" placeholder="Question" oninput="draft.questions[${i}].q=this.value;dirty();autoGrow(this)">${esc(q.q)}</textarea>
    <div class="ed-opts">
      ${q.options.map((o, j) => `<div class="ed-opt ${j === q.answer ? 'on' : ''}">
        <button class="ed-k" title="${j === q.answer ? 'Correct answer' : 'Mark as the correct answer'}" onclick="setCorrect(${i},${j})">${j === q.answer ? I.check : LETTERS[j]}</button>
        <input value="${esc(o)}" placeholder="Option ${LETTERS[j]}" oninput="draft.questions[${i}].options[${j}]=this.value;dirty()">
        <button class="btn ghost sm icon" title="Remove option" onclick="removeOption(${i},${j})" ${q.options.length <= 2 ? 'disabled' : ''}>${I.x}</button>
      </div>`).join('')}
      ${q.options.length < 10 ? `<button class="btn ghost sm ed-addopt" onclick="addOption(${i})">+ Add option</button>` : ''}
    </div>
    <textarea class="ed-expl" rows="1" placeholder="Explanation (optional)" oninput="draft.questions[${i}].explanation=this.value;dirty();autoGrow(this)">${esc(q.explanation)}</textarea>
  </div>`;
}

function autoGrow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }

// Re-draw the question list without jumping the page.
function redrawList(focusSel) {
  const y = window.scrollY;
  renderEditBody();
  window.scrollTo(0, y);
  if (focusSel) document.querySelector(focusSel)?.focus();
}

/* ---------------------------- Manual edits ---------------------------- */
function setCorrect(i, j) { draft.questions[i].answer = j; delete editErrors[i]; dirty(); redrawList(); }
function addOption(i) {
  const q = draft.questions[i];
  q.options.push('');
  dirty(); redrawList(`#edq${i} .ed-opt:last-of-type input`);
}
function removeOption(i, j) {
  const q = draft.questions[i];
  if (q.options.length <= 2) return;
  q.options.splice(j, 1);
  if (q.answer === j) q.answer = -1;      // must pick a new one before saving
  else if (q.answer > j) q.answer--;
  dirty(); redrawList();
}
function addQuestion() {
  draft.questions.push({ q: '', options: ['', '', '', ''], answer: -1, explanation: '' });
  dirty(); redrawList(`#edq${draft.questions.length - 1} .ed-text`);
  document.getElementById('edq' + (draft.questions.length - 1)).scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function deleteQuestion(i) {
  const q = draft.questions[i];
  if ((q.q.trim() || q.options.some(o => o.trim())) && !confirm(`Delete question ${i + 1}?`)) return;
  draft.questions.splice(i, 1);
  editErrors = {};
  dirty(); redrawList();
}
function duplicateQuestion(i) {
  const q = draft.questions[i];
  draft.questions.splice(i + 1, 0, { ...q, options: [...q.options] });
  editErrors = {};
  dirty(); redrawList(`#edq${i + 1} .ed-text`);
}
function moveQuestion(i, d) {
  const j = i + d, qs = draft.questions;
  if (j < 0 || j >= qs.length) return;
  [qs[i], qs[j]] = [qs[j], qs[i]];
  editErrors = {};
  dirty(); redrawList();
}

/* ---------------------------- Text and file edits ---------------------------- */
let textDirtyFlag = false;
const textDirty = () => textDirtyFlag;

function applyEditText() {
  const text = document.getElementById('edText').value;
  try {
    const parsed = parseFile('quiz.txt', text);
    draft.questions = parsed.questions.map(q => ({ ...q, explanation: q.explanation || '' }));
    if (parsed.title) { draft.title = parsed.title; document.getElementById('edTitle').value = parsed.title; }
    textDirtyFlag = false;
    editErrors = {};
    dirty();
    toast(`Applied: ${parsed.questions.length} question${parsed.questions.length === 1 ? '' : 's'}${parsed.warnings?.length ? `, ${parsed.warnings.length} block${parsed.warnings.length === 1 ? '' : 's'} skipped` : ''}.`, !!parsed.warnings?.length);
    return true;
  } catch (e) {
    const m = document.getElementById('edTextMsg');
    m.textContent = e.message; m.style.color = 'var(--bad)';
    return false;
  }
}

let importMode = 'add';
async function readIntoDraft(files) {
  importIntoDraft(await Promise.all(files.map(async f => ({ name: f.name, text: await f.text() }))));
}
function importIntoDraft(sources) {
  const msg = document.getElementById('edImportMsg');
  const got = [], lines = [];
  for (const src of sources) {
    if (!src.text.trim()) { lines.push(`✗ ${src.name}: it's empty.`); continue; }
    try {
      const parsed = parseFile(src.name, src.text);
      got.push(...parsed.questions.map(q => ({ ...q, explanation: q.explanation || '' })));
      lines.push(`✓ ${src.name}: ${parsed.questions.length} question${parsed.questions.length === 1 ? '' : 's'}` + (parsed.warnings?.length ? ` (${parsed.warnings.length} skipped)` : ''));
    } catch (e) { lines.push(`✗ ${src.name}: ${e.message}`); }
  }
  if (!got.length) { msg.textContent = lines.join('\n'); msg.className = 'msg err'; return; }
  if (importMode === 'replace') {
    if (draft.questions.length && !confirm(`Replace all ${draft.questions.length} questions with these ${got.length}? Nothing is saved until you press Save changes.`)) return;
    draft.questions = got;
  } else {
    draft.questions.push(...got);
  }
  editErrors = {};
  dirty();
  editTab = 'manual';
  document.querySelectorAll('.ed-head .tab').forEach((b, i) => b.classList.toggle('on', i === 0));
  renderEditBody();
  toast(`${importMode === 'replace' ? 'Replaced with' : 'Added'} ${got.length} question${got.length === 1 ? '' : 's'}. Press Save changes to keep them.`);
}

/* ---------------------------- Saving ---------------------------- */
const questionKey = q => JSON.stringify([q.q, q.options, q.answer]);

async function saveEdit() {
  const id = editingId, quiz = store.quizzes[id];
  if (!quiz) { toast('This quiz was deleted on another device.', true); showLibrary(); return; }
  if (editTab === 'text' && textDirty() && !applyEditText()) return;

  // Clean up: trim text, drop blank options (keeping the answer pointing at the same option).
  editErrors = {};
  const questions = draft.questions.map((q, i) => {
    const options = [];
    let answer = -1;
    q.options.forEach((o, j) => { const t = o.trim(); if (t) { if (j === q.answer) answer = options.length; options.push(t); } });
    const text = q.q.trim();
    if (!text) editErrors[i] = 'Add the question text.';
    else if (options.length < 2) editErrors[i] = 'Add at least two options.';
    else if (answer < 0) editErrors[i] = 'Pick the correct answer (click its letter).';
    return { q: text, options, answer, explanation: (q.explanation || '').trim() };
  });
  if (!questions.length) { toast('A quiz needs at least one question.', true); return; }
  const bad = Object.keys(editErrors);
  if (bad.length) {
    if (editTab !== 'manual') switchEditTab('manual'); else redrawList();
    document.getElementById('edq' + bad[0])?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast(`${bad.length} question${bad.length === 1 ? ' needs' : 's need'} fixing before you can save.`, true);
    return;
  }

  const title = draft.title.trim().slice(0, 200) || quiz.title;
  const unchanged = title === quiz.title && questions.length === quiz.questions.length
    && questions.every((q, i) => questionKey(q) === questionKey(quiz.questions[i]) && q.explanation === (quiz.questions[i].explanation || ''));
  if (unchanged) { draftDirty = false; editingId = null; openQuiz(id); return; }

  const previousPayload = toSharePayload(quiz);
  remapProgress(id, quiz.questions, questions);
  quiz.title = title;
  quiz.questions = questions;
  quiz.updated = Date.now();
  save();
  draftDirty = false;
  editingId = null;
  showLibrary();

  if (quiz.shareId || canShortLink()) {
    if (!canShortLink()) { toast('Saved. Sign in to update this quiz\'s short link too.'); return; }
    try {
      const had = quiz.shareId;
      if (!had) {
        // Only touch links that already exist; don't create one just because it was edited.
        const r = await api('POST', '/api/shares/lookup', { quiz: previousPayload });
        if (!r.ok) { toast('Saved.'); return; }
      }
      if (checkShareable(quiz)) throw new Error(checkShareable(quiz));
      await ensureShortLink(quiz, previousPayload);
      toast(`Saved. Your share link now shows the new version${quiz.isPublic ? ', in Discover too' : ''}.`);
    } catch (e) {
      toast("Saved, but the share link couldn't be updated: " + e.message, true);
    }
    return;
  }
  toast(quiz.sharedFull ? 'Saved. Share it again to send the new version.' : 'Saved.');
}

// Progress is keyed by question index. Questions that are unchanged keep their answers,
// flags and hints at their new positions; new questions are added to the end of the run.
function remapProgress(id, oldQs, newQs) {
  const old = store.progress[id];
  const pool = new Map();
  oldQs.forEach((q, i) => { const k = questionKey(q); pool.has(k) ? pool.get(k).push(i) : pool.set(k, [i]); });
  const map = new Map(); // old index -> new index
  newQs.forEach((q, ni) => { const l = pool.get(questionKey(q)); if (l?.length) map.set(l.shift(), ni); });
  const fromOld = new Set(map.values());
  const added = newQs.map((_, i) => i).filter(i => !fromOld.has(i));
  // A run in the quiz's own order stays that way; a shuffled or partial run keeps its order and gets new questions at the end.
  const natural = old.order.length === oldQs.length && old.order.every((qi, k) => qi === k);
  let order = natural ? newQs.map((_, i) => i) : [...old.order.filter(i => map.has(i)).map(i => map.get(i)), ...added];
  if (!order.length) order = newQs.map((_, i) => i);
  const remap = obj => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => map.has(+k)).map(([k, v]) => [map.get(+k), v]));
  const cur = old.order[old.pos];
  let pos = map.has(cur) ? order.indexOf(map.get(cur)) : old.pos;
  pos = Math.max(0, Math.min(order.length - 1, pos));
  const answers = remap(old.answers);
  store.progress[id] = {
    ...old, order, pos, answers, flags: remap(old.flags), hints: remap(old.hints),
    finished: old.finished && order.every(i => answers[i] !== undefined),
    updated: Date.now(),
  };
}
