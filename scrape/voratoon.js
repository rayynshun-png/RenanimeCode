/*
Scraper Voratoon (ESM) untuk komik. Parser generik (tidak bergantung satu nama class) memakai helper Kiryuu.
Domain: env VORATOON_BASE (bawaan https://voratoon.com — GANTI bila domain aslinya berbeda).
Ref chapter = base64url dari path URL chapter, jadi tidak bergantung pola URL situs.
Bila kosong, buka /api/komik/raw?p=voratoon:<slug|path> untuk melihat hasil parse + potongan HTML.
*/
import { fetchOne, looksBlocked, parseList, parseDetail, parseChapterPanels, stripTags } from "./kiryuu.js";

export const BASE_URL = (process.env.VORATOON_BASE || "https://voratoon.com").replace(/\/+$/, "");
const SERIES = /\/(?:manga|komik|series|comic|webtoon|manhwa)\/([^/?#"']+)\/?(?:[?#]|$)/i;
const SERIES_PATH = /^\/(?:manga|komik|series|comic|webtoon|manhwa)\/[^/]+\/?$/i;
const b64 = s => Buffer.from(s, "utf8").toString("base64url");
const unb64 = s => Buffer.from(s, "base64url").toString("utf8");
let failUntil = 0;

async function get(path) {
  if (Date.now() < failUntil) throw new Error("Voratoon sedang tidak bisa diakses");
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetchOne(BASE_URL, path, {}, ctl.signal);
    if (r.status >= 400 || looksBlocked(r.text, r.status)) throw new Error(`Voratoon HTTP ${r.status || "gagal"}`);
    return r;
  } catch (e) { failUntil = Date.now() + 45000; throw e; }
  finally { clearTimeout(timer); }
}

const pagePaths = page => page > 1
  ? [`/page/${page}/`, `/manga/?page=${page}&order=update`, `/komik/page/${page}/`, `/series/?page=${page}`]
  : ["/", "/manga/?order=update", "/komik/", "/series/"];

export async function latest(page = 1, type = "") {
  let err = null;
  for (const p of pagePaths(page)) {
    try {
      const items = parseList((await get(p)).text, BASE_URL, SERIES);
      const t = String(type || "").toLowerCase();
      const f = t ? items.filter(x => !x.type || x.type.toLowerCase() === t) : items;
      if (f.length) return f;
    } catch (e) { err = e; }
  }
  throw err || new Error("Daftar Voratoon kosong");
}

export async function search(q) {
  const enc = encodeURIComponent(String(q || "").trim());
  let err = null;
  for (const p of [`/?s=${enc}`, `/?s=${enc}&post_type=wp-manga`, `/search?q=${enc}`]) {
    try { const items = parseList((await get(p)).text, BASE_URL, SERIES); if (items.length) return items; } catch (e) { err = e; }
  }
  if (err) throw err;
  return [];
}

function chaptersOf(html, slug) {
  const out = [], seen = new Set(), re = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    let u; try { u = new URL(m[1].replace(/&amp;/g, "&"), BASE_URL); } catch { continue; }
    if (SERIES_PATH.test(u.pathname) || !/chapter|\/ch[-_]?\d|-ch-\d|\/ep[-_]?\d/i.test(u.pathname) || !u.pathname.includes(slug)) continue;
    const ref = b64(u.pathname + u.search);
    if (seen.has(ref)) continue; seen.add(ref);
    const text = stripTags(m[2]);
    const num = (text.match(/(?:chapter|ch\.?|ep\.?)\s*[\d.]+/i) || u.pathname.match(/(?:chapter|ch|ep)[-_]?([\d.]+)/i) || [])[0];
    const title = num ? (/^\D/.test(num) ? num.replace(/^ch\.?\s*/i, "Chapter ") : `Chapter ${num}`) : text || "Chapter";
    const date = (text.match(/\d+\s*(?:detik|menit|jam|hari|minggu|bulan|tahun|second|minute|hour|day|week|month|year)s?\s*(?:yang\s*lalu|ago)|\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}/i) || [""])[0];
    out.push({ slug: ref, title: title.replace(/\s+/g, " ").trim(), date });
  }
  return out;
}

export async function detail(slug) {
  const s = String(slug || "").trim();
  if (!/^[a-z0-9][a-z0-9._~-]*$/i.test(s)) throw new Error("Slug tidak valid");
  let last = null;
  for (const prefix of ["manga", "komik", "series", "comic", "webtoon", "manhwa"]) {
    try {
      const r = await get(`/${prefix}/${s}/`);
      const d = parseDetail(r.text, `${BASE_URL}/${prefix}/${s}/`, BASE_URL);
      const chapters = chaptersOf(r.text, s);
      if (d.title || chapters.length) { const { mangaId, ...rest } = d; return { slug: s, url: `${BASE_URL}/${prefix}/${s}/`, ...rest, chapters }; }
    } catch (e) { last = e; if (/tidak bisa diakses/.test(e.message)) break; }
  }
  throw last || new Error("Komik Voratoon tidak ditemukan");
}

export async function chapter(ref) {
  let path; try { path = unb64(String(ref || "")); } catch { path = ""; }
  if (!path.startsWith("/") || path.startsWith("//") || /\.\./.test(path)) throw new Error("Chapter tidak valid");
  const r = await get(path);
  const title = stripTags((r.text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "");
  return { slug: ref, url: BASE_URL + path, title, panels: parseChapterPanels(r.text, BASE_URL) };
}

export async function debug(p) {
  const path = /^https?:\/\//i.test(p) ? new URL(p).pathname : p?.startsWith("/") ? p : p ? `/manga/${p}/` : "/";
  const r = await get(path);
  return { base: BASE_URL, path, status: r.status, length: r.text.length, list: parseList(r.text, BASE_URL, SERIES).slice(0, 5), panels: parseChapterPanels(r.text, BASE_URL).slice(0, 3), html: r.text.slice(0, 1500) };
}
