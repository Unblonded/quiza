/* Quiza parsers: JSON, plain text and CSV into a common question shape. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// Resolve an answer spec (index, letter, number string, or option text) to a 0-based index.
function resolveAnswer(ans, options, oneBased = false) {
  if (ans === undefined || ans === null || ans === '') return -1;
  if (Array.isArray(ans)) ans = ans[0];
  if (typeof ans === 'number') {
    const i = oneBased ? ans - 1 : ans;
    return i >= 0 && i < options.length ? i : -1;
  }
  let s = String(ans).trim();
  const textMatch = options.findIndex(o => o.trim().toLowerCase() === s.toLowerCase());
  if (textMatch >= 0) return textMatch;
  s = s.replace(/^[\(\[]|[\)\]\.:]$/g, '').trim();
  if (/^[A-Za-z]$/.test(s)) {
    const i = LETTERS.indexOf(s.toUpperCase());
    return i < options.length ? i : -1;
  }
  if (/^\d+$/.test(s)) {
    const i = parseInt(s, 10) - (oneBased ? 1 : 0);
    return i >= 0 && i < options.length ? i : -1;
  }
  // "B) Paris" style
  const m = s.match(/^([A-Za-z])[\)\.:]\s/);
  if (m) return LETTERS.indexOf(m[1].toUpperCase());
  return -1;
}

// JSON.parse, but forgiving of the slips AI chats make: curly "smart" quotes
// around keys and strings, and trailing commas before } or ].
function lenientJSON(text) {
  try { return JSON.parse(text); } catch (first) {
    const fixed = text
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/,(\s*[}\]])/g, '$1');
    try { return JSON.parse(fixed); } catch (e) {
      throw new Error('This looks like JSON but has a syntax error: ' + first.message);
    }
  }
}

// If an AI wrapped the JSON in chat ("Here's your quiz: {...} Good luck!"), pull out the JSON part.
function extractJSON(text) {
  const start = text.search(/[\[{]/);
  const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (start < 0 || end <= start) return null;
  const inner = text.slice(start, end + 1);
  return /"(questions|question|options)"\s*:/.test(inner) ? inner : null;
}

function parseJSON(text) {
  const data = lenientJSON(text);
  let title = null, list = data;
  if (!Array.isArray(data)) {
    title = data.title || data.name || null;
    list = data.questions || data.items || data.quiz || data.data;
    if (!Array.isArray(list)) throw new Error('JSON must be an array of questions, or an object with a "questions" array.');
  }
  const questions = list.map((q, n) => {
    const question = q.question ?? q.q ?? q.prompt ?? q.text ?? q.title;
    let options = q.options ?? q.choices ?? q.answers ?? q.alternatives;
    if (options && !Array.isArray(options) && typeof options === 'object') {
      // {"A": "...", "B": "..."} form
      options = Object.keys(options).sort().map(k => options[k]);
    }
    if (!question) throw new Error(`Question ${n + 1}: missing "question" field.`);
    if (!Array.isArray(options) || options.length < 2) throw new Error(`Question ${n + 1}: needs an "options" array with at least 2 entries.`);
    options = options.map(o => typeof o === 'object' && o !== null ? (o.text ?? o.label ?? JSON.stringify(o)) : String(o));
    // options given as objects with a correct flag
    let answer = -1;
    const raw = q.options ?? q.choices ?? q.answers;
    if (Array.isArray(raw)) answer = raw.findIndex(o => o && typeof o === 'object' && (o.correct === true || o.isCorrect === true));
    if (answer < 0) answer = resolveAnswer(q.answer ?? q.correct ?? q.correctAnswer ?? q.correct_answer ?? q.answerIndex ?? q.key, options);
    if (answer < 0) throw new Error(`Question ${n + 1}: couldn't work out the correct answer. Use "answer": 0 (index), "B" (letter), or the exact option text.`);
    return { q: String(question), options, answer, explanation: q.explanation ?? q.explain ?? q.reason ?? '' };
  });
  return { title, questions };
}

const RE_OPTION = /^\s*(\*?)\s*\(?([A-Za-z])[\)\.:]\s+(.+)$/;
const RE_BULLET = /^\s*([-*•])\s+(.+)$/;
const RE_ANSWER = /^\s*(answer|ans|correct(?: answer)?|key)\s*[:=\-]\s*(.+)$/i;
const RE_EXPLAIN = /^\s*(explanation|explain|reason|why)\s*[:=\-]\s*(.+)$/i;
const RE_QSTART = /^\s*(?:Q(?:uestion)?\s*\d*\s*[:.)\-]|\d+\s*[.)]\s+)/i;
const RE_TITLE = /^\s*(?:#\s+|title\s*:\s*)(.+)$/i;
const CORRECT_MARK = /\s*(\(correct\)|\[correct\]|\[x\]|✓|✔|\*)\s*$/i;

function parseText(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let title = null;
  const out = [];
  let cur = null;
  const flush = () => {
    if (cur && (cur.q || cur.options.length)) out.push(cur);
    cur = null;
  };
  const newQ = () => { flush(); cur = { q: '', options: [], markedIdx: -1, ansRaw: null, explanation: '', line: 0 }; };

  lines.forEach((raw, ln) => {
    // Tolerate markdown that AI chats tend to add: **bold**, ## subheadings, --- rules.
    const line = raw.trimEnd()
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/__(.+?)__/g, '$1')
      .replace(/^\s*#{2,6}\s+/, '');
    const isBreak = !line.trim() || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line);
    if (isBreak) {
      if (cur && cur.options.length) flush();
      else if (cur) cur.brk = true; // text with no options yet: drop it if more plain text follows
      return;
    }
    const t = line.match(RE_TITLE);
    // A "# Title" before any options counts as the title; chatter above it is dropped.
    if (t && out.length === 0 && !title && (!cur || !cur.options.length)) { title = t[1].trim(); cur = null; return; }

    let m;
    if (cur && (m = line.match(RE_ANSWER))) { cur.ansRaw = m[2].trim(); return; }
    if (cur && (m = line.match(RE_EXPLAIN))) { cur.explanation = m[2].trim(); return; }

    // A new question starts if: nothing open, or current already has options and this isn't an option
    const optM = line.match(RE_OPTION);
    const bulM = !optM && line.match(RE_BULLET);
    const isOpt = cur && cur.q && (optM || bulM);

    if (!isOpt) {
      if (cur && cur.brk && !cur.options.length) cur = null; // discard stray intro text
      if (!cur || cur.options.length || cur.ansRaw) newQ();
      const qText = line.replace(RE_QSTART, '').trim();
      cur.q = cur.q ? cur.q + '\n' + qText : qText;
      cur.line = cur.line || ln + 1;
      return;
    }
    let optText, starred;
    if (optM) { starred = !!optM[1]; optText = optM[3]; }
    else { starred = bulM[1] === '*'; optText = bulM[2]; }
    if (CORRECT_MARK.test(optText) && !/\*\*$/.test(optText)) { starred = true; optText = optText.replace(CORRECT_MARK, ''); }
    if (starred) cur.markedIdx = cur.options.length;
    cur.options.push(optText.trim());
  });
  flush();

  const errors = [];
  const questions = [];
  out.forEach((c, n) => {
    // Text-only blocks at the very start or end are AI chatter ("Here's your quiz!"), not questions.
    if (!c.options.length && (n === 0 || n === out.length - 1)) return;
    if (c.options.length < 2) { errors.push(`Line ${c.line}: "${c.q.slice(0, 40)}" has fewer than 2 options.`); return; }
    let answer = c.markedIdx;
    if (c.ansRaw !== null) answer = resolveAnswer(c.ansRaw, c.options, true);
    if (answer < 0) { errors.push(`Line ${c.line}: "${c.q.slice(0, 40)}" has no recognizable answer.`); return; }
    questions.push({ q: c.q, options: c.options, answer, explanation: c.explanation });
  });
  if (!questions.length) throw new Error('No valid questions found.\n' + (errors.length ? errors.slice(0, 5).join('\n') : 'Each question needs options on their own lines (A) …, B) …) and an Answer: line.'));
  return { title, questions, warnings: errors };
}

function parseCSVRows(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); rows.push(row); row = []; f = '';
    } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}

function parseCSV(text) {
  let rows = parseCSVRows(text);
  let hasExplain = false, width = 0;
  if (rows.length && /^question$/i.test(rows[0][0].trim())) {
    hasExplain = /^explanation$/i.test((rows[0][rows[0].length - 1] || '').trim());
    width = rows[0].length;
    rows = rows.slice(1);
  }
  const questions = rows.map((r, n) => {
    r = r.map(x => x.trim());
    let explanation = '';
    if (hasExplain) {
      while (r.length < width) r.push('');
      explanation = r.splice(width - 1).join(', ');
    }
    while (r.length && r[r.length - 1] === '') r.pop();
    const ans = r.pop();
    const [q, ...options] = r;
    const opts = options.filter(Boolean);
    if (opts.length < 2) throw new Error(`CSV row ${n + 1}: needs a question, at least 2 options, then the answer.`);
    const answer = resolveAnswer(ans, opts, true);
    if (answer < 0) throw new Error(`CSV row ${n + 1}: answer "${ans}" doesn't match an option (use a letter, 1-based number, or the option text).`);
    return { q, options: opts, answer, explanation };
  });
  return { title: null, questions };
}

function looksLikeCSV(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return false;
  if (/^"?question"?\s*,/i.test(lines[0])) return true;
  if (lines.some(l => RE_OPTION.test(l) || RE_ANSWER.test(l))) return false;
  return lines.every(l => (l.match(/,/g) || []).length >= 3);
}

function parseFile(name, text) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  // Drop ``` code fences (AI replies often wrap output in them).
  const trimmed = text.replace(/^\uFEFF/, '').replace(/^\s*```[\w-]*\s*$/gm, '').trim();
  if (!trimmed) throw new Error('The file is empty.');
  if (ext === 'json' || /^[\[{]/.test(trimmed)) return parseJSON(extractJSON(trimmed) || trimmed);
  const embedded = extractJSON(trimmed);
  if (embedded) return parseJSON(embedded);
  if (ext === 'csv' || (ext !== 'txt' && looksLikeCSV(trimmed))) return parseCSV(trimmed);
  return parseText(trimmed);
}
