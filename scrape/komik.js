/*
Penggabung semua sumber komik: Kiryuu, Komiku, Shinigami, Voratoon.
Slug komik diberi awalan sumber: "<sumber>~<slug>" (mis. "kiryuu~solo-leveling"), supaya detail & chapter tahu ke sumber mana harus pergi.
Satu sumber gagal tidak menggagalkan yang lain; sumber yang baru gagal dilewati sebentar (hemat proxy).
Env KOMIK_SOURCES="kiryuu,komiku,shinigami,voratoon" untuk memilih sumber aktif.
*/
import * as ky from "./kiryuu.js";
import * as km from "./komiku.js";
import * as sg from "./shinigami.js";
import * as vr from "./voratoon.js";

const SOURCES = {
  kiryuu: { list: (p, t) => ky.latest(p, t), search: q => ky.search(q), detail: s => ky.detail(s), chapter: (c, m) => ky.chapter(c, m), debug: p => ky.debug(p) },
  komiku: { list: (p, t) => km.latest(p, t), search: q => km.search(q), detail: s => km.detail(s), chapter: c => km.chapter(c), debug: p => km.debug(p) },
  shinigami: { list: (p, t) => sg.komikList(p, t), search: q => sg.komikSearch(q), detail: s => sg.komikDetail(s), chapter: c => sg.komikChapter(c), debug: p => sg.raw(p || "/manga/list", { page: 1, page_size: 2 }) },
  voratoon: { list: (p, t) => vr.latest(p, t), search: q => vr.search(q), detail: s => vr.detail(s), chapter: c => vr.chapter(c), debug: p => vr.debug(p) }
};
const enabled = () => (process.env.KOMIK_SOURCES || Object.keys(SOURCES).join(",")).split(",").map(s => s.trim()).filter(s => SOURCES[s]);
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error("timeout")), ms))]);
const norm = t => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const split = s => { const v = String(s || ""), i = v.indexOf("~"); return i > 0 && SOURCES[v.slice(0, i)] ? [v.slice(0, i), v.slice(i + 1)] : ["kiryuu", v]; };

// ambil dari semua sumber sekaligus, selang-seling antar sumber, buang judul kembar
const failedAt = {};
async function fanOut(call) {
  const names = enabled().filter(n => !(failedAt[n] > Date.now())); // sumber yang baru gagal dilewati 45 dtk
  if (!names.length) { for (const n of enabled()) delete failedAt[n]; return fanOut(call); }
  const res = await Promise.allSettled(names.map(n => withTimeout(call(SOURCES[n]), 16000)));
  res.forEach((r, i) => { if (r.status === "rejected") failedAt[names[i]] = Date.now() + 45000; });
  const lists = res.map((r, i) => r.status === "fulfilled" ? r.value.filter(x => x.slug && x.title).map(x => ({ ...x, src: names[i], slug: `${names[i]}~${x.slug}` })) : []);
  if (!lists.some(l => l.length)) { const bad = res.find(r => r.status === "rejected"); if (bad) throw bad.reason; return []; }
  const out = [], seen = new Set();
  for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) {
    const x = l[i]; if (!x) continue;
    const k = norm(x.title); if (!k || seen.has(k)) continue;
    seen.add(k); out.push(x);
  }
  return out;
}

export const latest = (page = 1, type = "") => fanOut(s => s.list(page, type));
export const search = (q, page = 1) => fanOut(s => s.search(q, page));

export async function detail(slug) {
  const [src, id] = split(slug);
  const d = await SOURCES[src].detail(id);
  return { ...d, src, slug: `${src}~${id}` };
}
export async function chapter(chSlug, manga = "") {
  const [src, id] = split(manga);
  return SOURCES[src].chapter(String(chSlug || ""), id);
}
// p = "<sumber>:<slug|path>" atau slug/URL Kiryuu biasa
export async function debug(p) {
  const m = String(p || "").match(/^(\w+):(.*)$/);
  if (m && SOURCES[m[1]]) return SOURCES[m[1]].debug(m[2]);
  return SOURCES.kiryuu.debug(p);
}
// Cek tiap sumber: jumlah item halaman 1 atau pesan error
export async function status() {
  const names = enabled();
  const res = await Promise.allSettled(names.map(n => withTimeout(SOURCES[n].list(1, ""), 16000)));
  return Object.fromEntries(names.map((n, i) => [n, res[i].status === "fulfilled" ? { ok: true, items: res[i].value.length, contoh: res[i].value[0]?.title || "" } : { ok: false, error: String(res[i].reason?.message || res[i].reason) }]));
}
