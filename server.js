import express from "express";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import * as al from "./scrape/scrape-animelovers.js";
import { proxyCount, netFetch } from "./scrape/net.js";
import * as tk from "./scrape/tokusatsu.js";
import * as kk from "./scrape/komik.js";
import * as sg from "./scrape/shinigami.js";
import * as st from "./scrape/stickers.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
app.use(express.static(path.join(root, "public")));
app.use(express.json({ limit: "80kb" }));
// ---- pencatat katalog untuk panel admin: item unik yang pernah tampil per kategori ----
const CATS = ["anime", "animemovie", "donghua", "komik", "movie", "toku"];
const catSets = Object.fromEntries(CATS.map(c => [c, new Set()]));
let catLoaded = false;
const loadCats = () => { if (catLoaded) return; catLoaded = true; for (const c of CATS) for (const id of (db.catalog?.[c] || [])) catSets[c].add(id); };
const catOf = (x, dflt) => {
  if (x.mediaType === "komik") return "komik";
  if (x.mediaType === "movie") return "movie";
  const t = `${x.type || ""} ${x.label || ""}`;
  if (/donghua/i.test(t) || dflt === "donghua") return "donghua";
  if (/toku|kamen|ultraman|sentai|garo/i.test(t) || dflt === "toku") return "toku";
  if (/movie|film/i.test(t) || dflt === "animemovie") return "animemovie";
  return dflt || "anime";
};
function tapCatalog(data, dflt, depth = 0) {
  if (!data || depth > 3) return;
  if (Array.isArray(data)) { for (const x of data) tapCatalog(x, dflt, depth + 1); return; }
  if (typeof data !== "object") return;
  const id = data.slug || data.id || data.detailId;
  if (data.title && id && data.poster) {
    loadCats();
    const set = catSets[catOf(data, dflt)], k = String(id).slice(0, 120);
    if (!set.has(k) && set.size < 100000) { set.add(k); db.catalog = Object.fromEntries(CATS.map(c => [c, [...catSets[c]]])); saveDb(); }
    return;
  }
  for (const v of Object.values(data)) if (v && typeof v === "object") tapCatalog(v, dflt, depth + 1);
}
app.use("/api", (req, res, next) => {
  const m = /^\/(home|list|komik\/list|schedule)\b/.exec(req.path);
  if (!m) return next();
  const dflt = m[1] === "komik/list" ? "komik" : req.query.kind === "donghua" ? "donghua" : req.query.kind === "toku" ? "toku" : req.query.kind === "animemovie" ? "animemovie" : req.query.kind === "movie" ? "movie" : "";
  const j = res.json.bind(res);
  res.json = b => { try { if (b?.status && b.data) tapCatalog(b.data, dflt); } catch {} return j(b); };
  next();
});

// ---------- util ----------
const cache = new Map();
const cached = async (key, ttl, fn) => {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.val;
  const val = await fn();
  cache.set(key, { val, exp: Date.now() + ttl });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return val;
};
const first = (...v) => v.find(x => x !== undefined && x !== null && x !== "");
const toArray = x => {
  if (Array.isArray(x)) return x;
  if (!x || typeof x !== "object") return [];
  for (const k of ["items", "data", "list", "results", "rows", "series"]) if (Array.isArray(x[k])) return x[k];
  return Object.values(x).find(Array.isArray) || [];
};
const wrap = fn => async (req, res) => {
  try { res.json({ status: true, data: await fn(req) }); }
  catch (e) { res.status(502).json({ status: false, message: e.message || "Gagal mengambil data" }); }
};

// ---------- normalisasi (nama field API belum pasti, jadi dicoba beberapa kandidat) ----------
const normGenres = g => {
  if (!g) return [];
  const arr = Array.isArray(g) ? g : String(g).split(",");
  return arr.map(x => String(typeof x === "object" ? first(x.name, x.nama, x.title, x.slug, "") : x).trim()).filter(Boolean);
};
// Label sudut kiri atas kartu: Anime / Donghua / Movie / Film / Drama / Manhwa / Manga
const labelFor = (type, base = "Anime") => /donghua/i.test(type) ? "Donghua" : /movie|film/i.test(type) ? "Movie" : base;
const asLabel = (list, label) => list.map(x => ({ ...x, label }));
const latestEpOf = x => String(first(x?.latest_episode, x?.latestEpisode, x?.last_episode, x?.lastEpisode, x?.current_episode, x?.currentEpisode, x?.new_episode, x?.episode_terbaru, x?.latest_eps, x?.episode, x?.eps, x?.episode_number, x?.total_episode, x?.total_episodes, x?.episodes_count, "") ?? "");
const normSeries = (s = {}) => ({
  label: labelFor(first(s.type, s.tipe, "")),
  id: first(s.id, s._id, s.series_id),
  slug: String(first(s.slug, s.id, s._id, "")).replace(/\/+$/, ""),
  title: first(s.judul, s.title, s.name, s.title_en, "Tanpa judul"),
  poster: first(s.poster, s.cover, s.thumbnail, s.image, s.gambar, s.img, ""),
  banner: first(s.banner, s.banner_url, s.backdrop, s.image, s.poster, s.cover, ""),
  type: first(s.type, s.tipe, ""),
  status: first(s.status, ""),
  rating: first(s.rating, s.score, s.skor, ""),
  year: first(s.year, s.tahun, s.release_year, ""),
  synopsis: first(s.synopsis, s.sinopsis, s.description, s.deskripsi, ""),
  genres: normGenres(first(s.genres, s.genre)),
  studio: first(typeof s.studio === "object" ? s.studio?.name : s.studio, ""),
  airingDay: first(s.airingDay, s.airing_day, s.broadcast_day, s.release_day, s.day, s.hari, s.schedule?.day, s.jadwal?.hari, ""),
  latestEp: latestEpOf(s)
});
const hostLabel = u => { try { return new URL(u).hostname.replace(/^(www|storage|api|cdn|dl)\./, "").split(".")[0]; } catch { return "server"; } };
const resNum = r => parseInt(String(r)) || 0;
// Samarkan nama sumber (pixeldrain dll): tampil sebagai "Stream 1 (360)", "Stream 2 (720)", ...
const maskStreams = list => list.map((x, i) => ({ ...x, name: `Stream ${i + 1}${x.reso ? ` (${x.reso})` : ""}` }));
// Bentuk API: stream = [{ reso, video_data: [{ provide, reso, data: <url>, size }] }]
const toStreams = v => {
  const out = [];
  const add = (url, reso) => {
    if (typeof url !== "string" || !url) return;
    out.push({ name: [reso, hostLabel(url)].filter(Boolean).join(" · "), url, reso: resNum(reso), host: hostLabel(url) });
  };
  for (const g of Array.isArray(v) ? v : []) {
    if (typeof g === "string") { add(g); continue; }
    if (Array.isArray(g?.video_data)) g.video_data.forEach(x => add(first(x.data, x.url, x.link), first(x.reso, g.reso)));
    else add(first(g.url, g.link, g.src, g.embed, g.stream, g.file, g.data), first(g.reso, g.quality, g.name));
  }
  return maskStreams(out.sort((x, y) => y.reso - x.reso));
};
const epExtra = e => ({
  thumb: String(first(e?.thumbnail, e?.thumb, e?.image, e?.img, e?.poster, e?.cover, e?.screenshot, e?.snapshot, "") || ""),
  date: String(first(e?.date, e?.release_date, e?.released_at, e?.published_at, e?.created_at, e?.tanggal, e?.upload_date, e?.uploaded_at, e?.updated_at, "") || ""),
  views: first(e?.views, e?.view, e?.view_count, e?.total_views, e?.viewers, "") || ""
});
const normEpisode = (e = {}) => ({
  episode: String(first(e.episode, e.indexEps, e.number, e.eps, "")),
  title: first(e.judul, e.title, e.name, ""),
  streams: toStreams(e.stream),
  ...epExtra(e)
});
const byNumber = (a, b) => (parseFloat(a.episode) || 0) - (parseFloat(b.episode) || 0);
const series = x => toArray(x).map(normSeries);


// ---------- provider tambahan: NanimeID ----------
const NANIME_BASE = "https://mainappsv1.nanimeid.xyz/2.1.0";
async function nanime(path, params = {}) {
  const q = Object.keys(params).length ? `?${new URLSearchParams(Object.entries(params).filter(([,v]) => v !== undefined && v !== null && v !== "").map(([k,v]) => [k, String(v)]))}` : "";
  const r = await fetch(`${NANIME_BASE}${path}${q}`, { headers: { "User-Agent": "Dart/3.5 (dart:io)", Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`NanimeID ${r.status}`);
  return r.json();
}
const nanimeData = x => x?.data ?? x?.result ?? x?.results ?? x;
const nanimeItems = x => toArray(nanimeData(x));
const nanimeScheduleItems = payload => {
  const root = nanimeData(payload);
  const days = { monday:"Senin", tuesday:"Selasa", wednesday:"Rabu", thursday:"Kamis", friday:"Jumat", saturday:"Sabtu", sunday:"Minggu", senin:"Senin", selasa:"Selasa", rabu:"Rabu", kamis:"Kamis", jumat:"Jumat", sabtu:"Sabtu", minggu:"Minggu", mon:"Senin", tue:"Selasa", wed:"Rabu", thu:"Kamis", fri:"Jumat", sat:"Sabtu", sun:"Minggu" };
  const out = [];
  const walk = (value, inheritedDay = "") => {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object") {
          const day = first(item.airing_day, item.airingDay, item.broadcast_day, item.schedule_day, item.day, item.day_name, item.hari, item.jadwal?.hari, inheritedDay);
          out.push({ ...item, airing_day: day });
        }
      }
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      const day = days[String(key).toLowerCase()] || inheritedDay;
      if (Array.isArray(child)) walk(child, day);
      else if (child && typeof child === "object") {
        if (Array.isArray(child.items)) walk(child.items, first(child.day, child.hari, day));
        else if (Array.isArray(child.anime)) walk(child.anime, first(child.day, child.hari, day));
        else walk(child, day);
      }
    }
  };
  walk(root);
  if (out.length) return out;
  return nanimeItems(payload).map(x => ({ ...x, airing_day: first(x.airing_day, x.airingDay, x.day, x.day_name, x.hari, x.schedule?.day, x.schedule?.hari, "") }));
};
// NanimeID memakai beberapa bentuk field cover (string, object, atau nested object).
// Ambil URL gambar secara rekursif agar cover tidak berubah menjadi "[object Object]".
const imageKeys = new Set([
  "poster", "cover", "image", "thumbnail", "poster_url", "cover_url", "image_url",
  "thumbnail_url", "gambar", "gambar_anime", "poster_anime", "cover_image", "cover_img",
  "img", "img_url", "url_image", "photo", "foto", "banner", "backdrop", "original"
]);
const pickNanimeImage = (value, depth = 0) => {
  if (!value || depth > 5) return "";
  if (typeof value === "string") {
    const v = value.trim();
    if (!v || v === "null" || v === "undefined") return "";
    if (/^data:image\//i.test(v) || /^https?:\/\//i.test(v) || v.startsWith("//") || v.startsWith("/")) return v;
    return "";
  }
  if (Array.isArray(value)) {
    for (const item of value) { const found = pickNanimeImage(item, depth + 1); if (found) return found; }
    return "";
  }
  if (typeof value !== "object") return "";
  for (const [key, child] of Object.entries(value)) {
    if (imageKeys.has(key.toLowerCase())) {
      const found = pickNanimeImage(child, depth + 1);
      if (found) return found;
    }
  }
  for (const key of ["anime", "data", "detail", "media", "images", "meta", "attributes"]) {
    if (value[key] && typeof value[key] === "object") {
      const found = pickNanimeImage(value[key], depth + 1);
      if (found) return found;
    }
  }
  return "";
};
const absoluteNanimeImage = value => {
  const url = pickNanimeImage(value);
  if (!url) return "";
  if (url.startsWith("//")) return `https:${url}`;
  if (url.startsWith("/")) return new URL(url, "https://mainappsv1.nanimeid.xyz").href;
  return url;
};
const normNanime = (input = {}) => {
  const x = input?.anime && typeof input.anime === "object" ? { ...input.anime, ...input } : input;
  const poster = absoluteNanimeImage(x);
  const banner = absoluteNanimeImage(first(x.banner, x.banner_url, x.backdrop, x.background, x));
  return {
    id: String(first(x.id, x.anime_id, x.uuid, x.slug, x.code, "")),
    slug: String(first(x.id, x.anime_id, x.uuid, x.slug, x.code, "")),
    title: first(x.title, x.name, x.judul, x.nama_anime, x.anime_title, "Tanpa judul"),
    poster,
    banner: banner || poster,
    synopsis: first(x.synopsis, x.description, x.sinopsis, x.desc, ""),
    label: labelFor(first(x.type, x.format, x.category, "")),
    type: first(x.type, x.format, x.category, "Anime"), status: first(x.status, ""), rating: first(x.rating, x.score, ""),
    airingDay: first(x.airing_day, x.airingDay, x.day, x.schedule_day, x.broadcast_day, x.hari, ""),
    latestEp: latestEpOf(x),
    provider: "nanime"
  };
};
const nanimeId = x => String(first(x?.id, x?.anime_id, x?.uuid, x?.slug, x?.code, ""));
const nanimeSlug = x => `nanime-${nanimeId(x)}`;
const normNanimeSeries = x => ({ ...normNanime(x), slug: nanimeSlug(x), id: nanimeId(x), genres: normGenres(first(x.genres, x.genre)), year: first(x.year, x.tahun, ""), studio: first(x.studio, "") });
const normNanimeEpisodes = raw => nanimeItems(raw).map((e, i) => {
  const eid = String(first(e.id, e.episode_id, e.uuid, e.code, e.episode, e.number, i + 1));
  const streamRaw = first(e.stream, e.streams, e.sources, e.video, e.url, e.link, e.data, []);
  const streams = [];
  const add = (u, q) => { if (typeof u === "string" && /^https?:/i.test(u)) streams.push({ url: u, name: String(q || hostLabel(u)), reso: resNum(q), host: hostLabel(u) }); };
  const scan = v => { if (typeof v === "string") add(v); else if (Array.isArray(v)) v.forEach(scan); else if (v && typeof v === "object") { const u = first(v.url, v.link, v.src, v.file, v.data, v.embed); if (typeof u === "string") add(u, first(v.quality, v.resolution, v.reso, v.name)); else if (u && typeof u === "object") scan(u); if (!u) Object.values(v).forEach(scan); } };
  scan(streamRaw);
  streams.splice(0, streams.length, ...maskStreams(streams));
  return { episode: String(first(e.episode, e.number, e.episode_number, e.eps, e.nama_episode, e.title, i + 1)), title: first(e.title, e.name, e.judul, e.nama_episode, ""), streams, providerEpisodeId: eid, ...epExtra(e) };
});
const nanimeDetail = async id => {
  const [detail, epsRaw] = await Promise.all([nanime(`/anime/${encodeURIComponent(id)}`), nanime(`/episode/anime/${encodeURIComponent(id)}`)]);
  const raw = nanimeData(detail) || {};
  const source = raw.anime || raw.detail || raw;
  const episodes = normNanimeEpisodes(epsRaw);
  // Endpoint daftar episode kadang hanya memberi ID; ambil stream per episode.
  await Promise.all(episodes.map(async ep => {
    if (!ep.providerEpisodeId || ep.streams.length) return;
    try {
      const streamPayload = await nanime(`/episode/${encodeURIComponent(ep.providerEpisodeId)}`);
      const streamData = nanimeData(streamPayload);
      const streamList = normNanimeEpisodes([{ ...streamData, stream: first(streamData?.stream, streamData?.streams, streamData?.sources, streamData?.video, streamData?.url, streamData?.link, streamData?.data, streamData) }])[0]?.streams || [];
      ep.streams = streamList;
    } catch {}
  }));
  return { series: normNanimeSeries({ ...source, id }), episodes: episodes.sort(byNumber) };
};
app.get("/api/provider/nanime/latest", wrap(req => cached("nanime:latest:"+(req.query.page||1), 2*60e3, async () => nanimeItems(await nanime("/anime/latest", { page: req.query.page || 1, limit: 20 })).map(normNanime))));
app.get("/api/provider/nanime/search", wrap(req => cached(`nanime:search:${req.query.q}:${req.query.page||1}`, 60e3, async () => nanimeItems(await nanime("/anime/live-search", { q: req.query.q || "" })).map(normNanime))));
app.get("/api/provider/nanime/detail", wrap(req => nanime(`/anime/${encodeURIComponent(req.query.id || "")}`)));
app.get("/api/provider/nanime/episodes", wrap(req => nanime(`/episode/anime/${encodeURIComponent(req.query.id || "")}`)));
app.get("/api/provider/nanime/episode", wrap(req => nanime(`/episode/${encodeURIComponent(req.query.id || "")}`)));
app.get("/api/provider/nanime/schedule", wrap(() => cached("nanime:schedule", 3*60e3, async () => nanimeItems(await nanime("/anime/schedule")).map(x => ({ ...normNanime(x), raw: x })))));


// ---------- IDLIX catalog metadata (Movie section; no stream extraction) ----------
const IDLIX_BASE = "https://api.idlixku.com/api";
const IDLIX_ORIGIN = "https://z2.idlixku.com";
const IDLIX_UA = "IDLIX-Android/0.1.39";
const idlixFetch = async (url, options = {}) => {
  const target = url.startsWith("http") ? url : `${IDLIX_BASE}${url}`;
  const headers = {
    "User-Agent": IDLIX_UA,
    Accept: "application/json, text/plain, */*",
    Origin: IDLIX_ORIGIN,
    Referer: `${IDLIX_ORIGIN}/`,
    ...(options.headers || {})
  };
  const opts = { ...options, headers, signal: options.signal || AbortSignal.timeout(22000), redirect: "follow" };
  let response = null;
  try {
    response = await fetch(target, opts);
    if (response.ok) return response;
    response.body?.cancel?.().catch(() => {});
  } catch {}
  // IDLIX sering menolak IP server (403); lanjutkan lewat proxy.txt.
  if (proxyCount) {
    try {
      response = await netFetch(target, opts);
      if (response.ok) return response;
      const status = response.status;
      response.body?.cancel?.().catch(() => {});
      throw new Error(`Movie catalog HTTP ${status}`);
    } catch (e) {
      throw new Error(e.message || "Movie catalog gagal melalui proxy");
    }
  }
  throw new Error(`Movie catalog HTTP ${response?.status || 502}`);
};
async function idlix(path) { return (await idlixFetch(path)).json(); }
const idlixItems = payload => {
  let d = payload;
  for (let i = 0; i < 4 && d && !Array.isArray(d); i++) {
    const next = first(d.data, d.results, d.movies, d.items, d.list, d);
    if (next === d) break;
    d = next;
  }
  if (Array.isArray(d)) return d;
  return toArray(d);
};
const movieImage = (...values) => {
  const imageKeys = ["url", "src", "secure_url", "original_url", "original", "large", "large_image", "medium_url", "medium", "small", "path", "file", "file_path", "image_path", "poster_path", "image_url", "poster_url", "cover_url", "thumbnail_url", "image", "poster", "cover", "thumbnail", "full"];
  const find = (value, depth = 0) => {
    if (!value || depth > 5) return "";
    if (typeof value === "string") {
      const v = value.trim();
      if (!v || /^(null|undefined|false)$/i.test(v)) return "";
      if (/^https?:\/\//i.test(v)) return v;
      if (v.startsWith("//")) return `https:${v}`;
      if (/^\/(?:https?:)/i.test(v)) return v.slice(1);
      if (v.startsWith("/")) return new URL(v, `${IDLIX_ORIGIN}/`).href;
      if (/\.(jpe?g|png|webp|avif)(\?|$)/i.test(v)) return new URL(v, `${IDLIX_ORIGIN}/`).href;
      return "";
    }
    if (Array.isArray(value)) {
      for (const item of value) { const found = find(item, depth + 1); if (found) return found; }
      return "";
    }
    if (typeof value === "object") {
      for (const k of imageKeys) { const found = find(value[k], depth + 1); if (found) return found; }
    }
    return "";
  };
  for (const value of values) { const result = find(value); if (result) return result; }
  return "";
};
const unwrapMovie = payload => {
  let value = payload;
  for (let i = 0; i < 5 && value && !Array.isArray(value); i++) {
    const next = first(value.movie, value.data?.movie, value.data?.data, value.data, value.result, value);
    if (next === value) break;
    value = next;
  }
  return Array.isArray(value) ? value[0] || {} : value || {};
};
const normMovie = (input = {}) => {
  const x = unwrapMovie(input);
  const rawSlug = first(x.slug, x.permalink, x.seo_slug, x.url_slug, x.movie_slug, "");
  const rawId = first(x.uuid, x.id, x.movie_id, x.content_id, x.movieId, rawSlug, "");
  const poster0 = movieImage(
    x.poster, x.poster_url, x.posterUrl, x.poster_image, x.poster_image_url,
    x.thumbnail, x.thumbnail_url, x.image, x.image_url, x.cover, x.cover_url,
    x.images?.poster, x.images?.cover, x.images?.thumbnail,
    x.thumbnail_image, x.featured_image, x.meta?.poster, x.meta?.image,
    x.images, x.media?.poster, x.media?.image, x.assets?.poster, x.assets?.image
  ) || (typeof x.poster_path === "string" && x.poster_path.startsWith("/") ? `https://image.tmdb.org/t/p/w500${x.poster_path}` : movieImage(x.poster_path));
  const deepPoster = (v, depth = 0) => {
    if (!v || depth > 6) return "";
    if (typeof v === "object") {
      for (const [k, child] of Object.entries(v)) {
        if (/poster|cover|thumb|image|img|photo|artwork|backdrop|banner/i.test(k)) { const f = movieImage(child); if (f) return f; }
      }
      for (const child of Object.values(v)) { if (child && typeof child === "object") { const f = deepPoster(child, depth + 1); if (f) return f; } }
    }
    return "";
  };
  const poster = poster0 || deepPoster(x);
  const banner = movieImage(x.backdrop, x.backdrop_path, x.banner, x.banner_url, x.images?.backdrop, x.backdrop_image, poster);
  return {
    id: String(rawId), detailId: String(first(rawSlug, rawId)),
    slug: `movie-${String(first(rawSlug, rawId))}`,
    title: first(x.title, x.name, x.original_title, x.movie_title, "Tanpa judul"),
    poster, banner,
    year: first(x.year, x.release_year, x.release_date?.slice?.(0, 4), ""),
    rating: first(x.rating, x.vote_average, x.score, ""),
    synopsis: first(x.overview, x.synopsis, x.description, x.plot, ""),
    type: "Movie", label: "Film", mediaType: "movie", source: "idlix"
  };
};
const idlixMovieList = async (sort = "popularity", page = 1) => {
  const payload = await idlix(`/movies?sort=${encodeURIComponent(sort)}&page=${page}`);
  return idlixItems(payload).map(normMovie).filter(x => x.id && x.title !== "Tanpa judul");
};

// Streaming Movie IDLIX: hanya mengambil URL HLS untuk diputar di player web.
// Tidak ada proses download atau penyimpanan file.
const idlixRequest = async (url, options = {}) => {
  const response = await idlixFetch(url, {
    method: options.method || "GET",
    headers: { "User-Agent": IDLIX_UA, Accept: "application/json", ...(options.headers || {}) },
    body: options.body,
    signal: AbortSignal.timeout(25000)
  });
  const cookie = response.headers.get("set-cookie") || "";
  const did = cookie.match(/did=[^;]+/i)?.[0] || "";
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`IDLIX request ${response.status}`);
  return { data, did };
};
const idlixMovieStreams = async id => {
  const play = await idlixRequest(`/watch/play-info/movie/${encodeURIComponent(id)}`);
  let info = play.data, did = play.did;
  if (!info || (!info.gateToken && !info.claim)) throw new Error("Gagal mendapatkan info streaming film");
  let claimData = info;
  if (info.kind === "gate") {
    const wait = Math.max(0, (info.unlockAt || 0) - (info.serverNow || Date.now())) + 500;
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    const claimed = await idlixRequest("/watch/session/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: did },
      body: JSON.stringify({ gateToken: info.gateToken })
    });
    if (!claimed.data?.claim) throw new Error("Sesi streaming film gagal dibuka");
    claimData = claimed.data;
  }
  const redeemed = await idlixFetch(claimData.redeemUrl, {
    method: "POST",
    headers: { Origin: IDLIX_ORIGIN, Referer: `${IDLIX_ORIGIN}/`, "Content-Type": "application/json" },
    body: JSON.stringify({ claim: claimData.claim }),
    signal: AbortSignal.timeout(25000)
  });
  const streamInfo = await redeemed.json().catch(() => null);
  if (!redeemed.ok || streamInfo?.code !== "ok" || !streamInfo.url) throw new Error("URL streaming film tidak tersedia");
  const manifest = await idlixFetch(streamInfo.url, {
    headers: { Origin: IDLIX_ORIGIN, Referer: `${IDLIX_ORIGIN}/` },
    signal: AbortSignal.timeout(25000)
  });
  if (!manifest.ok) throw new Error("Manifest streaming film gagal dimuat");
  const text = await manifest.text();
  const lines = text.split(/\r?\n/), qualities = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith("#EXT-X-STREAM-INF:")) continue;
    const name = lines[i].match(/NAME="([^"]+)"/i)?.[1] || "Auto";
    const bandwidth = Number(lines[i].match(/BANDWIDTH=(\d+)/i)?.[1] || 0);
    const next = lines.slice(i + 1).find(x => x.trim() && !x.trim().startsWith("#"));
    if (next) qualities.push({ name, url: new URL(next.trim(), streamInfo.url).href, reso: parseInt(name, 10) || 0, bandwidth });
  }
  return {
    title: claimData.title || streamInfo.title || "Movie",
    streams: (qualities.length ? qualities : [{ name: "Auto", url: streamInfo.url, reso: 0 }]).map(x => ({ ...x, ref: `${IDLIX_ORIGIN}/` }))
  };
};


// Samakan kartu Movie (IDLIX) dengan hasil pencarian: cari judulnya lewat sumber yang sama
// seperti /api/list?kind=search. Bila ketemu, kartu memakai data anime itu (cover, detail,
// dan streaming yang sudah terbukti jalan). Bila tidak, tetap pakai data IDLIX.
const normTitleKey = t => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const searchLikeSearchPage = (q) => cached(`resolve:${normTitleKey(q)}`, 10 * 60e3, async () => {
  const [a, n] = await Promise.allSettled([al.search(q, { page: 1, limit: 24 }), nanime("/anime/live-search", { q })]);
  const primary = a.status === "fulfilled" ? series(a.value) : [];
  const fallback = n.status === "fulfilled" ? nanimeItems(n.value).map(normNanimeSeries) : [];
  return [...primary, ...fallback];
});
const resolveMovieViaSearch = async (movie) => {
  try {
    const results = await searchLikeSearchPage(movie.title);
    const key = normTitleKey(movie.title);
    const hit = results.find(x => normTitleKey(x.title) === key) || results.find(x => { const k = normTitleKey(x.title); return k && (k.includes(key) || key.includes(k)); });
    if (hit && hit.slug) return { ...hit, label: "Movie", poster: hit.poster || movie.poster, banner: hit.banner || hit.poster || movie.poster };
  } catch {}
  return movie;
};
const resolveMovies = async (movies) => {
  const out = [];
  for (let i = 0; i < movies.length; i += 6) out.push(...await Promise.all(movies.slice(i, i + 6).map(resolveMovieViaSearch)));
  const seen = new Set();
  const uniq = out.filter(x => { const k = x.slug || x.id; if (seen.has(k)) return false; seen.add(k); return true; });
  return uniq; // cover error dibuang langsung di sisi klien (tanpa menunggu)
};

const hasPoster = x => typeof x?.poster === "string" && x.poster.trim() !== "";


// Anime movie populer (Your Name, Tenki no Ko, dst): dicari lewat sumber anime, ambil hasil yang judulnya cocok.
const MOVIE_SEEDS = [
  ["Kimi no Na wa", "kiminonawa", "yourname"], ["Tenki no Ko", "tenkinoko", "weatheringwithyou"], ["Suzume no Tojimari", "suzume"],
  ["Koe no Katachi", "koenokatachi", "asilentvoice"], ["Sen to Chihiro no Kamikakushi", "chihiro", "spiritedaway"],
  ["Jujutsu Kaisen 0", "jujutsukaisen0"], ["Hotaru no Haka", "hotarunohaka", "graveofthefireflies"],
  ["Byousoku 5 Centimeter", "5centimeter"], ["Kimetsu no Yaiba Mugen Ressha", "mugenressha", "infinitytrain"],
  ["Violet Evergarden Movie", "violetevergarden"], ["Howl no Ugoku Shiro", "howl", "movingcastle"], ["Mononoke Hime", "mononoke", "princessmononoke"]
];
const animeMovieList = () => cached("animemovies", 30 * 60e3, async () => {
  const res = await Promise.allSettled(MOVIE_SEEDS.map(([q]) => withTimeout(al.search(q, { page: 1, limit: 8 }), 12000)));
  const out = [];
  res.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    const keys = MOVIE_SEEDS[i].slice(1);
    const hit = series(r.value).find(x => { const k = String(x.title || "").toLowerCase().replace(/[^a-z0-9]/g, ""); return keys.some(w => k.includes(w)); });
    if (hit) out.push({ ...hit, label: "Movie" });
  });
  return out;
});

// ---------- Tokusatsu (Kamen Rider, Super Sentai, Ultraman, dst) ----------
const tokuLabel = () => "Tokusatsu";
const normToku = x => ({
  id: x.slug, slug: `toku-${tk.urlToSlug(x.url)}`, title: x.title, poster: x.poster, banner: x.poster,
  type: x.category || "Tokusatsu", label: tokuLabel(`${x.title} ${x.category}`), status: "", rating: "", year: "",
  synopsis: "", genres: x.tags || [], views: x.views || "", rawTitle: x.title, srcUrl: x.url, provider: "tokusatsu"
});
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);
// Episode-episode satu seri/spesial (mis. "Agent Minami episode 1", "episode 2") digabung jadi satu kartu.
const groupToku = list => {
  const out = [], seen = new Map();
  for (const x of list) {
    const sk = tk.seriesKey(x.title);
    if (!sk) { out.push(x); continue; }
    if (seen.has(sk.key)) { seen.get(sk.key).episodes++; continue; }
    const g = { ...x, id: `g_${sk.key}`, slug: `toku-g_${sk.key}`, title: sk.name, episodes: 1 };
    seen.set(sk.key, g); out.push(g);
  }
  return out;
};
// Cover dari katalog sering salah/error; hasil pencarian situs punya cover yang benar, jadi ambil cover dari pencarian (judul yang sama).
const searchPoster = x => cached(`toku:sp:${x.slug}`, 24 * 3600e3, async () => {
  const items = await withTimeout(tk.search(x.rawTitle || x.title, 1), 9000);
  const key = normTitleKey(x.rawTitle || x.title);
  const hit = items.find(i => tk.urlToSlug(i.url) === (x.srcUrl ? tk.urlToSlug(x.srcUrl) : x.slug.slice(5))) || items.find(i => normTitleKey(i.title) === key);
  return hit?.poster || "";
});
const fixGenericPosters = async list => {
  await poolRun(list.slice(0, 30), 5, async x => {
    try { const p = await searchPoster(x); if (p) { x.poster = p; x.banner = p; } } catch {}
  });
  return list;
};
// Buang item yang tidak layak tampil: cover tidak bisa dimuat, atau (tokusatsu) tidak ada link streaming.
const imageOk = (url) => !url ? Promise.resolve(false) : cached(`imgok:${url}`, 12 * 3600e3, async () => {
  let u; try { u = new URL(url); } catch { return false; }
  const ref = /idlix/i.test(u.hostname) ? `${IDLIX_ORIGIN}/` : /nanimeid\.xyz$/i.test(u.hostname) ? "https://nanimeid.xyz/" : u.origin + "/";
  const r = await fetchUpstream(u, { "User-Agent": IMG_UA, Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8", Referer: ref }, 9000);
  if (!r) return false;
  const ok = /^image\//i.test(r.headers.get("content-type") || "") || /octet-stream/i.test(r.headers.get("content-type") || "");
  r.body?.cancel?.().catch(() => {});
  return ok;
});
const keepGoodCovers = async list => {
  const keep = new Array(list.length).fill(false);
  await poolRun(list.map((x, i) => i), 6, async i => { keep[i] = await imageOk(list[i].poster).catch(() => false); });
  return list.filter((_, i) => keep[i]);
};
const tokuPlayable = x => cached(`toku:ok:${x.slug}`, 6 * 3600e3, async () => {
  const url = x.srcUrl || tk.slugToUrl(x.slug.slice(5));
  const { text } = await withTimeout(tk.getHtml(url), 12000);
  return tk.streamsFor(text, url).length > 0;
});
const keepPlayableToku = async list => {
  const keep = new Array(list.length).fill(false);
  await poolRun(list.map((x, i) => i), 5, async i => { keep[i] = await tokuPlayable(list[i]).catch(() => false); });
  return list.filter((_, i) => keep[i]);
};
const tokuList = (section, page) => cached(`toku:${section}:${page}`, 5 * 60e3, async () => keepGoodCovers(await keepPlayableToku(await fixGenericPosters(groupToku((await tk.catalog(section || undefined, page)).items.map(normToku))))));
const tokuSearch = (q, page = 1) => cached(`toku:search:${normTitleKey(q)}:${page}`, 5 * 60e3, async () => keepGoodCovers(await keepPlayableToku(await fixGenericPosters(groupToku((await tk.search(q, page)).map(normToku))))));
// Gabungan semua bagian (Kamen Rider, Ultraman, Super Sentai, dst) jadi satu daftar Tokusatsu.
const tokuSections = () => cached("toku:secs", 30 * 60e3, async () => {
  // Hanya bagian Movie & Spesial dari menu situs (bukan Kamen Rider/Sentai/Ultraman berisi episode).
  let all = [];
  try { all = await tk.sections(); } catch {}
  const mv = all.filter(x => /movie|film|special|spesial|\bsp\b/i.test(`${x.name} ${x.slug}`)).map(x => x.slug);
  if (mv.length) return [...new Set(mv)].slice(0, 6);
  const set = new Set([tk.DEFAULT_SECTION, ...(process.env.TOKU_SECTIONS || "").split(",").map(x => x.trim()).filter(Boolean)]);
  all.forEach(x => set.add(x.slug));
  return [...set].slice(0, 10);
});
const tokuAllPage = async page => {
  const secs = await tokuSections();
  const res = await Promise.allSettled(secs.map(s => tokuList(s, page)));
  const lists = res.filter(r => r.status === "fulfilled").map(r => r.value);
  if (!lists.length) throw res[0]?.reason || new Error("Tokusatsu kosong");
  const out = [], seen = new Set();
  for (let i = 0; lists.some(l => i < l.length); i++) // selang-seling antar bagian agar Rider/Ultra/Sentai bercampur
    for (const l of lists) if (l[i] && !seen.has(l[i].slug)) { seen.add(l[i].slug); out.push(l[i]); }
  return out;
};
const tokuMany = async (pages = 4) => {
  const res = await Promise.allSettled(Array.from({ length: pages }, (_, i) => tokuAllPage(i + 1)));
  if (!res.some(r => r.status === "fulfilled")) throw res[0].reason;
  const seen = new Set();
  return res.flatMap(r => r.status === "fulfilled" ? r.value : []).filter(x => !seen.has(x.slug) && seen.add(x.slug));
};
// Embed -> URL video langsung (m3u8/mp4) supaya tokusatsu diputar di pemutar bawaan seperti anime/film.
// Mendukung URL di HTML/JS biasa, JS ber-packer (p,a,c,k,e,d), dan satu tingkat iframe bersarang.
const unpackJs = src => {
  const out = [];
  for (const m of src.matchAll(/\}\('((?:[^'\\]|\\.)*)',\s*(\d+),\s*(\d+),\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/g)) {
    const a = +m[2], k = m[4].split("|");
    const dec = w => { let n = 0; for (const ch of w) { const v = /\d/.test(ch) ? +ch : /[a-z]/.test(ch) ? ch.charCodeAt(0) - 87 : ch.charCodeAt(0) - 29; if (v >= a) return -1; n = n * a + v; } return n; };
    out.push(m[1].replace(/\\(.)/g, "$1").replace(/\b\w+\b/g, w => { const i = dec(w); return i >= 0 && k[i] ? k[i] : w; }));
  }
  return out.join("\n");
};
const VIDEO_RE = /https?:(?:\\?\/){2}(?:[^\s"'<>()\\]|\\\/)+?\.(?:m3u8|mp4)(?:\?(?:[^\s"'<>()\\]|\\\/|\\u0026)*)?/gi;
async function resolveEmbed(url, depth = 0) {
  let target; try { target = parseTarget(url); } catch { return []; }
  const up = await fetchUpstream(target, upstreamHeaders(target, `${tk.BASE_URL}/`), 9000);
  if (!up) return [];
  const type = up.headers.get("content-type") || "";
  if (/^video\/|mpegurl/i.test(type)) { up.body?.cancel?.().catch(() => {}); return [{ url: target.href, ref: `${tk.BASE_URL}/` }]; }
  const html = (await up.text().catch(() => "")).slice(0, 600000);
  const hay = html + "\n" + unpackJs(html);
  const found = [...new Set([...hay.matchAll(VIDEO_RE)].map(m => m[0].replace(/\\\//g, "/").replace(/\\u0026/g, "&")))]
    .filter(u => !/(preview|thumb|sprite|trailer|ads?[._/-])/i.test(u));
  found.sort((a, b) => (/\.m3u8/i.test(b) ? 1 : 0) - (/\.m3u8/i.test(a) ? 1 : 0));
  if (found.length) return found.slice(0, 3).map(u => ({ url: u, ref: target.href }));
  if (depth < 1) {
    for (const m of html.matchAll(/<iframe\b[^>]*?\bsrc=["']([^"']+)["']/gi)) {
      try { const inner = new URL(m[1], target).href; if (inner !== target.href) { const r = await resolveEmbed(inner, depth + 1); if (r.length) return r; } } catch {}
    }
  }
  return [];
}
const poolRun = async (list, n, fn) => { let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const x = list[i++]; try { await fn(x); } catch {} } })); };
const loadTokuDetail = async slug => {
  let d;
  for (let n = 0; n < 3; n++) { // coba ulang (lewat proxy lain) bila halaman gagal / tanpa episode
    try { d = slug.startsWith("g_") ? await tk.groupDetail(slug.slice(2)) : await tk.detail(slug); } catch (e) { if (n === 2) throw e; continue; }
    if (d.episodes.some(e => e.streams.length) || n === 2) break;
  }
  await poolRun(d.episodes, 4, async ep => {
    const direct = [], embeds = [];
    await Promise.all(ep.streams.slice(0, 3).map(async st => {
      if (/\.(m3u8|mp4|webm)(\?|$)/i.test(st.url)) { direct.push({ ...st, ref: `${tk.BASE_URL}/` }); return; }
      const r = await withTimeout(resolveEmbed(st.url), 14000).catch(() => []);
      if (r.length) r.forEach(x => direct.push({ name: "", url: x.url, reso: 0, ref: x.ref, host: hostLabel(x.url) })); else embeds.push(st);
    }));
    const keep = ep.streams.slice(3);
    // Video langsung di depan (diputar di pemutar bawaan); embed tetap ada sebagai cadangan (iframe).
    ep.streams = maskStreams([...direct, ...embeds, ...ep.streams.slice(0, 3).filter(st => !embeds.includes(st) && !direct.some(d => d.url === st.url)), ...keep]);
  });
  d.episodes = d.episodes.filter(e => e.streams.length); // episode tanpa link streaming disembunyikan
  try { const p = await searchPoster({ slug: `toku-${slug}`, title: d.series.title }); if (p) { d.series.poster = p; d.series.banner = p; } } catch {}
  return d;
};
const tokuDetail = async slug => {
  const hit = tokuDetailCache.get(slug);
  if (hit && hit.exp > Date.now()) return hit.val;
  const val = await loadTokuDetail(slug);
  if (val.episodes.some(e => e.streams.length)) tokuDetailCache.set(slug, { val, exp: Date.now() + 10 * 60e3 }); // jangan simpan hasil kosong/gagal
  return val;
};
const tokuDetailCache = new Map();

app.get("/api/toku/sections", wrap(() => cached("toku:sections", 30 * 60e3, () => tk.sections())));
// Debug: /api/toku/raw?p=kamen-rider-2  (atau URL penuh di host sumber) -> hasil parse + potongan HTML
app.get("/api/toku/raw", wrap(req => tk.debug(String(req.query.p || ""))));

// ---------- Komik (Kiryuu + Komiku + Shinigami + Voratoon, digabung di scrape/komik.js) ----------
const kLabel = t => /manhwa/i.test(t) ? "Manhwa" : /manhua/i.test(t) ? "Manhua" : /manga/i.test(t) ? "Manga" : "Komik";
app.get("/api/komik/list", wrap(req => {
  const type = String(req.query.type || "").toLowerCase(), q = String(req.query.q || "").trim();
  const page = Math.max(1, parseInt(req.query.page) || 1);
  return cached(`komik:list:${type}:${q}:${page}`, 3 * 60e3, async () => {
    const items = q ? await kk.search(q, page) : await kk.latest(page, type);
    return items.filter(x => x.slug && x.poster).map(x => ({ ...x, label: kLabel(x.type || type) }));
  });
}));
app.get("/api/komik/detail", wrap(req => cached(`komik:detail:${req.query.slug}`, 5 * 60e3, async () => {
  const d = await kk.detail(String(req.query.slug || ""));
  const m = d.metadata || {};
  return { ...d, label: kLabel(m["tipe"] || ""), status: m["status"] || "", author: m["author"] || m["pengarang"] || "", genre: m["genre"] || "", altTitle: m["judul alternatif"] || "" };
})));
app.get("/api/komik/chapter", wrap(req => cached(`komik:ch:${req.query.manga}:${req.query.slug}`, 5 * 60e3, async () => {
  const c = await kk.chapter(String(req.query.slug || ""), String(req.query.manga || ""));
  if (!c.panels.length) throw new Error("Gambar chapter tidak ditemukan");
  return c;
})));
app.get("/api/komik/raw", wrap(req => kk.debug(String(req.query.p || ""))));
// Cek tiap sumber komik: jumlah item halaman 1 atau pesan error (untuk melihat sumber mana yang jalan)
app.get("/api/komik/status", wrap(() => kk.status()));
// Shinigami: baru pencarian/daftar (detail & chapter belum diketahui, cek bentuk asli lewat /api/shinigami/raw)
app.get("/api/shinigami/search", wrap(req => {
  const q = String(req.query.q || "").trim(), page = Math.max(1, parseInt(req.query.page) || 1);
  return cached(`sg:${q}:${page}`, 3 * 60e3, () => q ? sg.search(q) : sg.list(page));
}));
app.get("/api/shinigami/raw", wrap(req => { const { p, ...query } = req.query; return sg.raw(String(p || "/manga/list"), query); }));

// ---------- API ----------

// Karakter populer: Jikan v4 dulu, bila gagal pakai AniList GraphQL (keduanya gratis, tanpa API key). Cache 6 jam.
const jsonFetch = async (url, opts = {}) => {
  let r = null;
  try { r = await fetch(url, { ...opts, signal: AbortSignal.timeout(15000) }); } catch {}
  if ((!r || !r.ok) && proxyCount) { try { r = await netFetch(url, { ...opts, signal: AbortSignal.timeout(15000) }); } catch {} }
  if (!r || !r.ok) throw new Error(`HTTP ${r?.status || "gagal"}`);
  return r.json();
};
const cleanText = t => String(t || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/~!.*?!~/gs, "").replace(/__|\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, 420);
const charsFromJikan = async () => {
  const j = await jsonFetch("https://api.jikan.moe/v4/top/characters?limit=24", { headers: { Accept: "application/json", "User-Agent": "renanime/1.0" } });
  return (j.data || []).map(c => ({
    id: c.mal_id, name: c.name || "", kanji: c.name_kanji || "", favorites: c.favorites || 0, url: c.url || "",
    about: cleanText(c.about), image: c.images?.webp?.image_url || c.images?.jpg?.image_url || ""
  }));
};
const charsFromAniList = async () => {
  const query = "query{Page(perPage:24){characters(sort:FAVOURITES_DESC){id name{full native} image{large} favourites description(asHtml:false) siteUrl}}}";
  const j = await jsonFetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query }) });
  return (j.data?.Page?.characters || []).map(c => ({
    id: c.id, name: c.name?.full || "", kanji: c.name?.native || "", favorites: c.favourites || 0, url: c.siteUrl || "",
    about: cleanText(c.description), image: c.image?.large || ""
  }));
};
app.get("/api/characters", wrap(() => cached("characters", 6 * 3600e3, async () => {
  const errors = [];
  for (const [name, fn] of [["Jikan", charsFromJikan], ["AniList", charsFromAniList]]) {
    try {
      const list = (await fn()).filter(c => c.name && c.image);
      if (list.length) return list;
      errors.push(`${name}: kosong`);
    } catch (e) { errors.push(`${name}: ${e.message}`); }
  }
  throw new Error(`Karakter gagal dimuat (${errors.join("; ")})`);
})));
app.get("/api/health", (_, res) => res.json({ status: true, name: "renanime", proxies: proxyCount }));
app.get("/api/genres", wrap(() => al.genres().map(g => ({ name: g.name, slug: g.slug.replace(/\/+$/, "") }))));

app.get("/api/home", wrap(() => cached("home", 3 * 60e3, async () => {
  const [primaryHome, nanoLatest, nanoPopular, tokuHome] = await Promise.allSettled([
    al.home(),
    nanime("/anime/latest", { page: 1, limit: 24 }),
    nanime("/anime/popular/donghua", { page: 1, limit: 24 }),
    withTimeout(tokuMany(4), 30000)
  ]);
  const h = primaryHome.status === "fulfilled" ? primaryHome.value : {};
  const primary = {
    banners: series(h.banners), trending: series(h.trending),
    ongoing: series(h.ongoing), movies: series(h.movies),
    recommendations: series(h.recommendations)
  };
  const latest = nanoLatest.status === "fulfilled" ? nanimeItems(nanoLatest.value).map(normNanimeSeries) : [];
  const popular = nanoPopular.status === "fulfilled" ? nanimeItems(nanoPopular.value).map(normNanimeSeries) : [];
  const merge = (...lists) => {
    const seen = new Set();
    return lists.flat().filter(x => {
      const key = String(x.title || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!key || seen.has(key)) return false;
      seen.add(key); return true;
    });
  };
  primary.trending = merge(primary.trending, primary.trending.length ? [] : popular, latest);
  primary.ongoing = merge(primary.ongoing, latest);
  primary.recommendations = merge(primary.recommendations, primary.recommendations.length ? [] : popular, latest);
  primary.banners = merge(primary.banners, primary.trending).slice(0, 12);
  primary.donghua = asLabel(popular, "Donghua");
  try { primary.animeMovies = merge(await animeMovieList(), asLabel(primary.movies, "Movie")); } catch (e) { console.warn("Anime movie gagal:", e.message); primary.animeMovies = asLabel(primary.movies, "Movie"); }
  try { primary.movies = await resolveMovies(await idlixMovieList("popularity", 1)); } catch (e) { console.warn("Katalog Movie IDLIX:", e.message); }
  if (tokuHome.status === "fulfilled") primary.toku = tokuHome.value; else { console.warn("Tokusatsu gagal:", tokuHome.reason?.message); primary.toku = []; }
  // Buang item tanpa gambar.
  for (const k of Object.keys(primary)) primary[k] = (primary[k] || []).filter(hasPoster);
  return primary;
})));

// Jadwal tayang: gunakan metadata hari dari sumber jika tersedia.
app.get("/api/schedule", wrap(() => cached("schedule", 3 * 60e3, async () => {
  // NanimeID menyediakan endpoint jadwal khusus; ini sumber utama jadwal.
  let nano = [];
  try {
    const payload = await nanime("/anime/schedule");
    nano = nanimeScheduleItems(payload).map(x => ({ ...normNanimeSeries(x), airingDay: first(x.airing_day, x.airingDay, x.broadcast_day, x.schedule_day, x.day, x.hari, x.jadwal?.hari, "") })).filter(x => x.id && x.airingDay);
  } catch (e) { console.warn("Jadwal NanimeID gagal:", e.message); }
  // Scraper utama hanya dipakai sebagai cadangan bila punya metadata hari tayang.
  let old = [];
  try { old = series(await al.ongoing()).map(x => ({ ...x, airingDay: String(x.airingDay || "").trim() })).filter(x => x.airingDay); } catch {}
  const merged = [...nano, ...old];
  const seen = new Set();
  return merged.filter(x => { const k = `${String(x.title).toLowerCase()}|${String(x.airingDay).toLowerCase()}`; if (seen.has(k)) return false; seen.add(k); return true; });
})));

// kind: trending | ongoing | movie | recommendation | genre | search
app.get("/api/list", wrap(req => {
  const { kind = "trending", value = "" } = req.query;
  const limit = 24, page = Math.max(1, parseInt(req.query.page) || 1), p = { page, limit };
  const key = `list:${kind}:${value}:${page}`;
  return cached(key, 2 * 60e3, async () => {
    if (kind === "toku") return (await (value && value !== "-" ? tokuList(String(value), page) : tokuAllPage(page))).filter(hasPoster);
    try {
      if (kind === "animemovie") return page === 1 ? (await animeMovieList()).filter(hasPoster) : [];
      if (kind === "movie") return (await resolveMovies(await idlixMovieList("popularity", page))).filter(hasPoster);
      if (kind === "donghua") return asLabel(nanimeItems(await nanime("/anime/popular/donghua", { page, limit })).map(normNanimeSeries), "Donghua").filter(hasPoster);
      if (kind === "search") {
        const wantK = req.query.komik === "1" && page === 1;
        const [a, n, t, k] = await Promise.allSettled([al.search(value, p), nanime("/anime/live-search", { q: value }), withTimeout(tokuSearch(String(value), page), 10000), wantK ? withTimeout(kk.search(String(value)), 10000) : Promise.resolve([])]);
        const primary = a.status === "fulfilled" ? series(a.value) : [];
        const fallback = n.status === "fulfilled" ? nanimeItems(n.value).map(normNanimeSeries) : [];
        const toku = t.status === "fulfilled" ? t.value : [];
        const seen = new Set();
        const komik = k.status === "fulfilled" ? k.value.filter(x => x.slug && x.poster).slice(0, 10).map(x => ({ slug: x.slug, title: x.title, poster: x.poster, type: kLabel(x.type), label: kLabel(x.type), mediaType: "komik", status: "" })) : [];
        return [...primary, ...fallback, ...toku, ...komik].filter(x => { const k = (x.mediaType === "komik" ? "k:" : "") + String(x.title || "").toLowerCase().replace(/[^a-z0-9]/g, ""); if (!k || k === "k:" || seen.has(k)) return false; seen.add(k); return true; });
      }
      const fn = { trending: () => al.trending(p), ongoing: () => al.ongoing(p), recommendation: () => al.recommendations(p), genre: async () => { for (const g of [value, `${value}/`]) { const r = await al.byGenre(g, p); if (toArray(r).length) return r; } return []; } }[kind];
      if (!fn) throw new Error("Jenis daftar tidak dikenal");
      const primary = series(await fn()).filter(hasPoster);
      if (primary.length) return primary;
    } catch (e) { console.warn(`Scraper utama ${kind} gagal, fallback NanimeID:`, e.message); }
    let raw;
    if (kind === "search") raw = await nanime("/anime/live-search", { q: value });
    else if (kind === "movie") return (await resolveMovies(await idlixMovieList("popularity", page))).filter(hasPoster);
    else if (kind === "ongoing") raw = await nanime("/anime/latest", { page, limit });
    else if (kind === "genre") raw = await nanime(`/anime/genre/${encodeURIComponent(value)}`, { page, limit });
    else raw = await nanime(kind === "trending" ? "/anime/popular/donghua" : "/anime/latest", { page, limit });
    return nanimeItems(raw).map(normNanimeSeries).filter(hasPoster);
  });
}));

app.get("/api/movie-detail", wrap(req => cached(`movie:${req.query.id}`, 3*60e3, async () => {
  const key = String(req.query.id || "").trim();
  if (!key) throw new Error("ID film kosong");
  const clean = key.replace(/^movie-/, "");
  const candidates = [...new Set([clean, key])];
  let raw = null, lastError = null;
  for (const candidate of candidates) {
    try {
      const result = await idlix(`/movies/${encodeURIComponent(candidate)}`);
      const item = unwrapMovie(result);
      if (item && (item.id || item.uuid || item.title || item.name)) { raw = item; break; }
    } catch (e) {
      lastError = e;
      if (!/404|not found/i.test(e.message)) console.warn("IDLIX detail candidate:", e.message);
    }
  }
  // Fallback: cari slug/UUID yang benar di beberapa halaman katalog, bukan hanya halaman pertama.
  if (!raw) {
    for (let page = 1; page <= 5 && !raw; page++) {
      try {
        const catalog = idlixItems(await idlix(`/movies?sort=popularity&page=${page}`));
        const found = catalog.find(x => {
          const n = normMovie(x);
          return [n.id, n.detailId, n.slug, x.slug, x.uuid, x.id, x.movie_id].some(v => String(v || "").replace(/^movie-/, "") === clean);
        });
        if (found) {
          const n = normMovie(found);
          for (const candidate of [...new Set([n.detailId, n.id])]) {
            if (!candidate) continue;
            try { raw = unwrapMovie(await idlix(`/movies/${encodeURIComponent(candidate)}`)); break; }
            catch (e) { lastError = e; }
          }
          if (!raw) raw = unwrapMovie(found);
        }
      } catch (e) { lastError = e; }
    }
  }
  if (!raw) throw lastError || new Error("Detail film tidak ditemukan");
  const normalized = normMovie(raw);
  if (!normalized.id) normalized.id = clean;
  if (!normalized.detailId) normalized.detailId = clean;
  if (!normalized.poster) console.warn(`Poster IDLIX kosong untuk film: ${normalized.title} (${clean})`);
  return normalized;
})));

// Debug film IDLIX: /api/movie-debug?id=<uuid|slug> -> bentuk respons mentah + kandidat poster + hasil tiap langkah streaming
app.get("/api/movie-debug", wrap(async req => {
  let id = String(req.query.id || "").trim().replace(/^movie-/, "");
  const out = { id };
  try {
    const cat = idlixItems(await idlix("/movies?sort=popularity&page=1"));
    out.catalogCount = cat.length;
    out.catalogFirstRaw = cat[0];
    out.catalogFirstNormalized = cat[0] ? normMovie(cat[0]) : null;
    if (!id && cat[0]) { id = normMovie(cat[0]).id; out.id = id; }
  } catch (e) { out.catalogError = e.message; }
  try { const raw = await idlix(`/movies/${encodeURIComponent(id)}`); out.rawKeys = Object.keys(unwrapMovie(raw) || {}); out.normalized = normMovie(raw); out.raw = unwrapMovie(raw); }
  catch (e) { out.detailError = e.message; }
  try { const play = await idlixRequest(`/watch/play-info/movie/${encodeURIComponent(out.normalized?.id || id)}`); out.playInfo = { kind: play.data?.kind, keys: Object.keys(play.data || {}), hasDid: !!play.did }; }
  catch (e) { out.playInfoError = e.message; }
  try { const st = await idlixMovieStreams(out.normalized?.id || id); out.stream = { ok: true, title: st.title, count: st.streams.length, first: st.streams[0]?.url }; }
  catch (e) { out.stream = { ok: false, error: e.message }; }
  if (out.normalized?.poster) {
    try { const r = await fetch(out.normalized.poster, { headers: { "User-Agent": IMG_UA, Referer: `${IDLIX_ORIGIN}/` }, signal: AbortSignal.timeout(15000) }); out.posterFetch = { status: r.status, type: r.headers.get("content-type") }; r.body?.cancel?.().catch(() => {}); }
    catch (e) { out.posterFetch = { error: e.message }; }
  }
  return out;
}));
app.get("/api/movie-stream", wrap(req => {
  const id = String(req.query.id || "").trim().replace(/^movie-/, "");
  if (!id) throw new Error("ID film kosong");
  return cached(`movie-stream:${id}`, 8 * 60e3, async () => {
    // API playback menggunakan UUID internal; bila kartu membawa slug, resolve dulu dari detail.
    let streamId = id;
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(id)) {
      try {
        const detail = normMovie(await idlix(`/movies/${encodeURIComponent(id)}`));
        streamId = detail.id || id;
      } catch {}
    }
    return idlixMovieStreams(streamId);
  });
}));

app.get("/api/detail", wrap(req => {
  const key = String(req.query.slug || "").trim();
  if (!key) throw new Error("slug kosong");
  if (key.startsWith("toku-")) return tokuDetail(key.slice(5)); // cache sendiri (hasil kosong tidak disimpan)
  return cached(`detail:${key}`, 3 * 60e3, async () => {
    if (key.startsWith("nanime-")) return nanimeDetail(key.slice(7));
    if (key.startsWith("toku-")) return tokuDetail(key.slice(5));
    try {
      const d = await al.detail(key);
      const s = normSeries(d?.series ?? d?.data ?? d);
      let eps = toArray(await al.episodes(first(s.id, key)));
      if (!eps.length) eps = toArray(d?.episodes);
      if (eps.length) return { series: s, episodes: eps.map(normEpisode).sort(byNumber) };
    } catch (e) { console.warn("Detail scraper utama gagal, fallback NanimeID:", e.message); }
    const results = nanimeItems(await nanime("/anime/live-search", { q: key }));
    const match = results.find(x => String(first(x.slug, x.title, x.name, x.judul, "")).toLowerCase() === key.toLowerCase()) || results[0];
    const id = nanimeId(match);
    if (!id) throw new Error("Anime tidak ditemukan di kedua sumber");
    return nanimeDetail(id);
  });
}));

// Debug: lihat respons mentah, mis. /api/raw?p=/series/trending
app.get("/api/raw", wrap(req => {
  const p = String(req.query.p || "");
  if (!p.startsWith("/")) throw new Error("p harus diawali /");
  return al.request("GET", p);
}));

// Proxy gambar: browser meminta gambar lewat server agar lolos hotlink protection (Referer).
// Coba langsung dulu (hemat bandwidth proxy); bila ditolak/gagal, ulang lewat proxy.
const PRIVATE_HOST = /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:)/i;
const IMG_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

app.get("/api/image", async (req, res) => {
  let target;
  try {
    target = new URL(String(req.query.url || ""));
    if (!/^https?:$/.test(target.protocol) || PRIVATE_HOST.test(target.hostname)) throw new Error("bad");
  } catch {
    return res.status(400).type("text/plain").send("URL gambar tidak valid");
  }

  let referer = /nanimeid\.xyz$/i.test(target.hostname) ? "https://nanimeid.xyz/" :
    /(^|\.)image\.tmdb\.org$/i.test(target.hostname) ? "https://www.themoviedb.org/" :
    /idlix/i.test(target.hostname) ? `${IDLIX_ORIGIN}/` : target.origin + "/";
  try { if (req.query.ref) referer = new URL(String(req.query.ref)).href; } catch {}
  const headers = {
    "User-Agent": IMG_UA,
    Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    "Accept-Language": "id,en-US;q=0.9,en;q=0.8",
    Referer: referer
  };
  const opts = () => ({ headers, redirect: "follow", signal: AbortSignal.timeout(25000) });

  const isImage = r => r?.ok && (/^image\//i.test(r.headers.get("content-type") || "") || /octet-stream/i.test(r.headers.get("content-type") || ""));
  let upstream = null;
  const referers = [...new Set([referer, `${IDLIX_ORIGIN}/`, target.origin + "/", ""])];
  for (const ref of referers) {
    if (upstream) break;
    try {
      const h = { ...headers }; if (ref) h.Referer = ref; else delete h.Referer;
      const direct = await fetch(target, { headers: h, redirect: "follow", signal: AbortSignal.timeout(20000) });
      if (isImage(direct)) upstream = direct;
      else direct.body?.cancel?.().catch(() => {});
    } catch {}
  }
  // Retry through rotating proxies for 403/hotlink blocks and HTML challenge pages.
  if (!upstream && proxyCount) {
    try {
      const proxied = await netFetch(target.href, opts());
      if (isImage(proxied)) upstream = proxied;
      else proxied.body?.cancel?.().catch(() => {});
    } catch {}
  }
  if (!upstream || !upstream.body) return res.status(502).type("text/plain").set("Cache-Control", "no-store").send("Gagal mengambil gambar dari sumber (direct/proxy)");

  const type = upstream.headers.get("content-type") || "image/jpeg";
  res.set("Content-Type", type);
  res.set("Cache-Control", "public, max-age=86400");
  const len = upstream.headers.get("content-length");
  if (len) res.set("Content-Length", len);
  const stream = Readable.fromWeb(upstream.body);
  stream.on("error", () => res.destroy());
  req.on("close", () => stream.destroy());
  stream.pipe(res);
});

// ---------- Video: proxy dengan dukungan Range + penulisan ulang playlist HLS ----------
const VIDEO_EXT = /\.(mp4|m4v|webm|mkv|mov)(\?|#|$)/i;
const HLS_EXT = /\.m3u8(\?|#|$)/i;

function parseTarget(raw) {
  const target = new URL(String(raw || ""));
  if (!/^https?:$/.test(target.protocol) || PRIVATE_HOST.test(target.hostname)) throw new Error("URL tidak valid");
  return target;
}
const upstreamHeaders = (target, ref, extra = {}) => {
  let referer = target.origin + "/";
  try { if (ref) referer = new URL(String(ref)).href; } catch {}
  return { "User-Agent": IMG_UA, Accept: "*/*", "Accept-Language": "id,en-US;q=0.9,en;q=0.8", Referer: referer, ...extra };
};
// Langsung dulu; bila ditolak/gagal, ulang lewat proxy (hemat bandwidth proxy).
async function fetchUpstream(target, headers, ms = 25000) {
  const opts = () => ({ headers, redirect: "follow", signal: AbortSignal.timeout(ms) });
  try {
    const r = await fetch(target, opts());
    if (r.ok) return r;
    r.body?.cancel?.().catch(() => {});
  } catch {}
  if (!proxyCount) return null;
  try {
    const r = await netFetch(target.href, opts());
    if (r.ok) return r;
    r.body?.cancel?.().catch(() => {});
  } catch {}
  return null;
}
const videoProxyUrl = (u, ref) => `/api/video?url=${encodeURIComponent(u)}${ref ? `&ref=${encodeURIComponent(ref)}` : ""}`;
const rewriteM3u8 = (text, base, ref) => text.split(/\r?\n/).map(line => {
  if (!line.trim()) return line;
  const abs = u => { try { return videoProxyUrl(new URL(u, base).href, ref); } catch { return u; } };
  if (line.startsWith("#")) return line.replace(/URI="([^"]+)"/g, (_, u) => `URI="${abs(u)}"`);
  return abs(line.trim());
}).join("\n");

// Jenis sumber: hls | video | embed
app.get("/api/kind", wrap(req => {
  const target = parseTarget(req.query.url);
  return cached(`kind:${target.href}`, 10 * 60e3, async () => {
    if (HLS_EXT.test(target.pathname + target.search)) return "hls";
    if (VIDEO_EXT.test(target.pathname + target.search)) return "video";
    const up = await fetchUpstream(target, upstreamHeaders(target, req.query.ref, { Range: "bytes=0-1023" }), 8000);
    if (!up) return "embed";
    const type = up.headers.get("content-type") || "";
    if (/mpegurl/i.test(type)) { up.body?.cancel?.().catch(() => {}); return "hls"; }
    if (/^video\//i.test(type)) { up.body?.cancel?.().catch(() => {}); return "video"; }
    if (/text\/html/i.test(type)) { up.body?.cancel?.().catch(() => {}); return "embed"; }
    let head = "";
    try {
      const reader = up.body.getReader();
      const { value } = await reader.read();
      reader.cancel().catch(() => {});
      head = Buffer.from(value || []).toString("latin1", 0, 16);
    } catch {}
    if (head.startsWith("#EXTM3U")) return "hls";
    if (head.slice(4, 8) === "ftyp" || head.startsWith("\x1aE\xdf\xa3")) return "video";
    return "embed";
  });
}));

app.get("/api/video", async (req, res) => {
  let target;
  try { target = parseTarget(req.query.url); } catch { return res.status(400).type("text/plain").send("URL video tidak valid"); }
  const extra = req.headers.range ? { Range: req.headers.range } : {};
  const up = await fetchUpstream(target, upstreamHeaders(target, req.query.ref, extra), 30000);
  if (!up || !up.body) return res.status(502).type("text/plain").send("Gagal mengambil video");

  const type = up.headers.get("content-type") || "";
  if (/mpegurl/i.test(type) || HLS_EXT.test(target.pathname + target.search)) {
    const text = await up.text();
    if (!text.trimStart().startsWith("#EXTM3U")) return res.status(502).type("text/plain").send("Playlist tidak valid");
    res.set("Cache-Control", "no-cache");
    return res.type("application/vnd.apple.mpegurl").send(rewriteM3u8(text, up.url || target.href, req.query.ref));
  }

  res.status(up.status);
  for (const h of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const v = up.headers.get(h); if (v) res.set(h, v);
  }
  if (!up.headers.get("accept-ranges")) res.set("Accept-Ranges", "bytes");
  res.set("Cache-Control", "public, max-age=3600");
  const stream = Readable.fromWeb(up.body);
  stream.on("error", () => res.destroy());
  req.on("close", () => stream.destroy());
  stream.pipe(res);
});



// =====================================================================
//  PROFIL & KOMENTAR (disimpan di data/store.json)
// =====================================================================
const DATA_DIR = path.join(root, "data");
const STORE_FILE = path.join(DATA_DIR, "store.json");
let db = { users: {}, comments: [], chat: [] };
try { db = { users: {}, comments: [], chat: [], ...JSON.parse(fs.readFileSync(STORE_FILE, "utf8")) }; } catch {}
let saveT = null;
const saveDb = () => {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); const tmp = STORE_FILE + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, STORE_FILE); }
    catch (e) { console.warn("Gagal menyimpan data:", e.message); }
  }, 400);
};
const bad = (msg, code = 400) => { const e = new Error(msg); e.code = code; return e; };
const send = fn => async (req, res) => {
  try { res.json({ status: true, data: await fn(req) }); }
  catch (e) { res.status(e.code || 500).json({ status: false, message: e.message || "Terjadi kesalahan" }); }
};
const ID_RE = /^[a-z0-9-]{8,64}$/;
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
const AV_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const lastHit = new Map();
const throttle = (k, ms) => {
  const now = Date.now(), t = lastHit.get(k) || 0;
  if (now - t < ms) throw bad("Terlalu cepat, tunggu sebentar ya", 429);
  lastHit.set(k, now);
  if (lastHit.size > 5000) lastHit.delete(lastHit.keys().next().value);
};
const isOwner = u => !!u?.boss;
// bersihkan status owner/admin lama: hanya akun dengan OWNER_EMAIL yang boleh
for (const u of Object.values(db.users)) if (!u.boss) { u.admin = false; u.owner = false; u.root = false; }
const numOf = id => { let h = 7; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 90000000; return 10000000 + h; };
const pubUser = u => u ? { id: u.id, num: numOf(u.id), name: u.name, handle: u.handle || "", bio: u.bio || "", avatar: u.avatar || "", joined: u.joined, google: !!u.google, verified: !!u.verified || isOwner(u), owner: isOwner(u), lv: u.google ? levelOf(stats().get(u.id)?.xp || 0) : 1, fx: Number.isInteger(u.fx) ? u.fx : -1, bd: Number.isInteger(u.bd) ? u.bd : -1, banned: !!u.banned } : { id: "", num: 0, name: "Pengguna", handle: "", bio: "", avatar: "", joined: 0, google: false, verified: false, owner: false, lv: 1, fx: -1, bd: -1, banned: false };

// ---- kepemilikan akun: akun Google wajib token sesi, akun tamu memakai kunci rahasia perangkat ----
const sha = v => crypto.createHash("sha256").update(String(v)).digest("hex");
function owner(id, b) {
  const u = db.users[id]; if (!u) return;
  if (u.banned) throw bad("Akun kamu diblokir" + (u.banned.reason ? ": " + u.banned.reason : ""), 403);
  if (u.google) {
    if (!b.token || !(u.tokens || []).includes(sha(b.token))) throw bad("Sesi login habis, masuk lagi dengan Google", 401);
    return;
  }
  const k = String(b.key || "");
  if (u.keyHash) { if (!k || sha(k) !== u.keyHash) throw bad("Profil ini dimiliki perangkat lain", 403); }
  else if (k.length >= 16) u.keyHash = sha(k);
}
const handleOf = (base, selfId) => {
  let h = String(base || "user").toLowerCase().normalize("NFKD").replace(/[^a-z0-9_.]/g, "").slice(0, 20) || "user";
  if (h.length < 3) h += "user";
  let out = h;
  while (Object.values(db.users).some(x => x.handle === out && x.id !== selfId)) out = h + Math.floor(100 + Math.random() * 9000);
  return out;
};
const cleanItems = (arr, max) => (Array.isArray(arr) ? arr : []).slice(0, max).map(x => ({
  slug: clean(x?.slug, 120), title: clean(x?.title, 140), poster: /^(https?:\/\/|\/)/.test(String(x?.poster || "")) ? String(x.poster).slice(0, 600) : "",
  type: clean(x?.type, 30), label: clean(x?.label, 30), href: /^#\//.test(String(x?.href || "")) ? String(x.href).slice(0, 300) : "",
  sub: clean(x?.sub, 60), ep: clean(x?.ep, 30), at: Number(x?.at) || 0
})).filter(x => x.slug && x.title);

// ---- XP, level, peringkat (dihitung dari aktivitas) ----
let statCache = { at: 0, map: new Map() };
function stats() {
  if (Date.now() - statCache.at < 20e3) return statCache.map;
  const cm = new Map(), lk = new Map();
  for (const c of db.comments) { cm.set(c.uid, (cm.get(c.uid) || 0) + 1); lk.set(c.uid, (lk.get(c.uid) || 0) + c.likes.length); }
  // hanya akun Google yang masuk peringkat; baca chapter komik = +20 XP (sekali per chapter)
  const rows = Object.values(db.users).filter(u => u.google).map(u => {
    const comments = cm.get(u.id) || 0, reads = u.reads || 0;
    const xp = Math.max(0, (u.bonusXp || 0) + reads * 20 + comments * 20 + (lk.get(u.id) || 0) * 5 + (u.hist || []).filter(h => !String(h.slug).startsWith("komik-")).length * 15 + (u.favs?.length || 0) * 3);
    return { id: u.id, comments, reads, xp };
  }).sort((a, b) => b.xp - a.xp || a.id.localeCompare(b.id));
  const map = new Map(); let k = 0; rows.forEach(r => map.set(r.id, { ...r, rank: db.users[r.id].banned ? 0 : ++k }));
  statCache = { at: Date.now(), map };
  return map;
}
const levelOf = xp => 1 + Math.floor(Math.sqrt(xp / 12));
const xpAt = lv => 12 * (lv - 1) ** 2; // XP minimum untuk mencapai level lv
const progOfXp = xp => { const lv = levelOf(xp), a = xpAt(lv), b = xpAt(lv + 1); return { level: lv, from: a, to: b, pct: Math.max(0, Math.min(100, Math.round((xp - a) / (b - a) * 100))) }; };
const BORDER_MIN = [1, 5, 8, 12, 18, 25, 32, 40, 45]; // 0 tanpa, 1 Sakura, 2 Torii, 3 Raijin, 4 Oni, 5 Kitsune, 6 Tsuki, 7 Celestial
const tierOf = lv => lv >= 40 ? 4 : lv >= 25 ? 3 : lv >= 12 ? 2 : lv >= 5 ? 1 : 0; // 0 Dasar, 1 Sakura, 2 Petir, 3 Kitsune, 4 Naga Langit
const titleOf = lv => lv >= 40 ? "Legenda Nonton" : lv >= 25 ? "Series Master" : lv >= 12 ? "Otaku Sejati" : lv >= 5 ? "Penonton Setia" : "Penonton Baru";

app.post("/api/profile", send(req => {
  const b = req.body || {}, id = String(b.id || "");
  if (!ID_RE.test(id)) throw bad("ID profil tidak valid");
  throttle(`prof:${id}`, 800);
  owner(id, b);
  const name = clean(b.name, 24).replace(/\s+/g, " ");
  if (name.length < 2) throw bad("Nama minimal 2 karakter");
  const bio = clean(b.bio, 160);
  let avatar = String(b.avatar || "");
  if (avatar && (avatar.length > 45000 || !AV_RE.test(avatar))) throw bad("Foto profil tidak valid atau terlalu besar");
  const old = db.users[id] || {};
  const k = String(b.key || "");
  let fx = old.fx;
  if (b.fx !== undefined) {
    const f = Math.trunc(Number(b.fx));
    if (!Number.isFinite(f) || f < -1 || f > 4) throw bad("Efek tidak valid");
    const mine = tierOf(levelOf(stats().get(id)?.xp || 0));
    if (f > mine && !isOwner(old)) throw bad("Efek ini belum terbuka di levelmu", 403);
    fx = f < 0 ? undefined : f;
  }
  let bd = old.bd;
  if (b.bd !== undefined) {
    const f = Math.trunc(Number(b.bd));
    if (!Number.isFinite(f) || f < -1 || f > 8) throw bad("Border tidak valid");
    const lvl = levelOf(stats().get(id)?.xp || 0);
    if (f > 0 && !isOwner(old) && lvl < BORDER_MIN[f]) throw bad("Border ini belum terbuka di levelmu", 403);
    bd = f < 0 ? undefined : f;
  }
  db.users[id] = { ...old, fx, bd, id, name, bio, avatar, handle: old.handle || handleOf(name, id), keyHash: old.keyHash || (k.length >= 16 ? sha(k) : undefined), joined: old.joined || Date.now(), updated: Date.now() };
  statCache.at = 0; saveDb();
  return pubUser(db.users[id]);
}));

// daftar favorit & riwayat untuk ditampilkan di profil publik
app.post("/api/profile/lists", send(req => {
  const b = req.body || {}, id = String(b.id || "");
  if (!db.users[id]) throw bad("Atur profil dulu", 403);
  throttle(`lists:${id}`, 2500);
  owner(id, b);
  db.users[id].favs = cleanItems(b.favs, 60);
  db.users[id].hist = cleanItems(b.hist, 30);
  statCache.at = 0; saveDb();
  return { ok: true };
}));

app.get("/api/profile", send(req => {
  const id = String(req.query.id || "");
  const u = db.users[id];
  if (!u) throw bad("Profil tidak ditemukan", 404);
  const st = stats().get(id) || { comments: 0, xp: 0, rank: 0 }, level = levelOf(st.xp);
  return { ...pubUser(u), comments: st.comments, reads: st.reads || 0, xp: st.xp, ...(u.google ? { prog: progOfXp(st.xp) } : {}), level, title: titleOf(level), rank: st.rank, top: st.xp > 0 && st.rank <= 3 ? st.rank : 0, favs: u.favs || [], hist: u.hist || [], tier: tierOf(level), recent: db.comments.filter(c => c.uid === id).sort((a, b) => b.at - a.at).slice(0, 30).map(c => ({ id: c.id, text: c.text, at: c.at, likes: c.likes.length, key: c.key })), likes: db.comments.reduce((n, c) => n + (c.uid === id ? c.likes.length : 0), 0) };
}));

// ---- stiker (cari, lihat isi pack, unduh ZIP) ----
const imgExt = /\.(png|webp|jpe?g|gif)(\?|$)/i;
const noteHosts = urls => {
  db.stkHosts = db.stkHosts || [];
  let ch = false;
  for (const u of urls) { try { const h = new URL(u).hostname; if (!db.stkHosts.includes(h) && db.stkHosts.length < 50) { db.stkHosts.push(h); ch = true; } } catch {} }
  if (ch) saveDb();
};
const stickerHostOk = h => /(^|\.)(sticker\.ly|pstatic\.net)$/i.test(h) || (db.stkHosts || []).includes(h);
app.get("/api/stickers/search", wrap(req => {
  const q = clean(req.query.q, 60); if (q.length < 2) throw new Error("Ketik minimal 2 huruf");
  return cached(`stk:s:${q.toLowerCase()}`, 10 * 60e3, async () => { const r = await st.searchStickerPack(q); noteHosts(r.map(x => x.thumb).filter(Boolean)); return r; });
}));
app.get("/api/stickers/pack", wrap(req => {
  const u = String(req.query.url || ""); if (!st.isPackUrl(u)) throw new Error("URL pack tidak valid");
  return cached(`stk:p:${u}`, 30 * 60e3, async () => {
    const p = await st.getPack(u); noteHosts(p.images); return p;
  });
}));
app.get("/api/stickers/zip", async (req, res) => {
  try {
    const u = String(req.query.url || ""); if (!st.isPackUrl(u)) return res.status(400).json({ status: false, message: "URL pack tidak valid" });
    const name = (u.replace(/\/$/, "").split("/").pop() || "sticker").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
    const { buffer } = await st.buildZipBuffer(u);
    res.set({ "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}.zip"`, "Content-Length": buffer.length });
    res.end(buffer);
  } catch (e) { res.status(502).json({ status: false, message: e.message }); }
});

// ---- chat publik (polling) ----
app.get("/api/chat", send(req => {
  const after = Number(req.query.after) || 0;
  const items = db.chat.filter(m => m.at > after).slice(-80).map(m => ({ id: m.id, at: m.at, text: m.text, sticker: m.sticker || "", user: pubUser(db.users[m.uid]) }));
  return { items, now: Date.now() };
}));
app.post("/api/chat", send(req => {
  const b = req.body || {}, uid = String(b.uid || ""), text = clean(b.text, 300);
  needGoogle(uid, "chat");
  owner(uid, b);
  let sticker = "";
  if (b.sticker) {
    try { const x = new URL(String(b.sticker)); if (x.protocol !== "https:" || PRIVATE_HOST.test(x.hostname) || !imgExt.test(x.pathname + x.search) || !stickerHostOk(x.hostname) || String(b.sticker).length > 600) throw 0; sticker = x.href; }
    catch { throw bad("Stiker tidak valid. Buka dulu packnya di halaman Stiker"); }
  }
  if (!text && !sticker) throw bad("Pesan tidak boleh kosong");
  throttle(`chat:${uid}`, 1200); throttle(`chatip:${req.ip}`, 500);
  let at = Date.now(); const last = db.chat[db.chat.length - 1]; if (last && at <= last.at) at = last.at + 1;
  const m = { id: crypto.randomUUID(), uid, text, sticker, at };
  db.chat.push(m);
  if (db.chat.length > 300) db.chat.splice(0, db.chat.length - 300);
  saveDb();
  return { id: m.id, at: m.at };
}));

const viewComment = (c, uid) => ({
  id: c.id, parent: c.parent || "", text: c.text, at: c.at,
  likes: c.likes.length, liked: !!uid && c.likes.includes(uid), mine: !!uid && c.uid === uid,
  user: pubUser(db.users[c.uid])
});
app.get("/api/comments", send(req => {
  const key = clean(req.query.key, 200), uid = String(req.query.uid || "");
  if (!key) throw bad("Kunci komentar kosong");
  const all = db.comments.filter(c => c.key === key);
  const tops = all.filter(c => !c.parent), replies = all.filter(c => c.parent);
  const sort = req.query.sort === "top" ? (a, b) => b.likes.length - a.likes.length || b.at - a.at : (a, b) => b.at - a.at;
  const out = tops.sort(sort).slice(0, 100).map(c => ({ ...viewComment(c, uid), replies: replies.filter(r => r.parent === c.id).sort((a, b) => a.at - b.at).map(r => viewComment(r, uid)) }));
  return { total: all.length, items: out };
}));

app.post("/api/comments", send(req => {
  const b = req.body || {}, uid = String(b.uid || ""), key = clean(b.key, 200), text = clean(b.text, 500);
  needGoogle(uid, "berkomentar");
  owner(uid, b);
  if (!key) throw bad("Kunci komentar kosong");
  if (!text) throw bad("Komentar tidak boleh kosong");
  throttle(`cm:${uid}`, 3000); throttle(`cmip:${req.ip}`, 800);
  let parent = "";
  if (b.parent) {
    const p = db.comments.find(c => c.id === String(b.parent) && c.key === key);
    if (!p) throw bad("Komentar yang dibalas tidak ditemukan", 404);
    parent = p.parent || p.id; // balasan satu tingkat
  }
  const c = { id: crypto.randomUUID(), key, uid, text, parent, at: Date.now(), likes: [] };
  db.comments.push(c);
  if (db.comments.length > 20000) db.comments.splice(0, db.comments.length - 20000);
  saveDb();
  return viewComment(c, uid);
}));

app.post("/api/comments/like", send(req => {
  const { uid, id } = req.body || {};
  needGoogle(String(uid), "memberi like");
  owner(String(uid), req.body);
  const c = db.comments.find(x => x.id === String(id));
  if (!c) throw bad("Komentar tidak ditemukan", 404);
  const i = c.likes.indexOf(uid);
  if (i >= 0) c.likes.splice(i, 1); else c.likes.push(uid);
  saveDb();
  return { likes: c.likes.length, liked: i < 0 };
}));

app.post("/api/comments/delete", send(req => {
  const { uid, id } = req.body || {};
  const c = db.comments.find(x => x.id === String(id));
  if (!c) throw bad("Komentar tidak ditemukan", 404);
  if (c.uid !== uid) throw bad("Hanya bisa menghapus komentarmu sendiri", 403);
  owner(uid, req.body);
  db.comments = db.comments.filter(x => x.id !== c.id && x.parent !== c.id);
  saveDb();
  return { ok: true };
}));


// ---- login Google (Google Identity Services). Hanya akun Google yang boleh chat/komentar ----
const GOOGLE_CLIENT_ID = String(process.env.GOOGLE_CLIENT_ID || (() => { try { return fs.readFileSync(path.join(root, "google-client-id.txt"), "utf8"); } catch { return ""; } })()).trim();
const OWNER_EMAIL = "rezaanugrahramadhan34@gmail.com"; // satu-satunya owner
const needGoogle = (uid, what) => { if (!db.users[uid]?.google) throw bad(`Masuk dengan Google dulu untuk ${what}`, 401); };
app.get("/api/config", send(() => ({ googleClientId: GOOGLE_CLIENT_ID })));
app.post("/api/auth/google", send(async req => {
  if (!GOOGLE_CLIENT_ID) throw bad("Login Google belum dikonfigurasi di server", 503);
  const cred = String(req.body?.credential || "");
  if (cred.length < 100 || cred.length > 4000) throw bad("Token Google tidak valid");
  throttle(`gauth:${req.ip}`, 1000);
  let j;
  try { j = await jsonFetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(cred)}`); }
  catch { throw bad("Token Google ditolak atau kedaluwarsa", 401); }
  const okIss = j.iss === "accounts.google.com" || j.iss === "https://accounts.google.com";
  if (j.aud !== GOOGLE_CLIENT_ID || !okIss || !j.sub || String(j.email_verified) !== "true" || Number(j.exp) * 1000 < Date.now()) throw bad("Token Google tidak valid", 401);
  const id = "g" + sha("google:" + j.sub).slice(0, 40);
  const old = db.users[id];
  if (old?.banned) throw bad("Akun ini diblokir" + (old.banned.reason ? ": " + old.banned.reason : ""), 403);
  const name = clean(old?.name || j.name || String(j.email || "").split("@")[0], 24).replace(/\s+/g, " ") || "Penonton";
  const token = crypto.randomBytes(32).toString("hex");
  const tokens = [...(old?.google ? old.tokens || [] : []), sha(token)].slice(-5);
  db.users[id] = { ...(old || {}), id, name: name.length < 2 ? name + "_" : name, bio: old?.bio || "", avatar: old?.avatar || "", handle: old?.handle || handleOf(name, id), joined: old?.joined || Date.now(), updated: Date.now(), google: true, boss: String(j.email || "").toLowerCase() === OWNER_EMAIL, keyHash: undefined, tokens, owner: false, root: String(j.email || "").toLowerCase() === OWNER_EMAIL, admin: String(j.email || "").toLowerCase() === OWNER_EMAIL };
  statCache.at = 0; saveDb();
  return { user: pubUser(db.users[id]), token, admin: !!db.users[id].admin };
}));
app.post("/api/auth/logout", send(req => {
  const id = String(req.body?.id || ""), u = db.users[id];
  if (u?.google && req.body?.token) { u.tokens = (u.tokens || []).filter(h => h !== sha(req.body.token)); saveDb(); }
  return { ok: true };
}));

// ---- teman & DM (wajib login Google) ----
app.post("/api/social/:act", send(req => {
  const b = req.body || {}, uid = String(b.uid || "");
  needGoogle(uid, "memakai teman & DM"); owner(uid, b);
  db.friends = db.friends || {}; db.freq = db.freq || {}; db.dms = db.dms || {};
  const list = (o, k) => o[k] || [], drop = (o, k, v) => { o[k] = list(o, k).filter(x => x !== v); };
  const act = req.params.act;
  if (act === "state") return { friends: list(db.friends, uid).map(i => pubUser(db.users[i])), requests: list(db.freq, uid).map(i => pubUser(db.users[i])) };
  const handle = clean(b.handle, 40).replace(/^@/, "").toLowerCase();
  const to = handle ? Object.values(db.users).find(u => u.google && String(u.handle).toLowerCase() === handle)?.id : String(b.to || "");
  if (!to || to === uid || !db.users[to]?.google) throw bad("Pengguna tidak ditemukan", 404);
  const friend = list(db.friends, uid).includes(to), key = [uid, to].sort().join("|");
  const befriend = () => { drop(db.freq, uid, to); drop(db.freq, to, uid); db.friends[uid] = [...new Set([...list(db.friends, uid), to])]; db.friends[to] = [...new Set([...list(db.friends, to), uid])]; };
  let out = { ok: true };
  if (act === "add") {
    if (friend) throw bad("Kalian sudah berteman");
    throttle(`add:${uid}`, 2000);
    if (list(db.freq, uid).includes(to)) befriend();
    else db.freq[to] = [...new Set([...list(db.freq, to), uid])].slice(-100);
  } else if (act === "accept") {
    if (!list(db.freq, uid).includes(to)) throw bad("Permintaan tidak ada");
    befriend();
  } else if (act === "reject") drop(db.freq, uid, to);
  else if (act === "remove") { drop(db.friends, uid, to); drop(db.friends, to, uid); }
  else if (act === "messages" || act === "send") {
    if (!friend) throw bad("Hanya bisa chat dengan teman", 403);
    if (act === "send") {
      const text = clean(b.text, 500); if (!text) throw bad("Pesan kosong");
      throttle(`dm:${uid}`, 600);
      db.dms[key] = [...list(db.dms, key), { from: uid, text, at: Date.now() }].slice(-200);
    } else return { user: pubUser(db.users[to]), items: list(db.dms, key) };
  } else throw bad("Aksi tidak dikenal", 404);
  saveDb();
  return out;
}));

// ---- XP baca & leaderboard (khusus akun Google) ----
app.post("/api/xp/read", send(req => {
  const b = req.body || {}, uid = String(b.uid || ""), key = clean(b.key, 200);
  needGoogle(uid, "mendapat XP"); owner(uid, b);
  if (!key) throw bad("Kunci bacaan kosong");
  throttle(`xp:${uid}`, 8000);
  const u = db.users[uid], h = sha(`${uid}|${key}`).slice(0, 12);
  u.readKeys = u.readKeys || [];
  if (u.readKeys.includes(h)) return { gained: 0 };
  u.readKeys.push(h); if (u.readKeys.length > 4000) u.readKeys.splice(0, u.readKeys.length - 4000);
  u.reads = (u.reads || 0) + 1;
  statCache.at = 0; saveDb();
  const st = stats().get(uid);
  return { gained: 20, xp: st.xp, level: levelOf(st.xp) };
}));
// XP per periode (WIB): selisih total XP sekarang dengan total di awal hari/minggu/bulan
function periodBase() {
  const d = new Date(Date.now() + 7 * 36e5), day = d.toISOString().slice(0, 10);
  const wk = new Date(d); wk.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const keys = { day, week: wk.toISOString().slice(0, 10), month: day.slice(0, 7) };
  db.snap = db.snap || {};
  let changed = false;
  for (const [p, key] of Object.entries(keys)) if (db.snap[p]?.key !== key) {
    db.snap[p] = { key, xp: Object.fromEntries([...stats().values()].map(r => [r.id, r.xp])) };
    changed = true;
  }
  if (changed) saveDb();
  return db.snap;
}
setInterval(periodBase, 10 * 60e3).unref();
app.get("/api/leaderboard/top", send(req => {
  const p = ["day", "week", "month"].includes(req.query.period) ? req.query.period : "week";
  const base = periodBase()[p].xp;
  const items = [...stats().values()].filter(r => r.rank > 0)
    .map(r => ({ r, gain: Math.max(0, r.xp - (base[r.id] || 0)) }))
    .filter(x => x.gain > 0).sort((a, b) => b.gain - a.gain).slice(0, 8)
    .map(({ r, gain }) => ({ ...pubUser(db.users[r.id]), gain, level: levelOf(r.xp), title: titleOf(levelOf(r.xp)) }));
  return { items };
}));
app.get("/api/leaderboard", send(req => {
  const uid = String(req.query.uid || ""), all = [...stats().values()].filter(r => r.rank > 0);
  const row = r => { const u = db.users[r.id], pr = progOfXp(r.xp); return { ...pubUser(u), rank: r.rank, xp: r.xp, level: pr.level, pct: pr.pct, title: titleOf(pr.level) }; };
  const me = all.find(r => r.id === uid);
  let meOut = null;
  if (me) {
    const above = all[me.rank - 2], pr = progOfXp(me.xp);
    meOut = { rank: me.rank, xp: me.xp, level: pr.level, pct: pr.pct, aboveName: above ? db.users[above.id].name : "", gap: above ? above.xp - me.xp : 0 };
  }
  return { total: all.length, items: all.slice(0, 50).map(row), me: meOut };
}));

// ---- panel admin (hanya hanya owner) ----
const needAdmin = b => { const uid = String(b?.uid || ""); needGoogle(uid, "membuka panel admin"); owner(uid, b); if (!db.users[uid].admin) throw bad("Bukan admin", 403); return uid; };
app.post("/api/admin/stats", send(req => {
  needAdmin(req.body); loadCats();
  const us = Object.values(db.users), g = us.filter(u => u.google), now = Date.now();
  const rows = [...stats().values()];
  return {
    users: { google: g.length, guests: us.length - g.length, active7d: g.filter(u => now - (u.updated || u.joined || 0) < 7 * 864e5).length, admins: g.filter(u => u.admin).length },
    activity: { comments: db.comments.length, chat: db.chat.length, reads: g.reduce((a, u) => a + (u.reads || 0), 0), favs: us.reduce((a, u) => a + (u.favs?.length || 0), 0), xp: rows.reduce((a, r) => a + r.xp, 0) },
    catalog: Object.fromEntries(CATS.map(c => [c, catSets[c].size]))
  };
}));
app.post("/api/admin/users", send(req => {
  needAdmin(req.body);
  const q = clean(req.body.q, 40).toLowerCase(), m = stats();
  return [...m.values()].map(r => ({ u: db.users[r.id], r })).filter(({ u }) => !req.body.banned || u.banned).filter(({ u }) => !q || u.name.toLowerCase().includes(q) || (u.handle || "").includes(q))
    .slice(0, 60).map(({ u, r }) => ({ id: u.id, name: u.name, handle: u.handle || "", rank: r.rank, xp: r.xp, level: levelOf(r.xp), bonus: u.bonusXp || 0, reads: r.reads || 0, comments: r.comments, admin: !!u.admin, verified: !!u.verified, owner: isOwner(u), banned: !!u.banned, banReason: u.banned?.reason || "", bannedAt: u.banned?.at || 0, locked: !!(u.root || (u.admin && !u.owner)) }));
}));
// centang verified & owner (hanya owner).
app.post("/api/admin/role", send(req => {
  const me = needAdmin(req.body), b = req.body, t = db.users[String(b.target || "")];
  if (!t?.google) throw bad("Pengguna tidak ditemukan", 404);
  const on = !!b.value;
  if (b.role === "verified") t.verified = on;
  else throw bad("Peran tidak dikenal");
  saveDb();
  return { verified: !!t.verified || isOwner(t), owner: isOwner(t) };
}));
// blokir / buka blokir pengguna (hanya admin/owner; owner tidak bisa diblokir)
app.post("/api/admin/ban", send(req => {
  const me = needAdmin(req.body), b = req.body, t = db.users[String(b.target || "")];
  if (!t) throw bad("Pengguna tidak ditemukan", 404);
  if (t.id === me) throw bad("Tidak bisa memblokir dirimu sendiri", 403);
  if (b.value) {
    if (isOwner(t)) throw bad("Owner tidak bisa diblokir. Cabut owner dulu", 403);
    t.banned = { at: Date.now(), by: me, reason: clean(b.reason, 120) };
    t.tokens = []; // paksa keluar dari semua sesi
  } else delete t.banned;
  statCache.at = 0; saveDb();
  return { banned: !!t.banned };
}));
app.post("/api/admin/xp", send(req => {
  needAdmin(req.body);
  const b = req.body, t = db.users[String(b.target || "")], v = Math.trunc(Number(b.value));
  if (!t?.google) throw bad("Pengguna tidak ditemukan", 404);
  if (!Number.isFinite(v) || Math.abs(v) > 1e9) throw bad("Angka tidak valid");
  const cur = stats().get(t.id)?.xp || 0, base = (t.bonusXp || 0);
  let want;
  if (b.mode === "add") want = cur + v;
  else if (b.mode === "setxp") want = v;
  else if (b.mode === "setlevel") { if (v < 1 || v > 100000) throw bad("Level 1 sampai 100000"); want = xpAt(v); }
  else if (b.mode === "reset") want = cur - base;
  else if (b.mode === "resetxp" || b.mode === "resetlevel") want = xpAt(1); // level diturunkan dari XP, jadi level 1 = XP 0
  else throw bad("Mode tidak dikenal");
  want = Math.max(0, want);
  t.bonusXp = base + (want - cur);
  if (b.mode === "reset") t.bonusXp = 0;
  statCache.at = 0; saveDb();
  const st = stats().get(t.id);
  return { xp: st.xp, level: levelOf(st.xp), rank: st.rank, bonus: t.bonusXp };
}));

app.get("*", (_, res) => res.sendFile(path.join(root, "public", "index.html")));

app.listen(PORT, () => console.log(`renanime berjalan di http://localhost:${PORT} · proxy aktif: ${proxyCount}`));
