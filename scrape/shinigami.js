/*
Scraper Shinigami (s1.shinigami.mx / api.shinigami.io) versi ESM — hasil ubah dari versi CommonJS.
`scrape(input)` dan `sampleInput` tetap ada seperti aslinya. Ditambah: search(), list(), raw().

Catatan: versi asli hanya punya PENCARIAN (nama endpoint & parameter dicoba satu per satu).
Endpoint detail & isi chapter belum diketahui, jadi komik Shinigami belum bisa dibaca di situs.
Lihat bentuk asli respons lewat /api/shinigami/raw?p=/manga/list&q=solo untuk melengkapinya.

Jaringan: langsung dulu -> proxy (scrape/net.js) -> bypass Cloudflare OPSIONAL.
`scrape/cloudflare.cjs` tidak wajib ada; kalau tidak ada, langkah itu dilewati.
*/
import fs from "node:fs";
import axios from "axios";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { netFetch, proxyCount } from "./net.js";

export const TARGET_URL = (process.env.SHINIGAMI_BASE || "https://11.shinigami.asia").replace(/\/+$/, "") + "/";
export const API_BASE = (process.env.SHINIGAMI_API || "https://api.shngm.io/v1").replace(/\/+$/, "");
export const sampleInput = "solo leveling";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// ---------- cloudflare opsional ----------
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
async function getCfSession(forceFresh = false) {
  const cf = loadCf();
  if (!cf?.bypassCloudflare) return null;
  try {
    const s = await cf.bypassCloudflare(TARGET_URL, { forceFresh });
    if (s && typeof s === "object") return { cookieString: s.cookieString || "", userAgent: s.userAgent || UA };
  } catch (e) { console.warn("Bypass Cloudflare gagal:", e.message); }
  return null;
}

const isChallenge = (status, data) =>
  status === 403 || status === 503 || (typeof data === "string" && /just a moment|cf-browser-verification/i.test(data));

// ---------- util ----------
export function extractQuery(input) {
  if (typeof input === "string") {
    const t = input.trim();
    const m = t.match(/\/series\/([^/?#]+)/i);
    return m && m[1] ? decodeURIComponent(m[1]).trim() : t;
  }
  if (input && typeof input === "object") return String(input.query ?? input.q ?? input.keyword ?? input.title ?? input.search ?? "").trim();
  return "";
}

function buildSeriesUrl(item, id) {
  if (item && typeof item.url === "string" && item.url.trim()) {
    const u = item.url.trim();
    return u.startsWith("http") ? u : `${TARGET_URL.replace(/\/$/, "")}${u.startsWith("/") ? "" : "/"}${u}`;
  }
  return id ? `${TARGET_URL}series/${encodeURIComponent(String(id))}` : null;
}

export function extractList(p) {
  if (!p || typeof p !== "object") return [];
  if (Array.isArray(p)) return p;
  if (Array.isArray(p.data)) return p.data;
  if (p.data && typeof p.data === "object") {
    for (const k of ["data", "items", "results", "series"]) if (Array.isArray(p.data[k])) return p.data[k];
  }
  for (const k of ["items", "results", "series"]) if (Array.isArray(p[k])) return p[k];
  return [];
}

const coverOf = it => {
  const c = it.cover_image_url ?? it.cover_portrait_url ?? it.cover_url ?? it.cover ?? it.thumbnail_url ?? it.thumbnail ?? it.image_url ?? it.image ?? it.poster_url ?? it.poster ?? null;
  if (c && typeof c === "object") return c.url ?? c.src ?? c.path ?? null;
  return c || null;
};

export function normalize(items = []) {
  return items.map(item => {
    if (!item || typeof item !== "object") return null;
    const id = item.id ?? item.manga_id ?? item.series_id ?? item.uuid ?? item._id ?? null;
    const slug = item.slug ?? item.series_slug ?? null;
    const title = item.title ?? item.name ?? item.series_title ?? item.manga_title ?? null;
    const identifier = id ?? slug;
    const url = buildSeriesUrl(item, identifier);
    if (!title && !identifier && !url) return null;
    return { id: identifier, slug, title, url, cover: coverOf(item) };
  }).filter(Boolean);
}

// ---------- jaringan ----------
async function getJson(url, params, session) {
  const headers = { Accept: "application/json, text/plain, */*", Referer: TARGET_URL, Origin: TARGET_URL.replace(/\/$/, ""), "User-Agent": session?.userAgent || UA };
  if (session?.cookieString) headers.Cookie = session.cookieString;
  const res = await axios.get(url, { params, headers, timeout: 15000, validateStatus: () => true });
  return { status: res.status, data: res.data };
}

// langsung -> proxy -> cloudflare (opsional)
async function request(url, params) {
  let last = { status: 0, data: null };
  try { last = await getJson(url, params, null); if (!isChallenge(last.status, last.data)) return last; } catch {}

  if (proxyCount) {
    try {
      const qs = params ? "?" + new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])) : "";
      const r = await netFetch(url + qs, { headers: { Accept: "application/json", Referer: TARGET_URL, Origin: TARGET_URL.replace(/\/$/, ""), "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
      const text = await r.text().catch(() => "");
      let data = text; try { data = JSON.parse(text); } catch {}
      last = { status: r.status, data };
      if (!isChallenge(last.status, last.data)) return last;
    } catch {}
  }

  for (const forceFresh of [false, true]) {
    const s = await getCfSession(forceFresh);
    if (!s) break;
    try { last = await getJson(url, params, s); if (!isChallenge(last.status, last.data)) return last; } catch {}
  }
  return last;
}

const PATHS = [`${API_BASE}/manga/list`, `${API_BASE}/series`, `${API_BASE}/search`];
const paramSets = q => [
  { q, page: 1, page_size: 20, limit: 20 },
  { title: q, page: 1, page_size: 20, limit: 20 },
  { search: q, page: 1, page_size: 20, limit: 20 },
  { keyword: q, page: 1, page_size: 20, limit: 20 },
  { q }
];

// ---------- API tingkat tinggi ----------
async function find(paramList) {
  let last = null;
  for (const url of PATHS) {
    for (const params of paramList) {
      try {
        const res = await request(url, params);
        last = res;
        if (res.status >= 200 && res.status < 300 && res.data && typeof res.data === "object") {
          const items = extractList(res.data);
          if (items.length) return { res, items };
        }
      } catch {}
    }
  }
  return { res: last, items: [] };
}

export async function search(q) {
  const { res, items } = await find(paramSets(String(q || "").trim()));
  if (!items.length && res && isChallenge(res.status, res.data)) throw new Error("Shinigami terhalang Cloudflare (pasang proxy atau scrape/cloudflare.cjs)");
  return normalize(items);
}

export async function list(page = 1) {
  const p = Math.max(1, parseInt(page) || 1);
  const { items } = await find([{ page: p, page_size: 20, limit: 20 }, { page: p }]);
  return normalize(items);
}

// Debug: respons mentah endpoint API mana pun. p = path di bawah API_BASE (mis. /manga/list), q = parameter query.
export async function raw(p = "/manga/list", query = {}) {
  const path = "/" + String(p).replace(/^\/+/, "");
  if (/\.\./.test(path)) throw new Error("Path tidak valid");
  const res = await request(API_BASE + path, query);
  return { url: API_BASE + path, status: res.status, data: res.data };
}

// ---------- kompatibel dengan versi CJS asli ----------
export async function scrape(input) {
  try {
    const query = extractQuery(input);
    if (!query) return { ok: false, source: TARGET_URL, input, status: 400, error: "Kata kunci pencarian tidak boleh kosong.", responseData: null };

    const { res, items } = await find(paramSets(query));
    const data = normalize(items);
    const status = res ? res.status : 502;
    if (!(status >= 200 && status < 300 && data.length)) {
      return { ok: false, source: TARGET_URL, input, status, error: res ? `Gagal mendapatkan hasil pencarian (HTTP ${status}) atau data kosong.` : "Tidak ada respons valid dari endpoint pencarian.", responseData: res ? res.data : null };
    }
    return { ok: true, source: TARGET_URL, input, status, data, result: data };
  } catch (err) {
    return { ok: false, source: TARGET_URL, input, status: err?.response?.status || 500, error: err?.message || "Terjadi kesalahan saat scraping.", responseData: err?.response?.data ?? null };
  }
}

// ---------- untuk fitur komik (beranda, detail, baca) ----------
// Endpoint (API publik 11.shinigami.asia): /manga/list, /manga/detail/{id}, /chapter/{id}/list, /chapter/detail/{chapterId}.
let sgFailUntil = 0;
const sgData = r => { if (!r || r.status < 200 || r.status >= 300) throw new Error(`Shinigami HTTP ${r?.status || "gagal"}${isChallenge(r?.status, r?.data) ? " (terhalang Cloudflare)" : ""}`); return r.data?.data ?? r.data; };
async function sgGet(path, params) {
  if (Date.now() < sgFailUntil) throw new Error("Shinigami sedang tidak bisa diakses");
  try { return sgData(await request(API_BASE + path, params)); }
  catch (e) { sgFailUntil = Date.now() + 45000; throw e; }
}
const countryType = c => { const v = String(Array.isArray(c) ? c[0] : c || "").toUpperCase(); return v === "KR" ? "Manhwa" : v === "CN" ? "Manhua" : v === "JP" ? "Manga" : ""; };
const nameList = a => (Array.isArray(a) ? a : []).map(x => (typeof x === "object" ? x?.name ?? x?.title : x)).filter(Boolean);
const toKomik = it => {
  const slug = String(it.manga_id ?? it.id ?? "");
  const ch = it.latest_chapter_number ?? it.latest_chapter ?? it.chapter_number;
  return { slug, title: String(it.title ?? it.name ?? "").trim(), poster: coverOf(it) || "", url: slug ? `${TARGET_URL}series/${slug}` : "", type: countryType(it.country_id), latest: ch != null && ch !== "" ? `Chapter ${ch}` : "" };
};

export async function komikList(page = 1, type = "", q = "") {
  const params = { page: Math.max(1, parseInt(page) || 1), page_size: 24, sort: "latest", sort_order: "desc" };
  if (q) params.q = q;
  const items = extractList({ data: await sgGet("/manga/list", params) }).map(toKomik).filter(x => x.slug && x.title);
  const t = String(type || "").toLowerCase();
  return t ? items.filter(x => !x.type || x.type.toLowerCase() === t) : items;
}
export const komikSearch = (q, page = 1) => komikList(page, "", String(q || "").trim());

export async function komikDetail(id) {
  const mid = String(id || "").trim();
  if (!/^[a-z0-9-]{8,}$/i.test(mid)) throw new Error("ID komik tidak valid");
  const d = await sgGet(`/manga/detail/${mid}`);
  const tax = d?.taxonomy || {};
  const chapters = [];
  for (let pg = 1; pg <= 30; pg++) {
    let rows;
    try { const r = await sgGet(`/chapter/${mid}/list`, { page: pg, page_size: 100, sort_by: "chapter_number", sort_order: "desc" }); rows = Array.isArray(r) ? r : extractList({ data: r }); }
    catch (e) { if (pg === 1) throw e; break; }
    if (!rows.length) break;
    for (const c of rows) {
      const cid = String(c.chapter_id ?? c.id ?? ""); if (!cid) continue;
      const n = c.chapter_number ?? "";
      chapters.push({ slug: cid, title: `Chapter ${n}${c.chapter_title ? ` - ${c.chapter_title}` : ""}`.trim(), date: String(c.release_date ?? c.created_at ?? "").slice(0, 10) });
    }
    if (rows.length < 100) break;
  }
  return {
    slug: mid,
    title: d?.title ?? null,
    synopsis: d?.description ?? d?.synopsis ?? null,
    cover: coverOf(d || {}) || null,
    metadata: {
      tipe: countryType(d?.country_id) || nameList(tax.Type)[0] || "",
      status: ({ 1: "Ongoing", 2: "Completed", 3: "Hiatus" })[d?.status] || String(d?.status ?? ""),
      author: nameList(tax.Author).join(", "),
      genre: nameList(tax.Genre).join(", "),
      "judul alternatif": String(d?.alternative_title ?? d?.alt_title ?? "")
    },
    chapters
  };
}

export async function komikChapter(chId) {
  const cid = String(chId || "").trim();
  if (!/^[a-z0-9-]{8,}$/i.test(cid)) throw new Error("ID chapter tidak valid");
  const d = await sgGet(`/chapter/detail/${cid}`);
  const ch = d?.chapter ?? d ?? {};
  const files = ch.data ?? ch.images ?? ch.pages ?? d?.images ?? [];
  const base = String(d?.base_url ?? ch.base_url ?? d?.chapter_base_url ?? "https://storage.shngm.id").replace(/\/+$/, "");
  const path = String(ch.path ?? d?.path ?? "").replace(/^\/+|\/+$/g, "");
  const panels = (Array.isArray(files) ? files : []).map(f => (typeof f === "object" ? f.url ?? f.src ?? f.path ?? "" : String(f))).filter(Boolean)
    .map((f, i) => ({ index: i + 1, url: /^https?:\/\//i.test(f) ? f : `${base}/${path ? path + "/" : ""}${f.replace(/^\/+/, "")}` }));
  return { slug: cid, title: `Chapter ${ch.chapter_number ?? ""}`.trim(), panels };
}
