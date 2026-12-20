import crypto from 'node:crypto';
import { netFetch, proxyCount } from './net.js';

const DEFAULT_BASE = 'https://api.animeverse.id/api/v1';
const V2_PASSPHRASE = 'TIR9cVnmr1rxOqtGIztdGy2UX704PbZ2EHoJAhyeojolU3IZxZ4YEaPQcawSXvLq';
const HKDF_INFO = 'anilovers-enc-session-v3';
const X25519_SPKI_PREFIX = '302a300506032b656e032100';

// Langsung dulu; bila diblokir (403/429) atau gagal jaringan, ulang lewat proxy (kalau ada).
const doFetch = async (url, options) => {
  try {
    const res = await fetch(url, options);
    if (![403, 429].includes(res.status) || !proxyCount) return res;
  } catch (error) {
    if (!proxyCount) throw error;
  }
  return netFetch(url, options);
};

const GENRE_NAMES = [
  'Action', 'Adult Cast', 'Adventure', 'Avant Garde', 'Award Winning', 'Boys Love', 'Comedy', 'Cultivation',
  'Demons', 'Drama', 'Ecchi', 'Erotica', 'Fantasy', 'Game', 'Girls Love', 'Gore', 'Gourmet', 'Harem',
  'Historical', 'Horror', 'Isekai', 'Josei', 'Magic', 'Martial Arts', 'Mecha', 'Military', 'Music', 'Mystery',
  'Mythology', 'Parody', 'Psychological', 'Reincarnation', 'Romance', 'Samurai', 'School', 'Sci-Fi', 'Seinen',
  'Shoujo', 'Shoujo Ai', 'Shounen', 'Slice of Life', 'Space', 'Sports', 'Super Power', 'Supernatural',
  'Suspense', 'Thriller', 'Vampire',
];
export const GENRES = GENRE_NAMES.map((name) => ({ name, slug: `${name.toLowerCase().replace(/ /g, '-')}/` }));

export class AnimeloversError extends Error {
  constructor(payload) {
    super(payload?.error?.message || payload?.message || 'Animelovers request failed');
    this.name = 'AnimeloversError';
    this.status = payload?.status;
    this.code = payload?.error?.code;
    this.details = payload?.error?.details;
    this.payload = payload;
  }
}

let base = DEFAULT_BASE;
let session = null;

export const setBaseUrl = (url) => {
  base = String(url).replace(/\/+$/, '');
  session = null;
};

export const reset = () => {
  session = null;
};

const x25519PublicFromRaw = (raw) =>
  crypto.createPublicKey({
    key: Buffer.concat([Buffer.from(X25519_SPKI_PREFIX, 'hex'), raw]),
    format: 'der',
    type: 'spki',
  });

const evpKeyIv = (passphrase, salt) => {
  const pb = Buffer.from(passphrase);
  let out = Buffer.alloc(0);
  let prev = Buffer.alloc(0);
  while (out.length < 48) {
    prev = crypto.createHash('md5').update(Buffer.concat([prev, pb, salt])).digest();
    out = Buffer.concat([out, prev]);
  }
  return { key: out.subarray(0, 32), iv: out.subarray(32, 48) };
};

export const encrypt = (passphrase, plaintext) => {
  const buf = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext);
  const salt = crypto.randomBytes(8);
  const { key, iv } = evpKeyIv(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([Buffer.from('Salted__'), salt, cipher.update(buf), cipher.final()]).toString('base64');
};

export const decrypt = (passphrase, payload) => {
  const raw = Buffer.from(String(payload), 'base64');
  if (raw.length < 32 || raw.subarray(0, 8).toString('latin1') !== 'Salted__') return null;
  const { key, iv } = evpKeyIv(passphrase, raw.subarray(8, 16));
  try {
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    return Buffer.concat([decipher.update(raw.subarray(16)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
};

export const createSession = async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  const clientPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const res = await doFetch(`${base}/auth/handshake`, {
    method: 'POST',
    headers: { 'X-Enc-Ver': '2', 'Content-Type': 'application/json' },
    body: encrypt(V2_PASSPHRASE, Buffer.from(JSON.stringify({ client_public_key: clientPub.toString('base64') }))),
  });
  const text = await res.text();
  const plain = decrypt(V2_PASSPHRASE, text);
  const handshake = plain ? JSON.parse(plain) : null;
  if (!handshake?.success) {
    throw new AnimeloversError(handshake || { status: res.status, message: 'Handshake gagal' });
  }
  const { session_id, server_public_key, expires_at } = handshake.data;
  const serverPub = Buffer.from(server_public_key, 'base64');
  const shared = crypto.diffieHellman({ privateKey, publicKey: x25519PublicFromRaw(serverPub) });
  const key = Buffer.from(
    crypto.hkdfSync('sha256', shared, Buffer.concat([clientPub, serverPub]), Buffer.from(HKDF_INFO), 32),
  );
  return { sessionId: session_id, passphrase: key.toString('base64'), expiresAt: expires_at * 1000 };
};

let pendingSession = null;
const getSession = async () => {
  if (session && session.expiresAt - Date.now() > 120000) return session;
  // Request paralel berbagi satu handshake yang sedang berjalan.
  pendingSession ??= createSession()
    .then((created) => (session = created))
    .finally(() => { pendingSession = null; });
  return pendingSession;
};

const requestEncrypted = async (sess, method, path, body) => {
  const headers = { 'X-Enc-Ver': '3', 'X-Enc-Session': sess.sessionId };
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = encrypt(sess.passphrase, Buffer.from(JSON.stringify(body)));
  }
  const res = await doFetch(`${base}${path}`, {
    method,
    headers,
    ...(payload !== undefined ? { body: payload } : {}),
  });
  const text = await res.text();
  const plain = decrypt(sess.passphrase, text);
  let data = null;
  try {
    data = JSON.parse(plain ?? text);
  } catch {
    data = null;
  }
  return { status: res.status, data };
};

const callRaw = async (method, path, body) => {
  let sess = await getSession();
  let res = await requestEncrypted(sess, method, path, body);
  if (res.status === 428 || (res.data?.error?.code === 'ENC_SESSION_REQUIRED')) {
    session = null;
    sess = await getSession();
    res = await requestEncrypted(sess, method, path, body);
  }
  return res;
};

const unwrap = (res) => {
  if (!res.data) throw new AnimeloversError({ status: res.status, message: 'Respons kosong atau gagal didekripsi' });
  if (res.data.success === false) throw new AnimeloversError(res.data);
  return res.data.data;
};

export const request = async (method, path, body) => unwrap(await callRaw(method, path, body));

const buildQuery = (params = {}) => {
  const parts = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(Array.isArray(value) ? value.join(',') : value)}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
};

const encodePath = (value) => encodeURIComponent(String(value).trim().replace(/\/+$/, ''));

export const list = async (params = {}) => request('GET', `/series${buildQuery(params)}`);
export const trending = async (params = {}) => request('GET', `/series/trending${buildQuery(params)}`);
export const ongoing = async (params = {}) => request('GET', `/series/ongoing${buildQuery(params)}`);
export const movies = async (params = {}) => request('GET', `/series/movie${buildQuery(params)}`);
export const recommendations = async (params = {}) => request('GET', `/series/recommendation${buildQuery(params)}`);
export const banners = async () => request('GET', '/home-banners');

export const home = async (params = {}) => {
  const [hot, airing, film, recommended, bannerList] = await Promise.all([
    trending(params),
    ongoing(params),
    movies(params),
    recommendations(params),
    banners(),
  ]);
  return { trending: hot, ongoing: airing, movies: film, recommendations: recommended, banners: bannerList };
};

export const search = async (keyword, params = {}) => list({ search: keyword, ...params });
export const byGenre = async (genre, params = {}) => list({ genre, ...params });
export const byType = async (type, params = {}) => list({ type, ...params });
export const byStatus = async (status, params = {}) => list({ status, ...params });
export const byStudio = async (studio, params = {}) => list({ studio, ...params });

export const catalog = async (params = {}) => {
  const items = await request('GET', '/anime-list');
  let result = Array.isArray(items) ? items : [];
  if (params.search) {
    const needle = String(params.search).toLowerCase();
    result = result.filter((item) => String(item.judul || '').toLowerCase().includes(needle));
  }
  if (params.offset) result = result.slice(Number(params.offset));
  if (params.limit) result = result.slice(0, Number(params.limit));
  return result;
};

export const detail = async (idOrSlug) => request('GET', `/series/${encodePath(idOrSlug)}`);
export const episodes = async (seriesId) => request('GET', `/episodes${buildQuery({ series_id: seriesId })}`);
export const episode = async (url) => request('GET', `/episodes/lookup${buildQuery({ url })}`);

export const stream = async (seriesId, episodeNumber) => {
  const listItems = await episodes(seriesId);
  const withStream = (Array.isArray(listItems) ? listItems : []).filter(
    (item) => Array.isArray(item.stream) && item.stream.length > 0,
  );
  if (episodeNumber === undefined) return withStream;
  const wanted = String(episodeNumber);
  const found = withStream.find(
    (item) => String(item.episode) === wanted || String(item.indexEps) === wanted,
  );
  if (!found) throw new AnimeloversError({ message: `Episode ${wanted} tidak ditemukan atau belum punya tautan` });
  return found;
};

export const genres = () => GENRES.map((genre) => ({ ...genre }));

export const client = {
  BASE: DEFAULT_BASE, V2_PASSPHRASE, HKDF_INFO, GENRES, AnimeloversError, setBaseUrl, reset, encrypt, decrypt,
  createSession, request, list, trending, ongoing, movies, recommendations, banners, home, search, byGenre,
  byType, byStatus, byStudio, catalog, detail, episodes, episode, stream, genres,
};

export default client;
