import { createDb, DEMO } from './db.js';
import { esc, norm, matchRecipe, scaleAmount, fmtMin, compressImage, dataUrlToBlob, blobToDataUrl, parseIngredientText } from './util.js';

const $app = document.getElementById('app');
const CACHE = 'kb_cache_v1';
const URLS = 'kb_urls_v1';
const UI = 'kb_ui_v1';

const state = {
  db: null, user: null,
  recipes: [], urls: {},
  query: '', tags: new Set(), quick: false,
  servings: {},           // pro Rezept gewählte Personenzahl
  checked: {},            // abgehakte Zutaten / Schritte pro Rezept
  editing: null,          // Entwurf im Editor
  cookStep: 0, wakeLock: null,
};

// ---------- Persistenz (Cache für schnelles Laden / offline) ----------
const ls = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
function saveCache() { ls.set(CACHE, state.recipes); }
function saveUi() { ls.set(UI, { query: state.query, tags: [...state.tags], quick: state.quick }); }

// ---------- Icons ----------
const I = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5s6 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14.5c2.4 0 4.2 1.5 4.6 4"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>',
  pot: '<svg viewBox="0 0 24 24"><path d="M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M2 10h20M9 6c0-1 .6-2 1.5-2M14 6c0-1 .6-2 1.5-2"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
};

// ---------- Helfer ----------
const byId = (id) => state.recipes.find((r) => r.id === id);
const allTags = () => {
  const c = {};
  state.recipes.forEach((r) => (r.tags || []).forEach((t) => (c[t] = (c[t] || 0) + 1)));
  return Object.keys(c).sort((a, b) => c[b] - c[a] || a.localeCompare(b, 'de'));
};
const go = (hash) => { location.hash = hash; };
function toast(msg, ms = 2200) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function imgHtml(r, cls) {
  const url = r.image_path && state.urls[r.image_path];
  if (url) return `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy">`;
  return `<div class="${cls} ph" style="--h:${hue(r.title)}">${I.pot}</div>`;
}
function hue(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return 10 + (h % 40); }

async function refreshImageUrls(force = false) {
  const now = Date.now();
  const cached = ls.get(URLS, {});
  const paths = [...new Set(state.recipes.map((r) => r.image_path).filter(Boolean))];
  const missing = paths.filter((p) => force || !cached[p] || cached[p].exp < now);
  for (const p of paths) if (cached[p] && cached[p].exp >= now) state.urls[p] = cached[p].url;
  if (!missing.length) return;
  try {
    const fresh = await state.db.imageUrls(missing);
    for (const [p, u] of Object.entries(fresh)) { state.urls[p] = u; cached[p] = { url: u, exp: now + 6 * 864e5 }; }
    if (!DEMO) ls.set(URLS, cached);
  } catch (e) { console.warn('Bilder', e); }
}

async function sync() {
  try {
    state.recipes = await state.db.list();
    saveCache();
    await refreshImageUrls();
    render();
  } catch (e) {
    console.warn(e);
    if (e?.status === 401 || /JWT/i.test(e?.message || '')) { state.user = null; render(); }
    else toast('Offline – zeige gespeicherte Rezepte');
  }
}

// =====================================================================
// Views
// =====================================================================
function viewLogin() {
  $app.innerHTML = `
  <main class="login">
    <div class="login-card">
      <div class="logo">${I.pot}</div>
      <h1 class="serif">Kochbuch</h1>
      <p class="muted">Bitte anmelden</p>
      <form id="loginForm">
        <label>E-Mail<input name="email" type="email" autocomplete="username" required></label>
        <label>Passwort<input name="password" type="password" autocomplete="current-password" required></label>
        <button class="btn primary block" type="submit">Anmelden</button>
        <p class="err" id="loginErr"></p>
      </form>
    </div>
  </main>`;
  document.getElementById('loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Anmelden …';
    try {
      await state.db.signIn(f.get('email').trim(), f.get('password'));
      state.user = await state.db.user();
      await sync(); route();
    } catch (err) {
      document.getElementById('loginErr').textContent = /invalid/i.test(err.message) ? 'E-Mail oder Passwort falsch.' : err.message;
      btn.disabled = false; btn.textContent = 'Anmelden';
    }
  };
}

function viewList() {
  const tags = allTags();
  $app.innerHTML = `
  <header class="top">
    <div class="bar">
      <h1 class="serif">Kochbuch</h1>
      <a class="icon-btn" href="#/einstellungen" aria-label="Einstellungen">${I.gear}</a>
    </div>
    <div class="search">
      ${I.search}
      <input id="q" type="search" placeholder="Rezept oder Zutat suchen …" value="${esc(state.query)}" autocomplete="off" enterkeyhint="search">
      <button class="clear ${state.query ? '' : 'hide'}" id="qClear" aria-label="Suche löschen">${I.x}</button>
    </div>
    <div class="chips" id="chips">
      <button class="chip ${state.quick ? 'on' : ''}" data-quick>${I.clock}≤ 30 min</button>
      ${tags.map((t) => `<button class="chip ${state.tags.has(t) ? 'on' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}
    </div>
  </header>
  ${DEMO ? '<div class="demo">Demo-Modus: Daten nur in diesem Browser. Supabase in <code>config.js</code> eintragen.</div>' : ''}
  <main class="list" id="list"></main>
  <a class="fab" href="#/neu" aria-label="Neues Rezept">${I.plus}</a>`;

  const q = document.getElementById('q');
  q.oninput = () => { state.query = q.value; document.getElementById('qClear').classList.toggle('hide', !q.value); renderListItems(); saveUi(); };
  document.getElementById('qClear').onclick = () => { state.query = ''; q.value = ''; q.focus(); renderListItems(); saveUi(); document.getElementById('qClear').classList.add('hide'); };
  document.getElementById('chips').onclick = (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    if (b.hasAttribute('data-quick')) state.quick = !state.quick;
    else { const t = b.dataset.tag; state.tags.has(t) ? state.tags.delete(t) : state.tags.add(t); }
    b.classList.toggle('on'); renderListItems(); saveUi();
  };
  renderListItems();
}

function renderListItems() {
  const el = document.getElementById('list'); if (!el) return;
  let rows = state.recipes
    .filter((r) => !state.quick || (r.total_min && r.total_min <= 30))
    .filter((r) => [...state.tags].every((t) => (r.tags || []).includes(t)))
    .map((r) => ({ r, m: matchRecipe(r, state.query) }))
    .filter((x) => x.m.ok);
  if (state.query) rows.sort((a, b) => b.m.score - a.m.score || a.r.title.localeCompare(b.r.title, 'de'));
  else rows.sort((a, b) => a.r.title.localeCompare(b.r.title, 'de'));

  if (!state.recipes.length) {
    el.innerHTML = `<div class="empty">${I.pot}<p>Noch keine Rezepte.</p><p class="muted">Tippe auf <b>+</b> für ein neues Rezept oder importiere sie unter <a href="#/einstellungen">Einstellungen</a>.</p></div>`;
    return;
  }
  if (!rows.length) { el.innerHTML = `<div class="empty"><p>Nichts gefunden.</p><p class="muted">Andere Suche oder Filter probieren.</p></div>`; return; }

  el.innerHTML = `<p class="count muted">${rows.length} ${rows.length === 1 ? 'Rezept' : 'Rezepte'}</p>` + rows.map(({ r, m }) => `
    <a class="row" href="#/r/${r.id}">
      ${imgHtml(r, 'thumb')}
      <div class="row-body">
        <h2 class="serif">${esc(r.title)}</h2>
        <div class="meta">
          ${r.total_min ? `<span>${I.clock}${fmtMin(r.total_min)}</span>` : ''}
          ${r.servings ? `<span>${I.people}${r.servings}</span>` : ''}
          ${(r.tags || []).slice(0, 3).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
        </div>
        ${m.hits.length ? `<div class="hit">mit ${m.hits.slice(0, 3).map(esc).join(', ')}</div>` : ''}
      </div>
    </a>`).join('');
}

function ingredientList(r, factor, ck) {
  let html = '<ul class="ings">';
  (r.ingredients || []).forEach((it, i) => {
    if ('group' in it) { html += `<li class="grp">${esc(it.group) || '<hr>'}</li>`; return; }
    html += `<li class="ing ${ck.has('i' + i) ? 'done' : ''}" data-ck="i${i}">
      <span class="amt">${esc(scaleAmount(it.amount, factor))}</span><span class="nm">${esc(it.name)}</span></li>`;
  });
  return html + '</ul>';
}

function viewDetail(id) {
  const r = byId(id);
  if (!r) { $app.innerHTML = `<main class="pad"><p>Rezept nicht gefunden.</p><a class="btn" href="#/">Zur Übersicht</a></main>`; return; }
  const sv = state.servings[id] ?? r.servings;
  const factor = r.servings && sv ? sv / r.servings : 1;
  const ck = (state.checked[id] ||= new Set());

  $app.innerHTML = `
  <div class="detail">
    <div class="hero">
      ${imgHtml(r, 'hero-img')}
      <a class="icon-btn float left" href="#/" aria-label="Zurück">${I.back}</a>
      <a class="icon-btn float right" href="#/r/${id}/bearbeiten" aria-label="Bearbeiten">${I.edit}</a>
    </div>
    <main class="pad">
      <h1 class="serif title">${esc(r.title)}</h1>
      <div class="facts">
        ${r.prep_min ? `<div><small>Vorbereitung</small><b>${fmtMin(r.prep_min)}</b></div>` : ''}
        ${r.total_min ? `<div><small>Gesamtzeit</small><b>${fmtMin(r.total_min)}</b></div>` : ''}
        ${(r.tags || []).length ? `<div class="tags">${r.tags.map((t) => `<a class="tag" href="#/" data-filter="${esc(t)}">${esc(t)}</a>`).join('')}</div>` : ''}
      </div>
      <button class="btn primary block big" id="cookBtn">${I.play} Kochmodus starten</button>

      <section>
        <div class="sec-head">
          <h2 class="serif">Zutaten</h2>
          ${r.servings ? `
          <div class="stepper" aria-label="Personen">
            <button data-sv="-1" aria-label="weniger">−</button>
            <span>${I.people}<b>${sv}</b></span>
            <button data-sv="1" aria-label="mehr">+</button>
          </div>` : ''}
        </div>
        ${factor !== 1 ? `<p class="scaled">Umgerechnet von ${r.servings} auf ${sv} Personen <button class="link" data-sv="reset">zurücksetzen</button></p>` : ''}
        ${ingredientList(r, factor, ck)}
      </section>

      <section>
        <h2 class="serif">Anleitung</h2>
        <ol class="steps">
          ${(r.steps || []).map((s, i) => `<li class="${ck.has('s' + i) ? 'done' : ''}" data-ck="s${i}"><span class="n">${i + 1}</span><p>${esc(s)}</p></li>`).join('')}
        </ol>
      </section>

      <section>
        <h2 class="serif">Notizen</h2>
        <textarea id="notes" class="notes" rows="3" placeholder="Eigene Notizen, z.B. «nächstes Mal weniger Salz» …">${esc(r.notes)}</textarea>
        <p class="muted small" id="notesState"></p>
      </section>
    </main>
  </div>`;

  $app.querySelector('.detail').onclick = (e) => {
    const svb = e.target.closest('[data-sv]');
    if (svb) {
      const v = svb.dataset.sv;
      state.servings[id] = v === 'reset' ? r.servings : Math.max(1, Math.min(50, sv + Number(v)));
      const y = scrollY; viewDetail(id); scrollTo(0, y); return;
    }
    const c = e.target.closest('[data-ck]');
    if (c) { const k = c.dataset.ck; ck.has(k) ? ck.delete(k) : ck.add(k); c.classList.toggle('done'); return; }
    const tf = e.target.closest('[data-filter]');
    if (tf) { state.tags = new Set([tf.dataset.filter]); state.query = ''; saveUi(); }
  };
  document.getElementById('cookBtn').onclick = () => { state.cookStep = 0; go(`#/r/${id}/kochen`); };

  const notes = document.getElementById('notes');
  autoGrow(notes);
  let t;
  notes.oninput = () => { autoGrow(notes); clearTimeout(t); t = setTimeout(saveNotes, 900); document.getElementById('notesState').textContent = '…'; };
  notes.onblur = () => { clearTimeout(t); saveNotes(); };
  async function saveNotes() {
    if (notes.value === (r.notes || '')) { document.getElementById('notesState').textContent = ''; return; }
    try {
      const saved = await state.db.save({ ...r, notes: notes.value });
      Object.assign(r, saved); saveCache();
      const el = document.getElementById('notesState'); if (el) el.textContent = 'Gespeichert ✓';
    } catch (e) { toast('Notiz nicht gespeichert: ' + e.message); }
  }
}

// ---------- Kochmodus ----------
async function lockScreen() {
  try { if ('wakeLock' in navigator && !state.wakeLock) { state.wakeLock = await navigator.wakeLock.request('screen'); state.wakeLock.addEventListener('release', () => (state.wakeLock = null)); } } catch {}
}
function releaseScreen() { state.wakeLock?.release?.(); state.wakeLock = null; }

function viewCook(id) {
  const r = byId(id); if (!r) return go('#/');
  const steps = r.steps?.length ? r.steps : ['(Keine Anleitung erfasst)'];
  state.cookStep = Math.max(0, Math.min(steps.length - 1, state.cookStep));
  const sv = state.servings[id] ?? r.servings;
  const factor = r.servings && sv ? sv / r.servings : 1;
  const ck = (state.checked[id] ||= new Set());
  const n = state.cookStep;
  lockScreen();

  $app.innerHTML = `
  <div class="cook">
    <header class="cook-top">
      <a class="icon-btn" href="#/r/${id}" aria-label="Kochmodus beenden">${I.x}</a>
      <div class="cook-title"><span class="serif">${esc(r.title)}</span><small>Schritt ${n + 1} von ${steps.length}${sv ? ` · ${sv} Pers.` : ''}</small></div>
      <button class="icon-btn" id="ingBtn" aria-label="Zutaten">${I.list}</button>
    </header>
    <div class="progress"><span style="width:${((n + 1) / steps.length) * 100}%"></span></div>
    <main class="cook-step" id="cookStep">
      <div class="big-n">${n + 1}</div>
      <p>${esc(steps[n])}</p>
    </main>
    <nav class="cook-nav">
      <button class="btn" id="prev" ${n === 0 ? 'disabled' : ''}>Zurück</button>
      ${n < steps.length - 1 ? '<button class="btn primary" id="next">Weiter</button>' : `<a class="btn primary" href="#/r/${id}">Fertig ✓</a>`}
    </nav>
    <div class="sheet" id="sheet" hidden>
      <div class="sheet-card">
        <div class="sheet-head"><h2 class="serif">Zutaten${sv ? ` · ${sv} Pers.` : ''}</h2><button class="icon-btn" id="sheetClose" aria-label="Schliessen">${I.x}</button></div>
        ${ingredientList(r, factor, ck)}
      </div>
    </div>
  </div>`;

  const move = (d) => { state.cookStep += d; viewCook(id); };
  document.getElementById('prev').onclick = () => move(-1);
  document.getElementById('next')?.addEventListener('click', () => move(1));
  const sheet = document.getElementById('sheet');
  document.getElementById('ingBtn').onclick = () => (sheet.hidden = false);
  document.getElementById('sheetClose').onclick = () => (sheet.hidden = true);
  sheet.onclick = (e) => {
    if (e.target === sheet) { sheet.hidden = true; return; }
    const c = e.target.closest('[data-ck]'); if (c) { const k = c.dataset.ck; ck.has(k) ? ck.delete(k) : ck.add(k); c.classList.toggle('done'); }
  };
  // Wischen
  const st = document.getElementById('cookStep'); let x0 = null;
  st.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
  st.addEventListener('touchend', (e) => {
    if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (dx < -60 && n < steps.length - 1) move(1); else if (dx > 60 && n > 0) move(-1);
  });
}

// ---------- Editor ----------
function blankRecipe() {
  return { title: '', servings: 4, prep_min: null, total_min: null, tags: [], ingredients: [{ name: '', amount: '' }], steps: [''], notes: '', image_path: null };
}

function viewEdit(id) {
  if (!state.editing || state.editing._for !== (id || 'neu')) {
    const src = id ? byId(id) : blankRecipe();
    if (!src) return go('#/');
    state.editing = { ...structuredClone(src), _for: id || 'neu', _img: undefined };
  }
  const d = state.editing;
  const tags = [...new Set([...allTags(), ...d.tags])];
  const imgUrl = d._img ? d._img.url : d._img === null ? null : d.image_path && state.urls[d.image_path];

  $app.innerHTML = `
  <header class="top slim">
    <div class="bar">
      <a class="icon-btn" href="${id ? `#/r/${id}` : '#/'}" id="cancel" aria-label="Abbrechen">${I.back}</a>
      <h1 class="serif">${id ? 'Bearbeiten' : 'Neues Rezept'}</h1>
      <button class="btn primary sm" id="save">Speichern</button>
    </div>
  </header>
  <main class="pad editor">
    <label class="photo ${imgUrl ? 'has' : ''}">
      ${imgUrl ? `<img src="${esc(imgUrl)}" alt="">` : `<span>${I.camera}<br>Foto hinzufügen <small>(optional)</small></span>`}
      <input type="file" accept="image/*" id="photo" hidden>
    </label>
    ${imgUrl ? '<button class="link danger" id="rmPhoto">Foto entfernen</button>' : ''}

    <label>Titel<input id="f_title" value="${esc(d.title)}" placeholder="z.B. Riz Casimir" autocomplete="off" enterkeyhint="next"></label>
    <div class="grid3">
      <label>Personen<input id="f_servings" type="number" inputmode="numeric" min="1" value="${d.servings ?? ''}"></label>
      <label>Vorb. (min)<input id="f_prep" type="number" inputmode="numeric" min="0" value="${d.prep_min ?? ''}"></label>
      <label>Total (min)<input id="f_total" type="number" inputmode="numeric" min="0" value="${d.total_min ?? ''}"></label>
    </div>

    <fieldset>
      <legend>Kategorien</legend>
      <div class="chips wrap" id="tagChips">
        ${tags.map((t) => `<button type="button" class="chip ${d.tags.includes(t) ? 'on' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}
      </div>
      <div class="inline"><input id="newTag" placeholder="Neue Kategorie …" enterkeyhint="done"><button type="button" class="btn sm" id="addTag">Hinzufügen</button></div>
    </fieldset>

    <fieldset>
      <legend>Zutaten</legend>
      <div id="ings"></div>
      <div class="row-btns">
        <button type="button" class="btn sm" id="addIng">${I.plus} Zutat</button>
        <button type="button" class="btn sm ghost" id="addGrp">${I.plus} Zwischentitel</button>
        <button type="button" class="btn sm ghost" id="pasteIng">Text einfügen</button>
      </div>
      <div id="pasteBox" hidden>
        <textarea id="pasteText" rows="6" placeholder="Eine Zutat pro Zeile, z.B.&#10;250g Langkornreis&#10;Curry | 1 EL&#10;&#10;Sauce:&#10;2dl Halbrahm"></textarea>
        <button type="button" class="btn sm primary" id="pasteGo">Übernehmen</button>
      </div>
    </fieldset>

    <fieldset>
      <legend>Anleitung</legend>
      <div id="steps"></div>
      <button type="button" class="btn sm" id="addStep">${I.plus} Schritt</button>
    </fieldset>

    <label>Notizen<textarea id="f_notes" rows="3">${esc(d.notes)}</textarea></label>

    ${id ? `<button class="btn danger block" id="del">${I.trash} Rezept löschen</button>` : ''}
  </main>`;

  renderIngRows(); renderStepRows();
  autoGrow(document.getElementById('f_notes'));

  const bind = (sel, key, num) => { document.getElementById(sel).oninput = (e) => { d[key] = num ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value; }; };
  bind('f_title', 'title'); bind('f_servings', 'servings', 1); bind('f_prep', 'prep_min', 1); bind('f_total', 'total_min', 1); bind('f_notes', 'notes');

  document.getElementById('photo').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const blob = await compressImage(f); d._img = { blob, url: URL.createObjectURL(blob) }; viewEdit(id); }
    catch { toast('Bild konnte nicht gelesen werden'); }
  };
  document.getElementById('rmPhoto')?.addEventListener('click', () => { d._img = null; viewEdit(id); });

  document.getElementById('tagChips').onclick = (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    const t = b.dataset.tag; d.tags = d.tags.includes(t) ? d.tags.filter((x) => x !== t) : [...d.tags, t]; b.classList.toggle('on');
  };
  const addTag = () => {
    const inp = document.getElementById('newTag'); const t = inp.value.trim(); if (!t) return;
    if (!d.tags.includes(t)) d.tags.push(t);
    viewEdit(id);
  };
  document.getElementById('addTag').onclick = addTag;
  document.getElementById('newTag').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } };

  document.getElementById('addIng').onclick = () => { d.ingredients.push({ name: '', amount: '' }); renderIngRows(true); };
  document.getElementById('addGrp').onclick = () => { d.ingredients.push({ group: '' }); renderIngRows(true); };
  document.getElementById('pasteIng').onclick = () => { const b = document.getElementById('pasteBox'); b.hidden = !b.hidden; if (!b.hidden) document.getElementById('pasteText').focus(); };
  document.getElementById('pasteGo').onclick = () => {
    const parsed = parseIngredientText(document.getElementById('pasteText').value);
    d.ingredients = d.ingredients.filter((i) => ('group' in i) || i.name || i.amount).concat(parsed);
    document.getElementById('pasteText').value = ''; document.getElementById('pasteBox').hidden = true; renderIngRows();
  };
  document.getElementById('addStep').onclick = () => { d.steps.push(''); renderStepRows(true); };

  document.getElementById('cancel').onclick = () => { state.editing = null; };
  document.getElementById('save').onclick = () => saveRecipe(id);
  document.getElementById('del')?.addEventListener('click', async () => {
    if (!confirm(`«${d.title}» wirklich löschen?`)) return;
    try {
      await state.db.remove(id); await state.db.removeImage(d.image_path);
      state.recipes = state.recipes.filter((r) => r.id !== id); saveCache(); state.editing = null;
      toast('Gelöscht'); go('#/');
    } catch (e) { toast('Fehler: ' + e.message); }
  });
}

function renderIngRows(focusLast) {
  const d = state.editing; const box = document.getElementById('ings');
  box.innerHTML = d.ingredients.map((it, i) => 'group' in it
    ? `<div class="ing-row grp" data-i="${i}">
         <input class="g" data-k="group" value="${esc(it.group)}" placeholder="Zwischentitel (z.B. Sauce) oder leer = Trennlinie">
         <button type="button" class="icon-btn sm" data-up aria-label="nach oben">${I.up}</button>
         <button type="button" class="icon-btn sm" data-rm aria-label="entfernen">${I.x}</button></div>`
    : `<div class="ing-row" data-i="${i}">
         <input class="a" data-k="amount" value="${esc(it.amount)}" placeholder="Menge" enterkeyhint="next">
         <input class="n" data-k="name" value="${esc(it.name)}" placeholder="Zutat" enterkeyhint="next">
         <button type="button" class="icon-btn sm" data-up aria-label="nach oben">${I.up}</button>
         <button type="button" class="icon-btn sm" data-rm aria-label="entfernen">${I.x}</button></div>`).join('');
  box.oninput = (e) => { const row = e.target.closest('[data-i]'); d.ingredients[row.dataset.i][e.target.dataset.k] = e.target.value; };
  box.onclick = (e) => {
    const row = e.target.closest('[data-i]'); if (!row) return; const i = Number(row.dataset.i);
    if (e.target.closest('[data-rm]')) { d.ingredients.splice(i, 1); renderIngRows(); }
    else if (e.target.closest('[data-up]') && i > 0) { [d.ingredients[i - 1], d.ingredients[i]] = [d.ingredients[i], d.ingredients[i - 1]]; renderIngRows(); }
  };
  // Enter: Menge → Zutat → neue Zeile
  box.onkeydown = (e) => {
    if (e.key !== 'Enter') return; e.preventDefault();
    const row = e.target.closest('[data-i]'); const i = Number(row.dataset.i);
    if (e.target.dataset.k === 'amount') row.querySelector('.n').focus();
    else if (i === d.ingredients.length - 1) { d.ingredients.push({ name: '', amount: '' }); renderIngRows(true); }
    else box.querySelector(`[data-i="${i + 1}"] input`).focus();
  };
  if (focusLast) box.querySelector('.ing-row:last-child input').focus();
}

function renderStepRows(focusLast) {
  const d = state.editing; const box = document.getElementById('steps');
  box.innerHTML = d.steps.map((s, i) => `
    <div class="step-row" data-i="${i}"><span class="n">${i + 1}</span>
      <textarea rows="2" placeholder="Schritt ${i + 1} …">${esc(s)}</textarea>
      <div class="col"><button type="button" class="icon-btn sm" data-up aria-label="nach oben">${I.up}</button>
      <button type="button" class="icon-btn sm" data-rm aria-label="entfernen">${I.x}</button></div></div>`).join('');
  box.querySelectorAll('textarea').forEach(autoGrow);
  box.oninput = (e) => { const row = e.target.closest('[data-i]'); d.steps[row.dataset.i] = e.target.value; autoGrow(e.target); };
  box.onclick = (e) => {
    const row = e.target.closest('[data-i]'); if (!row) return; const i = Number(row.dataset.i);
    if (e.target.closest('[data-rm]')) { d.steps.splice(i, 1); renderStepRows(); }
    else if (e.target.closest('[data-up]') && i > 0) { [d.steps[i - 1], d.steps[i]] = [d.steps[i], d.steps[i - 1]]; renderStepRows(); }
  };
  if (focusLast) box.querySelector('.step-row:last-child textarea').focus();
}

async function saveRecipe(id) {
  const d = state.editing;
  if (!d.title.trim()) { toast('Bitte einen Titel eingeben'); document.getElementById('f_title').focus(); return; }
  const btn = document.getElementById('save'); btn.disabled = true; btn.textContent = 'Speichert …';
  try {
    const clean = {
      ...d, title: d.title.trim(),
      ingredients: d.ingredients.filter((i) => ('group' in i) || i.name.trim() || i.amount.trim()).map((i) => ('group' in i) ? { group: i.group.trim() } : { name: i.name.trim(), amount: i.amount.trim() }),
      steps: d.steps.map((s) => s.trim()).filter(Boolean),
      notes: (d.notes || '').trim(),
    };
    const oldPath = d.image_path;
    if (d._img?.blob) clean.image_path = await state.db.uploadImage(d._img.blob);
    else if (d._img === null) clean.image_path = null;
    delete clean._for; delete clean._img;
    const saved = await state.db.save(clean);
    if (oldPath && oldPath !== saved.image_path) state.db.removeImage(oldPath).catch(() => {});
    const i = state.recipes.findIndex((r) => r.id === saved.id);
    if (i >= 0) state.recipes[i] = saved; else state.recipes.push(saved);
    saveCache();
    if (saved.image_path && d._img?.url) state.urls[saved.image_path] = d._img.url;
    await refreshImageUrls();
    state.editing = null;
    toast('Gespeichert ✓');
    go(`#/r/${saved.id}`);
  } catch (e) {
    toast('Fehler beim Speichern: ' + e.message, 4000);
    btn.disabled = false; btn.textContent = 'Speichern';
  }
}

// ---------- Einstellungen / Import / Export ----------
function viewSettings() {
  $app.innerHTML = `
  <header class="top slim"><div class="bar">
    <a class="icon-btn" href="#/" aria-label="Zurück">${I.back}</a><h1 class="serif">Einstellungen</h1><span></span>
  </div></header>
  <main class="pad settings">
    <section class="card">
      <h2>Konto</h2>
      <p class="muted">${DEMO ? 'Demo-Modus (keine Datenbank verbunden)' : `Angemeldet als <b>${esc(state.user?.email)}</b>`}</p>
      ${DEMO ? '' : '<button class="btn" id="logout">Abmelden</button>'}
    </section>
    <section class="card">
      <h2>Rezepte importieren / aktualisieren</h2>
      <p class="muted">Code hier einfügen und auf <b>Importieren</b> tippen. Neue Rezepte werden hinzugefügt, gleichnamige übersprungen. Update-Code (<code>"merge": true</code>) ändert bestehende Rezepte.</p>
      <textarea id="impText" class="paste" rows="5" placeholder='{ "recipes": [ … ] }' spellcheck="false" autocapitalize="off" autocorrect="off"></textarea>
      <div class="row-btns">
        <button class="btn primary" id="impGo">Importieren</button>
        <label class="btn ghost">oder Datei wählen …<input type="file" accept=".json,application/json" id="imp" hidden></label>
      </div>
      <p id="impState" class="small"></p>
    </section>
    <section class="card">
      <h2>Backup exportieren</h2>
      <p class="muted">Alle ${state.recipes.length} Rezepte inkl. Bilder als JSON-Datei herunterladen.</p>
      <button class="btn" id="exp">Exportieren</button>
      <p id="expState" class="small"></p>
    </section>
    <section class="card">
      <h2>Aktualisieren</h2>
      <button class="btn" id="reload">Rezepte neu laden</button>
    </section>
  </main>`;

  document.getElementById('logout')?.addEventListener('click', async () => {
    await state.db.signOut(); state.user = null; state.recipes = []; localStorage.removeItem(CACHE); localStorage.removeItem(URLS); go('#/'); route();
  });
  document.getElementById('reload').onclick = async () => { await sync(); await refreshImageUrls(true); toast('Aktualisiert'); viewSettings(); };
  document.getElementById('imp').onchange = async (e) => { const f = e.target.files[0]; if (f) importText(await f.text()); };
  document.getElementById('impGo').onclick = async () => {
    const t = document.getElementById('impText'); if (!t.value.trim()) { toast('Zuerst Code einfügen'); t.focus(); return; }
    const btn = document.getElementById('impGo'); btn.disabled = true;
    await importText(t.value); btn.disabled = false;
  };
  document.getElementById('exp').onclick = exportAll;
}

async function importText(text) {
  const out = document.getElementById('impState');
  let data;
  // Code-Block-Zeichen und typografische Anführungszeichen (iPhone) tolerieren
  const clean = text.trim().replace(/^```[a-z]*\s*/i, '').replace(/```\s*$/, '');
  try { data = JSON.parse(clean); } catch { try { data = JSON.parse(clean.replace(/[“”„]/g, '"')); } catch (e) { out.textContent = 'Der Code ist unvollständig oder fehlerhaft – bitte nochmals ganz kopieren.\n(' + e.message + ')'; return; } }
  const list = Array.isArray(data) ? data : data.recipes;
  if (!Array.isArray(list)) { out.textContent = 'Keine Rezepte in der Datei gefunden.'; return; }
  const existing = new Set(state.recipes.map((r) => norm(r.title)));
  let ok = 0, skip = 0, fail = 0, firstErr = '';
  const errMsg = (e) => (e?.message || String(e)) + (e?.code ? ` [${e.code}]` : '') + (e?.statusCode ? ` (HTTP ${e.statusCode})` : '');

  // Update-Datei ("merge": true): nur die enthaltenen Felder bei gleichnamigen Rezepten ersetzen
  if (data.merge === true) {
    const FIELDS = ['servings', 'prep_min', 'total_min', 'tags', 'ingredients', 'steps', 'notes'];
    for (const [k, r] of list.entries()) {
      out.textContent = `Aktualisiere ${k + 1} / ${list.length} …`;
      const cur = state.recipes.find((x) => norm(x.title) === norm(r.title));
      if (!cur) { skip++; continue; }
      try {
        const patch = { ...cur };
        for (const f of FIELDS) if (f in r) patch[f] = r[f];
        const saved = await state.db.save(patch);
        Object.assign(cur, saved); ok++;
      } catch (e) { console.warn(e); fail++; if (!firstErr) firstErr = errMsg(e); }
    }
    saveCache();
    out.textContent = `Fertig: ${ok} aktualisiert${skip ? `, ${skip} nicht gefunden` : ''}${fail ? `, ${fail} fehlgeschlagen` : ''}.${firstErr ? `\nFehler: ${firstErr}` : ''}`;
    return;
  }

  for (const [k, r] of list.entries()) {
    out.textContent = `Importiere ${k + 1} / ${list.length} …`;
    if (!r.title || existing.has(norm(r.title))) { skip++; continue; }
    try {
      const rec = { ...r }; delete rec.id; delete rec.image_data;
      rec.image_path = null;
      if (r.image_data) rec.image_path = await state.db.uploadImage(await dataUrlToBlob(r.image_data));
      const saved = await state.db.save(rec);
      state.recipes.push(saved); existing.add(norm(saved.title)); ok++;
    } catch (e) { console.warn(e); fail++; if (!firstErr) firstErr = (e?.message || String(e)) + (e?.code ? ` [${e.code}]` : '') + (e?.statusCode ? ` (HTTP ${e.statusCode})` : ''); }
  }
  saveCache(); await refreshImageUrls();
  out.textContent = `Fertig: ${ok} importiert${skip ? `, ${skip} übersprungen` : ''}${fail ? `, ${fail} fehlgeschlagen` : ''}.${firstErr ? `\nFehler: ${firstErr}` : ''}`;
}

async function exportAll() {
  const out = document.getElementById('expState');
  await refreshImageUrls(true);
  const recipes = [];
  for (const [k, r] of state.recipes.entries()) {
    out.textContent = `Bereite ${k + 1} / ${state.recipes.length} vor …`;
    const { id, image_path, created_at, updated_at, updated_by, ...rest } = r;
    let image_data = null;
    const url = image_path && state.urls[image_path];
    if (url) { try { image_data = await blobToDataUrl(await (await fetch(url)).blob()); } catch {} }
    recipes.push({ ...rest, image_data });
  }
  const blob = new Blob([JSON.stringify({ app: 'kochbuch', version: 1, exported: new Date().toISOString(), recipes })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `kochbuch-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  out.textContent = 'Download gestartet ✓';
}

function autoGrow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }

// =====================================================================
// Router
// =====================================================================
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/');
  if (!(parts[0] === 'r' && parts[2] === 'kochen')) releaseScreen();
  if (!state.user) return viewLogin();
  if (!(parts[0] === 'neu' || parts[2] === 'bearbeiten')) state.editing = null;
  document.body.dataset.view = parts[0] || 'list';
  if (parts[0] === 'r' && parts[1]) {
    if (parts[2] === 'kochen') return viewCook(parts[1]);
    if (parts[2] === 'bearbeiten') return viewEdit(parts[1]);
    window.scrollTo(0, 0);
    return viewDetail(parts[1]);
  }
  if (parts[0] === 'neu') return viewEdit(null);
  if (parts[0] === 'einstellungen') return viewSettings();
  viewList();
  const y = ls.get('kb_scroll', 0); if (y) requestAnimationFrame(() => scrollTo(0, y));
}
function render() { route(); }

let lastView = '';
window.addEventListener('hashchange', () => {
  if (lastView === 'list') ls.set('kb_scroll', scrollY);
  lastView = location.hash.replace(/^#\/?/, '').split('/')[0] || 'list';
  route();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (location.hash.includes('/kochen')) lockScreen();
  if (state.user && !state.editing) sync();
});

// ---------- Start ----------
(async function init() {
  const ui = ls.get(UI, {});
  state.query = ui.query || ''; state.tags = new Set(ui.tags || []); state.quick = !!ui.quick;
  state.recipes = ls.get(CACHE, []);
  lastView = location.hash.replace(/^#\/?/, '').split('/')[0] || 'list';
  try {
    state.db = await createDb();
    state.user = await state.db.user();
  } catch (e) {
    console.error(e);
    if (state.recipes.length) { state.user = { email: 'offline' }; state.db = { list: async () => state.recipes, imageUrls: async () => ({}) }; toast('Offline'); }
  }
  if (state.user) await refreshImageUrls();
  route();
  if (state.user) sync();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
