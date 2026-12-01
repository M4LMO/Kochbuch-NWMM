// Hilfsfunktionen: Escaping, Suche, Mengen umrechnen, Bilder verkleinern

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

/** Sucht in Titel, Tags, Zutaten und Notizen. Alle Suchwörter müssen vorkommen. */
export function matchRecipe(r, query) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return { ok: true, hits: [] };
  const title = norm(r.title + ' ' + (r.tags || []).join(' '));
  const ings = (r.ingredients || []).filter((i) => i.name).map((i) => i.name);
  const ingN = ings.map(norm);
  const rest = norm((r.steps || []).join(' ') + ' ' + (r.notes || ''));
  const hits = new Set();
  for (const w of words) {
    let found = title.includes(w);
    ingN.forEach((n, k) => { if (n.includes(w)) { found = true; hits.add(ings[k]); } });
    if (!found && rest.includes(w)) found = true;
    if (!found) return { ok: false };
  }
  // Treffer im Titel zuerst
  const score = words.filter((w) => norm(r.title).includes(w)).length * 10 + (norm(r.title).startsWith(words[0]) ? 5 : 0);
  return { ok: true, hits: [...hits], score };
}

// ---------- Mengen umrechnen ----------
const FRAC = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const NICE = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];

export function fmtNum(n, metric = false) {
  if (n >= 10) return String(Math.round(n));
  if (metric) return String(Math.round(n * 100) / 100);
  const whole = Math.floor(n), frac = n - whole;
  for (const [v, sym] of NICE) {
    if (Math.abs(frac - v) < 0.04) {
      const w = v === 1 ? whole + 1 : whole;
      if (!sym) return String(w);
      return (w ? w : '') + sym;
    }
  }
  return String(Math.round(n * 10) / 10);
}

/** Skaliert alle Zahlen in einer Mengenangabe, z.B. "ca. 250g" → "ca. 375g", "5-6" → "8-9", "1/2" → "¾". */
export function scaleAmount(str, factor) {
  if (!str || factor === 1) return str || '';
  return str.replace(/(\d+(?:[.,]\d+)?)\s*\/\s*(\d+)|(\d+)?\s*([½¼¾⅓⅔])|(\d+(?:[.,]\d+)?)/g, (m, fa, fb, w, sym, num, off, all) => {
    let v;
    if (fa) v = parseFloat(fa.replace(',', '.')) / parseFloat(fb);
    else if (sym) v = (w ? parseInt(w, 10) : 0) + FRAC[sym];
    else v = parseFloat(num.replace(',', '.'));
    // Metrische Einheiten (g, ml, dl, l …) als Dezimalzahl, Löffel/Stück als Bruch
    const metric = /^\s*(k?g|[mcd]?l)\b/i.test(all.slice(off + m.length));
    return fmtNum(v * factor, metric);
  });
}

// ---------- Zeit ----------
export function fmtMin(m) {
  if (!m) return '';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

// ---------- Bild verkleinern (JPEG, max. 1200 px) ----------
export async function compressImage(file, max = 1200, quality = 0.8) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
  } finally { URL.revokeObjectURL(url); }
}

export const dataUrlToBlob = async (d) => (await fetch(d)).blob();
export const blobToDataUrl = (b) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); });

/** Zutaten aus Text: "Name | Menge", "250 g Mehl", leere Zeile oder "Titel:" = neue Gruppe */
export function parseIngredientText(text) {
  const out = [];
  let pendingGroup = false;
  for (const raw of text.split('\n')) {
    const l = raw.trim().replace(/^[-•*]\s*/, '');
    if (!l) { if (out.length) pendingGroup = true; continue; }
    if (/:$/.test(l)) { out.push({ group: l.slice(0, -1) }); pendingGroup = false; continue; }
    if (pendingGroup) { out.push({ group: '' }); pendingGroup = false; }
    if (l.includes('|')) { const [n, a] = l.split('|'); out.push({ name: n.trim(), amount: (a || '').trim() }); continue; }
    const m = l.match(/^((?:ca\.\s*)?[\d½¼¾⅓⅔][\d.,/\s½¼¾⅓⅔-]*\s*(?:g|kg|ml|dl|cl|l|EL|TL|Msp\.?|Prise[n]?|Pk|Pck\.?|Bund|Dose[n]?|Stk\.?|Becher|Glas|Zehe[n]?|Scheibe[n]?)?)\s+(.+)$/i);
    if (m) out.push({ name: m[2].trim(), amount: m[1].trim() });
    else out.push({ name: l, amount: '' });
  }
  return out;
}
