/*
Scraper ZonaTokuIndo (zonatokuindo.com) — sumber KEDUA untuk bagian Tokusatsu, digabung
dengan scrape/tokusatsu.js (tokusatsuindo.com) di server.js.

Situsnya blog Blogger biasa: daftar postingan diambil lewat feed JSON publik Blogger
(/feeds/posts/default?alt=json), dan tiap postingan berisi daftar link episode (MP4) ke
Google Drive langsung di body artikel — bukan iframe/pemutar seperti tokusatsuindo.com.
Parser episode (episodesFor) bersifat defensif karena struktur HTML aslinya ditebak dari
hasil fetch sekali; lihat /api/toku/zraw untuk debug kalau ada seri yang episodenya kosong.

Jaringan: langsung dulu -> proxy (scrape/net.js) -> bypass Cloudflare opsional, sama seperti
scraper lain. scrape/cloudflare.js tidak wajib ada.

Catatan: link episode adalah https://drive.google.com/uc?id=...&export=download. Untuk file
kecil Google Drive langsung mengirim videonya (content-type video/mp4) sehingga bisa diputar
di pemutar bawaan; untuk file besar Google Drive menampilkan halaman konfirmasi "tidak bisa
dipindai" dan episode itu tidak akan punya link streaming (disembunyikan otomatis).
*/
import axios from "axios";
import { netFetch, proxyCount } from "./net.js";

export const BASE_URL = (process.env.ZONATOKU_BASE || "https://www.zonatokuindo.com").replace(/\/+$/, "");
export const sampleInput = BASE_URL;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
export const SECTIONS = ["Kamen Rider", "Ultraman", "Super Sentai", "Power Rangers"];

// ---------- util teks ----------
export function decodeHtmlEntities(str = "") {
  return String(str || "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x2F;/g, "/").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .trim();
}
const stripTags = (html = "") => decodeHtmlEntities(String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " "));
export function normalizeUrl(raw, base = BASE_URL) {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = decodeHtmlEntities(raw).replace(/^['"]+|['"]+$/g, "").trim();
  if (!cleaned) return "";
  if (cleaned.startsWith("//")) return "https:" + cleaned;
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  try { return new URL(cleaned, base).toString(); } catch { return ""; }
}
const metaContent = (html, prop) => {
  const m = html.match(new RegExp(`<meta\\b[^>]*(?:property|name)=["']${prop}["'][^>]*>`, "i"));
  if (!m) return "";
  const a = m[0].match(/\bcontent=["']([^"']*)["']/i);
  return a ? decodeHtmlEntities(a[1]) : "";
};

// ---------- jaringan: langsung -> proxy -> cloudflare opsional ----------
let cfMod;
function loadCf() {
  return (cfMod ??= import("./cloudflare.js").catch(e => { console.warn("cloudflare.js gagal dimuat:", e.message); return null; }));
}
const isChallenge = (text, status) => status === 403 || status === 503 ||
  (typeof text === "string" && /just a moment|checking your browser|cf-browser-verification/i.test(text));
const headersFor = (extra = {}) => ({
  "User-Agent": UA,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8",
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
  if (last.status === 404 || (last.status >= 200 && last.status < 400 && !isChallenge(last.text, last.status))) return last;

  if (proxyCount) {
    try {
      const r = await netFetch(url, { headers: headersFor(), redirect: "follow", signal: AbortSignal.timeout(20000) });
      const text = await r.text().catch(() => "");
      last = { status: r.status, text };
      if (last.status === 404 || (last.status >= 200 && last.status < 400 && !isChallenge(text, r.status))) return last;
    } catch {}
  }

  const cf = await loadCf();
  if (cf?.bypassCloudflare) {
    for (const forceFresh of [false, true]) {
      try {
        const s = await cf.bypassCloudflare(BASE_URL, { forceFresh });
        last = await axiosGet(url, headersFor({ Cookie: s.cookieString || "", "User-Agent": s.userAgent || UA }));
        if (last.status === 404 || (last.status >= 200 && last.status < 400 && !isChallenge(last.text, last.status))) return last;
      } catch (e) { console.warn("ZonaTokuIndo bypass Cloudflare gagal:", e.message); }
    }
  }
  return last;
}

// ---------- feed Blogger (daftar postingan) ----------
function parseBloggerFeed(payload, sourceUrl) {
  let json = payload;
  if (typeof json === "string") {
    const trimmed = json.trim();
    const jsonp = trimmed.match(/^[a-zA-Z0-9_.]+\s*\(([\s\S]*)\)\s*;?$/);
    json = JSON.parse(jsonp ? jsonp[1] : trimmed);
  }
  const entries = json?.feed?.entry || [];
  const items = [];
  for (const entry of entries) {
    const title = decodeHtmlEntities(entry?.title?.$t || "");
    const links = Array.isArray(entry?.link) ? entry.link : [];
    const alt = links.find(l => l?.rel === "alternate" && l.href) || links.find(l => l?.href);
    const url = normalizeUrl(alt ? alt.href : "", sourceUrl);
    let poster = entry?.["media$thumbnail"]?.url ? normalizeUrl(entry["media$thumbnail"].url, sourceUrl) : "";
    if (poster) poster = poster.replace(/\/s72-c\//, "/w400/"); // thumbnail feed kecil -> ukuran lebih besar
    const tags = [...new Set((Array.isArray(entry?.category) ? entry.category : []).map(c => c?.term).filter(Boolean))];
    if (title && url) items.push({ title, url, poster, category: tags[0] || "", tags, views: "" });
  }
  return items;
}
async function feed(path, page) {
  const start = (Math.max(1, +page || 1) - 1) * 20 + 1;
  const url = `${BASE_URL}${path}${path.includes("?") ? "&" : "?"}alt=json&max-results=20&start-index=${start}`;
  const { status, text } = await getHtml(url);
  if (status >= 400) return [];
  try { return parseBloggerFeed(text, url); } catch { return []; }
}

export async function sections() {
  return SECTIONS.map(name => ({ name, slug: name }));
}
export async function catalog(section, page = 1) {
  const items = section
    ? await feed(`/feeds/posts/default/-/${encodeURIComponent(section)}`, page)
    : await feed("/feeds/posts/default", page);
  return { items };
}
export async function search(q, page = 1) {
  if (!q) return [];
  return feed(`/feeds/posts/default?q=${encodeURIComponent(q)}`, page);
}

// ---------- slug <-> url ----------
export function urlToSlug(url) {
  const p = new URL(url).pathname.replace(/^\/+|\/+$/g, "").replace(/\.html?$/i, "");
  return p.replace(/\//g, "~");
}
export function slugToUrl(slug) {
  const path = String(slug || "").replace(/~/g, "/").replace(/^\/+|\/+$/g, "");
  if (!/^[a-z0-9][a-z0-9\-_%./]*$/i.test(path) || path.includes("..")) throw new Error("Slug ZonaTokuIndo tidak valid");
  return `${BASE_URL}/${path}.html`;
}

// ---------- episode (link Google Drive langsung di body artikel) ----------
const DRIVE_HREF = /<a\b([^>]*href=["'](https?:\/\/(?:drive|docs)\.google\.com\/(?:uc\?[^"']*|file\/d\/[^"'/]+[^"']*))["'][^>]*)>([\s\S]*?)<\/a>/gi;
export function episodesFor(html) {
  const out = [], seen = new Set();
  for (const m of html.matchAll(DRIVE_HREF)) {
    const attrs = m[1], url = normalizeUrl(m[2]), inner = stripTags(m[3]);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const title = decodeHtmlEntities((attrs.match(/\btitle=["']([^"']+)["']/i) || [])[1] || "");
    const label = `${title} ${inner}`;
    const epm = label.match(/epi?sode\s*(\d+(?:\.\d+)?)/i);
    const fileId = (url.match(/[?&]id=([\w-]+)/) || url.match(/\/file\/d\/([\w-]+)/) || [])[1] || "";
    out.push({ episode: epm ? epm[1] : String(out.length + 1), url, fileId });
  }
  const used = new Map();
  out.forEach(e => { const n = used.get(e.episode) || 0; used.set(e.episode, n + 1); if (n) e.episode = `${e.episode}-${n + 1}`; });
  out.sort((a, b) => (parseFloat(a.episode) || 0) - (parseFloat(b.episode) || 0));
  // Satu stream per episode (link Drive polos). Halaman peringatan "tidak bisa dipindai" untuk file
  // besar diselesaikan otomatis di server.js (fetchUpstream), bukan di sini, supaya cookie/token
  // konfirmasinya selalu segar setiap kali videonya benar-benar diminta.
  return out.filter(e => e.fileId).map(e => ({
    episode: e.episode, title: "", streams: [
      { name: `Episode ${e.episode}`, url: `https://drive.google.com/uc?id=${e.fileId}&export=download`, reso: 0, host: "drive.google.com" }
    ]
  }));
}

export async function detail(slug) {
  const url = slugToUrl(slug);
  const { status, text: html } = await getHtml(url);
  if (status === 404) throw new Error("Halaman ZonaTokuIndo tidak ditemukan");
  const title = decodeHtmlEntities(metaContent(html, "og:title")) || stripTags((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "") || slug;
  const poster = normalizeUrl(metaContent(html, "og:image"), url);
  const synopsis = decodeHtmlEntities(metaContent(html, "og:description"));
  const genres = [...new Set([...html.matchAll(/href=["'][^"']*\/search\/label\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/gi)].map(m => stripTags(m[1])).filter(Boolean))].slice(0, 8);
  const year = (html.match(/\b(19[7-9]\d|20[0-3]\d)\b/) || [])[1] || "";
  const series = { slug: `zt-${slug}`, id: slug, title, poster, banner: poster, synopsis, genres, type: genres[0] || "Tokusatsu", status: "", rating: "", year, studio: "" };
  return { series, episodes: episodesFor(html) };
}

// Debug: /api/toku/zraw?p=<slug atau URL lengkap> -> hasil parse + potongan HTML
export async function debug(p) {
  const url = /^https?:\/\//i.test(p) ? p : p ? slugToUrl(p) : BASE_URL;
  const { status, text } = await getHtml(url);
  return { base: BASE_URL, url, status, length: text.length, episodes: episodesFor(text).slice(0, 5), html: text.slice(0, 1500) };
}
