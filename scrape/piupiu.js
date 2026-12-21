// Klien API PiuPiu (anonim). Hanya endpoint publik; endpoint yang butuh akun dibuat stub (NOT_LIVE).
const BASE = process.env.PIUPIU_BASE || 'https://go.dashbursanime.my.id/api/v3';
const PACKAGE_NAME = 'dev.piupiu.intl';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const HEADERS = {
  'user-agent': UA,
  accept: 'application/json'
};
const DAYS = ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu'];
const BOARD_TYPES = {
  leaderboard: 'Leaderboard',
  relations: 'Relations',
  squads: 'Squads',
  givers: 'Givers'
};
const SAFE_REMOTE = new Set([
  'monetisasi', 'select_ads', 'negara', 'paksa_update', 'versi', 'versilast', 'premium_manual',
  'notifpopup', 'judulpopup', 'btnpopup', 'maintenance', 'maintenance_title', 'maintenance_pesan',
  'maintenance_estimasi', 'watermarkplayer', 'adult_genre_ids'
]);

const fail = (code, message) => {
  throw Object.assign(new Error(message), { code });
};

const gated = async name => {
  fail('NOT_LIVE', `${name} requires a logged-in PiuPiu account and is not available anonymously`);
};
const unproven = async name => {
  fail('NOT_LIVE', `${name} is not available anonymously (no anonymous route shape could be proven)`);
};

const positiveId = (value, name) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) fail('INVALID_ID', `${name} must be a positive integer`);
  return id;
};

const pageOf = value => {
  const page = Number(value ?? 1);
  if (!Number.isInteger(page) || page < 1) fail('INVALID_PAGE', 'page must be a positive integer');
  return page;
};

const request = async (path, body = null, attempt = 0, allowFailure = false) => {
  let res;
  try {
    res = await fetch(BASE + path, {
      method: body === null ? 'GET' : 'POST',
      headers: body === null ? HEADERS : { ...HEADERS, 'content-type': 'application/json' },
      body: body === null ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20000)
    });
  } catch (error) {
    if (attempt < 1) return request(path, body, attempt + 1, allowFailure);
    fail('NETWORK_ERROR', `PiuPiu request failed: ${error.message}`);
  }
  const text = await res.text();
  if (res.status === 403 && text.includes('error code: 1010')) {
    fail('BLOCKED_CLOUDFLARE_1010', 'Cloudflare rejected the client signature (error 1010)');
  }
  if (!text) fail('EMPTY_RESPONSE', `PiuPiu returned an empty response for ${path}`);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    fail('INVALID_RESPONSE', `PiuPiu returned non-JSON for ${path} (HTTP ${res.status})`);
  }
  if (!allowFailure && (!res.ok || data?.success === false)) {
    const message = data?.message || data?.error || `PiuPiu HTTP ${res.status}`;
    const code = res.status === 401 ? 'AUTH_REQUIRED'
      : res.status === 404 || /tidak ditemukan|not found/i.test(message) ? 'NOT_FOUND' : 'API_ERROR';
    fail(code, message);
  }
  return data;
};

const num = value => {
  const parsed = Number(value);
  return value === null || value === undefined || value === '' || Number.isNaN(parsed) ? null : parsed;
};

const typeName = type => type === 'serie' ? 'Serie' : type === 'movie' ? 'Movie' : type || null;

const labelName = label => ({
  Ong: 'Ongoing', Ongoing: 'Ongoing', End: 'Ended', Ended: 'Ended', Mov: 'Movie', Movie: 'Movie'
}[label] || label || null);

const playIdOf = url => {
  const match = String(url || '').match(/[?&]id=(\d+)/);
  return match ? Number(match[1]) : null;
};

const cleanSource = source => source ? {
  id: source.id ?? null,
  type: source.type || null,
  typeName: source.type === 'embed' ? 'Embed' : source.type === 'video' ? 'Video' : source.type || null,
  url: source.url || null,
  playId: playIdOf(source.url)
} : null;

const cleanPoster = poster => ({
  id: poster.id ?? null,
  title: poster.title || null,
  type: poster.type || null,
  typeName: typeName(poster.type),
  label: labelName(poster.label),
  sublabel: poster.sublabel || null,
  year: num(poster.year ?? poster.years),
  score: num(poster.score ?? poster.rating),
  isOngoing: poster.is_ongoing ?? null,
  image: poster.image || poster.poster_url || null,
  day: poster.day || null,
  totalLikes: poster.total_likes ?? null,
  sources: Array.isArray(poster.sources) ? poster.sources.map(cleanSource) : []
});

const cleanGenre = genre => ({
  id: genre.id ?? null,
  name: genre.title || genre.name || null,
  adult: genre.adult ?? false
});

const cleanSection = section => section ? {
  id: section.id ?? null,
  name: section.title || null,
  description: section.description || null,
  posters: (section.posters || section.items || []).map(cleanPoster)
} : null;

const cleanFlashItem = item => ({
  id: item.id ?? null,
  packageId: item.package_id ?? null,
  packageName: item.package_name || item.name || null,
  durationDays: item.duration_days ?? null,
  originalPrice: item.original_price ?? null,
  flashPrice: item.flash_price ?? null,
  discountPercent: item.discount_percent ?? null,
  stockAvailable: item.stock_available ?? null,
  stockTotal: item.stock_total ?? item.stock ?? null,
  sold: item.sold ?? null,
  bonusPoints: item.bonus_points ?? null,
  isAvailable: item.is_available ?? null
});

const cleanFlashSale = sale => sale ? {
  id: sale.id ?? null,
  title: sale.title || null,
  description: sale.description || null,
  startTime: sale.start_time || null,
  endTime: sale.end_time || null,
  timeLeftSeconds: sale.time_left_seconds ?? null,
  isLive: sale.is_live ?? null,
  itemsCount: sale.items_count ?? sale.items?.length ?? 0,
  items: (sale.items || []).map(cleanFlashItem)
} : null;

export const home = async () => {
  const data = await request('/content/home');
  return {
    flashSale: cleanFlashSale(data.flash_sale),
    slides: (data.slides || []).map(slide => ({
      id: slide.id ?? null,
      title: slide.title || null,
      description: slide.description || null,
      type: slide.type || null,
      image: slide.image || null,
      imageDesktop: slide.imageDesktop || null,
      logo: slide.logo || null,
      poster: slide.poster ? cleanPoster(slide.poster) : null
    })),
    latest: (data.list || []).map(cleanSection),
    genreSections: (data.genres || []).map(cleanSection),
    genreList: (data.genre_list || []).map(cleanGenre),
    customLists: (data.custom_lists || []).map(cleanSection),
    upcoming: cleanSection(data.upcoming)
  };
};

export const search = async (query, page = 1) => {
  const term = String(query || '').trim();
  if (!term) fail('INVALID_QUERY', 'search query must not be empty');
  const currentPage = pageOf(page);
  const data = await request(`/content/search?q=${encodeURIComponent(term)}&page=${currentPage}`);
  const results = (Array.isArray(data) ? data : []).map(cleanPoster);
  return { query: term, page: currentPage, count: results.length, returned: results.length, pageSize: 24, hasMore: results.length === 24, results };
};

export const suggest = async query => {
  const term = String(query || '').trim();
  if (!term) fail('INVALID_QUERY', 'suggest query must not be empty');
  const data = await request(`/content/search/suggest?q=${encodeURIComponent(term)}`);
  const found = data.suggestion || null;
  return {
    query: term,
    suggestion: found ? {
      id: found.id ?? null,
      title: found.title || null,
      type: found.type || null,
      typeName: typeName(found.type)
    } : null
  };
};

export const details = async id => {
  const posterId = positiveId(id, 'poster id');
  const data = await request(`/content/details?id=${posterId}`);
  const detail = data.data;
  if (!detail?.poster) fail('NOT_FOUND', data.message || 'Poster not found');
  const poster = detail.poster;
  return {
    id: poster.id ?? posterId,
    title: poster.title || null,
    type: poster.type || null,
    typeName: typeName(poster.type),
    label: labelName(poster.label),
    sublabel: poster.sublabel || null,
    description: poster.description || null,
    year: num(poster.year),
    imdb: num(poster.imdb),
    rating: num(poster.rating),
    duration: poster.duration || null,
    classification: poster.classification || null,
    created: poster.created || null,
    poster: poster.poster_url || null,
    cover: poster.cover_url || null,
    coverDesktop: poster.cover_url_desktop || null,
    trailerId: poster.trailer_id ?? null,
    logo: poster.logo_url || null,
    earlyAccess: {
      isEarlyAccess: poster.early_access ?? false,
      since: poster.early_access_since || null,
      hours: poster.early_access_hours ?? null
    },
    genres: (detail.genres || []).map(cleanGenre),
    actors: (detail.actors || []).map(actor => ({
      roleId: actor.role_id ?? null,
      actorId: actor.actor_id ?? null,
      actorName: actor.name || null,
      character: actor.character || null,
      photo: actor.photo_url || null
    })),
    characters: (detail.characters || []).map(character => ({
      roleId: character.role_id ?? null,
      characterId: character.character_id ?? null,
      name: character.name || null,
      role: character.role || null,
      about: character.about || null,
      age: character.age || null,
      height: character.height || null,
      hairColor: character.hair_color || null,
      photo: character.photo_url || null
    })),
    seasons: (detail.seasons || []).map(season => ({
      id: season.id ?? null,
      name: season.title || null,
      position: season.position ?? null
    })),
    movieSource: cleanSource(detail.movie_source),
    similar: (detail.similar || []).map(cleanPoster),
    rev: detail.rev || null
  };
};

export const season = async id => {
  const seasonId = positiveId(id, 'season id');
  const data = await request(`/content/season?id=${seasonId}`);
  const episodes = (data.data || []).map(episode => ({
    id: episode.id ?? null,
    title: episode.title || null,
    created: episode.created || null,
    sources: (episode.sources || []).map(cleanSource)
  }));
  return { seasonId, episodeCount: episodes.length, episodes };
};

export const genres = async () => {
  const data = await request('/content/genres');
  const list = (Array.isArray(data) ? data : []).map(cleanGenre);
  return { count: list.length, genres: list };
};

let genreNames = null;
const genreNameOf = async id => {
  try {
    genreNames ??= genres().then(result => new Map(result.genres.map(genre => [genre.id, genre.name])));
    return (await genreNames).get(id) || null;
  } catch {
    genreNames = null;
    return null;
  }
};

export const genre = async (id, page = 1) => {
  const genreId = positiveId(id, 'genre id');
  const currentPage = pageOf(page);
  const [data, genreName] = await Promise.all([
    request(`/content/genre?id=${genreId}&page=${currentPage}`),
    genreNameOf(genreId)
  ]);
  const results = (Array.isArray(data) ? data : []).map(cleanPoster);
  return { genreId, genreName, page: currentPage, count: results.length, returned: results.length, pageSize: 24, hasMore: results.length === 24, results };
};

export const list = async (options = {}) => {
  const { genreId = null, page = 1, order = null, q = null, mode = null } = options;
  const unknown = Object.keys(options).filter(key => !['genreId', 'page', 'order', 'q', 'mode'].includes(key));
  if (unknown.length) fail('INVALID_OPTION', `unknown list option: ${unknown.join(', ')}`);
  const currentPage = pageOf(page);
  const cleanOrder = order === null || order === undefined ? null : String(order).toLowerCase();
  if (cleanOrder !== null && !['asc', 'desc'].includes(cleanOrder)) fail('INVALID_ORDER', 'order must be "asc" or "desc"');
  const term = q === null || q === undefined ? null : String(q).trim() || null;
  const cleanMode = mode === null || mode === undefined ? null : String(mode).toLowerCase();
  if (cleanMode !== null && !['serie', 'movie'].includes(cleanMode)) fail('INVALID_MODE', 'mode must be "serie" or "movie"');
  const params = new URLSearchParams({ page: String(currentPage) });
  let cleanGenreId = null;
  if (genreId !== null && genreId !== undefined) {
    cleanGenreId = positiveId(genreId, 'genre id');
    params.set('id', String(cleanGenreId));
  }
  if (cleanMode) params.set('mode', cleanMode);
  if (term) params.set('q', term);
  if (cleanOrder) params.set('order', cleanOrder);
  const [data, genreName] = await Promise.all([
    request(`/content/list?${params}`),
    cleanGenreId ? genreNameOf(cleanGenreId) : Promise.resolve(null)
  ]);
  const results = (data.data || []).map(cleanPoster);
  return {
    genreId: cleanGenreId,
    genreName,
    mode: cleanMode,
    modeName: cleanMode === 'movie' ? 'Movie' : cleanMode === 'serie' ? 'Serie' : null,
    query: term,
    page: currentPage,
    order: cleanOrder || 'desc',
    count: data.count ?? results.length,
    returned: results.length,
    pageSize: 45,
    hasMore: results.length === 45,
    filter: data.filter || null,
    results
  };
};

export const jadwal = async ({ day = null, page = 1 } = {}) => {
  const currentPage = pageOf(page);
  const params = new URLSearchParams({ page: String(currentPage) });
  let cleanDay = null;
  if (day !== null && day !== undefined) {
    cleanDay = String(day).toLowerCase();
    if (!DAYS.includes(cleanDay)) fail('INVALID_DAY', `day must be one of: ${DAYS.join(', ')}`);
    params.set('day', cleanDay);
  }
  const data = await request(`/content/jadwal?${params}`);
  const results = (Array.isArray(data) ? data : []).map(cleanPoster);
  return {
    day: cleanDay ? cleanDay[0].toUpperCase() + cleanDay.slice(1) : null,
    page: currentPage,
    count: results.length,
    returned: results.length,
    pageSize: 24,
    hasMore: results.length === 24,
    results
  };
};

const cleanFilmography = items => (items || []).map(item => ({
  ...cleanPoster(item),
  role: item.role || null
}));

export const actor = async idOrSlug => {
  const numeric = Number(idOrSlug);
  const byId = Number.isInteger(numeric) && numeric > 0 && String(idOrSlug).trim() === String(numeric);
  const slug = byId ? null : String(idOrSlug || '').trim().toLowerCase();
  if (!byId && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) fail('INVALID_ID', 'actor id must be a positive integer or a slug');
  const data = await request(byId ? `/content/actor?id=${numeric}` : `/content/actor?slug=${encodeURIComponent(slug)}`);
  const person = data.data?.actor;
  if (!person) fail('NOT_FOUND', data.message || 'Actor not found');
  const filmography = cleanFilmography(data.data?.filmografi?.all);
  const filmographySerie = cleanFilmography(data.data?.filmografi?.serie);
  const filmographyMovie = cleanFilmography(data.data?.filmografi?.movie);
  return {
    id: person.id ?? (byId ? numeric : null),
    name: person.name || null,
    born: person.born || null,
    height: person.height || null,
    type: person.type || null,
    bio: person.bio || null,
    slug: person.slug || slug,
    photo: person.photo_url || null,
    filmographyCount: filmography.length,
    filmographyCounts: { all: filmography.length, serie: filmographySerie.length, movie: filmographyMovie.length },
    filmography,
    filmographySerie,
    filmographyMovie
  };
};

export const status = async id => {
  const posterId = positiveId(id, 'poster id');
  const data = await request(`/content/status?id=${posterId}`, null, 0, true);
  return {
    posterId,
    found: data.success === true,
    label: labelName(data.label),
    lastEpisodeId: data.last_episode_id ?? null,
    lastEpisodeTitle: data.last_episode_title || null,
    seasonId: data.season_id ?? null,
    seasonTitle: data.season_title || null,
    rev: data.rev || null
  };
};

export const parseSpill = text => {
  const match = String(text || '').match(/\[spill:(\d+)(?::s:(\d+))?(?::ep:(\d+))?\]/);
  if (!match) return null;
  return {
    posterId: Number(match[1]),
    seasonId: match[2] ? Number(match[2]) : null,
    episodeId: match[3] ? Number(match[3]) : null
  };
};

export const spill = async token => {
  const parsed = typeof token === 'string' ? parseSpill(token) : token;
  if (!parsed?.posterId) fail('INVALID_SPILL', 'spill token must look like [spill:<posterId>[:s:<seasonId>][:ep:<episodeId>]]');
  const detail = await details(parsed.posterId);
  const seasonData = parsed.seasonId ? await season(parsed.seasonId) : null;
  return {
    posterId: parsed.posterId,
    seasonId: parsed.seasonId ?? null,
    episodeId: parsed.episodeId ?? null,
    details: detail,
    season: seasonData,
    episode: seasonData && parsed.episodeId
      ? seasonData.episodes.find(episode => episode.id === parsed.episodeId) || null
      : null
  };
};

const qualityName = quality => quality ? quality.toUpperCase() : null;

const cleanQualities = qualities => Object.entries(qualities || {}).map(([quality, item]) => ({
  quality,
  qualityName: qualityName(quality),
  url: item?.url || null,
  size: item?.size || null
}));

export const stream = async source => {
  const raw = source && typeof source === 'object' ? source.playId ?? playIdOf(source.url) : source;
  const playId = positiveId(typeof raw === 'string' && raw.includes('id=') ? playIdOf(raw) : raw, 'stream play id');
  const data = await request(`/stream/play?id=${playId}`);
  const entry = data.Source?.[0] || {};
  const serverNames = [...new Set([
    ...Object.keys(entry.server?.play || {}),
    ...Object.keys(entry.server?.download || {})
  ])];
  const servers = serverNames.map(name => ({
    name,
    serverName: name.replace(/^server(\d+)$/i, 'Server $1'),
    play: cleanQualities(entry.server?.play?.[name]),
    download: cleanQualities(entry.server?.download?.[name])
  }));
  if (!servers.some(server => server.play.length || server.download.length)) {
    fail('NO_SOURCE', 'No stream source for this id');
  }
  return {
    playId,
    servers,
    subtitles: Object.entries(entry.subtitles || {}).map(([language, url]) => ({ language, url })),
    learn: entry.learn ? {
      sourceId: entry.learn.source_id ?? null,
      language: entry.learn.language || null,
      subtitleName: entry.learn.subtitle_name || null,
      translationName: entry.learn.translation_name || null,
      available: entry.learn.available ?? null
    } : null,
    alternatives: entry.alternatives ?? null
  };
};

export const packages = async () => {
  const data = await request('/subscription/packages');
  const list = (data.data?.packages || []).map(item => ({
    id: item.id ?? null,
    name: item.name || null,
    durationDays: item.duration_days ?? null,
    durationText: item.duration_text || null,
    price: item.price ?? null,
    priceFormatted: item.price_formatted || null,
    pricePerDay: item.price_per_day ?? null,
    bonusPoints: item.bonus_points ?? null,
    status: item.status || null,
    currency: 'IDR',
    createdAt: item.created_at || null
  }));
  return { total: data.data?.total ?? list.length, packages: list };
};

export const flashSales = async () => {
  const data = await request('/subscription/flash_sales');
  const list = (data.data?.flash_sales || []).map(cleanFlashSale);
  return { total: data.data?.total ?? list.length, flashSales: list };
};

const cleanBoardUser = user => ({
  rank: user.rank ?? null,
  userId: user.user_id ?? user.id ?? null,
  name: user.name || null,
  image: user.image || user.avatar || null,
  badge: user.badge || null,
  xp: user.xp ?? user.xp_bulanan ?? null,
  giftCount: user.gift_count ?? null,
  isPremium: user.is_premium ?? null
});

const cleanBoardEntry = (type, entry) => {
  if (type === 'relations') return {
    rank: entry.rank ?? null,
    type: entry.type || null,
    label: entry.label || null,
    totalXp: entry.total_xp ?? null,
    days: entry.days ?? null,
    acceptedAt: entry.accepted_at || null,
    userA: entry.user_a ? cleanBoardUser(entry.user_a) : null,
    userB: entry.user_b ? cleanBoardUser(entry.user_b) : null
  };
  if (type === 'squads') return {
    rank: entry.rank ?? null,
    squadId: entry.squad_id ?? null,
    name: entry.name || null,
    icon: entry.icon_url || null,
    memberCount: entry.member_count ?? null,
    xp: entry.xp ?? null
  };
  return cleanBoardUser(entry);
};

const boardType = type => {
  if (!BOARD_TYPES[type]) fail('INVALID_TYPE', `type must be one of: ${Object.keys(BOARD_TYPES).join(', ')}`);
  return type;
};

export const leaderboard = async () => {
  const data = await request('/user/leaderboard');
  const users = (data.data?.list || []).map(user => ({
    rank: user.rank ?? null,
    userId: user.id ?? null,
    name: user.name || null,
    monthlyXp: user.xp_bulanan ?? null,
    progress: user.progress ?? null,
    avatar: user.avatar || null
  }));
  return { title: data.title || null, count: users.length, users };
};

export const topBoard = async (type, limit = 50) => {
  const cleanType = boardType(type);
  const cleanLimit = positiveId(limit, 'limit');
  const data = await request(`/user/top-board?type=${cleanType}&limit=${cleanLimit}`);
  const entries = (data.data || []).map(entry => cleanBoardEntry(cleanType, entry));
  return { type: cleanType, typeName: BOARD_TYPES[cleanType], limit: cleanLimit, count: entries.length, entries };
};

export const topBoards = async () => {
  const data = await request('/user/top-boards');
  const boards = Object.fromEntries(Object.keys(BOARD_TYPES).map(type => [
    type,
    (data.data?.[type] || []).map(entry => cleanBoardEntry(type, entry))
  ]));
  return {
    ...boards,
    counts: Object.fromEntries(Object.entries(boards).map(([type, entries]) => [type, entries.length]))
  };
};

export const topBoardRewards = async type => {
  const cleanType = boardType(type);
  const data = await request(`/user/top-board/rewards?type=${cleanType}`);
  return {
    type: cleanType,
    typeName: BOARD_TYPES[cleanType],
    rewards: (data.data || []).map(reward => ({
      id: reward.id ?? null,
      name: reward.name || null,
      image: reward.image_url || null,
      requirement: reward.requirement || null,
      note: reward.note || null,
      premiumOnly: reward.premium_only ?? null,
      maxClaims: reward.max_claims ?? null,
      totalClaimed: reward.total_claimed ?? null
    })),
    prizes: data.prizes || []
  };
};

export const badges = async userId => {
  const id = positiveId(userId, 'user id');
  const data = await request(`/user/badges?user_id=${id}`);
  const list = (data.badges || []).map(badge => ({
    id: badge.id ?? null,
    name: badge.name || null,
    image: badge.image_url || null,
    premiumOnly: badge.premium_only ?? null,
    ruleType: badge.rule_type || null,
    ruleValue: badge.rule_value ?? null,
    locked: badge.locked ?? null,
    maxClaims: badge.max_claims ?? null,
    totalClaimed: badge.total_claimed ?? null,
    exhausted: badge.exhausted ?? null,
    progress: badge.progress || null,
    requirement: badge.requirement || null,
    pricePoints: badge.price_points ?? null,
    priceRupiah: badge.price_rupiah ?? null
  }));
  return { userId: id, count: list.length, unlocked: list.filter(badge => badge.locked === false).length, badges: list };
};

export const remote = async () => {
  const data = await request(`/control/remote?package_name=${PACKAGE_NAME}`);
  const values = (data.values || []).map(item => {
    const safe = SAFE_REMOTE.has(item.name);
    return {
      name: item.name,
      value: safe ? item.value ?? null : null,
      present: item.value !== null && item.value !== undefined && item.value !== '' &&
        !(Array.isArray(item.value) && item.value.length === 0),
      redacted: !safe
    };
  });
  return {
    packageName: PACKAGE_NAME,
    count: values.length,
    values,
    config: Object.fromEntries(values.filter(item => !item.redacted).map(item => [item.name, item.value]))
  };
};

const controlList = async kind => {
  const data = await request(`/control/${kind}`, { action: 'list' });
  const items = (data.data || []).map(item => ({
    id: item.id ?? null,
    title: item.title || null,
    excerpt: item.excerpt || null,
    publishDate: item.publish_date || null,
    publishDateFormatted: item.publish_date_formatted || null
  }));
  return { count: items.length, items };
};

const controlDetail = async (kind, id) => {
  const itemId = positiveId(id, `${kind} id`);
  const data = await request(`/control/${kind}`, { action: 'detail', id: itemId });
  const item = data.data || {};
  return {
    id: item.id ?? itemId,
    title: item.title || null,
    contentHtml: item.content || null,
    publishDate: item.publish_date || null,
    publishDateFormatted: item.publish_date_formatted || null
  };
};

export const events = () => controlList('event');
export const eventDetail = id => controlDetail('event', id);
export const info = () => controlList('info');
export const infoDetail = id => controlDetail('info', id);

export const learnLanguages = async () => {
  const data = await request('/learn/languages');
  const payload = data.data || {};
  const languages = (payload.languages || []).map(language => ({
    code: language.code || null,
    name: language.name || null,
    nativeName: language.native_name || null,
    flag: language.flag || null,
    subtitleName: language.subtitle_name || null,
    readingName: language.reading_name || null,
    ttsLocale: language.tts_locale || null
  }));
  const games = (payload.games || []).map(game => ({
    mode: game.mode || null,
    title: game.title || null,
    description: game.desc || null,
    usesTts: game.tts ?? null,
    usesMic: game.mic ?? null
  }));
  const guide = (payload.guide || []).map(step => ({
    key: step.key || null,
    icon: step.icon || null,
    title: step.title || null,
    body: step.body || null,
    action: step.action || null
  }));
  const plans = (payload.plans || []).map(plan => ({
    feature: plan.feature || null,
    name: plan.name || null,
    free: plan.free || null,
    premium: plan.premium || null
  }));
  return {
    counts: { languages: languages.length, games: games.length, guide: guide.length, plans: plans.length },
    languages, games, guide, plans
  };
};

const premiumActive = premiumUntil => {
  const match = String(premiumUntil || '').match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!match) return premiumUntil ? true : false;
  return new Date(`${match[3]}-${match[2]}-${match[1]}T23:59:59Z`).getTime() >= Date.now();
};

const cleanPartner = partner => {
  if (!partner) return null;
  if (typeof partner !== 'object') return { userId: null, name: String(partner), avatar: null };
  return {
    userId: partner.user_id ?? partner.id ?? null,
    name: partner.name || partner.nama || null,
    avatar: partner.image || partner.avatar || null
  };
};

export const profile = async userId => {
  const id = positiveId(userId, 'user id');
  const data = await request(`/user/profile?user_id=${id}`);
  const user = data.values;
  if (!user || Array.isArray(user)) fail('NOT_FOUND', data.message || 'User not found');
  const isPrivate = user.is_private ?? false;
  const premiumUntil = user.premium || null;
  return {
    userId: id,
    name: user.nama || null,
    avatar: user.image || null,
    cover: isPrivate ? null : user.bgcover || null,
    createdAt: isPrivate ? null : user.created || null,
    xp: user.xp ?? null,
    level: user.level ?? null,
    watchCount: isPrivate ? null : user.menonton ?? null,
    commentCount: isPrivate ? null : user.komentar ?? null,
    favoriteCount: isPrivate ? null : user.favorit ?? null,
    isPremium: isPrivate ? null : premiumActive(premiumUntil),
    verified: user.verified ?? null,
    badge: user.badge || null,
    partner: isPrivate ? null : cleanPartner(user.partner),
    isPrivate,
    relations: isPrivate ? [] : (user.relations || []).filter(relation => relation.show_on_profile !== false).map(relation => ({
      relationshipId: relation.relationship_id ?? null,
      userId: relation.user_id ?? null,
      name: relation.name || null,
      avatar: relation.image || null,
      badge: relation.badge || null,
      type: relation.type || null,
      label: relation.label || null,
      since: relation.since || null,
      days: relation.days ?? null,
      isPremium: relation.is_premium ?? null,
      showOnProfile: relation.show_on_profile ?? null
    }))
  };
};

export const achievements = async userId => {
  const id = positiveId(userId, 'user id');
  const data = await request(`/user/achievements?user_id=${id}`);
  const payload = data.data || {};
  const frames = (payload.frames || []).map(frame => ({
    id: frame.id ?? null,
    name: frame.name || null,
    image: frame.image_url || null,
    source: frame.source || null,
    requirement: frame.requirement || null,
    equipped: frame.equipped ?? null,
    obtainedAt: frame.obtained_at || null
  }));
  const boards = (payload.boards || []).map(board => ({
    board: board.board || null,
    boardName: BOARD_TYPES[board.board] || board.title || null,
    title: board.title || null,
    bestRank: board.best_rank ?? null,
    currentRank: board.current_rank ?? null,
    months: board.months ?? null,
    history: (board.history || []).map(entry => ({ period: entry.period || null, rank: entry.rank ?? null }))
  }));
  return { userId: id, role: payload.role || null, counts: { frames: frames.length, boards: boards.length }, frames, boards };
};

export const roomList = async () => {
  const data = await request('/user/room?action=list');
  const rooms = (data.rooms || []).filter(room => room.room_type === 'public').map(room => ({
    roomId: room.room_id ?? null,
    roomCode: room.room_code || null,
    roomType: room.room_type || null,
    roomTypeName: room.room_type === 'public' ? 'Public' : room.room_type === 'private' ? 'Private' : room.room_type || null,
    posterTitle: room.poster_title || null,
    posterImage: room.poster_image || null,
    posterType: room.poster_type || null,
    posterTypeName: typeName(room.poster_type),
    tmdbId: room.tmdb_id ?? null,
    seasonTitle: room.season_title || null,
    episodeTitle: room.episode_title || null,
    episodeExternal: room.episode_external ?? null,
    creatorName: room.creator_name || null,
    maxParticipants: room.max_participants ?? null,
    currentParticipants: room.current_participants ?? null,
    createdAt: room.created_at || null
  }));
  return { count: rooms.length, rooms };
};

const cleanChat = chat => chat ? {
  id: chat.id ?? null,
  userId: chat.user_id ?? null,
  name: chat.name || null,
  image: chat.image || null,
  message: chat.message || null,
  level: chat.level ?? null,
  verified: chat.verified ?? null,
  created: chat.created || null,
  createdRaw: chat.created_raw || null,
  totalReactions: chat.total_reactions ?? null,
  reactions: chat.reactions ?? null,
  parentChatId: chat.parent_chat_id ?? null,
  replyTo: chat.reply_to ? cleanChat(chat.reply_to) : null,
  isPinned: chat.is_pinned ?? null
} : null;

export const livechat = async (page = 1) => {
  const currentPage = pageOf(page);
  const data = await request(`/user/livechat?page=${currentPage}`);
  const messages = (data.data || []).map(cleanChat);
  const pagination = data.pagination || {};
  return {
    page: pagination.current_page ?? currentPage,
    perPage: pagination.per_page ?? messages.length,
    totalMessages: pagination.total_messages ?? null,
    totalPages: pagination.total_pages ?? null,
    hasMore: pagination.has_more ?? false,
    serverTime: data.server_time || null,
    count: messages.length,
    messages
  };
};

export const stickers = async () => {
  const data = await request('/action/stiker');
  const list = (data.data || []).map(sticker => ({
    id: sticker.id ?? null,
    name: sticker.name || null,
    fileUrl: sticker.file_url || null,
    category: sticker.category || null
  }));
  return { count: list.length, stickers: list };
};

export const bgCovers = async () => {
  const data = await request('/user/bgcovers');
  const covers = (data.covers || []).filter(cover => typeof cover === 'string');
  return { count: covers.length, covers };
};

export const account = () => gated('Account');
export const subscriptionStatus = () => gated('Subscription status');
export const subscriptionHistory = () => gated('Subscription history');
export const purchase = () => gated('Subscription purchase');
export const points = () => gated('Points');
export const learnUser = () => gated('Learn course and progress');
export const hangout = () => gated('Hangout');
export const premiumEarlyAccess = () => gated('Premium early access');
export const watchUnlock = () => gated('Watch unlock');
export const batch8 = () => unproven('Batch download lookup (batch8)');
export const clipSearch = () => gated('Clip search');
export const social = () => unproven('Social');
export const squadDetail = () => gated('Squad detail, members and chat');
export const roomJoin = () => gated('Room join, create and chat');
export const livechatSend = () => gated('Livechat send');
export const friends = () => gated('Friends and relationship lists');
export const userSearch = () => unproven('User search by name');
export const giveaway = () => unproven('Giveaway');
export const borderStore = () => gated('Border store');
export const comment = () => gated('Comment');
export const likeBookmark = () => gated('Like and bookmark');

export default {
  home, search, suggest, details, season, genre, genres, list, jadwal, actor, status, parseSpill, spill,
  stream, packages, flashSales, leaderboard, topBoard, topBoards, topBoardRewards, badges, remote,
  events, eventDetail, info, infoDetail, learnLanguages, profile, achievements, roomList, livechat,
  stickers, bgCovers, account, subscriptionStatus, subscriptionHistory, purchase, points, learnUser,
  hangout, premiumEarlyAccess, watchUnlock, batch8, clipSearch, social, squadDetail, roomJoin,
  livechatSend, friends, userSearch, giveaway, borderStore, comment, likeBookmark
};
