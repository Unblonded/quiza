/* Quiza Discover: search quizzes that people have made public.
 * Needs the Node server (public quizzes are short links stored there), so on a
 * static host the section stays hidden. Opening a result goes through the normal
 * shared-quiz preview, where it can be saved to your library.
 */

const disc = { q: '', sort: 'recent', page: 0, results: [], more: false, seq: 0, loaded: false };
let discTimer;

function renderDiscover() {
  const el = document.getElementById('discover');
  if (!el) return;
  if (typeof serverAvailable === 'undefined' || !serverAvailable) { el.innerHTML = ''; return; }
  el.innerHTML = `
    <div class="sec"><h2>Discover</h2><span class="count">Public quizzes from everyone</span></div>
    <div class="toolbar">
      <label class="search">${I.search}<input id="discQ" placeholder="Search public quizzes" value="${esc(disc.q)}" autocomplete="off"
        oninput="disc.q=this.value;clearTimeout(discTimer);discTimer=setTimeout(()=>searchPublic(true),250)"></label>
      <select class="sort" onchange="disc.sort=this.value;searchPublic(true)">
        <option value="recent" ${disc.sort === 'recent' ? 'selected' : ''}>Newest</option>
        <option value="popular" ${disc.sort === 'popular' ? 'selected' : ''}>Most opened</option>
      </select>
    </div>
    <div class="grid" id="discResults"></div>
    <div class="row" style="justify-content:center;margin-top:12px" id="discMore"></div>`;
  searchPublic(true);
}

async function searchPublic(reset) {
  if (reset) { disc.page = 0; disc.results = []; }
  const seq = ++disc.seq;
  const box = document.getElementById('discResults');
  if (box && reset && !disc.loaded) box.innerHTML = '<div class="card empty" style="grid-column:1/-1">Loading…</div>';
  try {
    const qs = new URLSearchParams({ q: disc.q.trim(), sort: disc.sort, page: disc.page });
    const r = await api('GET', '/api/public?' + qs);
    if (seq !== disc.seq) return; // a newer search started
    if (!r.ok) throw new Error(r.data.error || 'HTTP ' + r.status);
    disc.results.push(...r.data.results);
    disc.more = r.data.more;
    disc.loaded = true;
  } catch (e) {
    if (seq !== disc.seq) return;
    const b = document.getElementById('discResults');
    if (b) b.innerHTML = `<div class="card empty" style="grid-column:1/-1"><strong>Couldn't load public quizzes</strong>${esc(e.message)}</div>`;
    return;
  }
  drawDiscover();
}

function drawDiscover() {
  const box = document.getElementById('discResults'), more = document.getElementById('discMore');
  if (!box) return;
  const mine = new Set(Object.values(store.quizzes).flatMap(q => [q.shareId, q.shareKey?.startsWith('s:') ? q.shareKey.slice(2) : null]).filter(Boolean));
  box.innerHTML = disc.results.length ? disc.results.map(r => `
    <div class="card qcard disc" style="--h:${hueOf(r.id)}">
      <div class="head"><div style="flex:1;min-width:0">
        <h3>${esc(r.title)}</h3>
        <div class="meta">${r.count} question${r.count === 1 ? '' : 's'} · ${timeAgo(r.published)}${r.opens ? ` · opened ${r.opens}×` : ''}</div>
      </div></div>
      <ul class="disc-sample">${r.sample.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
      <div class="foot">
        <button class="btn primary sm" onclick="openDiscovered('${r.id}')">Preview ${I.next}</button>
        <span class="spacer"></span>
        ${mine.has(r.id) ? '<span class="tag done">In your library</span>' : ''}
      </div>
    </div>`).join('')
    : `<div class="card empty" style="grid-column:1/-1"><strong>${disc.q.trim() ? 'No public quizzes match' : 'No public quizzes yet'}</strong>${disc.q.trim() ? 'Try other words.' : 'Share one of yours and switch on “List in Discover” to be the first.'}</div>`;
  more.innerHTML = disc.more ? `<button class="btn" onclick="disc.page++;searchPublic(false)">Show more</button>` : '';
}

function openDiscovered(id) {
  openedFromDiscover = true;
  location.hash = 's=' + id; // handled by share.js like any short link
}

function timeAgo(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  if (s < 86400 * 30) return Math.round(s / 86400) + ' d ago';
  return new Date(t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}
