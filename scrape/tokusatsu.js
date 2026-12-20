/*
Scraper tokusatsu (Kamen Rider, Super Sentai, Ultraman, dst) dari tokusatsuindo.com.
Parser katalog diadaptasi dari scrape.mjs. Bagian detail/episode/stream bersifat
defensif karena struktur halaman aslinya belum terlihat; lihat /api/toku/raw untuk debug.

Jaringan: langsung dulu -> proxy (scrape/net.js) -> bypass Cloudflare opsional.
Untuk bypass Cloudflare, taruh `scrape/cloudflare.cjs` (modul milikmu) yang mengekspor
`bypassCloudflare(url, { forceFresh }) -> { userAgent, cookieString }`.
*/
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { netFetch, proxyCount } from "./net.js";

export const BASE_URL = (process.env.TOKU_BASE || "https://www.tokusatsuindo.com").replace(/\/+$/, "");
export const DEFAULT_SECTION = process.env.TOKU_SECTION || "kamen-rider-2";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// ---------- util HTML ----------
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', hellip: "..." };
export function decodeHtml(str = "") {
  return String(str)
    .replace(/&#(\d+);/g, (_, n) => { const c = Number(n); return c === 8211 || c === 8212 ? "-" : c === 8217 || c === 8216 ? "'" : c === 8220 || c === 8221 ? '"' : String.fromCodePoint(c); })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}
const stripTags = (html = "") => decodeHtml(String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " "));

function toAbsoluteUrl(rawUrl, baseUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = decodeHtml(rawUrl.trim());
  if (!trimmed || /^(data:|javascript:|about:|#)/i.test(trimmed)) return "";
  try { return new URL(trimmed, baseUrl).href; } catch { return ""; }
}

function extractAttr(tagStr, attrName) {
  const m = String(tagStr).match(new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? decodeHtml(m[1] || m[2] || m[3] || "") : "";
}

function extractPosterFromBlock(blockHtml, baseUrl) {
  for (const imgTag of blockHtml.match(/<img\b[^>]*>/gi) || []) {
    const srcset = extractAttr(imgTag, "data-srcset") || extractAttr(imgTag, "srcset");
    const src = extractAttr(imgTag, "data-src") || extractAttr(imgTag, "data-lazy-src") || extractAttr(imgTag, "data-original") || extractAttr(imgTag, "src")
      || (srcset ? srcset.split(",")[0].trim().split(/\s+/)[0] : "");
    if (!src || src.includes("ajax-loader.gif") || src.includes("w.org/images/core/emoji") || /^data:/i.test(src)) continue;
    const abs = toAbsoluteUrl(src, baseUrl);
    if (abs) return abs;
  }
  return "";
}

function extractPagination(html, currentUrl) {
  const navMatches = html.match(/<(?:nav|div)[^>]*class="[^"]*(?:pagination|nav-links|wp-pagenavi|page-numbers)[^"]*"[^>]*>[\s\S]*?<\/(?:nav|div)>/gi) || [];
  const scope = navMatches.join("\n") || html;
  const linkRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let nextPage = "", m;
  const pages = [];
  while ((m = linkRegex.exec(scope)) !== null) {
    const attrs = m[1] || "";
    const text = stripTags(m[2] || "").toLowerCase();
    const cls = extractAttr(attrs, "class").toLowerCase();
    const rel = extractAttr(attrs, "rel").toLowerCase();
    const href = toAbsoluteUrl(extractAttr(attrs, "href"), currentUrl);
    if (!href) continue;
    pages.push({ label: stripTags(m[2] || ""), url: href });
    if (!nextPage && (rel.includes("next") || cls.includes("next") || text.includes("next") || text.includes("berikutnya") || text.includes("»"))) nextPage = href;
  }
  return { nextPage, pages };
}

const BLOCKED_PREFIXES = ["/wp-admin", "/wp-content", "/wp-includes", "/wp-json", "/feed", "/tag/", "/category/", "/author/", "/page/", "/search/", "/?s="];
function isLikelyPostUrl(url, baseUrl) {
  try {
    const u = new URL(url), b = new URL(baseUrl);
    if (u.hostname.replace(/^www\./, "") !== b.hostname.replace(/^www\./, "")) return false;
    const path = u.pathname.toLowerCase();
    if (!path || path === "/" || path === b.pathname.toLowerCase()) return false;
    if (/\.(jpe?g|png|gif|webp|avif|svg|css|js|zip|rar|pdf)$/.test(path)) return false;
    return !BLOCKED_PREFIXES.some(p => path.startsWith(p));
  } catch { return false; }
}

// ---------- katalog ----------
export function parseCatalogItems(html, baseUrl) {
  const items = [], seen = new Set();
  const pushItem = (url, title, block) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    const slug = new URL(url).pathname.replace(/^\/+|\/+$/g, "");
    const cat = block.match(/rel="category(?:\s+tag)?"[^>]*>([\s\S]*?)<\/a>/i);
    const tags = [...block.matchAll(/<a\b[^>]*rel="[^"]*(?:category|tag)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)].map(m => stripTags(m[1])).filter((t, i, a) => t && a.indexOf(t) === i);
    const vw = stripTags(block).match(/([\d][\d.,]*)\s*views?/i);
    items.push({ title: title || slug.split("/").pop(), url, slug, poster: extractPosterFromBlock(block, baseUrl), category: cat ? stripTags(cat[1]) : "", tags, views: vw ? vw[1] : "" });
  };

  const articleRegex = /<article\b[^>]*>([\s\S]*?)<\/article>/gi;
  let art;
  while ((art = articleRegex.exec(html)) !== null) {
    const block = art[1] || "";
    const linkRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    let chosenUrl = "", chosenTitle = "", lm;
    while ((lm = linkRegex.exec(block)) !== null) {
      const attrs = lm[1] || "";
      const candidateUrl = toAbsoluteUrl(extractAttr(attrs, "href"), baseUrl);
      if (!isLikelyPostUrl(candidateUrl, baseUrl)) continue;
      const heading = lm[2].match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i);
      const candidateTitle = extractAttr(attrs, "title") || (heading ? stripTags(heading[1]) : stripTags(lm[2]));
      if (!chosenUrl) chosenUrl = candidateUrl;
      if (candidateTitle && candidateTitle.length > chosenTitle.length) { chosenTitle = candidateTitle; chosenUrl = candidateUrl; }
    }
    pushItem(chosenUrl, chosenTitle, block);
  }

  if (!items.length) {
    const re = /<h[1-4]\b[^>]*>\s*<a\b([^>]*)>([\s\S]*?)<\/a>\s*<\/h[1-4]>/gi;
    let hm;
    while ((hm = re.exec(html)) !== null) {
      const url = toAbsoluteUrl(extractAttr(hm[1] || "", "href"), baseUrl);
      if (isLikelyPostUrl(url, baseUrl)) pushItem(url, extractAttr(hm[1] || "", "title") || stripTags(hm[2] || ""), "");
    }
  }
  return { items, pagination: extractPagination(html, baseUrl) };
}

// Bagian/kategori dari menu navigasi (hanya satu segmen path, mis. /kamen-rider-2/).
export function parseSections(html, baseUrl) {
  const scopes = [...(html.match(/<nav\b[\s\S]*?<\/nav>/gi) || []), ...(html.match(/<ul\b[^>]*class="[^"]*menu[^"]*"[^>]*>[\s\S]*?<\/ul>/gi) || [])].join("\n");
  const out = [], seen = new Set();
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(scopes)) !== null) {
    const href = toAbsoluteUrl(extractAttr(m[1] || "", "href"), baseUrl);
    const name = stripTags(m[2] || "");
    if (!href || !name || name.length > 40) continue;
    try { const u = new URL(href), b = new URL(baseUrl); if (u.hostname.replace(/^www\./, "") !== b.hostname.replace(/^www\./, "")) continue; } catch { continue; }
    const path = new URL(href).pathname.replace(/^\/+|\/+$/g, "");
    if (!/^[a-z0-9-]+$/i.test(path) || seen.has(path)) continue;
    if (!/kamen|rider|sentai|ranger|ultra|metal|hero|toku|movie|film|special|garo|power|lainnya|series/i.test(path + " " + name)) continue;
    seen.add(path);
    out.push({ name, slug: path });
  }
  return out;
}

// ---------- jaringan ----------
const isChallenge = (html, status) =>
  status === 403 || status === 503 ||
  (typeof html === "string" && html.includes("Just a moment...") && /cf_chl_|challenge-platform|_cf_chl_opt/.test(html));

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

const headersFor = (extra = {}) => ({ "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "id,en-US;q=0.9,en;q=0.8", Referer: `${BASE_URL}/`, ...extra });

async function attempt(doFetch) {
  try {
    const r = await doFetch();
    const status = r.status, text = await r.text().catch(() => "");
    return { status, text };
  } catch (e) { return { status: 0, text: "", error: e }; }
}

export async function getHtml(url) {
  const opts = h => ({ headers: h, redirect: "follow", signal: AbortSignal.timeout(20000) });
  let last = { status: 0, text: "" };

  last = await attempt(() => fetch(url, opts(headersFor())));
  if (last.status === 404 || (last.status >= 200 && last.status < 400 && !isChallenge(last.text, last.status))) return last;

  if (proxyCount) {
    last = await attempt(() => netFetch(url, opts(headersFor())));
    if (last.status === 404 || (last.status >= 200 && last.status < 400 && !isChallenge(last.text, last.status))) return last;
  }

  const cf = loadCf();
  if (cf?.bypassCloudflare) {
    for (const forceFresh of [false, true]) {
      try {
        const s = await cf.bypassCloudflare(url, { forceFresh });
        last = await attempt(() => fetch(url, opts(headersFor({ "User-Agent": s.userAgent || UA, Cookie: s.cookieString || "" }))));
        if (last.status === 404 || (last.status >= 200 && last.status < 400 && !isChallenge(last.text, last.status))) return last;
      } catch (e) { console.warn("Bypass Cloudflare gagal:", e.message); }
    }
  }
  const hint = isChallenge(last.text, last.status) ? " (terhalang Cloudflare; pasang proxy atau scrape/cloudflare.cjs)" : "";
  throw new Error(`Tokusatsu HTTP ${last.status || "gagal"}${hint}`);
}

// ---------- API katalog ----------
const safeSection = s => { const v = String(s || "").trim().replace(/^\/+|\/+$/g, ""); return /^[a-z0-9][a-z0-9-]*$/i.test(v) ? v : DEFAULT_SECTION; };
const withPage = (base, page) => (page > 1 ? `${base}page/${page}/` : base);

export async function catalog(section = DEFAULT_SECTION, page = 1) {
  const url = withPage(`${BASE_URL}/${safeSection(section)}/`, page);
  const { status, text } = await getHtml(url);
  if (status === 404) return { url, items: [], sections: [], pagination: { nextPage: "", pages: [] } };
  const parsed = parseCatalogItems(text, url);
  return { url, items: parsed.items, sections: parseSections(text, url), pagination: parsed.pagination };
}

export async function search(q, page = 1) {
  const query = `s=${encodeURIComponent(q)}`;
  const url = page > 1 ? `${BASE_URL}/page/${page}/?${query}` : `${BASE_URL}/?${query}`;
  const { status, text } = await getHtml(url);
  if (status === 404) return [];
  return parseCatalogItems(text, url).items;
}

export async function sections() {
  const { sections: s } = await catalog(DEFAULT_SECTION, 1);
  return s;
}

// ---------- detail, episode, stream ----------
const SKIP_EMBED = /(facebook\.com\/plugins|disqus|googletagmanager|doubleclick|google\.com\/recaptcha|twitter\.com\/widgets|about:blank|\/ads?\/|histats|statcounter)/i;
const VIDEO_URL = /https?:\/\/[^\s"'<>\\]+?\.(?:m3u8|mp4|webm)(?:\?[^\s"'<>\\]*)?/gi;

function b64(str) {
  const v = String(str).trim();
  if (v.length < 24 || v.length % 4 === 1 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(v)) return "";
  try { return Buffer.from(v.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"); } catch { return ""; }
}

export function extractStreams(html, baseUrl, depth = 0) {
  const urls = [];
  const add = raw => {
    const u = toAbsoluteUrl(raw, baseUrl);
    if (u && /^https?:/i.test(u) && !SKIP_EMBED.test(u) && !urls.includes(u)) urls.push(u);
  };
  for (const tag of html.match(/<iframe\b[^>]*>/gi) || []) add(extractAttr(tag, "data-src") || extractAttr(tag, "data-lazy-src") || extractAttr(tag, "src"));
  for (const tag of html.match(/<(?:source|video)\b[^>]*>/gi) || []) add(extractAttr(tag, "src"));
  for (const m of html.matchAll(VIDEO_URL)) add(m[0]);
  // Tema WordPress anime/toku sering menyimpan embed sebagai HTML ber-base64 di <option value> / data-*.
  if (depth < 1) {
    for (const tag of html.match(/<(?:option|a|button|li|div)\b[^>]*>/gi) || []) {
      for (const attr of ["value", "data-em", "data-embed", "data-iframe", "data-src", "data-url", "data-video"]) {
        const v = extractAttr(tag, attr);
        if (!v) continue;
        if (/^https?:\/\//i.test(v) && attr !== "data-src" && /(embed|player|stream|video|\/e\/|\/v\/)/i.test(v)) { add(v); continue; }
        const dec = b64(v);
        if (/<iframe|<video|https?:\/\//i.test(dec)) extractStreams(dec, baseUrl, depth + 1).forEach(x => add(x.url));
      }
    }
  }
  return urls.map((url, i) => ({ name: `Stream ${i + 1}`, url, reso: 0, host: (() => { try { return new URL(url).hostname; } catch { return ""; } })() }));
}

// Pemutar kadang di luar area konten artikel: coba area konten dulu, lalu seluruh halaman, lalu pola embed umum di skrip.
const EMBED_RE = /https?:\/\/[^\s"'<>\\]+?\/(?:embed|embed-[a-z0-9]+|e|v|player|play|stream|watch)\/[^\s"'<>\\]+/gi;
export function streamsFor(html, url) {
  let s = extractStreams(contentRegion(html), url);
  if (s.length) return s;
  s = extractStreams(html, url);
  if (s.length) return s;
  const urls = [...new Set([...String(html).replace(/\\\//g, "/").matchAll(EMBED_RE)].map(m => m[0]))]
    .filter(u => !SKIP_EMBED.test(u) && !u.startsWith(BASE_URL)).slice(0, 6);
  return urls.map((u, i) => ({ name: `Stream ${i + 1}`, url: u, reso: 0, host: (() => { try { return new URL(u).hostname; } catch { return ""; } })() }));
}

const contentRegion = html => {
  const m = html.match(/<(?:div|section)\b[^>]*class="[^"]*(?:entry-content|post-content|the-content|single-content|post-body|td-post-content)[^"]*"[^>]*>([\s\S]*?)(?:<\/article>|<footer\b|<div[^>]*class="[^"]*(?:comments|related|sharedaddy)[^"]*")/i);
  return m ? m[1] : html;
};
const metaContent = (html, prop) => {
  const m = html.match(new RegExp(`<meta\\b[^>]*(?:property|name)=["']${prop}["'][^>]*>`, "i"));
  return m ? extractAttr(m[0], "content") : "";
};
const cleanTitle = t => decodeHtml(t).replace(/\s+[|\-–]\s+(?:tokusatsu\s*indo(?:nesia)?|tokusatsuindo)[^|]*$/i, "").trim();

const EP_NUM = /(?:episode|eps?|ep)[\s._-]*(\d+(?:\.\d+)?)/i;
const epNumber = (label, url) => {
  const m = String(label).match(EP_NUM) || String(url).match(EP_NUM) || String(label).trim().match(/^(\d+(?:\.\d+)?)\b/);
  return m ? m[1] : "";
};

async function pool(list, n, fn) {
  const out = new Array(list.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (i < list.length) { const k = i++; try { out[k] = await fn(list[k], k); } catch { out[k] = null; } }
  }));
  return out;
}

export function slugToUrl(slug) {
  const path = String(slug || "").replace(/~/g, "/").replace(/^\/+|\/+$/g, "");
  if (!/^[a-z0-9][a-z0-9\-_%./]*$/i.test(path) || path.includes("..")) throw new Error("Slug tokusatsu tidak valid");
  return `${BASE_URL}/${path}/`;
}
export const urlToSlug = url => new URL(url).pathname.replace(/^\/+|\/+$/g, "").replace(/\//g, "~");

export async function detail(slug) {
  const url = slugToUrl(slug);
  const { status, text: html } = await getHtml(url);
  if (status === 404) throw new Error("Halaman tokusatsu tidak ditemukan");

  const content = contentRegion(html);
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const title = cleanTitle(metaContent(html, "og:title") || (h1 ? stripTags(h1[1]) : "") || slug);
  const poster = toAbsoluteUrl(metaContent(html, "og:image"), url) || extractPosterFromBlock(content, url);
  const paras = (content.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || []).map(stripTags).filter(p => p.length > 60).filter(p => !/ad[\s-]?block|disable.{0,20}ads?|nonaktifkan|matikan.{0,15}iklan|pemblokir iklan|iklan.{0,30}(nonaktif|matikan)/i.test(p));
  const synopsis = paras[0] || metaContent(html, "og:description") || metaContent(html, "description");
  const genres = [...html.matchAll(/<a\b[^>]*rel="[^"]*(?:category|tag)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)].map(m => stripTags(m[1])).filter((g, i, a) => g && a.indexOf(g) === i).slice(0, 8);

  const series = { slug: `toku-${slug}`, id: slug, title, poster, banner: poster, synopsis, genres, type: genres[0] || "Tokusatsu", status: "", rating: "", year: (html.match(/\b(19[7-9]\d|20[0-3]\d)\b/) || [])[1] || "", studio: "" };

  // 1) Halaman ini sendiri punya pemutar (episode/film tunggal).
  const own = streamsFor(html, url);
  // 2) Halaman seri berisi tautan ke halaman episode.
  const seen = new Set([url]);
  const links = [];
  for (const m of content.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = toAbsoluteUrl(extractAttr(m[1], "href"), url);
    const label = stripTags(m[2]);
    if (!href || seen.has(href) || !isLikelyPostUrl(href, url)) continue;
    const looksEp = EP_NUM.test(label) || EP_NUM.test(href) || /^\d{1,4}$/.test(label.trim()) || /\b(movie|special|final|film)\b/i.test(label);
    if (!looksEp) continue;
    seen.add(href);
    links.push({ href, label });
  }

  let episodes = [];
  if (links.length) {
    const pages = await pool(links.slice(0, 120), 6, async l => streamsFor((await getHtml(l.href)).text, l.href));
    episodes = links.slice(0, 120).map((l, i) => ({
      episode: epNumber(l.label, l.href) || String(i + 1), title: "", streams: pages[i] || []
    }));
  } else if (own.length) {
    episodes = [{ episode: "1", title: title, streams: own }];
  }

  // nomor episode harus unik (dipakai sebagai kunci rute)
  const used = new Map();
  episodes.forEach(e => { const n = used.get(e.episode) || 0; used.set(e.episode, n + 1); if (n) e.episode = `${e.episode}-${n + 1}`; });
  episodes.sort((a, b) => (parseFloat(a.episode) || 0) - (parseFloat(b.episode) || 0));
  return { series, episodes };
}

// Debug: bentuk mentah halaman + hasil parse, untuk menyetel selector.
export async function debug(target) {
  const isPath = !/^https?:/i.test(String(target || ""));
  const url = isPath ? (target ? `${BASE_URL}/${String(target).replace(/^\/+|\/+$/g, "")}/` : `${BASE_URL}/${DEFAULT_SECTION}/`) : String(target);
  if (new URL(url).hostname.replace(/^www\./, "") !== new URL(BASE_URL).hostname.replace(/^www\./, "")) throw new Error("Host tidak diizinkan");
  const { status, text } = await getHtml(url);
  const parsed = parseCatalogItems(text, url);
  return { url, status, length: text.length, items: parsed.items.length, firstItems: parsed.items.slice(0, 3), sections: parseSections(text, url), nextPage: parsed.pagination.nextPage, streams: extractStreams(contentRegion(text), url), head: text.slice(0, 1500) };
}

// ---------- gabung episode jadi satu seri ----------
// "Kyuukyuu Sentai Go Go V Episode 45 Subtitle Indonesia" -> { name: "Kyuukyuu Sentai Go Go V", key: "kyuukyuu-sentai-go-go-v", ep: "45" }
export function seriesKey(title) {
  const m = String(title || "").match(/^(.*?)[\s\-–:|]*(?:episode|eps?)\.?[\s._-]*(\d+(?:\.\d+)?)\b/i);
  if (!m) return null;
  const name = m[1].replace(/[\s\-–:|]+$/, "").trim();
  const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return name && key ? { name, key, ep: m[2] } : null;
}

export async function groupDetail(key) {
  const q = String(key).replace(/-/g, " ");
  const found = new Map();
  for (let page = 1; page <= 8; page++) {
    const items = await search(q, page).catch(() => []);
    let hit = 0;
    for (const it of items) {
      const sk = seriesKey(it.title);
      if (sk && sk.key === key && !found.has(it.url)) { found.set(it.url, { ...it, ep: sk.ep, name: sk.name }); hit++; }
    }
    if (!items.length || !hit) break;
  }
  const eps = [...found.values()];
  if (!eps.length) throw new Error("Seri tokusatsu tidak ditemukan");
  const first = eps[0];
  const poster = eps.find(e => e.poster)?.poster || "";
  const series = { slug: `toku-g_${key}`, id: `g_${key}`, title: first.name, poster, banner: poster, synopsis: "", genres: [], type: "Tokusatsu", status: "", rating: "", year: "", studio: "" };
  const pages = await pool(eps.slice(0, 150), 6, async e => streamsFor((await getHtml(e.url)).text, e.url));
  let episodes = eps.slice(0, 150).map((e, i) => ({ episode: e.ep, title: "", streams: pages[i] || [] }));
  const used = new Map();
  episodes.forEach(e => { const n = used.get(e.episode) || 0; used.set(e.episode, n + 1); if (n) e.episode = `${e.episode}-${n + 1}`; });
  episodes.sort((a, b) => (parseFloat(a.episode) || 0) - (parseFloat(b.episode) || 0));
  return { series, episodes };
}
