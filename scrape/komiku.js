/*
Scraper Komiku (komiku.org) versi ESM — hasil ubah dari versi CommonJS (voratoon.js).
Fungsi `scrape(input)` dan `sampleInput` tetap ada seperti aslinya; ditambah helper untuk situs:
latest(), search(), detail(), chapter(), debug().

Jaringan: langsung dulu -> proxy (scrape/net.js) -> bypass Cloudflare opsional bila ada
`scrape/cloudflare.cjs` (ekspor `bypassCloudflare(url, { forceFresh }) -> { userAgent, cookieString }`).
Parser HTML ditulis defensif; bila daftar/poster kosong, lihat /api/komik/raw?p=<url> lalu sesuaikan parser.
*/
import fs from "node:fs";
import axios from "axios";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { netFetch, proxyCount } from "./net.js";

export const BASE_URL = (process.env.KOMIKU_BASE || "https://komiku.org").replace(/\/+$/, "");
export const API_URL = (process.env.KOMIKU_API || "https://api.komiku.org").replace(/\/+$/, "");
export const sampleInput = "https://komiku.org/manga/ao-ashi/";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// ---------- util HTML ----------
export function stripTags(html = "") {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toAbsUrl(href = "", base = BASE_URL) {
  if (!href) return "";
  try { return new URL(String(href).replace(/&amp;/g, "&"), base).toString(); } catch { return ""; }
}

// ambil URL gambar dari tag <img>: data-src/data-lazy-src didahulukan, src data: diabaikan
function imgSrc(tag = "") {
  for (const a of ["data-src", "data-lazy-src", "data-original", "src"]) {
    const m = tag.match(new RegExp(`\\b${a}\\s*=\\s*["']([^"']+)["']`, "i"));
    if (m && !/^data:/i.test(m[1])) return m[1];
  }
  return "";
}
const lastSeg = u => { try { return new URL(u).pathname.replace(/\/+$/, "").split("/").pop() || ""; } catch { return ""; } };
const cleanTitle = t => String(t || "").replace(/^\s*komik\s+/i, "").trim();

// ---------- jaringan ----------
const isChallenge = (html, status) =>
  status === 403 || status === 503 ||
  (typeof html === "string" && /just a moment|checking your browser|cf-browser-verification/i.test(html));
const ok = r => r && r.status >= 200 && r.status < 400 && !isChallenge(r.text, r.status);

let cfMod;
function loadCf() {
  if (cfMod !== undefined) return cfMod;
  cfMod = null;
  try {
    const p = fileURLToPath(new URL("./cloudflare.cjs", import.meta.url));
    if (fs.existsSync(p)) cfMod = createRequire(import.meta.url)(p);
  } catch (e) { console.warn("cloudflare.cjs gagal dimuat:", e.message); }
  return cfMod;
}

const headersFor = (extra = {}) => ({
  "User-Agent": UA,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
  Referer: BASE_URL + "/",
  ...extra
});

async function axiosGet(url, headers) {
  try {
    const res = await axios.get(url, { headers, timeout: 20000, validateStatus: () => true, responseType: "text", transformResponse: x => x });
    return { status: res.status, text: typeof res.data === "string" ? res.data : "" };
  } catch (e) { return { status: 0, text: "", error: e }; }
}

export async function getHtml(url) {
  let last = await axiosGet(url, headersFor());
  if (last.status === 404 || ok(last)) return last;

  if (proxyCount) {
    try {
      const r = await netFetch(url, { headers: headersFor(), redirect: "follow", signal: AbortSignal.timeout(20000) });
      last = { status: r.status, text: await r.text().catch(() => "") };
      if (last.status === 404 || ok(last)) return last;
    } catch {}
  }

  const cf = loadCf();
  if (cf?.bypassCloudflare) {
    for (const forceFresh of [false, true]) {
      try {
        const s = await cf.bypassCloudflare(BASE_URL, { forceFresh });
        last = await axiosGet(url, headersFor({ Cookie: s.cookieString || "", "User-Agent": s.userAgent || UA }));
        if (last.status === 404 || ok(last)) return last;
      } catch (e) { console.warn("Bypass Cloudflare gagal:", e.message); }
    }
  }
  const hint = isChallenge(last.text, last.status) ? " (terhalang Cloudflare; pasang proxy atau scrape/cloudflare.cjs)" : "";
  throw new Error(`Komiku HTTP ${last.status || "gagal"}${hint}`);
}

// ---------- parser ----------
// Daftar (terbaru / pencarian): kartu `.bge`, dengan cadangan: semua tautan /manga/<slug>/.
export function parseList(html = "") {
  const items = [], seen = new Set();
  const push = (url, inner, titleAttr) => {
    const abs = toAbsUrl(url);
    const m = abs.match(/\/manga\/([^/?#]+)/i);
    if (!m || seen.has(m[1])) return;
    const im = inner.match(/<img[^>]*>/i);
    const h = inner.match(/<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/i);
    const title = cleanTitle(stripTags(h ? h[1] : titleAttr || inner));
    const poster = im && imgSrc(im[0]) ? toAbsUrl(imgSrc(im[0])) : "";
    if (!title) return;
    const type = (inner.match(/class=["'][^"']*tpe1_inf[^"']*["'][^>]*>\s*<b>([\s\S]*?)<\/b>/i) || [])[1];
    const latest = (inner.match(/class=["'][^"']*(?:new1|ls24)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) || [])[1];
    seen.add(m[1]);
    items.push({ slug: m[1], title, poster, url: abs, type: stripTags(type || ""), latest: stripTags(latest || "").replace(/^(awal|terbaru)\s*:?\s*/i, "") });
  };

  const blocks = html.split(/<div[^>]+class=["'][^"']*\bbge\b[^"']*["'][^>]*>/i).slice(1);
  for (const b of blocks) {
    const a = b.match(/<a[^>]+href=["']([^"']*\/manga\/[^"']+)["']/i);
    if (a) push(a[1], b.slice(0, 2500));
  }
  if (!items.length) {
    const re = /<a[^>]+href=["']([^"']*\/manga\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) push(m[1], m[2], (m[0].match(/title=["']([^"']+)["']/i) || [])[1]);
  }
  return items;
}

export function parseDetail(html = "", pageUrl = "") {
  const title = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) || [])[1];
  const synopsis =
    (html.match(/<p[^>]*class=["'][^"']*desc[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) ||
     html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1];
  const imsTag = (html.match(/<div[^>]*class=["'][^"']*ims[^"']*["'][^>]*>[\s\S]*?(<img[^>]*>)/i) || [])[1];
  const cover = (imsTag && imgSrc(imsTag)) || (html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || [])[1];

  // metadata: hanya baris berlabel "xxx:" (baris chapter dipisah)
  const metadata = {};
  const chapters = [], seenCh = new Set();
  const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let tr;
  while ((tr = trRe.exec(html)) !== null) {
    const cells = [], tdRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let td;
    while ((td = tdRe.exec(tr[1])) !== null) cells.push(td[1]);
    if (cells.length < 2) continue;
    const key = stripTags(cells[0]);
    const link = cells[0].match(/<a[^>]+href=["']([^"']+)["']/i);
    if (link && /chapter|\/ch-|-ch-/i.test(link[1])) {
      const abs = toAbsUrl(link[1]);
      if (abs && !seenCh.has(abs)) { seenCh.add(abs); chapters.push({ slug: lastSeg(abs), title: key, url: abs, date: stripTags(cells[1]) }); }
    } else if (/:$/.test(key)) {
      metadata[key.replace(/:$/, "").toLowerCase()] = stripTags(cells.slice(1).join(" "));
    }
  }
  if (!chapters.length) {
    const re = /<a[^>]+href=["']([^"']*chapter[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const abs = toAbsUrl(m[1]);
      if (!abs || seenCh.has(abs)) continue;
      seenCh.add(abs);
      chapters.push({ slug: lastSeg(abs), title: stripTags(m[2]), url: abs, date: "" });
    }
  }
  return {
    title: cleanTitle(stripTags(title || "")) || null,
    synopsis: stripTags(synopsis || "") || null,
    cover: cover ? toAbsUrl(cover) : null,
    metadata,
    chapters
  };
}

export function parseChapterPanels(html = "") {
  const scope = (html.match(/<(?:section|div)[^>]+id=["']Baca_Komik["'][^>]*>([\s\S]*?)<\/(?:section|div)>\s*(?:<(?:section|div)|$)/i) || [])[1] || html;
  const panels = [], seen = new Set();
  const re = /<img[^>]*>/gi;
  let m;
  while ((m = re.exec(scope)) !== null) {
    const raw = imgSrc(m[0]);
    if (!raw) continue;
    const abs = toAbsUrl(raw);
    if (!abs || seen.has(abs)) continue;
    if (/komiku\.org\/asset\/img|gravatar\.com|placeholder\.com|googletagmanager|cloudflareinsights|favicon|\/(?:logo|icon)[^/]*\.(?:png|svg|webp)/i.test(abs)) continue;
    seen.add(abs);
    panels.push({ index: panels.length + 1, url: abs });
  }
  return panels;
}

// ---------- API tingkat tinggi ----------
const TYPES = new Set(["manga", "manhwa", "manhua"]);
const safeSlug = s => { const v = String(s || "").trim().replace(/^\/+|\/+$/g, ""); if (!/^[a-z0-9][a-z0-9._-]*$/i.test(v)) throw new Error("Slug tidak valid"); return v; };

export async function latest(page = 1, type = "") {
  const t = TYPES.has(String(type).toLowerCase()) ? String(type).toLowerCase() : "";
  const qs = `orderby=modified&tipe=${t}`;
  const urls = [
    `${API_URL}/manga/page/${page}/?${qs}`,
    `${BASE_URL}/pustaka/page/${page}/?${qs}`,
    page === 1 ? `${BASE_URL}/` : ""
  ].filter(Boolean);
  let lastErr = null;
  for (const u of urls) {
    try {
      const r = await getHtml(u);
      if (r.status >= 400) { lastErr = new Error(`HTTP ${r.status}`); continue; }
      const items = parseList(r.text);
      if (items.length) return items;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("Daftar komik kosong");
}

export async function search(q, page = 1) {
  const enc = encodeURIComponent(String(q || "").trim());
  const urls = [`${API_URL}/?post_type=manga&s=${enc}`, `${BASE_URL}/?post_type=manga&s=${enc}`];
  let lastErr = null;
  for (const u of urls) {
    try {
      const r = await getHtml(u);
      if (r.status >= 400) { lastErr = new Error(`HTTP ${r.status}`); continue; }
      const items = parseList(r.text);
      if (items.length) return items;
    } catch (e) { lastErr = e; }
  }
  if (lastErr) throw lastErr;
  return [];
}

export async function detail(slug) {
  const url = `${BASE_URL}/manga/${safeSlug(slug)}/`;
  const r = await getHtml(url);
  if (r.status >= 400) throw new Error(`Komik tidak ditemukan (HTTP ${r.status})`);
  return { slug: safeSlug(slug), url, ...parseDetail(r.text, url) };
}

export async function chapter(chSlug) {
  const slug = safeSlug(chSlug);
  const url = `${BASE_URL}/${slug}/`;
  const r = await getHtml(url);
  if (r.status >= 400) throw new Error(`Chapter tidak ditemukan (HTTP ${r.status})`);
  const title = cleanTitle(stripTags((r.text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || ""));
  return { slug, url, title, panels: parseChapterPanels(r.text) };
}

// Debug: hasil parse + potongan HTML. p = slug komik, slug chapter, atau URL komiku.
export async function debug(p) {
  const url = /^https?:\/\//i.test(p) ? p : p ? `${BASE_URL}/manga/${safeSlug(p)}/` : `${API_URL}/manga/page/1/?orderby=modified`;
  const r = await getHtml(url);
  return {
    url, status: r.status, length: r.text.length,
    list: parseList(r.text).slice(0, 5),
    detail: (({ chapters, ...d }) => ({ ...d, totalChapters: chapters.length, chapters: chapters.slice(0, 3) }))(parseDetail(r.text, url)),
    panels: parseChapterPanels(r.text).slice(0, 3),
    html: r.text.slice(0, 1500)
  };
}

// ---------- kompatibel dengan versi CJS asli ----------
export async function scrape(input) {
  try {
    if (input === undefined || input === null || String(input).trim() === "") {
      return { ok: false, source: BASE_URL, input, status: 400, error: "Input tidak boleh kosong.", responseData: null };
    }
    const raw = String(input).trim();

    if (!/^https?:\/\//i.test(raw)) {
      const items = await search(raw);
      return { ok: true, source: `${BASE_URL}/?post_type=manga&s=${encodeURIComponent(raw)}`, input, status: 200, data: { mode: "search", query: raw, total: items.length, items }, result: items };
    }

    const target = toAbsUrl(raw);
    const r = await getHtml(target);
    if (r.status < 200 || r.status >= 300) {
      return { ok: false, source: target, input, status: r.status, error: `Gagal mengambil halaman (HTTP ${r.status}).`, responseData: r.text.slice(0, 500) };
    }
    const panels = parseChapterPanels(r.text);
    const isChapterPage = /\/(?:chapter|ch)-|-chapter-/i.test(target) || (panels.length > 0 && !/\/(?:manga|komik)\/[^/?#]+\/?$/i.test(target));
    if (isChapterPage) {
      return { ok: true, source: target, input, status: r.status, data: { mode: "chapter_panels", url: target, totalPanels: panels.length, panels }, media: panels.map(p => p.url), result: panels };
    }
    const d = parseDetail(r.text, target);
    return { ok: true, source: target, input, status: r.status, data: { mode: "detail", url: target, ...d, totalChapters: d.chapters.length }, result: d };
  } catch (err) {
    return { ok: false, source: BASE_URL, input, status: err?.response?.status || 500, error: err?.message || "Terjadi kesalahan saat scraping.", responseData: err?.response?.data ?? null };
  }
}
