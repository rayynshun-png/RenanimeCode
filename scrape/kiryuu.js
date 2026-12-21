/*
Scraper Kiryuu (v8.kiryuu.to dan mirror; kiryuu.io hanya portal) — ESM.
Antarmuka sama dengan komiku.js supaya server.js tinggal ganti import:
  latest(page, type), search(q), detail(slug), chapter(chSlug, mangaSlug), debug(p).

Domain: env KIRYUU_BASE dulu, lalu v8.kiryuu.to -> v7 -> v6 -> kiryuu.io.
Jaringan: langsung dulu -> proxy (scrape/net.js) -> bypass Cloudflare opsional bila ada
`scrape/cloudflare.cjs` (ekspor `bypassCloudflare(url, { forceFresh }) -> { userAgent, cookieString }`).

CATATAN: parser ditulis defensif (tidak bergantung satu nama class) karena tema situs bisa berubah.
Bila daftar/poster/chapter kosong, buka /api/komik/raw?p=<slug|url> untuk melihat hasil parse + potongan HTML,
lalu sesuaikan parseList / parseDetail / parseChapterPanels.
*/
import fs from "node:fs";
import axios from "axios";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { netFetch, proxyCount } from "./net.js";

const ENV_BASE = (process.env.KIRYUU_BASE || "").replace(/\/+$/, "");
const BASES = [...new Set([ENV_BASE, "https://v8.kiryuu.to", "https://v7.kiryuu.to", "https://v6.kiryuu.to", "https://kiryuu.io"].filter(Boolean))];
let activeBase = BASES[0];
export const getBase = () => activeBase;
export const BASE_URL = BASES[0];
export const sampleInput = `${BASES[0]}/manga/`;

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

const toAbsUrl = (href = "", base = activeBase) => {
  if (!href) return "";
  try { return new URL(String(href).replace(/&amp;/g, "&"), base).toString(); } catch { return ""; }
};

// URL gambar dari tag <img>: atribut lazy didahulukan, src data: diabaikan, srcset diambil bila perlu
function imgSrc(tag = "") {
  for (const a of ["data-src", "data-lazy-src", "data-original", "data-cfsrc", "src"]) {
    const m = tag.match(new RegExp(`\\b${a}\\s*=\\s*["']([^"']+)["']`, "i"));
    if (m && !/^data:/i.test(m[1].trim())) return m[1].trim();
  }
  const ss = tag.match(/\bsrcset\s*=\s*["']([^"']+)["']/i);
  if (ss) {
    const parts = ss[1].split(",").map(s => s.trim().split(/\s+/)[0]).filter(u => u && !/^data:/i.test(u));
    if (parts.length) return parts[parts.length - 1];
  }
  return "";
}
const lastSeg = u => { try { return new URL(u).pathname.replace(/\/+$/, "").split("/").pop() || ""; } catch { return ""; } };
const cleanTitle = t => String(t || "").replace(/^\s*(?:komik|baca)\s+/i, "").replace(/\s*[-|–]\s*kiryuu.*$/i, "").replace(/\s+bahasa indonesia\s*$/i, "").trim();

// ---------- jaringan ----------
const isChallenge = (html, status) =>
  status === 403 || status === 503 ||
  (typeof html === "string" && /just a moment|checking your browser|cf-browser-verification|attention required/i.test(html.slice(0, 4000)));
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

const headersFor = (base, extra = {}) => ({
  "User-Agent": UA,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
  "Upgrade-Insecure-Requests": "1",
  "Sec-Fetch-Dest": "document", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Site": "same-origin", "Sec-Fetch-User": "?1",
  "sec-ch-ua": '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"', "sec-ch-ua-mobile": "?0", "sec-ch-ua-platform": '"Windows"',
  Referer: base + "/",
  ...extra
});

async function axiosGet(url, headers, signal) {
  try {
    const res = await axios.get(url, { headers, signal, timeout: 15000, validateStatus: () => true, responseType: "text", transformResponse: x => x });
    return { status: res.status, text: typeof res.data === "string" ? res.data : "" };
  } catch (e) { return { status: 0, text: "", error: e }; }
}

// Ambil satu URL pada satu domain: langsung -> proxy -> bypass Cloudflare.
async function getOne(base, path, extraHeaders = {}, signal) {
  const url = /^https?:\/\//i.test(path) ? path : base + path;
  let last = await axiosGet(url, headersFor(base, extraHeaders), signal);
  if (last.status === 404 || ok(last)) return last;
  if (signal?.aborted) return last;

  if (proxyCount) {
    try {
      const r = await netFetch(url, { headers: headersFor(base, extraHeaders), redirect: "follow", signal });
      last = { status: r.status, text: await r.text().catch(() => "") };
      if (last.status === 404 || ok(last)) return last;
    } catch {}
  }

  const cf = loadCf();
  if (cf?.bypassCloudflare && !signal?.aborted) {
    for (const forceFresh of [false, true]) {
      try {
        const s = await cf.bypassCloudflare(base, { forceFresh });
        last = await axiosGet(url, headersFor(base, { ...extraHeaders, Cookie: s.cookieString || "", "User-Agent": s.userAgent || UA }), signal);
        if (last.status === 404 || ok(last)) return last;
      } catch (e) { console.warn("Bypass Cloudflare gagal:", e.message); }
    }
  }
  return last;
}

// path ("/manga/...") dicoba di domain aktif dulu, lalu domain cadangan; domain yang berhasil diingat.
// Batas waktu total 15 dtk per permintaan dan jeda 45 dtk setelah gagal total, supaya komik yang
// bermasalah tidak menghabiskan proxy/koneksi yang dipakai scraper lain.
let failUntil = 0;
export async function getHtml(path, extraHeaders = {}) {
  if (Date.now() < failUntil) throw new Error("Kiryuu sedang tidak bisa diakses, dicoba lagi sebentar lagi");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    if (/^https?:\/\//i.test(path)) return await getOne(new URL(path).origin, path, extraHeaders, ctl.signal);
    const order = [activeBase, ...BASES.filter(b => b !== activeBase)];
    let last = { status: 0, text: "" }, notFound = null;
    for (const base of order) {
      if (ctl.signal.aborted) break;
      last = await getOne(base, path, extraHeaders, ctl.signal);
      if (ok(last)) { activeBase = base; return last; }
      if (last.status === 404 && !notFound) notFound = last; // mungkin domain portal; coba domain lain dulu
    }
    if (notFound) return notFound;
    failUntil = Date.now() + 45000;
    const hint = isChallenge(last.text, last.status) ? " (terhalang Cloudflare; pasang proxy atau scrape/cloudflare.cjs)" : "";
    throw new Error(`Kiryuu HTTP ${last.status || "gagal"}${hint}`);
  } finally { clearTimeout(timer); }
}

// dipakai scraper lain (voratoon): satu URL pada satu domain (langsung -> proxy -> bypass Cloudflare)
export const fetchOne = getOne;
export const looksBlocked = isChallenge;

// ---------- parser ----------
const TYPE_RE = /\b(manhwa|manhua|manga|webtoon|doujin)\b/i;
const normType = t => { const m = String(t || "").match(TYPE_RE); return m ? (/webtoon/i.test(m[1]) ? "Manhwa" : m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()) : ""; };
const MANGA_HREF = /\/manga\/([^/?#"']+)\/?(?:[?#]|$)/i; // tepat satu segmen setelah /manga/ (bukan halaman chapter)
const BAD_SLUG = /^(page|feed|genres?|list|filter|search|bookmark|random)$/i;

// Daftar (terbaru / pencarian): kumpulkan semua tautan /manga/<slug>/ lalu pasangkan poster, judul, tipe, chapter terbaru.
export function parseList(html = "", base = activeBase, hrefRe = MANGA_HREF) {
  const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, " ");
  const hits = [];
  const re = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = re.exec(body)) !== null) {
    const abs = toAbsUrl(m[1], base);
    const sm = abs.match(hrefRe);
    if (!sm || BAD_SLUG.test(sm[1])) continue;
    hits.push({ slug: sm[1], url: abs, at: m.index });
  }
  // kelompokkan per kartu: jendela dari kemunculan pertama slug sampai kemunculan slug lain berikutnya
  const items = [], seen = new Set();
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    if (seen.has(h.slug)) continue;
    let end = body.length;
    for (let j = i + 1; j < hits.length; j++) if (hits[j].slug !== h.slug) { end = hits[j].at; break; }
    const win = body.slice(h.at, Math.min(end, h.at + 3500));
    const same = hits.filter(x => x.slug === h.slug);
    let im = (win.match(/<img[^>]*>/gi) || []).find(t => { const u = imgSrc(t); return u && !/\.svg(\?|$)|\/static\/svg\//i.test(u); }) ? [(win.match(/<img[^>]*>/gi) || []).find(t => { const u = imgSrc(t); return u && !/\.svg(\?|$)|\/static\/svg\//i.test(u); })] : null;
    if (!im) { // gambar kadang berada sebelum <a> judul: ambil <img> terakhir setelah kartu sebelumnya
      let k = i - 1; while (k >= 0 && hits[k].slug === h.slug) k--;
      const before = body.slice(k >= 0 ? hits[k].at : 0, h.at).match(/<img[^>]*>/gi);
      if (before) im = [before[before.length - 1]];
    }
    const poster = im ? imgSrc(im[0]) : "";
    const heading = win.match(/<h[1-5][^>]*>([\s\S]*?)<\/h[1-5]>/i);
    const titleAttr = (body.slice(h.at, h.at + 400).match(/\btitle\s*=\s*["']([^"']+)["']/i) || [])[1];
    const alt = im ? (im[0].match(/\balt\s*=\s*["']([^"']+)["']/i) || [])[1] : "";
    const title = cleanTitle(stripTags(heading?.[1] || titleAttr || alt || ""));
    if (!title) continue;
    const chapter = (win.match(/(?:chapter|ch\.?)\s*[\d.]+/i) || [])[0] || "";
    seen.add(h.slug);
    items.push({
      slug: h.slug,
      title,
      poster: poster ? toAbsUrl(poster, base) : "",
      url: h.url,
      type: normType((win.match(/static\/svg\/(manga|manhwa|manhua)\.svg/i) || [])[1] || stripTags(win)),
      latest: chapter ? chapter.replace(/^ch\.?\s*(?=\d)/i, "Chapter ").replace(/\s+/g, " ").trim() : "",
      _hits: same.length
    });
  }
  return items.map(({ _hits, ...x }) => x);
}

const AGO_RE = /(\d+\s*(?:detik|menit|jam|hari|minggu|bulan|tahun|second|minute|hour|day|week|month|year)s?\s*(?:yang\s*lalu|ago)|(?:kemarin|yesterday|just now|baru saja)|\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})/i;

export function parseChapters(html = "", mangaSlug = "", base = activeBase) {
  const out = [], seen = new Set();
  const re = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const abs = toAbsUrl(m[1], base);
    let path = ""; try { path = new URL(abs).pathname; } catch { continue; }
    const cm = path.match(/\/manga\/([^/]+)\/([^/]+)\/?$/i);
    if (!cm || !/chapter|^ch[-_.]?\d/i.test(cm[2])) continue;
    if (mangaSlug && cm[1] !== mangaSlug) continue;
    if (seen.has(cm[2])) continue;
    seen.add(cm[2]);
    const text = stripTags(m[2]);
    const num = (text.match(/chapter\s*[\d.]+[^\s]*/i) || cm[2].match(/chapter[-_]?([\d.]+)/i) || [])[0];
    const date = (text.match(AGO_RE) || [])[0] || "";
    const title = /^chapter/i.test(num || "") ? num.replace(/\s+/g, " ") : (num ? `Chapter ${num.replace(/^chapter[-_]?/i, "")}` : text.replace(date, "").trim() || cm[2]);
    out.push({ slug: cm[2], title: title.trim(), url: abs, date: date.trim() });
  }
  return out;
}

export function parseDetail(html = "", pageUrl = "", base = activeBase) {
  const og = p => (html.match(new RegExp(`<meta[^>]+property=["']${p}["'][^>]+content=["']([^"']+)["']`, "i")) || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${p}["']`, "i")) || [])[1];
  const title = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || og("og:title");
  let synopsis =
    (html.match(/<[^>]+itemprop=["']description["'][^>]*>([\s\S]*?)<\/(?:div|p|span)>/i) || [])[1] ||
    (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1] ||
    (html.match(/<div[^>]*class=["'][^"']*(?:entry-content|synopsis|sinopsis|description)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) || [])[1] ||
    og("og:description");
  synopsis = stripTags(synopsis || "");

  // cover: gambar yang alt/judulnya sama dengan judul, atau og:image
  let cover = "";
  const tClean = stripTags(title || "").toLowerCase();
  const imgRe = /<img[^>]*>/gi; let im;
  while ((im = imgRe.exec(html)) !== null) {
    const alt = ((im[0].match(/\balt\s*=\s*["']([^"']*)["']/i) || [])[1] || "").toLowerCase();
    const src = imgSrc(im[0]);
    if (src && tClean && alt && (alt.includes(tClean) || tClean.includes(alt)) && !/logo|icon|avatar/i.test(src)) { cover = src; break; }
  }
  if (!cover) cover = og("og:image") || "";

  const genres = [...html.matchAll(/<a[^>]+href=["'][^"']*\/genres?\/[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)].map(x => stripTags(x[1])).filter(g => g && g.length < 30);
  let text = stripTags(html.replace(/<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>/gi, " "));
  for (const g of new Set(genres)) text = text.split(` ${g} `).join(" ");
  const pick = (label, stop) => { const r = text.match(new RegExp(`\\b${label}\\s*:?\\s+(.{1,60}?)(?=\\s+(?:${stop})\\b|$)`, "i")); return r ? r[1].trim() : ""; };
  const STOP = "Status|Type|Tipe|Author|Pengarang|Artist|Seniman|Released|Rilis|Posted|Updated|Rating|Genres?|Chapter|Sinopsis|Synopsis|Bookmark|Followed";
  const status = (text.match(/\b(Ongoing|Completed|Tamat|Berjalan|Hiatus|Cancelled|Dropped)\b/i) || [])[1] || pick("Status", STOP);
  const metadata = {
    tipe: normType(pick("(?:Type|Tipe)", STOP)) || normType(text.slice(0, 1500)),
    status: status || "",
    author: pick("(?:Author|Pengarang)", STOP),
    genre: [...new Set(genres)].slice(0, 12).join(", ")
  };
  const alt = pick("(?:Alternative(?: Titles?)?|Judul Alternatif|Alternatif)", STOP);
  if (alt) metadata["judul alternatif"] = alt;

  // id internal untuk daftar chapter via admin-ajax (bila daftar tidak ada di HTML awal)
  const mangaId = (html.match(/manga_id[=:"'\s]+(\d{2,})/i) || html.match(/data-manga-id=["'](\d+)["']/i) || html.match(/hx-get=["'][^"']*manga_id=(\d+)/i) || html.match(/postid-(\d+)/i) || [])[1] || "";
  const slug = (pageUrl.match(MANGA_HREF) || [])[1] || "";
  return {
    title: cleanTitle(stripTags(title || "")) || null,
    synopsis: synopsis || null,
    cover: cover ? toAbsUrl(cover, base) : null,
    metadata,
    mangaId,
    chapters: parseChapters(html, slug, base)
  };
}

// Gambar halaman chapter: JSON ts_reader -> area baca -> cadangan umum.
export function parseChapterPanels(html = "", base = activeBase) {
  const bad = /logo|icon|avatar|banner|loading|placeholder|gravatar|favicon|emoji|\.svg(\?|$)|\.gif(\?|$)|googletagmanager|cloudflareinsights|\/themes\//i;
  const out = [], seen = new Set();
  const add = u => {
    const abs = toAbsUrl(String(u).replace(/\\\//g, "/"), base);
    if (!abs || seen.has(abs) || bad.test(abs)) return;
    seen.add(abs); out.push({ index: out.length + 1, url: abs });
  };

  { const re0 = /<img[^>]*>/gi; let m0; const found = [];
    while ((m0 = re0.exec(html)) !== null) { if (/\balt\s*=\s*["'][^"']*-\s*Page\s*\d+/i.test(m0[0])) { const u = imgSrc(m0[0]); if (u) found.push(u); } }
    if (found.length) { found.forEach(add); return out; } }
  const js = html.match(/"images"\s*:\s*(\[[\s\S]*?\])/);
  if (js) { try { JSON.parse(js[1].replace(/\\\//g, "/")).forEach(add); } catch {} }
  if (out.length) return out;

  const marks = [/data-image-data/i, /id=["']readerarea["']/i, /id=["']reader["']/i, /class=["'][^"']*(?:reader-area|chapter-images|reading-content)[^"']*["']/i];
  let start = -1;
  for (const r of marks) { const i = html.search(r); if (i >= 0) { start = i; break; } }
  const scope = start >= 0 ? html.slice(start) : html;
  const re = /<img[^>]*>/gi; let m;
  while ((m = re.exec(scope)) !== null) { const s = imgSrc(m[0]); if (s) add(s); }
  if (out.length < 2 && start >= 0) { out.length = 0; seen.clear(); const all = /<img[^>]*>/gi; while ((m = all.exec(html)) !== null) { const s = imgSrc(m[0]); if (s && /\.(?:jpe?g|png|webp|avif)(?:\?|$)/i.test(s) && /wp-content\/uploads|\/(?:chapter|ch)[-_/]|cdn/i.test(s)) add(s); } }
  return out;
}

// ---------- API tingkat tinggi ----------
const TYPES = new Set(["manga", "manhwa", "manhua"]);
const safeSlug = s => { const v = String(s || "").trim().replace(/^\/+|\/+$/g, ""); if (!/^[a-z0-9][a-z0-9._~-]*$/i.test(v)) throw new Error("Slug tidak valid"); return v; };

export async function latest(page = 1, type = "") {
  const t = TYPES.has(String(type).toLowerCase()) ? String(type).toLowerCase() : "";
  const paths = [page > 1 ? `/?page=${page}&pagedfor=latest` : "/", `/latest/${page > 1 ? `?page=${page}` : ""}`];
  let lastErr = null;
  for (const p of paths) {
    try {
      const r = await getHtml(p);
      if (r.status >= 400) { lastErr = new Error(`HTTP ${r.status}`); continue; }
      // beranda memuat banyak bagian (Popular, Project, Latest, Novel): ambil hanya "Latest Updates"
      let html = r.text;
      const i = html.search(/>\s*Latest Updates\s*</i);
      if (i >= 0) { html = html.slice(i); const j = html.search(/Latest Novel Updates/i); if (j > 0) html = html.slice(0, j); }
      let items = parseList(html).filter(x => !/-novel$|\(novel\)/i.test(x.slug + x.title));
      if (t) { const f = items.filter(x => !x.type || x.type.toLowerCase() === t); if (f.length) items = f; }
      if (items.length) return items;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("Daftar komik kosong");
}

export async function search(q, page = 1) {
  const enc = encodeURIComponent(String(q || "").trim());
  const paths = [`/?s=${enc}${page > 1 ? `&paged=${page}` : ""}`, `/advanced-search/?title=${enc}&page=${page}`, `/?s=${enc}&post_type=manga`];
  let lastErr = null;
  for (const p of paths) {
    try {
      const r = await getHtml(p);
      if (r.status >= 400) { lastErr = new Error(`HTTP ${r.status}`); continue; }
      const items = parseList(r.text).filter(x => !/-novel$|\(novel\)/i.test(x.slug + x.title));
      if (items.length) return items;
    } catch (e) { lastErr = e; }
  }
  if (lastErr) throw lastErr;
  return [];
}

// Daftar chapter lewat admin-ajax (htmx) bila tidak ada di HTML detail.
async function ajaxChapters(mangaId, slug) {
  const all = [], seen = new Set();
  for (let pg = 1; pg <= 40; pg++) {
    let r;
    try { r = await getHtml(`/wp-admin/admin-ajax.php?manga_id=${mangaId}&page=${pg}&action=chapter_list`, { "HX-Request": "true", "X-Requested-With": "XMLHttpRequest" }); } catch { break; }
    if (r.status >= 400) break;
    const list = parseChapters(r.text, slug).filter(c => !seen.has(c.slug));
    if (!list.length) break;
    list.forEach(c => { seen.add(c.slug); all.push(c); });
  }
  return all;
}

export async function detail(slug) {
  const s = safeSlug(slug);
  const path = `/manga/${s}/`;
  const r = await getHtml(path);
  if (r.status >= 400) throw new Error(`Komik tidak ditemukan (HTTP ${r.status})`);
  const url = activeBase + path;
  const d = parseDetail(r.text, url);
  if (!d.chapters.length && d.mangaId) d.chapters = await ajaxChapters(d.mangaId, s);
  const { mangaId, ...rest } = d;
  return { slug: s, url, ...rest };
}

// chSlug = segmen terakhir URL chapter (mis. "chapter-12.4567"); mangaSlug = slug komik.
export async function chapter(chSlug, mangaSlug = "") {
  const ch = safeSlug(chSlug);
  const mg = mangaSlug ? safeSlug(mangaSlug) : "";
  if (!mg) throw new Error("Slug komik diperlukan untuk membuka chapter");
  const path = `/manga/${mg}/${ch}/`;
  const r = await getHtml(path);
  if (r.status >= 400) throw new Error(`Chapter tidak ditemukan (HTTP ${r.status})`);
  const title = cleanTitle(stripTags((r.text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || ""));
  return { slug: ch, url: activeBase + path, title, panels: parseChapterPanels(r.text) };
}

// Debug: hasil parse + potongan HTML. p = slug komik, "slug/chapter-seg", atau URL/path situs.
export async function debug(p) {
  const path = /^https?:\/\//i.test(p) ? p : p?.startsWith("/") ? p : p ? `/manga/${p.replace(/^\/+|\/+$/g, "")}/` : "/manga/?page=1&order=update";
  const r = await getHtml(path);
  return {
    base: activeBase, path, status: r.status, length: r.text.length,
    list: parseList(r.text).slice(0, 5),
    detail: (({ chapters, ...d }) => ({ ...d, totalChapters: chapters.length, chapters: chapters.slice(0, 3) }))(parseDetail(r.text, activeBase + (path.startsWith("/") ? path : ""))),
    panels: parseChapterPanels(r.text).slice(0, 3),
    html: r.text.slice(0, 1500)
  };
}
