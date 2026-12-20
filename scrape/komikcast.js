/*
- HARGAI WOY JANGAN DIHAPUS!
- Skrep by *JH a.k.a DHIKA - FIONY BOT*
- Credits to all Fiony's Bot Admin.
- Maaf kalo kurang maksimal atau berantakan
- Hasil gabut saja xixixi.
(diadaptasi jadi modul ESM untuk renanime)
*/
import { netFetch, proxyCount } from "./net.js";

export const BASE_URL = (process.env.KOMIKCAST_BASE || "https://komikcast.click").replace(/\/+$/, "");
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  Referer: `${BASE_URL}/`
};

const pick = (...v) => v.find(x => x !== undefined && x !== null && x !== "") ?? "";

// langsung dulu; bila ditolak, ulang lewat proxy (kalau ada)
async function get(url, asText = false) {
  const opts = () => ({ headers: HEADERS, signal: AbortSignal.timeout(25000) });
  let res = null;
  try { res = await fetch(url, opts()); } catch {}
  if ((!res || res.status >= 400) && proxyCount) { try { res = await netFetch(url, opts()); } catch {} }
  if (!res || res.status >= 400) { try { await new Promise(r => setTimeout(r, 700)); res = await fetch(url, opts()); } catch {} }
  if (!res || res.status >= 400) {
    const st = res?.status;
    throw new Error(st >= 520 && st <= 524 ? `Situs sumber komik tidak merespons (HTTP ${st}). Server sumber sedang down/memblokir IP; coba lagi nanti, pakai proxy, atau ganti domain lewat env KOMIKCAST_BASE` : `Komikcast HTTP ${st || "gagal"}`);
  }
  return asText ? res.text() : res.json();
}

const api = (params) => get(`${BASE_URL}/api/manga?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`);
const arr = x => (Array.isArray(x) ? x : []);
// nama field cover belum pasti: coba beberapa kandidat
const coverOf = m => {
  const v = pick(m.cover, m.coverImage, m.cover_url, m.coverUrl, m.image, m.imageUrl, m.thumbnail, m.thumb, m.poster, m.posterUrl, m.img);
  if (typeof v === "string") return v;
  if (v && typeof v === "object") return pick(v.url, v.src, v.original, v.large);
  return "";
};
const brief = m => ({
  title: pick(m.title), slug: pick(m.slug), cover: coverOf(m), type: pick(m.type), status: pick(m.status),
  rating: pick(m.rating, 0), synopsis: pick(m.synopsis),
  latest: pick(m.latestChapter?.number, m.latest_chapter, "")
});

export async function search(q, limit = 24) {
  const d = await api({ q, limit });
  return arr(d.mangas).map(brief);
}

export async function latest(page = 1, limit = 24) {
  const d = await api({ sort: "latest", limit, page });
  return arr(d.mangas).map(brief);
}

async function allChapters(slug) {
  const out = [];
  let pg = 1, maxPg = 1;
  while (pg <= maxPg && pg <= 40) {
    const d = await api({ slug, chapterPage: pg, chapterLimit: 100, chapterOrder: "asc" });
    const rows = d.success === true ? arr(d.chapters) : [];
    if (!rows.length) break;
    out.push(...rows);
    const total = Number(pick(d.total, 0)) || 0;
    if (total > 0) maxPg = Math.ceil(total / 100);
    pg++;
  }
  return out;
}

// chapter diurutkan dari yang terlama (asc)
export async function detail(slug) {
  const d = await api({ slug });
  const m = d.manga;
  if (!m) throw new Error("Detail komik tidak ditemukan");
  const chs = await allChapters(slug);
  return {
    title: pick(m.title), slug: pick(m.slug, slug), cover: coverOf(m), author: pick(m.author, "Unknown"),
    genres: arr(m.genres).map(g => (typeof g === "object" ? pick(g.name, g.title, g.slug) : g)).filter(Boolean),
    status: pick(m.status), type: pick(m.type), rating: pick(m.rating, 0), synopsis: pick(m.synopsis),
    chapters: chs.map(c => ({ title: pick(c.title, `Chapter ${c.number}`), slug: pick(c.slug), number: pick(c.number) }))
  };
}

export async function chapterPages(mangaSlug, chapSlug) {
  const html = await get(`${BASE_URL}/read/${encodeURIComponent(mangaSlug)}/${encodeURIComponent(chapSlug)}`, true);
  const re = new RegExp('pageNumber["\\s:\\\\]+(\\d+)[^}]+?imageUrl["\\s:\\\\]+([^"\\\\]+)', "g");
  const seen = new Map();
  let m;
  while ((m = re.exec(html)) !== null) {
    let url = m[2].replace(/\\+$/, "").replace(/"+$/, "");
    try { url = decodeURIComponent(url); } catch {}
    const n = parseInt(m[1]);
    if (!seen.has(n)) seen.set(n, url);
  }
  return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([page, url]) => ({ page, url }));
}

// debug bentuk asli API
export const raw = (params) => api(params);
