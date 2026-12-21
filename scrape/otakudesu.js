// Scraper Otakudesu (katalog JSON + halaman watch). Fitur upcoming dipakai beranda.
const BASE = 'https://otakudesuku.com';
const MIRROR = 'https://otakudesuku.net';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36';
const HEADERS = { 'user-agent': UA, accept: 'application/json,text/html' };
const GENRES = ['Action', 'Adventure', 'Comedy', 'Demons', 'Drama', 'Ecchi', 'Fantasy', 'Game', 'Harem', 'Historical', 'Horror', 'Isekai', 'Josei', 'Magic', 'Martial Arts', 'Mecha', 'Military', 'Music', 'Mystery', 'Psychological', 'Romance', 'Samurai', 'School', 'Sci-Fi', 'Seinen', 'Shoujo', 'Shounen', 'Slice of Life', 'Space', 'Sports', 'Super Power', 'Supernatural', 'Thriller', 'Vampire'];
const DAYS = [['monday', 'Senin'], ['tuesday', 'Selasa'], ['wednesday', 'Rabu'], ['thursday', 'Kamis'], ['friday', 'Jumat'], ['saturday', 'Sabtu'], ['sunday', 'Minggu']];
const SEASONS = { winter: [1, 2, 3], spring: [4, 5, 6], summer: [7, 8, 9], fall: [10, 11, 12] };

const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const gated = async name => fail('OTAKUDESU_NOT_LIVE', `${name} is not available on otakudesuku.net`);
const request = async path => {
  const res = await fetch(`${BASE}${path}`, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
  const text = await res.text();
  if (!res.ok) fail(`OTAKUDESU_HTTP_${res.status}`, `HTTP ${res.status} for ${path}; egress mungkin diblokir, pakai egress non-blocked`);
  return text;
};
const requestJson = async path => {
  const text = await request(path);
  try { return JSON.parse(text); } catch { fail('OTAKUDESU_BAD_JSON', 'Respons Otakudesu bukan JSON yang valid'); }
};

export const clean = a => ({
  id: a.id, dbId: a.db_id ?? null, slug: a.slug, title: a.title,
  titleJp: a.title_jp || null, type: a.type, status: a.status,
  statusName: a.status === 'current' ? 'Ongoing' : a.status === 'finished' ? 'Complete' : a.status === 'upcoming' ? 'Upcoming' : a.status,
  episodes: a.episodes ?? null, readyEpisodes: a.ready_episodes ?? null,
  playableEpisodes: a.playable_episodes ?? null, latestEpisode: a.latest_episode_number ?? null,
  score: a.score ?? null, members: a.members ?? null, favorites: a.favs ?? null,
  year: a.year ?? null, start: a.start || null, durationMinutes: a.duration ?? null,
  age: a.age || null, synopsis: a.synopsis || null,
  poster: a.poster || null, cover: a.cover || a.poster || null,
  day: a.day || null, dayName: (DAYS.find(([k]) => k === a.day) || [])[1] || null, airTime: a.air_time || null,
  trailer: a.trailer ? `https://www.youtube.com/watch?v=${a.trailer}` : null,
  nsfw: !!a.nsfw, genres: a.genres || null,
  url: `${BASE}/anime/${a.slug}/`, provider: 'otakudesu'
});

let cachedCatalogue = null, cachedAt = 0;
export const catalogueRaw = async (force = false) => {
  if (!force && cachedCatalogue && Date.now() - cachedAt < 180000) return cachedCatalogue;
  cachedCatalogue = await requestJson('/api/catalogue.php');
  cachedAt = Date.now();
  return cachedCatalogue;
};
const allRaw = async () => {
  const d = await catalogueRaw();
  const seen = new Set();
  return [...(d.ongoing || []), ...(d.top || []), ...(d.movies || []), ...(d.upcoming || [])].filter(a => {
    if (seen.has(String(a.id))) return false;
    seen.add(String(a.id)); return true;
  });
};

export const appInfo = async () => ({ name: 'Otakudesu', base: BASE, mirror: MIRROR });
export const catalogue = async () => {
  const d = await catalogueRaw(), all = await allRaw();
  return { source: d.source, fetchedAt: d.fetched_at, total: all.length, ongoing: (d.ongoing || []).map(clean), top: (d.top || []).map(clean), movies: (d.movies || []).map(clean), upcoming: (d.upcoming || []).map(clean) };
};
export const ongoing = async () => ((await catalogueRaw()).ongoing || []).map(clean);
export const complete = async () => (await allRaw()).filter(a => a.status === 'finished').map(clean);
export const movies = async () => ((await catalogueRaw()).movies || []).map(clean);
export const upcoming = async () => ((await catalogueRaw()).upcoming || []).map(clean).filter(x => x.title && x.poster);
export const top = async () => ((await catalogueRaw()).top || []).map(clean);
export const listAll = async () => (await allRaw()).map(clean);
export const schedule = async day => {
  const d = await catalogueRaw();
  if (day) return { day, dayName: (DAYS.find(([k]) => k === day) || [])[1] || null, items: ((d.schedule || {})[day] || []).map(clean) };
  return Object.fromEntries(DAYS.map(([k, name]) => [k, { dayName: name, items: ((d.schedule || {})[k] || []).map(clean) }]));
};
export const home = async () => {
  const d = await catalogueRaw();
  return { ongoing: (d.ongoing || []).map(clean), complete: (d.top || []).filter(a => a.status === 'finished').map(clean), movies: (d.movies || []).map(clean), upcoming: await upcoming(), schedule: await schedule(), genres: GENRES };
};
export const search = async query => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  return (await allRaw()).filter(a => `${a.title} ${a.title_jp || ''}`.toLowerCase().includes(q)).slice(0, 36).map(clean);
};
export const genres = async () => GENRES.map(name => ({ name, slug: name.toLowerCase().replace(/\s+/g, '-') }));
export const genre = async name => {
  const slug = String(name).toLowerCase().replace(/\s+/g, '-');
  const res = await fetch(`https://kitsu.io/api/edge/anime?filter%5Bcategories%5D=${encodeURIComponent(slug)}&page%5Blimit%5D=20&sort=-userCount`, { headers: { 'user-agent': UA, accept: 'application/vnd.api+json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) fail(`OTAKUDESU_HTTP_${res.status}`, `Kitsu genre HTTP ${res.status}`);
  const json = await res.json();
  return { genre: name, source: 'kitsu.io third-party, same as site genre page', items: (json.data || []).map(row => ({ id: String(row.id), slug: row.attributes?.slug || String(row.id), title: row.attributes?.canonicalTitle || null, type: (row.attributes?.subtype || 'TV').toUpperCase(), score: row.attributes?.averageRating ? Math.round(Number(row.attributes.averageRating)) / 10 : null, poster: row.attributes?.posterImage?.large || null })) };
};
export const season = async (year, name) => {
  const months = SEASONS[String(name).toLowerCase()];
  if (!months) fail('OTAKUDESU_BAD_SEASON', 'season must be winter, spring, summer, or fall');
  return (await allRaw()).filter(a => a.start && Number(a.start.slice(0, 4)) === Number(year) && months.includes(Number(a.start.slice(5, 7)))).map(clean);
};
export const detail = async ref => {
  let id = String(ref);
  if (!/^(local-)?\d+$/.test(id)) {
    const hit = (await allRaw()).find(a => a.slug === id);
    if (!hit) fail('OTAKUDESU_NOT_FOUND', `anime slug not in catalogue: ${id}`);
    id = String(hit.id);
  }
  const a = await requestJson(`/api/anime.php?id=${encodeURIComponent(id)}`);
  if (a.error) fail('OTAKUDESU_NOT_FOUND', a.error);
  return { ...clean(a), episodesList: (a.episode_rows || []).map(e => ({ id: e.id, animeId: e.anime_id, episodeNumber: e.episode_number, title: e.title, status: e.status, sourceCount: e.source_count, watchUrl: `${BASE}${e.watch_url}` })) };
};
export const episodes = async ref => (await detail(ref)).episodesList;
export const episode = async watchUrl => {
  const path = String(watchUrl).startsWith('http') ? new URL(watchUrl).pathname : watchUrl;
  const html = await request(path);
  const title = (html.match(/<title>([^<]+)<\/title>/) || [])[1] || null;
  const servers = [...html.matchAll(/data-source-index="(\d+)"[^>]*>([^<]+)</g)].map(m => ({ index: Number(m[1]), name: m[2].trim() }));
  const watchData = (html.match(/id="watchData"[^>]*>([\s\S]*?)<\/script>/) || [])[1];
  let sources = [];
  try { sources = watchData ? (JSON.parse(watchData).sources || []) : []; } catch {}
  const embeds = sources.map(x => x.url).filter(Boolean);
  const iframes = [...html.matchAll(/<iframe[^>]+src="([^"]+)"/g)].map(m => m[1]);
  return { url: `${BASE}${path}`, title, servers, sources, embeds, iframes, truncatedBySiteError: html.includes('Fatal error') };
};
export const stream = async watchUrl => {
  const ep = await episode(watchUrl);
  const url = ep.embeds[0] || ep.iframes[0];
  if (!url) fail('OTAKUDESU_STREAM_NOT_LIVE', 'watch page exposes no source URL');
  return { ...ep, streamUrl: url };
};
export const sitemap = async () => {
  const xml = await request('/sitemap.xml');
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
};
export const download = () => gated('Download');
export const batch = () => gated('Batch download');

export default { appInfo, catalogue, home, ongoing, complete, movies, upcoming, top, listAll, search, schedule, genres, genre, season, detail, episodes, episode, stream, sitemap, download, batch };
