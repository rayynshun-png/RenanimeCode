/*
Klien API IDLIX (film) — ESM, dipakai bagian Movie. Fungsi: home, trending, movies, search, detail, related, stream.
Dibuat tahan error:
  - tiap request: langsung -> proxy (scrape/net.js) -> ulang dengan jeda (403/429/5xx/jaringan), 404 dikembalikan apa adanya
  - detail: coba UUID/slug, lalu cari lewat search / katalog bila tidak ketemu
  - stream: seluruh alur (play-info -> gate -> claim -> redeem -> manifest) diulang bila gagal, token baru tiap percobaan
  - bentuk respons API yang berubah-ubah ditangani oleh parser defensif (unwrap / deep-collect)
Domain bisa diganti lewat env IDLIX_API dan IDLIX_ORIGIN.
*/
import { netFetch, proxyCount } from "./net.js";

export const API_URL = (process.env.IDLIX_API || "https://api.idlixku.com/api").replace(/\/+$/, "");
export const ORIGIN = (process.env.IDLIX_ORIGIN || "https://z2.idlixku.com").replace(/\/+$/, "");
export const UA = process.env.IDLIX_UA || "IDLIX-Android/0.1.39";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const first = (...v) => v.find(x => x !== undefined && x !== null && x !== "");
const toArray = x => {
  if (Array.isArray(x)) return x;
  if (!x || typeof x !== "object") return [];
  for (const k of ["items", "data", "list", "results", "rows", "movies"]) if (Array.isArray(x[k])) return x[k];
  return Object.values(x).find(Array.isArray) || [];
};

// ---------- jaringan ----------
const RETRY_STATUS = new Set([403, 407, 408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);
const baseHeaders = extra => ({
  "User-Agent": UA,
  Accept: "application/json, text/plain, */*",
  Origin: ORIGIN,
  Referer: `${ORIGIN}/`,
  ...(extra || {})
});
// Mengembalikan Response (bisa non-ok untuk 4xx selain 403/429). Melempar hanya bila semua percobaan gagal total.
export async function http(url, { method = "GET", headers, body, timeout = 20000, attempts = 3 } = {}) {
  const target = /^https?:\/\//i.test(url) ? url : `${API_URL}${url.startsWith("/") ? "" : "/"}${url}`;
  let lastRes = null, lastErr = null;
  for (let n = 0; n < attempts; n++) {
    const opts = () => ({ method, headers: baseHeaders(headers), body, redirect: "follow", signal: AbortSignal.timeout(timeout) });
    const routes = [() => fetch(target, opts())];
    if (proxyCount) routes.push(() => netFetch(target, opts()));
    for (const go of routes) {
      try {
        const res = await go();
        if (res.ok || !RETRY_STATUS.has(res.status)) return res;
        lastRes?.body?.cancel?.().catch(() => {});
        lastRes = res;
      } catch (e) { lastErr = e; }
    }
    if (n < attempts - 1) await sleep(350 * (n + 1));
  }
  if (lastRes) return lastRes;
  throw new Error(`IDLIX tidak bisa dihubungi${lastErr?.message ? ` (${lastErr.message})` : ""}`);
}
async function api(path, opts) {
  const res = await http(path, opts);
  const did = (res.headers.get("set-cookie") || "").match(/did=[^;]+/i)?.[0] || "";
  const text = await res.text().catch(() => "");
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  return { status: res.status, ok: res.ok, data, did, text };
}
async function getData(path, opts) {
  const r = await api(path, opts);
  if (!r.ok) throw Object.assign(new Error(`IDLIX ${r.status}`), { status: r.status });
  if (r.data === null) throw new Error("IDLIX membalas bukan JSON");
  return r.data;
}

// ---------- normalisasi ----------
const IMG_KEYS = ["url", "src", "secure_url", "original_url", "original", "large", "large_image", "medium_url", "medium", "small", "path", "file", "file_path", "image_path", "poster_path", "image_url", "poster_url", "cover_url", "thumbnail_url", "image", "poster", "cover", "thumbnail", "full"];
export const imageOf = (...values) => {
  const find = (value, depth = 0) => {
    if (!value || depth > 5) return "";
    if (typeof value === "string") {
      const v = value.trim();
      if (!v || /^(null|undefined|false)$/i.test(v)) return "";
      if (/^https?:\/\//i.test(v)) return v;
      if (v.startsWith("//")) return `https:${v}`;
      if (/^\/(?:https?:)/i.test(v)) return v.slice(1);
      if (v.startsWith("/")) return new URL(v, `${ORIGIN}/`).href;
      if (/\.(jpe?g|png|webp|avif)(\?|$)/i.test(v)) return new URL(v, `${ORIGIN}/`).href;
      return "";
    }
    if (Array.isArray(value)) { for (const it of value) { const f = find(it, depth + 1); if (f) return f; } return ""; }
    if (typeof value === "object") for (const k of IMG_KEYS) { const f = find(value[k], depth + 1); if (f) return f; }
    return "";
  };
  for (const v of values) { const r = find(v); if (r) return r; }
  return "";
};
const deepImage = (v, depth = 0) => {
  if (!v || depth > 6 || typeof v !== "object") return "";
  for (const [k, child] of Object.entries(v)) if (/poster|cover|thumb|image|img|photo|artwork|backdrop|banner/i.test(k)) { const f = imageOf(child); if (f) return f; }
  for (const child of Object.values(v)) if (child && typeof child === "object") { const f = deepImage(child, depth + 1); if (f) return f; }
  return "";
};
export const unwrap = payload => {
  let value = payload;
  for (let i = 0; i < 5 && value && !Array.isArray(value); i++) {
    const next = first(value.movie, value.data?.movie, value.data?.data, value.data, value.result, value);
    if (next === value) break;
    value = next;
  }
  return Array.isArray(value) ? value[0] || {} : value || {};
};
export const normalize = (input = {}) => {
  const x = unwrap(input);
  const slug = first(x.slug, x.permalink, x.seo_slug, x.url_slug, x.movie_slug, "");
  const id = first(x.uuid, x.id, x.movie_id, x.content_id, x.movieId, slug, "");
  const poster = imageOf(
    x.poster, x.poster_url, x.posterUrl, x.poster_image, x.poster_image_url, x.thumbnail, x.thumbnail_url, x.image, x.image_url, x.cover, x.cover_url,
    x.images?.poster, x.images?.cover, x.images?.thumbnail, x.thumbnail_image, x.featured_image, x.meta?.poster, x.meta?.image, x.images,
    x.media?.poster, x.media?.image, x.assets?.poster, x.assets?.image
  ) || (typeof x.poster_path === "string" && x.poster_path.startsWith("/") ? `https://image.tmdb.org/t/p/w500${x.poster_path}` : imageOf(x.poster_path)) || deepImage(x);
  const banner = imageOf(x.backdrop, x.backdrop_path, x.banner, x.banner_url, x.images?.backdrop, x.backdrop_image, poster);
  const genres = toArray(first(x.genres, x.genre, [])).map(g => typeof g === "string" ? g : first(g?.name, g?.title, "")).filter(Boolean);
  return {
    id: String(id), detailId: String(first(slug, id)), slug: `movie-${String(first(slug, id))}`,
    title: first(x.title, x.name, x.original_title, x.movie_title, "Tanpa judul"),
    poster, banner,
    year: first(x.year, x.release_year, x.release_date?.slice?.(0, 4), x.releaseDate?.slice?.(0, 4), ""),
    rating: first(x.rating, x.vote_average, x.score, ""),
    synopsis: first(x.overview, x.synopsis, x.description, x.plot, ""),
    genres, runtime: first(x.runtime, x.duration, ""),
    type: "Movie", label: "Film", mediaType: "movie", source: "idlix"
  };
};
const isMovieRaw = x => {
  const t = String(first(x?.contentType, x?.content_type, x?.type, x?.kind, "movie")).toLowerCase();
  return !/series|tv|episode|season|anime/.test(t) && !x?.episodeNumber && !x?.seasonId;
};
const valid = n => n.id && n.title && n.title !== "Tanpa judul";
// Film yang pernah muncul di katalog/beranda/pencarian disimpan; dipakai sebagai cadangan bila endpoint detail gagal.
const known = new Map();
const remember = list => { for (const n of list) for (const k of [n.id, n.detailId, n.slug.replace(/^movie-/, "")]) if (k) known.set(k, n); if (known.size > 3000) known.delete(known.keys().next().value); return list; };
const uniq = list => { const seen = new Set(); return list.filter(x => { const k = x.id || x.slug; if (!k || seen.has(k)) return false; seen.add(k); return true; }); };

// Ambil semua objek mirip film dari struktur bersarang (dipakai untuk /homepage yang bentuknya tidak pasti).
function collectMovies(node, out = [], depth = 0) {
  if (!node || depth > 7) return out;
  if (Array.isArray(node)) { for (const it of node) collectMovies(it, out, depth + 1); return out; }
  if (typeof node !== "object") return out;
  const looksLikeItem = (node.title || node.name) && (node.id || node.uuid || node.slug) && !Array.isArray(node.items);
  if (looksLikeItem && isMovieRaw(node)) { out.push(node); return out; }
  for (const v of Object.values(node)) if (v && typeof v === "object") collectMovies(v, out, depth + 1);
  return out;
}

// ---------- katalog ----------
export async function movies(sort = "popularity", page = 1) {
  const data = await getData(`/movies?sort=${encodeURIComponent(sort)}&page=${page}`);
  let d = data;
  for (let i = 0; i < 4 && d && !Array.isArray(d); i++) { const nx = first(d.data, d.results, d.movies, d.items, d.list, d); if (nx === d) break; d = nx; }
  return remember(uniq(toArray(d).filter(isMovieRaw).map(normalize).filter(valid)));
}
export async function home() {
  const data = await getData("/homepage");
  return remember(uniq(collectMovies(data).map(normalize).filter(valid)));
}
export async function trending() {
  const data = await getData("/search/trending");
  return remember(uniq(collectMovies(data).map(normalize).filter(valid)));
}
// Daftar film dengan cadangan berlapis: sort diminta -> sort lain -> beranda -> trending.
export async function list(sort = "popularity", page = 1) {
  const tries = [() => movies(sort, page)];
  if (sort !== "popularity") tries.push(() => movies("popularity", page));
  if (sort !== "latest") tries.push(() => movies("latest", page));
  if (page === 1) tries.push(home, trending);
  let lastErr = null;
  for (const t of tries) {
    try { const r = await t(); if (r.length) return r; } catch (e) { lastErr = e; }
  }
  if (lastErr) throw lastErr;
  return [];
}
export async function search(q) {
  const query = String(q || "").trim();
  if (!query) return [];
  const data = await getData(`/search?q=${encodeURIComponent(query)}`);
  const raw = toArray(first(data?.results, data?.data?.results, data?.data, data));
  return remember(uniq(raw.filter(isMovieRaw).map(normalize).filter(valid)));
}

// ---------- detail ----------
const normKey = t => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
export async function detail(idOrSlug) {
  const key = String(idOrSlug || "").trim().replace(/^movie-/, "");
  if (!key) throw new Error("ID film kosong");
  let lastErr = null;
  const fetchOne = async c => {
    const r = await api(`/movies/${encodeURIComponent(c)}`);
    if (r.ok && r.data) { const n = normalize(r.data); if (valid(n) || n.id) return n; }
    if (r.status && r.status !== 404) lastErr = new Error(`IDLIX ${r.status}`);
    return null;
  };
  const card = known.get(key);
  let n = null;
  for (const c of [...new Set([key, card?.id, card?.detailId].filter(Boolean))]) {
    n = await fetchOne(c).catch(e => (lastErr = e, null));
    if (n) break;
  }
  // slug -> cari lewat search (judul dari slug), lalu ambil detail dengan UUID
  if (!n) {
    const words = key.replace(/[-_]+/g, " ").replace(/\b(19|20)\d{2}\b/g, "").trim();
    try {
      const found = await search(words);
      const hit = found.find(x => [x.id, x.detailId, x.slug.replace(/^movie-/, "")].includes(key)) || found.find(x => normKey(x.title) === normKey(words));
      if (hit) n = (hit.id && hit.id !== key ? await fetchOne(hit.id).catch(() => null) : null) || hit;
    } catch (e) { lastErr = e; }
  }
  // terakhir: telusuri beberapa halaman katalog
  if (!n) {
    for (const sort of ["popularity", "latest"]) {
      for (let page = 1; page <= 4 && !n; page++) {
        try {
          const items = await movies(sort, page);
          const hit = items.find(x => [x.id, x.detailId, x.slug.replace(/^movie-/, "")].includes(key));
          if (hit) n = (hit.id ? await fetchOne(hit.id).catch(() => null) : null) || hit;
          if (!items.length) break;
        } catch (e) { lastErr = e; break; }
      }
      if (n) break;
    }
  }
  if (!n && card) n = card; // endpoint detail gagal -> tetap tampilkan data dari kartu (judul, poster, sinopsis dari daftar)
  if (!n) throw lastErr || new Error("Detail film tidak ditemukan");
  if (!n.id) n.id = key;
  if (!n.detailId) n.detailId = key;
  return n;
}
export async function related(idOrSlug) {
  const data = await getData(`/movies/${encodeURIComponent(String(idOrSlug).replace(/^movie-/, ""))}/related`);
  return uniq(collectMovies(data).map(normalize).filter(valid));
}

// ---------- stream (HLS) ----------
async function streamOnce(contentId) {
  const play = await api(`/watch/play-info/movie/${encodeURIComponent(contentId)}`, { timeout: 25000 });
  const info = play.data;
  if (!play.ok || !info || (!info.gateToken && !info.claim)) throw new Error(`Info streaming film tidak tersedia (HTTP ${play.status})`);
  let claimData = info;
  if (info.kind === "gate") {
    const wait = Math.min(15000, Math.max(0, (info.unlockAt || 0) - (info.serverNow || Date.now())) + 500);
    if (wait > 0) await sleep(wait);
    const claimed = await api("/watch/session/claim", {
      method: "POST", timeout: 25000,
      headers: { "Content-Type": "application/json", ...(play.did ? { Cookie: play.did } : {}) },
      body: JSON.stringify({ gateToken: info.gateToken })
    });
    if (!claimed.data?.claim) throw new Error("Sesi streaming film gagal dibuka");
    claimData = claimed.data;
  }
  if (!claimData.redeemUrl || !claimData.claim) throw new Error("Data klaim streaming tidak lengkap");
  const redeemed = await http(claimData.redeemUrl, {
    method: "POST", timeout: 25000,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ claim: claimData.claim })
  });
  const streamInfo = await redeemed.json().catch(() => null);
  if (!redeemed.ok || streamInfo?.code !== "ok" || !streamInfo.url) throw new Error("URL streaming film tidak tersedia");

  const manifest = await http(streamInfo.url, { timeout: 25000 });
  if (!manifest.ok) throw new Error(`Manifest streaming film gagal dimuat (HTTP ${manifest.status})`);
  const text = await manifest.text();
  const lines = text.split(/\r?\n/), qualities = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith("#EXT-X-STREAM-INF:")) continue;
    const bandwidth = Number(lines[i].match(/BANDWIDTH=(\d+)/i)?.[1] || 0);
    const height = Number(lines[i].match(/RESOLUTION=\d+x(\d+)/i)?.[1] || 0);
    const name = lines[i].match(/NAME="([^"]+)"/i)?.[1] || (height ? `${height}p` : "Auto");
    const next = lines.slice(i + 1).find(x => x.trim() && !x.trim().startsWith("#"));
    if (next) qualities.push({ name, url: new URL(next.trim(), streamInfo.url).href, reso: parseInt(name, 10) || height || 0, bandwidth });
  }
  qualities.sort((a, b) => b.reso - a.reso || b.bandwidth - a.bandwidth);
  const ref = `${ORIGIN}/`;
  const list = qualities.map(x => ({ ...x, ref }));
  list.push({ name: "Auto", url: streamInfo.url, reso: 0, ref }); // master playlist sebagai cadangan (hls.js memilih kualitas sendiri)
  return {
    title: claimData.title || streamInfo.title || "Movie",
    streams: list,
    subtitles: (streamInfo.subtitles || []).map(s => ({ lang: s.lang, label: s.label, url: s.path ? new URL(s.path, ORIGIN + "/").href : s.url })).filter(s => s.url),
    expiresAt: streamInfo.expiresAt, ttlSeconds: streamInfo.ttlSeconds
  };
}
// id boleh UUID atau slug; slug di-resolve dulu ke UUID.
export async function stream(idOrSlug) {
  let id = String(idOrSlug || "").trim().replace(/^movie-/, "");
  if (!id) throw new Error("ID film kosong");
  if (!UUID.test(id)) { try { id = (await detail(id)).id || id; } catch {} }
  let lastErr = null;
  for (let n = 0; n < 3; n++) {
    try { return await streamOnce(id); }
    catch (e) { lastErr = e; await sleep(600 * (n + 1)); }
  }
  throw lastErr || new Error("Streaming film gagal");
}
export async function rawApi(p) {
  const path = String(p || "");
  if (!path.startsWith("/")) throw new Error("p harus diawali /");
  const r = await api(path);
  return { status: r.status, data: r.data, text: r.data ? undefined : r.text.slice(0, 2000) };
}

export default { home, trending, movies, list, search, detail, related, stream, normalize };
