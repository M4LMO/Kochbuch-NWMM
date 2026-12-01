// Datenzugriff: Supabase (produktiv) oder localStorage (Demo-Modus)
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const BUCKET = 'bilder';
const FIELDS = ['title', 'servings', 'prep_min', 'total_min', 'tags', 'ingredients', 'steps', 'notes', 'image_path'];
const pick = (r) => Object.fromEntries(FIELDS.map((k) => [k, r[k] ?? (k === 'notes' ? '' : null)]));

export const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;

// ---------- Supabase ----------
async function supabaseBackend() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const check = ({ data, error }) => { if (error) throw error; return data; };

  return {
    async user() { const { data } = await sb.auth.getSession(); return data.session?.user ?? null; },
    async signIn(email, password) { check(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); },
    async list() { return check(await sb.from('recipes').select('*').order('title')); },
    async save(r) {
      const row = pick(r);
      const q = r.id ? sb.from('recipes').update(row).eq('id', r.id) : sb.from('recipes').insert(row);
      return check(await q.select().single());
    },
    async remove(id) { check(await sb.from('recipes').delete().eq('id', id)); },
    async uploadImage(blob) {
      const path = `${crypto.randomUUID()}.jpg`;
      check(await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
      return path;
    },
    async removeImage(path) { if (path) await sb.storage.from(BUCKET).remove([path]); },
    async imageUrls(paths) {
      if (!paths.length) return {};
      const data = check(await sb.storage.from(BUCKET).createSignedUrls(paths, 60 * 60 * 24 * 7));
      return Object.fromEntries(data.filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
    },
  };
}

// ---------- Demo (localStorage) ----------
function demoBackend() {
  const KEY = 'kb_demo_recipes';
  const IMG = 'kb_demo_img_';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const store = (a) => localStorage.setItem(KEY, JSON.stringify(a));
  const blobToDataUrl = (b) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); });
  return {
    async user() { return { email: 'demo@lokal' }; },
    async signIn() {}, async signOut() {},
    async list() { return load().sort((a, b) => a.title.localeCompare(b.title, 'de')); },
    async save(r) {
      const all = load(); const now = new Date().toISOString();
      let row;
      if (r.id) { const i = all.findIndex((x) => x.id === r.id); row = { ...all[i], ...pick(r), updated_at: now }; all[i] = row; }
      else { row = { id: crypto.randomUUID(), ...pick(r), created_at: now, updated_at: now }; all.push(row); }
      store(all); return row;
    },
    async remove(id) { store(load().filter((x) => x.id !== id)); },
    async uploadImage(blob) { const path = `${crypto.randomUUID()}.jpg`; localStorage.setItem(IMG + path, await blobToDataUrl(blob)); return path; },
    async removeImage(path) { if (path) localStorage.removeItem(IMG + path); },
    async imageUrls(paths) { return Object.fromEntries(paths.map((p) => [p, localStorage.getItem(IMG + p)]).filter((x) => x[1])); },
  };
}

export async function createDb() { return DEMO ? demoBackend() : supabaseBackend(); }
