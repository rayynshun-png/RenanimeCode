// Drama Korea (ganteng21): katalog, cari, detail, stream. Cloudflare lewat cloudflare.js.
import axios from "axios";

export const BASE = (process.env.DRAKOR_BASE || "https://ganteng21.org").replace(/\/+$/, "");

const blocked = h => typeof h !== "string" || h.includes("<title>Just a moment") || h.includes("cf_chl_opt");
let queue = Promise.resolve(); // satu browser saja dalam satu waktu

async function getHtml(url) {
  // dimuat saat dipakai, supaya server tetap hidup kalau puppeteer belum terpasang
  const cf = await import("./cloudflare.js");
  const s = cf.sessionCache.get(url);
  const r = await axios.get(url, {
    headers: { "User-Agent": s?.userAgent || "Mozilla/5.0", Cookie: s?.cookieString || "", Referer: `${BASE}/` },
    timeout: 20000, validateStatus: () => true,
  });
  if (r.status === 404) throw new Error("Drama tidak ditemukan");
  if (r.status < 400 && !blocked(r.data)) return r.data;
  const job = queue.then(() => cf.bypassCloudflare(url, { forceFresh: true }));
  queue = job.catch(() => {});
  const { html } = await job;
  if (blocked(html)) throw new Error("Masih tertahan Cloudflare");
  return html;
}

const decode = s => String(s || "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/\s+/g, " ").trim();
const titleOf = slug => slug.replace(/^nonton-|-subtitle-indonesia$/g, "").replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
export const isSlug = s => /^nonton-[a-z0-9-]+$/.test(s);

// Kartu = semua link /nonton-.../ ; poster dicocokkan dari nama file upload.
export function parseList(html) {
  const posters = new Map();
  for (const [, url, slug] of html.matchAll(/["'](https?:\/\/[^"'\s]+\/uploads\/[^"'\s]*\/(nonton-[a-z0-9-]+?)(?:-\d+x\d+)?\.(?:jpe?g|png|webp))["']/gi))
    if (!posters.has(slug)) posters.set(slug, url);
  const slugs = new Set([...html.matchAll(/href=["'][^"']*\/(nonton-[a-z0-9-]+-subtitle-indonesia)\/["']/gi)].map(m => m[1]));
  return [...slugs].map(slug => ({ slug, title: titleOf(slug), poster: posters.get(slug) || "" }));
}

export const list = async (page = 1) => parseList(await getHtml(page > 1 ? `${BASE}/page/${page}/` : `${BASE}/`));

export async function search(q) {
  const words = String(q).toLowerCase().match(/[a-z0-9]+/g) || [];
  if (!words.length) return [];
  // saring widget sidebar yang ikut tampil di halaman hasil
  return parseList(await getHtml(`${BASE}/?s=${encodeURIComponent(q)}`)).filter(x => words.every(w => x.slug.includes(w)));
}

export function parseDetail(html, slug) {
  const meta = p => decode(html.match(new RegExp(`<meta[^>]+property=["']og:${p}["'][^>]+content=["']([^"']+)`, "i"))?.[1]);
  const body = html.match(/(?:Sinopsis|Synopsis)[\s\S]*?<\/p>(?:\s*<p[^>]*>[\s\S]*?<\/p>)*/i)?.[0];
  // episode = halaman lanjutan dari drama yang sama: /slug/2/, /slug/3/, ...
  const nums = [...html.matchAll(new RegExp(`href=["'][^"']*/${slug}/(\\d+)/["']`, "g"))].map(m => +m[1]);
  const last = Math.min(Math.max(1, ...nums), 300);
  return {
    slug,
    title: titleOf(slug),
    poster: meta("image"),
    synopsis: decode(body).replace(/^(Sinopsis|Synopsis)[^)]*\)\s*/i, ""),
    genres: [...new Set([...html.matchAll(/<a[^>]+rel=["']category tag["'][^>]*>([\s\S]*?)<\/a>/gi)].map(m => decode(m[1])))],
    episodes: Array.from({ length: last }, (_, i) => i + 1),
  };
}

const pageUrl = (slug, ep) => {
  if (!isSlug(slug)) throw new Error("Slug drama tidak valid");
  return `${BASE}/${slug}/${ep > 1 ? `${ep}/` : ""}`;
};

export const detail = async slug => parseDetail(await getHtml(pageUrl(slug, 1)), slug);

export function parseStreams(html) {
  const urls = [...html.matchAll(/<iframe\b[^>]*?\s(?:data-src|data-lazy-src|src)=["']((?:https?:)?\/\/[^"']+)["']/gi)]
    .map(m => m[1].replace(/&amp;|&#038;/g, "&").replace(/^\/\//, "https://"))
    .filter(u => /^https:/.test(u) && !/googletagmanager|doubleclick|googlesyndication|facebook|histats/i.test(u));
  return [...new Set(urls)].map((url, i) => ({ name: `Server ${i + 1}`, url }));
}

export const streams = async (slug, ep = 1) => parseStreams(await getHtml(pageUrl(slug, ep)));
