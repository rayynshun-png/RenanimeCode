const $ = (s, e = document) => e.querySelector(s);
const $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const enc = encodeURIComponent;
const img = u => (u ? `/api/image?url=${enc(u)}` : "");
const ic = (n, c = "") => `<svg class="ic ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const view = $("#view");

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

// ---------- favorit ----------
const FAV = "rena_fav";
const seriesIndex = new Map();
const readFav = () => store.get(FAV, []);
const isFav = slug => readFav().some(x => x.slug === slug);
function toggleFav(slug) {
  const list = readFav(), i = list.findIndex(x => x.slug === slug);
  if (i >= 0) { list.splice(i, 1); store.set(FAV, list); return false; }
  const s = seriesIndex.get(slug);
  if (!s) return null;
  list.unshift({ slug, title: s.title, poster: s.poster, type: s.type, label: s.label, rating: s.rating, at: Date.now() });
  store.set(FAV, list.slice(0, 300));
  return true;
}
const favIcon = slug => ic(isFav(slug) ? "heart-fill" : "heart");
const favRound = slug => `<button type="button" class="icon-btn ${isFav(slug) ? "fav-on" : ""}" data-fav="${esc(slug)}" aria-label="Favorit">${favIcon(slug)}</button>`;
const favWide = slug => `<button type="button" class="btn ghost lg ${isFav(slug) ? "fav-on" : ""}" data-fav="${esc(slug)}">${favIcon(slug)}<span class="lbl">${isFav(slug) ? "Favorit" : "Tambah favorit"}</span></button>`;
function syncFav(slug) {
  const on = isFav(slug);
  $$("[data-fav]").filter(el => el.dataset.fav === slug).forEach(el => {
    el.classList.toggle("fav-on", on);
    el.querySelector("use")?.setAttribute("href", on ? "#i-heart-fill" : "#i-heart");
    const l = el.querySelector(".lbl"); if (l) l.textContent = on ? "Favorit" : "Tambah favorit";
  });
}

function toast(m) {
  const t = $("#toast"); t.textContent = m; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2400);
}
async function api(path) {
  const r = await fetch(path, { signal: AbortSignal.timeout(90000) }).catch(e => { throw new Error(e.name === "TimeoutError" ? "Server terlalu lama merespons (timeout)" : e.message); });
  const j = await r.json().catch(() => null);
  if (!j || !j.status) throw new Error(j?.message || `HTTP ${r.status}`);
  return j.data;
}
const detailCache = new Map();
async function getDetail(slug) {
  if (!detailCache.has(slug)) detailCache.set(slug, await api(`/api/detail?slug=${enc(slug)}`));
  return detailCache.get(slug);
}

// ---------- riwayat & posisi tonton ----------
const HIST = "rena_hist", POS = "rena_pos";
const readHist = () => store.get(HIST, []);
const saveHist = e => store.set(HIST, [e, ...readHist().filter(x => x.slug !== e.slug)].slice(0, 60));
const readPos = () => store.get(POS, {});
const getPos = key => { const x = readPos()[key]; return x && typeof x === "object" ? x : x ? { t: x, d: 0 } : null; };
// riwayat bisa berisi anime/donghua (episode), film, dan drama: href & sub disimpan di entri
const histHref = x => x.href || `#/watch/${enc(x.slug)}/${enc(x.ep)}`;
const histSub = x => x.sub || `Episode ${x.ep}`;
const progOf = x => { const p = getPos(x.posKey || `${x.slug}|${x.ep}`); return p && p.d ? Math.min(100, Math.round(p.t / p.d * 100)) : 0; };

// ---------- komponen ----------
const posterImg = s => `<img loading="lazy" src="${esc(img(s.poster))}" data-original="${esc(s.poster || "")}" alt="${esc(s.title)}" onerror="if(this.dataset.original && this.src !== this.dataset.original){const u=this.dataset.original;this.dataset.original='';this.src=u;return;}this.closest('.poster, .schedule-poster, .detail-poster')?.classList.add('image-failed');this.removeAttribute('src')">`;
const cardImg = s => s.poster ? posterImg(s).replace("this.closest('.poster, .schedule-poster, .detail-poster')?.classList.add('image-failed');this.removeAttribute('src')", "const c=this.closest('.card');if(c){c.remove();return;}this.closest('.poster, .schedule-poster, .detail-poster')?.classList.add('image-failed');this.removeAttribute('src')") : "";
const card = (s, href, sub, pct) => !s.poster ? "" : (seriesIndex.has(s.slug) && s.type === undefined || seriesIndex.set(s.slug, s), `<a class="card" href="${href || (s.mediaType === "movie" ? `#/movie/${enc(s.id || s.detailId)}` : s.mediaType === "drama" ? `#/drama/${enc(s.id)}` : `#/anime/${enc(s.slug)}`)}"><div class="poster">${cardImg(s)}${s.label || s.type || s.status ? `<span class="badge">${esc(s.label || s.type || s.status)}</span>` : ""}${s.rating ? `<span class="rate">${ic("star")}${esc(s.rating)}</span>` : ""}<span class="hover">${ic("play")}</span>${pct ? `<div class="prog"><i style="width:${pct}%"></i></div>` : ""}</div><h3>${esc(s.title)}</h3>${sub || ""}</a>`);
const row = (title, list, more) => list?.length ? `<section class="sec"><div class="sec-head"><h2>${title}</h2>${more ? `<a href="${more}">Lihat semua${ic("chev-r")}</a>` : ""}</div><div class="rail">${list.map(s => card(s)).join("")}</div></section>` : "";
const page = html => `<div class="wrap page">${html}</div>`;
const spinner = (txt = "Memuat…") => `<div class="state loader"><div class="spin"><i></i><i></i><i></i><b></b></div><p>${txt}</p></div>`;
const loading = () => { view.innerHTML = spinner(); };
const pageFail = e => { view.innerHTML = page(`<div class="state">Gagal memuat: ${esc(e.message)}<br><br><button class="btn" onclick="route()">Coba lagi</button></div>`); };

// ---------- Spotlight: anime populer ----------
function buildSpotlight(items) {
  const list = (items || []).slice(0, 7);
  if (!list.length) return "";
  const slides = list.map((s, i) => {
    seriesIndex.set(s.slug, s);
    const meta = [
      s.rating ? `<span class="score">${ic("star")}${esc(s.rating)}</span>` : "",
      s.year ? `<span>${esc(s.year)}</span>` : "",
      s.type ? `<span class="pill">${esc(s.type)}</span>` : "",
      s.status ? `<span>${esc(s.status)}</span>` : ""
    ].filter(Boolean).join("");
    return `<article class="spot ${i ? "" : "on"}" aria-hidden="${i ? "true" : "false"}">
      <div class="spot-bg" style="background-image:url('${esc(img(s.banner || s.poster))}')"></div>
      <div class="spot-body">
        <span class="spot-rank">Populer #${i + 1}</span>
        <h1>${esc(s.title)}</h1>
        ${meta ? `<div class="spot-meta">${meta}</div>` : ""}
        ${s.synopsis ? `<p>${esc(s.synopsis)}</p>` : ""}
        <div class="spot-actions">
          <a class="btn lg" href="#/anime/${enc(s.slug)}">${ic("play")}Tonton</a>
          <a class="btn ghost lg" href="#/anime/${enc(s.slug)}">${ic("info")}Detail</a>
          ${favRound(s.slug)}
        </div>
      </div>
    </article>`;
  }).join("");
  const segs = list.map((_, i) => `<button type="button" class="${i ? "" : "on"}" data-go="${i}" aria-label="Slide ${i + 1}"><span></span></button>`).join("");
  return `<section class="spotlight" id="spotlight" aria-label="Anime populer">${slides}
    <div class="spot-prog">${segs}</div>
    <div class="spot-nav">
      <button type="button" class="icon-btn" data-step="-1" aria-label="Sebelumnya">${ic("chev-l")}</button>
      <button type="button" class="icon-btn" data-step="1" aria-label="Berikutnya">${ic("chev-r")}</button>
    </div>
  </section>`;
}
function initSpotlight() {
  const root = $("#spotlight");
  if (!root) return;
  const slides = $$(".spot", root), segs = $$(".spot-prog button", root), n = slides.length;
  if (n < 2) { $(".spot-prog", root).hidden = true; $(".spot-nav", root).hidden = true; return; }
  let i = 0;
  const go = to => {
    i = ((to % n) + n) % n;
    slides.forEach((s, k) => { s.classList.toggle("on", k === i); s.setAttribute("aria-hidden", k === i ? "false" : "true"); });
    segs.forEach((b, k) => {
      b.classList.remove("on", "done");
      if (k < i) b.classList.add("done");
      if (k === i) { void b.offsetWidth; b.classList.add("on"); }
    });
  };
  segs.forEach((b, k) => b.firstElementChild.addEventListener("animationend", () => { if (k === i) go(i + 1); }));
  root.addEventListener("click", e => {
    const g = e.target.closest("[data-go]"), s = e.target.closest("[data-step]");
    if (g) go(+g.dataset.go); else if (s) go(i + +s.dataset.step);
  });
  root.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") root.classList.add("hold"); });
  root.addEventListener("pointerleave", () => root.classList.remove("hold"));
  let x0 = null;
  root.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") x0 = e.clientX; });
  root.addEventListener("pointerup", e => {
    if (x0 == null) return;
    const dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
  });
  root.addEventListener("pointercancel", () => { x0 = null; });
}

// ---------- genre ----------
let genresCache = null;
async function getGenres() {
  if (genresCache) return genresCache;
  try { genresCache = await api("/api/genres"); } catch { genresCache = []; }
  return genresCache;
}
const genreBar = genres => genres?.length
  ? `<div class="genres">${genres.slice(0, 24).map(g => `<a class="genre-chip" href="#/list/genre/${enc(g.slug)}/1">${esc(g.name)}</a>`).join("")}</div>`
  : "";


// ---------- streak nonton ----------
// Menyala bila hari ini sudah menonton (>= 30 detik pemutaran). Lewat sehari tanpa nonton -> padam & reset ke 0.
const STREAK = "rena_streak";
const dayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (str, n) => { const [y, m, d] = str.split("-").map(Number); return dayStr(new Date(y, m - 1, d + n)); };
function streakState() {
  const s = store.get(STREAK, { count: 0, last: "", best: 0 }), today = dayStr();
  const lit = s.last === today;
  const alive = lit || s.last === addDays(today, -1);
  return { count: alive ? s.count || 0 : 0, lit, best: s.best || 0 };
}
function renderStreak(pop) {
  const b = $("#streakBtn"); if (!b) return;
  const st = streakState();
  b.classList.toggle("lit", st.lit); b.classList.toggle("off", !st.lit);
  $("#streakNum").textContent = st.count;
  if (pop) { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
}
let watchSec = 0;
function streakTick() {
  if (streakState().lit) return;
  if (++watchSec < 30) return;
  const s = store.get(STREAK, { count: 0, last: "", best: 0 }), today = dayStr();
  const count = s.last === addDays(today, -1) ? (s.count || 0) + 1 : 1;
  store.set(STREAK, { count, last: today, best: Math.max(s.best || 0, count) });
  watchSec = 0; renderStreak(true);
  toast(count > 1 ? `Streak ${count} hari! Pertahankan besok.` : "Streak dimulai! Nonton lagi besok.");
}
$("#streakBtn").onclick = () => {
  const st = streakState();
  toast(st.lit ? `Streak ${st.count} hari menyala. Rekor: ${st.best} hari.` : st.count ? `Streak ${st.count} hari akan padam. Nonton hari ini untuk lanjut!` : "Tonton anime hari ini untuk menyalakan streak.");
};
document.addEventListener("visibilitychange", () => { if (!document.hidden) renderStreak(); });
setInterval(renderStreak, 60000);
renderStreak();

// ---------- karakter populer (Jikan) ----------
async function loadCharacters() {
  const slot = $("#charSlot"); if (!slot) return;
  const head = '<div class="sec-head"><div><h2>Karakter Populer</h2><p class="sub">Karakter anime paling disukai penggemar</p></div></div>';
  slot.innerHTML = `<section class="sec chars">${head}<div class="char-rail">${'<span class="char"><span class="av skel"></span><span class="n">&nbsp;</span></span>'.repeat(7)}</div></section>`;
  let list;
  try { list = await api("/api/characters"); }
  catch (e) {
    if (!document.body.contains(slot)) return;
    slot.innerHTML = `<section class="sec chars">${head}<div class="state" style="padding:14px 0">Karakter gagal dimuat: ${esc(e.message)}<br><br><button class="btn" id="charRetry">Coba lagi</button></div></section>`;
    $("#charRetry").onclick = loadCharacters; return;
  }
  if (!list?.length || !document.body.contains(slot)) return;
  // gambar: lewat proxy dulu, lalu URL asli, terakhir inisial nama
  const fail = "if(this.dataset.o){const u=this.dataset.o;this.dataset.o='';this.src=u;return;}this.replaceWith(Object.assign(document.createElement('b'),{className:'ini',textContent:this.alt.trim().charAt(0).toUpperCase()}))";
  slot.innerHTML = `<section class="sec chars">${head}<div class="char-rail">${list.map((c, i) => `<button type="button" class="char" data-i="${i}"><span class="av"><img loading="lazy" src="${esc(img(c.image))}" data-o="${esc(c.image)}" alt="${esc(c.name)}" onerror="${fail}"></span><span class="n">${esc(c.name)}</span></button>`).join("")}</div></section>`;
  slot.querySelector(".char-rail").onclick = e => {
    const b = e.target.closest(".char"); if (!b || b.dataset.i === undefined) return;
    const c = list[+b.dataset.i]; if (!c) return;
    const sh = document.createElement("div"); sh.className = "csheet";
    sh.innerHTML = `<div class="box"><div class="big"><img src="${esc(img(c.image))}" onerror="if(this.src!==${JSON.stringify(c.image).replace(/"/g, "&quot;")})this.src=${JSON.stringify(c.image).replace(/"/g, "&quot;")}" alt="${esc(c.name)}"></div><h3>${esc(c.name)}</h3>${c.kanji ? `<div class="kj">${esc(c.kanji)}</div>` : ""}<div class="fav">${ic("heart-fill")}${Number(c.favorites).toLocaleString("id-ID")} favorit</div>${c.about ? `<p>${esc(c.about)}${c.about.length >= 420 ? "…" : ""}</p>` : ""}${c.url ? `<a class="btn" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Buka profil karakter</a>` : ""}</div>`;
    sh.onclick = ev => { if (ev.target === sh) sh.remove(); };
    document.body.appendChild(sh);
  };
}

// ---------- halaman ----------
async function home() {
  loading();
  const d = await api("/api/home");
  // spotlight = anime populer (trending); banner hanya cadangan bila trending kosong
  const popular = (d.trending?.length ? d.trending : d.banners) || [];
  const hero = buildSpotlight(popular);
  const hist = readHist().slice(0, 14);
  const cont = hist.length
    ? `<section class="sec"><div class="sec-head"><h2>Lanjut nonton</h2><a href="#/riwayat">Riwayat${ic("chev-r")}</a></div><div class="rail">${hist.map(x => card(x, histHref(x), `<small>${esc(histSub(x))}</small>`, progOf(x))).join("")}</div></section>`
    : "";
  view.innerHTML = hero + `<div class="wrap ${hero ? "pull" : "page"}">` +
    cont +
    row("Favoritmu", readFav().slice(0, 20), "#/favorit") +
    row("Sedang tren", d.trending, "#/list/trending/-/1") +
    row("Ongoing", d.ongoing, "#/list/ongoing/-/1") +
    `<div id="charSlot"></div>` +
    row("Donghua", d.donghua, "#/list/donghua/-/1") +
    `<div id="komikSlot"></div>` +
    row("Drama China", d.drama, "#/list/drama/-/1") +
    row("Movie", d.movies, "#/list/movie/-/1") +
    row("Rekomendasi", d.recommendations, "#/list/recommendation/-/1") +
    `</div>`;
  initSpotlight();
  loadCharacters();
  loadKomikRow();
}
async function loadKomikRow() {
  const slot = $("#komikSlot"); if (!slot) return;
  const hist = readKHist().slice(0, 12);
  const cont = hist.length ? `<section class="sec"><div class="sec-head"><h2>Lanjut baca</h2><a href="#/komik">Komik${ic("chev-r")}</a></div><div class="rail">${hist.map(x => kcard({ ...x, latest: "" }, `#/baca/${x.src}/${enc(x.slug)}/${enc(x.ch)}`, `<small>Ch. ${esc(x.chLabel || x.ch)}</small>`)).join("")}</div></section>` : "";
  try {
    const src = kSrcPref(), list = await api(`/api/komik/list?src=${src}&page=1&q=`);
    if (!list.length || !document.body.contains(slot)) return;
    slot.innerHTML = cont + `<section class="sec"><div class="sec-head"><h2>Komik terbaru</h2><a href="#/komik/${src}/1">Lihat semua${ic("chev-r")}</a></div><div class="rail">${list.slice(0, 16).map(s => kcard(s)).join("")}</div></section>`;
  } catch {}
}

async function movieView(id) {
  loading();
  const m = await api(`/api/movie-detail?id=${enc(id)}`);
  // Samakan dengan pencarian: bila judul ada di sumber anime, pakai halaman detail anime (streaming sudah jalan).
  try {
    const norm = t => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const found = (await api(`/api/list?kind=search&value=${enc(m.title)}&page=1`)) || [];
    const hit = found.find(x => norm(x.title) === norm(m.title)) || found.find(x => { const k = norm(x.title); return k && (k.includes(norm(m.title)) || norm(m.title).includes(k)); });
    if (hit && hit.slug) { seriesIndex.set(hit.slug, hit); location.replace(`#/anime/${enc(hit.slug)}`); return; }
  } catch {}
  document.title = `${m.title} — renanime`;
  const bg = img(m.banner || m.poster);
  const metaItems = [
    { label: "Tipe", val: "Movie" },
    m.year && { label: "Tahun", val: m.year }
  ].filter(Boolean);
  view.innerHTML = `
  <div class="detail-hero">
    <div class="detail-bg" style="background-image:url('${esc(bg)}')"></div>
    <div class="wrap detail-inner">
      <div class="detail-poster">${posterImg(m)}</div>
      <div class="detail-info">
        <h1>${esc(m.title)}</h1>
        ${m.rating ? `<div class="detail-score">${ic("star")}${esc(m.rating)}</div>` : ""}
        <div class="meta-grid">${metaItems.map(x => `<div class="meta-item"><label>${esc(x.label)}</label><span>${esc(x.val)}</span></div>`).join("")}</div>
        <p class="syn">${esc(m.synopsis) || "Sinopsis belum tersedia."}</p>
        <div class="detail-actions">
          <button type="button" class="btn lg" id="moviePlay">${ic("play")}Mulai nonton</button>
        </div>
      </div>
    </div>
  </div>
  <div class="wrap ep-block" id="movieWatch" hidden>
    <div class="player" id="moviePlayer"><div class="state">Menyiapkan streaming…</div></div>
    <div class="watch-row"><div class="servers" id="movieServers"></div></div>
  </div>`;
  const box = $("#moviePlayer");
  const startStream = async () => {
    $("#movieWatch").hidden = false;
    $("#movieWatch").scrollIntoView({ behavior: "smooth", block: "start" });
    box.innerHTML = '<div class="state">Menyiapkan streaming…</div>';
    try {
      const streamId = m.id || id;
      const data = await api(`/api/movie-stream?id=${enc(streamId)}`);
      const streams = (data.streams || []).map(x => ({ ...x, name: x.name || "Auto", host: "IDLIX" }));
      if (!streams.length) throw new Error("Stream film tidak tersedia");
      const servers = $("#movieServers");
      servers.innerHTML = streams.map((x, i) => `<button type="button" data-i="${i}" class="${i ? "" : "on"}">${esc(x.name)}</button>`).join("");
      const setActive = i => $$("#movieServers button").forEach((b, k) => b.classList.toggle("on", k === i));
      const start = pickStart(streams);
      setActive(start);
      mountPlayer(box, streams, { title: m.title, poster: m.poster, key: `movie|${streamId}`, index: start, resume: 0, onIndex: setActive });
      saveHist({ slug: `movie-${streamId}`, title: m.title, poster: m.poster, type: "Movie", label: "Movie", rating: m.rating, href: `#/movie/${enc(id)}`, sub: "Film", posKey: `movie|${streamId}`, at: Date.now() });
      servers.onclick = e => {
        const b = e.target.closest("button"); if (!b) return;
        const at = curPlayer ? curPlayer.time() : 0;
        mountPlayer(box, streams, { title: m.title, poster: m.poster, key: `movie|${streamId}`, index: +b.dataset.i, resume: at, onIndex: setActive });
      };
    } catch (e) {
      box.innerHTML = `<div class="state">Streaming film gagal dimuat: ${esc(e.message)}<br><br><button class="btn" id="movieRetry">Coba lagi</button></div>`;
      $("#movieRetry").onclick = startStream;
    }
  };
  $("#moviePlay").onclick = startStream;
}

// ---------- pemutar drama gaya TikTok (scroll vertikal, 1 episode per layar) ----------
let reelState = null;
window.__reelClose = fromPop => closeReel(fromPop);
function closeReel(fromPop) {
  const r = reelState; if (!r) return;
  reelState = null; r.markDead?.();
  clearInterval(r.tick); r.io.disconnect();
  document.removeEventListener("keydown", r.onKey);
  for (const [i, rec] of r.vids) { r.savePos(i); try { rec.video.pause(); rec.video.removeAttribute("src"); rec.video.load(); } catch {} }
  r.el.remove(); r.sheet?.remove();
  document.body.classList.remove("noscroll");
  r.onClose?.(r.cur);
}
addEventListener("popstate", () => { if (reelState) closeReel(true); });

function openReel(o) {
  closeReel(true);
  destroyPlayer();
  const { id, title, eps } = o;
  const el = document.createElement("div"); el.className = "reel";
  el.innerHTML = `<div class="reel-feed">${eps.map((e, i) => `<section class="reel-slide" data-i="${i}">
      <div class="reel-media"></div>
      <div class="reel-spin" hidden></div><div class="reel-pp" hidden>${ic("play")}</div>
      <div class="reel-info"><h3>${esc(title)}</h3><p>Episode ${esc(e.number)} / ${eps.length}</p></div>
      <div class="reel-bar"><i></i></div></section>`).join("")}</div>
    <button type="button" class="reel-btn reel-back" aria-label="Tutup">${ic("arrow-l")}</button>
    <div class="reel-rail">
      <button type="button" class="reel-btn" id="reelMute" aria-label="Suara"></button>
      <button type="button" class="reel-btn" id="reelList" aria-label="Daftar episode">${ic("film")}</button>
    </div>`;
  document.body.appendChild(el); document.body.classList.add("noscroll");
  history.pushState({ reel: true }, "");
  const feed = $(".reel-feed", el), slides = $$(".reel-slide", el);
  const vids = new Map();
  let muted = store.get("rena_reel_mute", false), cur = -1, dead = false;
  const muteBtn = $("#reelMute", el);
  const setMuteUI = () => { muteBtn.innerHTML = ic(muted ? "mute" : "vol"); };
  setMuteUI();
  const keyOf = i => `drama|${id}|${eps[i].number}`;
  const savePos = i => {
    const rec = vids.get(i); if (!rec) return;
    const v = rec.video, t = v.currentTime, d = v.duration; if (!d || !isFinite(d)) return;
    const p = readPos(), k = keyOf(i);
    if (t < 15 || t > d - 10) delete p[k]; else p[k] = { t: Math.floor(t), d: Math.floor(d) };
    store.set(POS, p);
  };
  const play = i => {
    const rec = vids.get(i); if (!rec || cur !== i || rec.userPaused) return;
    rec.video.muted = muted;
    const pr = rec.video.play();
    if (pr?.catch) pr.catch(() => { if (!muted) { muted = true; setMuteUI(); rec.video.muted = true; rec.video.play().catch(() => {}); } });
  };
  const gotoNext = i => {
    for (let k = i + 1; k < eps.length; k++) if (!eps[k].locked) { slides[k].scrollIntoView({ behavior: "smooth" }); return; }
  };
  const ensure = async (i, preload) => {
    const e = eps[i]; if (!e) return;
    const slide = slides[i], media = $(".reel-media", slide);
    if (e.locked) { media.innerHTML = '<div class="reel-msg">Episode ini terkunci.</div>'; return; }
    if (vids.has(i)) { if (!preload) play(i); return; }
    const video = document.createElement("video");
    video.playsInline = true; video.setAttribute("playsinline", ""); video.preload = preload ? "metadata" : "auto"; video.muted = muted;
    const rec = { video, userPaused: false };
    vids.set(i, rec);
    media.innerHTML = ""; media.appendChild(video);
    const spin = $(".reel-spin", slide), pp = $(".reel-pp", slide), bar = $(".reel-bar i", slide);
    spin.hidden = false;
    video.addEventListener("loadedmetadata", () => {
      if (video.videoWidth && video.videoHeight / video.videoWidth > 1.5) video.classList.add("fill");
      const t = getPos(keyOf(i))?.t; if (t) video.currentTime = t;
    });
    video.addEventListener("canplay", () => { spin.hidden = true; if (cur === i) play(i); });
    video.addEventListener("waiting", () => { if (cur === i) spin.hidden = false; });
    video.addEventListener("playing", () => { spin.hidden = true; pp.hidden = true; });
    video.addEventListener("pause", () => { if (cur === i) { pp.hidden = !rec.userPaused; savePos(i); } });
    video.addEventListener("timeupdate", () => { if (video.duration) bar.style.width = `${video.currentTime / video.duration * 100}%`; });
    video.addEventListener("ended", () => { delete rec.userPaused; const p = readPos(); delete p[keyOf(i)]; store.set(POS, p); gotoNext(i); });
    video.addEventListener("error", () => { spin.hidden = true; media.innerHTML = `<div class="reel-msg">Video gagal diputar.<br><button class="btn" data-retry="${i}">Coba lagi</button></div>`; vids.delete(i); });
    try {
      const data = await api(`/api/drama-stream?id=${enc(e.id)}`);
      if (dead || vids.get(i) !== rec) return;
      const streams = data.streams || []; if (!streams.length) throw new Error("Stream tidak tersedia");
      const st = streams[pickStart(streams)] || streams[0];
      video.src = `/api/video?url=${enc(st.url)}`;
    } catch (err) {
      if (dead || vids.get(i) !== rec) return;
      vids.delete(i); spin.hidden = true;
      media.innerHTML = `<div class="reel-msg">Gagal memuat: ${esc(err.message)}<br><button class="btn" data-retry="${i}">Coba lagi</button></div>`;
    }
  };
  const activate = i => {
    if (i === cur) return;
    if (cur >= 0) savePos(cur);
    cur = i;
    try { o.onWatch?.(i); } catch {}
    for (const [k, rec] of vids) if (k !== i) rec.video.pause();
    ensure(i, false); ensure(i + 1, true);
    for (const [k, rec] of [...vids]) if (Math.abs(k - i) > 2) { savePos(k); try { rec.video.pause(); rec.video.removeAttribute("src"); rec.video.load(); } catch {} rec.video.remove(); vids.delete(k); }
    if (reelState) reelState.cur = i;
  };
  const io = new IntersectionObserver(ents => { for (const en of ents) if (en.isIntersecting) activate(+en.target.dataset.i); }, { root: feed, threshold: 0.65 });
  slides.forEach(sl => io.observe(sl));

  feed.addEventListener("click", e => {
    const r = e.target.closest("[data-retry]");
    if (r) { ensure(+r.dataset.retry, false); return; }
    const bar = e.target.closest(".reel-bar");
    const rec = vids.get(cur); if (!rec) return;
    if (bar) { const rc = bar.getBoundingClientRect(); if (rec.video.duration) rec.video.currentTime = (e.clientX - rc.left) / rc.width * rec.video.duration; return; }
    if (!e.target.closest(".reel-slide")) return;
    if (rec.video.paused) { rec.userPaused = false; play(cur); } else { rec.userPaused = true; rec.video.pause(); }
  });
  muteBtn.onclick = () => { muted = !muted; store.set("rena_reel_mute", muted); setMuteUI(); const rec = vids.get(cur); if (rec) rec.video.muted = muted; };
  $(".reel-back", el).onclick = () => history.back();
  $("#reelList", el).onclick = () => {
    const sh = document.createElement("div"); sh.className = "csheet";
    sh.innerHTML = `<div class="box"><h3 style="margin-bottom:14px">${esc(title)}</h3><div class="eps" style="justify-content:center">${eps.map((e, i) => `<a data-i="${i}" class="${e.locked ? "off" : i === cur ? "on" : ""}">${esc(e.number)}</a>`).join("")}</div></div>`;
    sh.onclick = ev => {
      const a = ev.target.closest("a[data-i]");
      if (a) { const i = +a.dataset.i; if (eps[i].locked) return toast("Episode ini terkunci."); slides[i].scrollIntoView(); sh.remove(); }
      else if (ev.target === sh) sh.remove();
    };
    el.appendChild(sh); reelState.sheet = sh;
  };
  const onKey = e => {
    if (e.key === "Escape") history.back();
    else if (e.key === "ArrowDown" || e.key === "j") { e.preventDefault(); slides[Math.min(eps.length - 1, cur + 1)]?.scrollIntoView({ behavior: "smooth" }); }
    else if (e.key === "ArrowUp" || e.key === "k") { e.preventDefault(); slides[Math.max(0, cur - 1)]?.scrollIntoView({ behavior: "smooth" }); }
    else if (e.key === " ") { e.preventDefault(); const rec = vids.get(cur); if (rec) { if (rec.video.paused) { rec.userPaused = false; play(cur); } else { rec.userPaused = true; rec.video.pause(); } } }
    else if (e.key === "m") muteBtn.click();
  };
  document.addEventListener("keydown", onKey);
  const tick = setInterval(() => { const rec = vids.get(cur); if (rec && !rec.video.paused && rec.video.readyState > 2) streakTick(); }, 1000);
  reelState = { el, io, vids, tick, onKey, savePos, cur: -1, onClose: o.onClose, sheet: null };
  reelState.markDead = () => { dead = true; };
  slides[o.start]?.scrollIntoView();
  activate(o.start);
}

async function dramaView(id) {
  loading();
  const d = await api(`/api/drama-detail?id=${enc(id)}`);
  const m = { ...(seriesIndex.get(`drama-${id}`) || {}), ...(d.collection || {}) };
  const title = m.title || "Drama China", eps = d.episodes || [];
  const playable = eps.filter(e => !e.locked);
  document.title = `${title} — renanime`;
  const bg = img(m.banner || m.poster);
  const chips = (m.genres || []).map(g => `<span>${esc(g)}</span>`).join("");
  const metaItems = [
    { label: "Tipe", val: "Drama China" },
    { label: "Episode", val: String(m.episodeCount || eps.length) },
    m.views && { label: "Ditonton", val: Number(m.views).toLocaleString("id-ID") },
    m.status && { label: "Status", val: m.status }
  ].filter(Boolean);
  view.innerHTML = `
  <div class="detail-hero">
    <div class="detail-bg" style="background-image:url('${esc(bg)}')"></div>
    <div class="wrap detail-inner">
      <div class="detail-poster">${posterImg({ ...m, title })}</div>
      <div class="detail-info">
        <h1>${esc(title)}</h1>
        ${chips ? `<div class="chips">${chips}</div>` : ""}
        <div class="meta-grid">${metaItems.map(x => `<div class="meta-item"><label>${esc(x.label)}</label><span>${esc(x.val)}</span></div>`).join("")}</div>
        <div class="detail-actions">
          ${playable.length ? `<button type="button" class="btn lg" id="dramaPlay">${ic("play")}Mulai nonton</button>` : '<span class="state" style="padding:0">Belum ada episode yang bisa ditonton.</span>'}
        </div>
      </div>
    </div>
  </div>
  <div class="wrap ep-block">
    <h2 class="t">Episode (${eps.length})</h2>
    <div class="eps" id="dramaEps">${eps.map((e, i) => `<a data-i="${i}" class="${e.locked ? "off" : ""}" title="${e.locked ? "Episode terkunci" : ""}">${esc(e.number)}</a>`).join("")}</div>
  </div>`;
  const start = i => {
    if (eps[i]?.locked) return toast("Episode ini terkunci.");
    openReel({ id, title, eps, start: i, onWatch: k => saveHist({ slug: `drama-${id}`, title, poster: m.poster, type: "Drama China", label: "Drama", href: `#/drama/${enc(id)}`, sub: `Episode ${eps[k]?.number ?? k + 1}`, at: Date.now() }), onClose: c => { $$("#dramaEps a").forEach((a, k) => a.classList.toggle("on", k === c)); } });
  };
  $("#dramaEps").onclick = ev => { const a = ev.target.closest("a[data-i]"); if (a) start(+a.dataset.i); };
  const pb = $("#dramaPlay"); if (pb) pb.onclick = () => start(eps.findIndex(e => !e.locked));
}

const WEEKDAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const dayKey = value => {
  const v = String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return WEEKDAYS.find(d => v.includes(d.toLowerCase())) || WEEKDAYS.find(d => v.startsWith(d.slice(0, 3).toLowerCase())) || "";
};
let scheduleCache = null;
async function scheduleView(selected = WEEKDAYS[(new Date().getDay() + 6) % 7]) {
  loading();
  if (!scheduleCache) scheduleCache = await api("/api/schedule");
  const items = scheduleCache || [];
  const chosen = WEEKDAYS.includes(selected) ? selected : WEEKDAYS[0];
  const filtered = items.filter(s => dayKey(s.airingDay) === chosen);
  const tabs = WEEKDAYS.map(d => `<button type="button" class="schedule-day ${d === chosen ? "on" : ""}" data-schedule-day="${d}"><span>${d.slice(0,3)}</span><b>${d}</b></button>`).join("");
  const cards = filtered.length
    ? `<div class="schedule-grid">${filtered.map(s => { seriesIndex.set(s.slug, s); return `<a class="schedule-card" href="#/anime/${enc(s.slug)}"><div class="schedule-poster">${posterImg(s)}</div><div class="schedule-info"><span class="schedule-time">${esc(s.airingDay || chosen)}</span><h3>${esc(s.title)}</h3><p>${esc(s.type || s.status || "Anime")}${s.rating ? ` · ★ ${esc(s.rating)}` : ""}</p><span class="schedule-link">Lihat detail ${ic("chev-r")}</span></div></a>`; }).join("")}</div>`
    : `<div class="schedule-empty"><div class="schedule-empty-icon">${ic("calendar")}</div><h3>Belum ada jadwal untuk ${chosen}</h3><p>Data hari tayang belum tersedia dari sumber anime. Jadwal akan muncul otomatis jika informasi hari tayang disediakan scraper.</p><a class="btn ghost" href="#/list/ongoing/-/1">Lihat semua anime ongoing</a></div>`;
  view.innerHTML = page(`<div class="schedule-heading"><span class="eyebrow">RENA WEEKLY</span><h1>Jadwal <em>Anime</em></h1><p>Pantau anime yang tayang setiap hari.</p></div><div class="schedule-week">${tabs}</div><div class="schedule-results"><div class="sec-head"><h2>${chosen}</h2><span>${filtered.length} anime</span></div>${cards}</div>`);
}



const KIND_TITLE = { trending: "Sedang tren", ongoing: "Ongoing", movie: "Movie", donghua: "Donghua", drama: "Drama China", recommendation: "Rekomendasi" };
async function listView(kind, value, pg, titleOverride) {
  loading();
  const v = value === "-" ? "" : value;
  const items = await api(`/api/list?kind=${enc(kind)}&value=${enc(v)}&page=${pg}`);
  const base = kind === "search" ? `#/search/${enc(v)}` : `#/list/${kind}/${enc(value)}`;
  const title = titleOverride || (kind === "genre" ? `Genre: ${esc(v)}` : KIND_TITLE[kind] || kind);
  const kinds = KIND_TITLE[kind] ? `<div class="kinds">${Object.entries(KIND_TITLE).map(([k, t]) => `<a class="genre-chip ${k === kind ? "on" : ""}" href="#/list/${k}/-/1">${t}</a>`).join("")}</div>` : "";
  view.innerHTML = page(`<h2 class="t" style="margin-bottom:14px">${title}</h2>` + kinds +
    (items.length ? `<div class="grid">${items.map(s => card(s)).join("")}</div>` : '<div class="state">Tidak ada hasil.</div>') +
    `<div class="pager"><a class="btn ghost" aria-disabled="${pg <= 1}" href="${base}/${pg - 1}" aria-label="Sebelumnya">${ic("chev-l")}</a><b>${pg}</b><a class="btn ghost" aria-disabled="${items.length < 24}" href="${base}/${pg + 1}" aria-label="Berikutnya">${ic("chev-r")}</a></div>`);
}

async function animeView(slug) {
  loading();
  const { series: s, episodes: eps } = await getDetail(slug);
  seriesIndex.set(slug, { ...s, slug, label: seriesIndex.get(slug)?.label || s.label });
  const last = readHist().find(x => x.slug === slug);
  const playable = eps.filter(e => e.streams.length);
  const start = last?.ep || playable[0]?.episode;
  document.title = `${s.title} — renanime`;
  const bg = img(s.banner || s.poster);
  const genres = (s.genres || []).map(g => `<a href="#/list/genre/${enc(g.toLowerCase().replace(/ /g, "-"))}/1">${esc(g)}</a>`).join("");
  const metaItems = [
    s.type && { label: "Tipe", val: s.type },
    s.status && { label: "Status", val: s.status },
    s.year && { label: "Tahun", val: s.year },
    s.studio && { label: "Studio", val: s.studio },
    eps.length && { label: "Episode", val: String(eps.length) }
  ].filter(Boolean);
  view.innerHTML = `
  <div class="detail-hero">
    <div class="detail-bg" style="background-image:url('${esc(bg)}')"></div>
    <div class="wrap detail-inner">
      <div class="detail-poster">${posterImg(s)}</div>
      <div class="detail-info">
        <h1>${esc(s.title)}</h1>
        ${s.rating ? `<div class="detail-score">${ic("star")}${esc(s.rating)}</div>` : ""}
        ${genres ? `<div class="chips">${genres}</div>` : ""}
        <div class="meta-grid">${metaItems.map(m => `<div class="meta-item"><label>${esc(m.label)}</label><span>${esc(m.val)}</span></div>`).join("")}</div>
        <p class="syn">${esc(s.synopsis) || "Sinopsis belum tersedia."}</p>
        <div class="detail-actions">
          ${start
            ? `<a class="btn lg" href="#/watch/${enc(slug)}/${enc(start)}">${ic("play")}${last ? "Lanjut Eps " + esc(start) : "Mulai nonton"}</a>`
            : '<span class="state" style="padding:0">Belum ada episode yang bisa ditonton.</span>'}
          ${favWide(slug)}
        </div>
      </div>
    </div>
  </div>
  <div class="wrap ep-block"><h2 class="t">Episode (${eps.length})</h2><div class="eps">${eps.map(e =>
    `<a class="${e.streams.length ? (e.episode === start ? "on" : "") : "off"}" href="#/watch/${enc(slug)}/${enc(e.episode)}">${esc(e.episode)}</a>`
  ).join("")}</div></div>`;
}

// =====================================================================
//  PEMUTAR VIDEO KUSTOM
// =====================================================================
const fmt = t => {
  if (!isFinite(t)) return "0:00";
  t = Math.max(0, Math.floor(t));
  const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : m) + ":" + String(s).padStart(2, "0");
};
const loadHls = () => window.Hls ? Promise.resolve() : new Promise((ok, no) => {
  const s = document.createElement("script");
  s.src = "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js"; s.onload = ok; s.onerror = no;
  document.head.appendChild(s);
});
const kindCache = new Map();
async function kindOf(url, ref = "") {
  const key = `${url}|${ref}`;
  if (!kindCache.has(key)) {
    let k = "embed";
    try { k = await api(`/api/kind?url=${enc(url)}${ref ? `&ref=${enc(ref)}` : ""}`); } catch {}
    kindCache.set(key, k);
  }
  return kindCache.get(key);
}
const getQPref = () => +store.get("rena_q", 0) || 0;
const setQPref = h => store.set("rena_q", h);
// stream awal: sesuai kualitas favorit, atau yang tertinggi
function pickStart(streams) {
  const pref = getQPref();
  if (!pref) return 0;
  const exact = streams.findIndex(s => s.reso === pref);
  if (exact >= 0) return exact;
  const below = streams.findIndex(s => s.reso && s.reso <= pref);
  return below >= 0 ? below : 0;
}

function createPlayer(box, o) {
  const S = o.streams;
  let idx = 0, hls = null, levels = [], lvl = -1, tok = 0, dead = false;
  let panel = "main", menuOpen = false, dragging = false, netRetry = 0;
  let hideT, saveT, tapT, streakT, lastTap = 0;

  box.innerHTML = `<div class="vp paused" tabindex="0">
    <video playsinline preload="metadata" disableremoteplayback></video>
    <div class="vp-tap"></div>
    <div class="vp-spin" hidden></div>
    <div class="vp-flash l"><span></span></div><div class="vp-flash r"><span></span></div>
    <div class="vp-ui">
      <div class="vp-top"><span class="vp-title">${esc(o.title)}</span></div>
      <button type="button" class="vp-big" data-a="play" aria-label="Putar">${ic("play")}</button>
      <div class="vp-bot">
        <div class="vp-seek" role="slider" aria-label="Posisi video"><i class="buf"></i><i class="fill"></i><i class="knob"></i><b class="tip">0:00</b></div>
        <div class="vp-row">
          <button type="button" class="vb" data-a="play" aria-label="Putar atau jeda">${ic("play")}</button>
          <button type="button" class="vb hide-s" data-a="b10" aria-label="Mundur 10 detik">${ic("back10")}</button>
          <button type="button" class="vb hide-s" data-a="f10" aria-label="Maju 10 detik">${ic("fwd10")}</button>
          ${o.hasNext ? `<button type="button" class="vb" data-a="next" aria-label="Episode berikutnya">${ic("next")}</button>` : ""}
          <div class="vol"><button type="button" class="vb" data-a="mute" aria-label="Bisukan">${ic("vol")}</button><input class="vr" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume"></div>
          <span class="vp-time"><b>0:00</b><u>/</u><span>0:00</span></span>
          <span class="grow"></span>
          <button type="button" class="vb q" data-a="set" aria-label="Pengaturan kualitas dan kecepatan">${ic("tune")}<span class="ql">Auto</span></button>
          <button type="button" class="vb" data-a="pip" aria-label="Picture in picture" hidden>${ic("pip")}</button>
          <button type="button" class="vb" data-a="fs" aria-label="Layar penuh">${ic("fs")}</button>
        </div>
      </div>
    </div>
    <div class="vp-menu" hidden></div>
    <div class="vp-end" hidden>
      <button type="button" class="btn ghost" data-a="replay">${ic("replay")}Putar ulang</button>
      ${o.hasNext ? `<button type="button" class="btn" data-a="next">${ic("next")}Episode berikutnya</button>` : ""}
    </div>
    <div class="vp-err" hidden><p>Video gagal diputar.</p><div>
      <button type="button" class="btn" data-a="retry">Coba lagi</button>
      <button type="button" class="btn ghost" data-a="embed">Pemutar bawaan</button></div></div>
  </div>`;

  const vp = $(".vp", box), v = $("video", vp), tap = $(".vp-tap", vp), spinEl = $(".vp-spin", vp);
  const seek = $(".vp-seek", vp), bufEl = $(".buf", seek), fillEl = $(".fill", seek), knob = $(".knob", seek), tip = $(".tip", seek);
  const tCur = $(".vp-time b", vp), tDur = $(".vp-time span", vp);
  const vr = $(".vr", vp), menu = $(".vp-menu", vp), endEl = $(".vp-end", vp), errEl = $(".vp-err", vp);
  const qLbl = $(".ql", vp);

  // ----- util UI -----
  const spin = on => { spinEl.hidden = !on; };
  const setUI = (el, t) => { el.style.width = t + "%"; };
  const showUI = () => {
    vp.classList.remove("idle");
    clearTimeout(hideT);
    if (!v.paused && !menuOpen && !dragging) hideT = setTimeout(() => vp.classList.add("idle"), 3000);
  };
  const flash = (side, txt) => {
    const f = $(".vp-flash." + side, vp);
    f.firstElementChild.textContent = txt;
    f.classList.remove("go"); void f.offsetWidth; f.classList.add("go");
  };
  const setPlayIcon = paused => {
    vp.classList.toggle("paused", paused);
    $$('[data-a="play"] use', vp).forEach(u => u.setAttribute("href", paused ? "#i-play" : "#i-pause"));
  };
  const setProgress = t => {
    const d = v.duration || 0, p = d ? Math.min(100, t / d * 100) : 0;
    setUI(fillEl, p); knob.style.left = p + "%"; tCur.textContent = fmt(t);
    seek.setAttribute("aria-valuenow", Math.floor(t)); seek.setAttribute("aria-valuemax", Math.floor(d));
  };
  const setVolUI = () => {
    const m = v.muted || v.volume === 0;
    $('[data-a="mute"] use', vp).setAttribute("href", m ? "#i-mute" : "#i-vol");
    vr.value = m ? 0 : v.volume; vr.style.setProperty("--p", (vr.value * 100) + "%");
  };
  const qLabel = () => levels.length > 1 ? (lvl < 0 ? "Auto" : (levels.find(l => l.k === lvl)?.h || "") + "p") : (S[idx].reso ? S[idx].reso + "p" : "Auto");
  const updateQ = () => { qLbl.textContent = qLabel(); };

  // ----- aksi -----
  const togglePlay = () => { if (v.paused || v.ended) v.play().catch(() => {}); else v.pause(); };
  const seekBy = d => {
    if (!isFinite(v.duration)) return;
    v.currentTime = Math.min(Math.max(0, v.currentTime + d), v.duration);
    flash(d < 0 ? "l" : "r", `${d < 0 ? "−" : "+"}${Math.abs(d)} dtk`); showUI();
  };
  const toggleMute = () => { v.muted = !v.muted; if (!v.muted && v.volume === 0) v.volume = .5; };
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  async function toggleFs() {
    if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const req = vp.requestFullscreen || vp.webkitRequestFullscreen;
    if (req) {
      try { await req.call(vp); try { await screen.orientation?.lock?.("landscape"); } catch {} } catch {}
    } else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
  }
  const onFs = () => {
    const on = !!fsEl() && fsEl() === vp;
    $('[data-a="fs"] use', vp).setAttribute("href", on ? "#i-fsx" : "#i-fs");
    if (!on) { try { screen.orientation?.unlock?.(); } catch {} }
    showUI();
  };
  const togglePip = async () => {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch {}
  };
  if (document.pictureInPictureEnabled && v.requestPictureInPicture) $('[data-a="pip"]', vp).hidden = false;

  // ----- menu pengaturan -----
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  function qItems() {
    if (levels.length > 1) {
      return [
        { label: "Auto", on: lvl < 0, run() { lvl = -1; hls.currentLevel = -1; setQPref(0); } },
        ...levels.map(l => ({ label: l.h + "p", on: lvl === l.k, run() { lvl = l.k; hls.currentLevel = l.k; setQPref(l.h); } }))
      ];
    }
    const resos = [...new Set(S.map(s => s.reso).filter(Boolean))].sort((a, b) => b - a);
    if (!resos.length) return [{ label: "Auto", on: true, run() {} }];
    return resos.map(r => ({
      label: r + "p", on: S[idx].reso === r,
      run() {
        let j = S.findIndex(s => s.reso === r && s.host === S[idx].host);
        if (j < 0) j = S.findIndex(s => s.reso === r);
        setQPref(r);
        if (j !== idx) load(j, v.currentTime, !v.paused);
      }
    }));
  }
  function renderMenu() {
    const head = t => `<button type="button" class="mh" data-go="main">${ic("chev-l")}${t}</button>`;
    const item = (i, label, on) => `<button type="button" class="mi ${on ? "on" : ""}" data-pick="${i}">${ic("check", "tick")}<span>${esc(label)}</span></button>`;
    if (panel === "quality") {
      menu.innerHTML = head("Kualitas") + qItems().map((q, i) => item(i, q.label, q.on)).join("");
    } else if (panel === "speed") {
      menu.innerHTML = head("Kecepatan") + SPEEDS.map((s, i) => item(i, s === 1 ? "Normal" : s + "x", v.playbackRate === s)).join("");
    } else if (panel === "server") {
      menu.innerHTML = head("Server") + S.map((s, i) => item(i, s.name, i === idx)).join("");
    } else {
      menu.innerHTML =
        `<button type="button" class="mi" data-go="quality"><span>Kualitas</span><em>${esc(qLabel())}</em>${ic("chev-r")}</button>` +
        `<button type="button" class="mi" data-go="speed"><span>Kecepatan</span><em>${v.playbackRate === 1 ? "Normal" : v.playbackRate + "x"}</em>${ic("chev-r")}</button>` +
        (S.length > 1 ? `<button type="button" class="mi" data-go="server"><span>Server</span><em>${esc(S[idx].name || "")}</em>${ic("chev-r")}</button>` : "");
    }
  }
  const openMenu = () => { menuOpen = true; panel = "main"; renderMenu(); menu.hidden = false; showUI(); };
  const closeMenu = () => { menuOpen = false; menu.hidden = true; showUI(); };
  menu.addEventListener("click", e => {
    e.stopPropagation();
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.go) { panel = b.dataset.go; renderMenu(); return; }
    if (b.dataset.pick != null) {
      const i = +b.dataset.pick;
      if (panel === "quality") qItems()[i].run();
      else if (panel === "speed") v.playbackRate = SPEEDS[i];
      else if (panel === "server") { if (i !== idx) load(i, v.currentTime, !v.paused); }
      updateQ(); closeMenu();
    }
  });

  // ----- klik / ketuk -----
  vp.addEventListener("click", e => {
    const b = e.target.closest("[data-a]"); if (!b || menu.contains(b)) return;
    e.stopPropagation();
    ({
      play: togglePlay, b10: () => seekBy(-10), f10: () => seekBy(10),
      next: () => o.goNext?.(), mute: toggleMute,
      set: () => (menuOpen ? closeMenu() : openMenu()),
      pip: togglePip, fs: toggleFs,
      replay: () => { v.currentTime = 0; v.play().catch(() => {}); },
      retry: () => load(idx, v.currentTime || 0, true),
      embed: () => o.onEmbed(idx)
    }[b.dataset.a])?.();
  });
  tap.addEventListener("pointerup", e => {
    if (e.button > 0) return;
    if (menuOpen) { closeMenu(); return; }
    const r = tap.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, now = Date.now();
    clearTimeout(tapT);
    if (e.pointerType === "mouse") {
      if (now - lastTap < 300) { lastTap = 0; toggleFs(); return; }
      lastTap = now; tapT = setTimeout(togglePlay, 260); return;
    }
    if (now - lastTap < 300 && (x < .38 || x > .62)) { lastTap = now; seekBy(x < .5 ? -10 : 10); return; }
    lastTap = now;
    tapT = setTimeout(() => {
      if (vp.classList.contains("idle") || v.paused) showUI();
      else { clearTimeout(hideT); vp.classList.add("idle"); }
    }, 260);
  });
  vp.addEventListener("pointermove", e => { if (e.pointerType === "mouse") showUI(); });
  vp.addEventListener("pointerleave", e => { if (e.pointerType === "mouse" && !v.paused && !menuOpen) hideT = setTimeout(() => vp.classList.add("idle"), 700); });

  // ----- seek bar -----
  const posOf = e => {
    const r = seek.getBoundingClientRect(), p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    return { p, t: p * (v.duration || 0) };
  };
  seek.addEventListener("pointerdown", e => {
    dragging = true; seek.classList.add("drag"); seek.setPointerCapture(e.pointerId);
    const { p, t } = posOf(e); tip.style.left = p * 100 + "%"; tip.textContent = fmt(t); setProgress(t);
  });
  seek.addEventListener("pointermove", e => {
    const { p, t } = posOf(e); tip.style.left = p * 100 + "%"; tip.textContent = fmt(t);
    if (dragging) setProgress(t);
  });
  const endDrag = e => {
    if (!dragging) return;
    dragging = false; seek.classList.remove("drag");
    if (isFinite(v.duration)) v.currentTime = posOf(e).t;
    showUI();
  };
  seek.addEventListener("pointerup", endDrag);
  seek.addEventListener("pointercancel", () => { dragging = false; seek.classList.remove("drag"); });

  vr.addEventListener("input", () => { v.volume = +vr.value; v.muted = v.volume === 0; store.set("rena_vol", v.volume); });

  // ----- event video -----
  v.addEventListener("play", () => { setPlayIcon(false); endEl.hidden = true; showUI(); });
  v.addEventListener("pause", () => { setPlayIcon(true); showUI(); savePos(); });
  v.addEventListener("playing", () => spin(false));
  v.addEventListener("waiting", () => spin(true));
  v.addEventListener("seeking", () => spin(true));
  v.addEventListener("seeked", () => spin(false));
  v.addEventListener("canplay", () => spin(false));
  v.addEventListener("timeupdate", () => { if (!dragging) setProgress(v.currentTime); });
  v.addEventListener("durationchange", () => { tDur.textContent = fmt(v.duration); });
  v.addEventListener("progress", () => {
    const d = v.duration, b = v.buffered;
    if (!d || !b.length) return;
    let end = 0;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= v.currentTime + .5 && b.end(i) >= end) end = b.end(i);
    setUI(bufEl, Math.min(100, end / d * 100));
  });
  v.addEventListener("volumechange", setVolUI);
  v.addEventListener("ratechange", () => { if (menuOpen) renderMenu(); });
  v.addEventListener("ended", () => { endEl.hidden = false; vp.classList.remove("idle"); savePos(); });
  document.addEventListener("fullscreenchange", onFs);
  document.addEventListener("webkitfullscreenchange", onFs);

  // ----- keyboard -----
  const onKey = e => {
    const t = e.target;
    if (t?.tagName === "INPUT" && /text|search/.test(t.type)) return;
    if (t?.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const map = {
      " ": togglePlay, k: togglePlay, j: () => seekBy(-10), l: () => seekBy(10),
      arrowleft: () => seekBy(-5), arrowright: () => seekBy(5),
      arrowup: () => { v.muted = false; v.volume = Math.min(1, v.volume + .1); showUI(); },
      arrowdown: () => { v.volume = Math.max(0, v.volume - .1); showUI(); },
      m: toggleMute, f: toggleFs, n: () => o.goNext?.(), p: () => o.goPrev?.(),
      escape: () => { if (menuOpen) closeMenu(); }
    };
    if (!map[k]) return;
    e.preventDefault(); map[k]();
  };
  document.addEventListener("keydown", onKey);

  // ----- simpan posisi tonton -----
  function savePos() {
    if (!o.key || !v.duration) return;
    const p = readPos(), t = v.currentTime;
    if (t < 15 || t > v.duration - 40) delete p[o.key]; else p[o.key] = { t: Math.floor(t), d: Math.floor(v.duration) };
    const ks = Object.keys(p); if (ks.length > 80) delete p[ks[0]];
    store.set(POS, p);
  }
  saveT = setInterval(() => { if (!v.paused) savePos(); }, 5000);
  streakT = setInterval(() => { if (!v.paused && !v.seeking && v.readyState > 2) streakTick(); }, 1000);

  // ----- media session (kontrol layar kunci / notifikasi) -----
  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: o.title, artist: "renanime", artwork: o.poster ? [{ src: img(o.poster), sizes: "512x512" }] : [] });
      navigator.mediaSession.setActionHandler("play", () => v.play());
      navigator.mediaSession.setActionHandler("pause", () => v.pause());
      navigator.mediaSession.setActionHandler("nexttrack", o.hasNext ? () => o.goNext() : null);
      navigator.mediaSession.setActionHandler("previoustrack", o.hasPrev ? () => o.goPrev() : null);
    } catch {}
  }

  // ----- memuat sumber -----
  function teardownHls() { if (hls) { try { hls.destroy(); } catch {} hls = null; } }
  function fail() { spin(false); errEl.hidden = false; vp.classList.remove("idle"); }
  async function load(i, at = 0, play = true) {
    idx = i; o.onIndex?.(i);
    const st = S[i], my = ++tok;
    errEl.hidden = true; endEl.hidden = true; spin(true);
    teardownHls(); levels = []; lvl = -1; netRetry = 0; updateQ();
    const kind = await kindOf(st.url, st.ref || "");
    if (dead || my !== tok) return;
    if (kind === "embed") return o.onEmbed(i);
    const src = `/api/video?url=${enc(st.url)}${st.ref ? `&ref=${enc(st.ref)}` : ""}`;
    v.onerror = () => { if (!dead && my === tok) fail(); };
    v.addEventListener("loadedmetadata", () => {
      if (dead || my !== tok) return;
      if (at > 1) { try { v.currentTime = at; } catch {} }
      if (play) v.play().catch(() => { spin(false); });
      else spin(false);
    }, { once: true });
    if (kind === "video") { v.src = src; return; }
    const native = v.canPlayType("application/vnd.apple.mpegurl");
    try { await loadHls(); } catch { if (native) { v.src = src; return; } return fail(); }
    if (dead || my !== tok) return;
    if (!window.Hls || !Hls.isSupported()) { if (native) v.src = src; else fail(); return; }
    hls = new Hls({ maxBufferLength: 45 });
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      levels = hls.levels.map((l, k) => ({ k, h: l.height || 0 })).filter(l => l.h).sort((a, b) => b.h - a.h);
      const pref = getQPref();
      if (levels.length > 1 && pref) {
        const pick = levels.find(l => l.h <= pref) || levels[levels.length - 1];
        lvl = pick.k; hls.currentLevel = pick.k;
      }
      updateQ();
    });
    hls.on(Hls.Events.ERROR, (_, d) => {
      if (!d.fatal || dead || my !== tok) return;
      if (d.type === Hls.ErrorTypes.NETWORK_ERROR && netRetry++ < 2) hls.startLoad();
      else if (d.type === Hls.ErrorTypes.MEDIA_ERROR && netRetry++ < 2) hls.recoverMediaError();
      else fail();
    });
    hls.attachMedia(v);
    hls.loadSource(src);
  }

  function destroy() {
    dead = true; tok++;
    savePos();
    clearInterval(saveT); clearInterval(streakT); clearTimeout(hideT); clearTimeout(tapT);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("fullscreenchange", onFs);
    document.removeEventListener("webkitfullscreenchange", onFs);
    if (fsEl()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {} }
    if (document.pictureInPictureElement === v) { try { document.exitPictureInPicture(); } catch {} }
    teardownHls();
    v.onerror = null; v.pause(); v.removeAttribute("src"); v.load();
    if ("mediaSession" in navigator) { try { navigator.mediaSession.metadata = null; } catch {} }
    box.innerHTML = "";
  }

  v.volume = store.get("rena_vol", 1); setVolUI(); setProgress(0);
  return { load, destroy, time: () => v.currentTime || 0, playing: () => !v.paused };
}

let curPlayer = null;
function destroyPlayer() { curPlayer?.destroy(); curPlayer = null; }
function mountPlayer(box, streams, ctx) {
  destroyPlayer();
  const embed = i => {
    destroyPlayer();
    box.innerHTML = `<iframe src="${esc(streams[i].url)}" allowfullscreen referrerpolicy="no-referrer" allow="autoplay; fullscreen; encrypted-media; picture-in-picture"></iframe>`;
    ctx.onIndex?.(i);
  };
  curPlayer = createPlayer(box, { ...ctx, streams, onEmbed: embed });
  curPlayer.load(ctx.index, ctx.resume || 0, true);
}

async function watch(slug, epKey) {
  loading();
  const { series: s, episodes: eps } = await getDetail(slug);
  seriesIndex.set(slug, { ...s, slug, label: seriesIndex.get(slug)?.label || s.label });
  const idx = eps.findIndex(e => e.episode === epKey);
  if (idx < 0) throw new Error("Episode tidak ditemukan");
  const ep = eps[idx], prev = eps[idx - 1], next = eps[idx + 1];
  const href = e => `#/watch/${enc(slug)}/${enc(e.episode)}`;
  document.title = `${s.title} Eps ${ep.episode} — renanime`;
  view.innerHTML = `<div class="wrap page watch">
    <div class="watch-top"><a class="icon-btn" href="#/anime/${enc(slug)}" aria-label="Kembali">${ic("arrow-l")}</a>
      <div><h1>${esc(s.title)}</h1><span>Episode ${esc(ep.episode)}${ep.title ? ` · ${esc(ep.title)}` : ""}</span></div><span style="margin-left:auto">${favRound(slug)}</span></div>
    <div class="player" id="player"></div>
    <div class="watch-row">
      <div class="servers" id="servers">${ep.streams.map((x, i) => `<button type="button" data-i="${i}" class="${i ? "" : "on"}">${esc(x.name)}</button>`).join("")}</div>
      <div class="epnav"><a class="btn ghost" aria-disabled="${!prev}" ${prev ? `href="${href(prev)}"` : ""} aria-label="Episode sebelumnya">${ic("chev-l")}</a><span>${idx + 1} / ${eps.length}</span><a class="btn ghost" aria-disabled="${!next}" ${next ? `href="${href(next)}"` : ""} aria-label="Episode berikutnya">${ic("chev-r")}</a></div>
    </div>
    <h2 class="t" style="margin-bottom:12px">Semua episode</h2>
    <div class="eps">${eps.map(e => `<a class="${e.episode === ep.episode ? "on" : e.streams.length ? "" : "off"}" href="${href(e)}">${esc(e.episode)}</a>`).join("")}</div>
  </div>`;
  const box = $("#player");
  if (!ep.streams.length) box.innerHTML = '<div class="state">Episode ini belum punya tautan streaming.</div>';
  else {
    const key = `${slug}|${ep.episode}`;
    const setActive = i => $$("#servers button").forEach((b, k) => b.classList.toggle("on", k === i));
    const ctx = {
      title: `${s.title} · Eps ${ep.episode}`, poster: s.poster, key,
      hasPrev: !!prev, hasNext: !!next,
      goPrev: () => { if (prev) location.hash = href(prev); },
      goNext: () => { if (next) location.hash = href(next); },
      onIndex: setActive
    };
    const start = pickStart(ep.streams);
    setActive(start);
    mountPlayer(box, ep.streams, { ...ctx, index: start, resume: getPos(key)?.t || 0 });
    if (getPos(key)?.t) toast(`Lanjut dari ${fmt(getPos(key).t)}`);
    $("#servers").onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      const at = curPlayer ? curPlayer.time() : 0;
      mountPlayer(box, ep.streams, { ...ctx, index: +b.dataset.i, resume: at });
    };
  }
  saveHist({ slug, title: s.title, poster: s.poster, type: s.type, label: seriesIndex.get(slug)?.label || s.label, rating: s.rating, ep: ep.episode, at: Date.now() });
}

// ---------- riwayat & favorit ----------
const ago = ts => {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return "baru saja";
  if (m < 60) return `${m} menit lalu`;
  const h = Math.floor(m / 60); if (h < 24) return `${h} jam lalu`;
  const d = Math.floor(h / 24); if (d < 30) return `${d} hari lalu`;
  return new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
};
const item = (cardHtml, btn) => `<div class="item">${cardHtml}${btn}</div>`;
const kSection = (title, inner) => `<h2 class="t" style="margin:30px 0 14px">${title}</h2>${inner}`;
const kHistHtml = () => { const h = readKHist(); return h.length ? kSection(`Komik <button type="button" class="btn ghost" data-kclear="1" style="margin-left:10px;padding:6px 12px;font-size:12px">${ic("trash")}Hapus</button>`, `<div class="grid">${h.map(x => item(kcard({ ...x, latest: "" }, `#/baca/${x.src}/${enc(x.slug)}/${enc(x.ch)}`, `<small>Ch. ${esc(x.chLabel || x.ch)}${x.at ? ` · ${ago(x.at)}` : ""}</small>`), `<button type="button" class="rm" data-rmkh="${esc(kid(x.src, x.slug))}" aria-label="Hapus dari riwayat">${ic("close")}</button>`)).join("")}</div>`) : ""; };
const kFavHtml = () => { const f = readKFav(); return f.length ? kSection("Komik", `<div class="grid">${f.map(x => item(kcard({ ...x, latest: "" }, null, "<small>Komik</small>"), `<button type="button" class="rm fav-on" data-kfav="${esc(kid(x.src, x.slug))}" aria-label="Hapus dari favorit">${ic("heart-fill")}</button>`)).join("")}</div>`) : ""; };
function historyView() {
  const hist = readHist();
  view.innerHTML = page(`<div class="page-head"><h2 class="t">Riwayat tonton</h2>${hist.length ? `<button type="button" class="btn ghost" data-clear="1">${ic("trash")}Hapus semua</button>` : ""}</div>` +
    (hist.length
      ? `<div class="grid">${hist.map(x => item(
          card(x, histHref(x), `<small>${esc(histSub(x))}${x.at ? ` · ${ago(x.at)}` : ""}</small>`, progOf(x)),
          `<button type="button" class="rm" data-rmh="${esc(x.slug)}" aria-label="Hapus dari riwayat">${ic("close")}</button>`)).join("")}</div>`
      : readKHist().length ? "" : `<div class="empty">${ic("history")}<p>Belum ada riwayat. Anime, donghua, drama China, film, dan komik yang kamu tonton atau baca akan muncul di sini.</p><a class="btn" href="#/">Cari anime</a></div>`) + kHistHtml());
}
function favView() {
  const favs = readFav();
  view.innerHTML = page(`<div class="page-head"><h2 class="t">Favorit</h2></div>` +
    (favs.length
      ? `<div class="grid">${favs.map(x => item(card(x),
          `<button type="button" class="rm fav-on" data-fav="${esc(x.slug)}" aria-label="Hapus dari favorit">${ic("heart-fill")}</button>`)).join("")}</div>`
      : readKFav().length ? "" : `<div class="empty">${ic("heart")}<p>Belum ada favorit. Tekan ikon hati di halaman anime atau komik untuk menyimpannya.</p><a class="btn" href="#/">Cari anime</a></div>`) + kFavHtml());
}
document.addEventListener("click", e => {
  const f = e.target.closest("[data-fav]");
  if (f) {
    e.preventDefault(); e.stopPropagation();
    const slug = f.dataset.fav, r = toggleFav(slug);
    if (r === null) return toast("Gagal menyimpan favorit");
    syncFav(slug); toast(r ? "Ditambahkan ke favorit" : "Dihapus dari favorit");
    if (location.hash.startsWith("#/favorit")) favView();
    return;
  }
  const kf = e.target.closest("[data-kfav]");
  if (kf) {
    e.preventDefault(); e.stopPropagation();
    const id = kf.dataset.kfav, r = toggleKFav(id);
    if (r === null) return toast("Gagal menyimpan favorit");
    $$("[data-kfav]").filter(el => el.dataset.kfav === id).forEach(el => {
      el.classList.toggle("fav-on", r); el.querySelector("use")?.setAttribute("href", r ? "#i-heart-fill" : "#i-heart");
      const l = el.querySelector(".lbl"); if (l) l.textContent = r ? "Favorit" : "Tambah favorit";
    });
    toast(r ? "Ditambahkan ke favorit" : "Dihapus dari favorit");
    if (location.hash.startsWith("#/favorit")) favView();
    return;
  }
  const krm = e.target.closest("[data-rmkh]");
  if (krm) { e.preventDefault(); store.set(KHIST, readKHist().filter(x => kid(x.src, x.slug) !== krm.dataset.rmkh)); historyView(); return; }
  if (e.target.closest("[data-kclear]") && confirm("Hapus semua riwayat baca komik?")) { store.set(KHIST, []); historyView(); return; }
  const day = e.target.closest("[data-schedule-day]");
  if (day) { scheduleView(day.dataset.scheduleDay).catch(pageFail); return; }
  const r = e.target.closest("[data-rmh]");
  if (r) { e.preventDefault(); store.set(HIST, readHist().filter(x => x.slug !== r.dataset.rmh)); historyView(); return; }
  if (e.target.closest("[data-clear]") && confirm("Hapus semua riwayat tonton?")) { store.set(HIST, []); historyView(); }
});

// =====================================================================
//  KOMIK (Komikcast + Voratoon) — pembaca ala web komik
// =====================================================================
const KSRC = { komikcast: "Komikcast", voratoon: "Voratoon" };
const KREF = { komikcast: "https://komikcast.click/", voratoon: "https://v1.voratoon.com/" };
const KFAV = "rena_kfav", KHIST = "rena_khist", KPOS = "rena_kpos", KMODE = "rena_kmode", KSRCP = "rena_ksrc";
const kimg = (u, src) => (u ? `/api/image?url=${enc(u)}${KREF[src] ? `&ref=${enc(KREF[src])}` : ""}` : "");
const kid = (src, slug) => `${src}|${slug}`;
const kIndex = new Map();
const kSrcPref = () => "voratoon"; // sementara hanya satu sumber
const kCap = t => (t ? String(t).replace(/^./, c => c.toUpperCase()).toLowerCase().replace(/^./, c => c.toUpperCase()) : "");

const readKFav = () => store.get(KFAV, []);
const isKFav = id => readKFav().some(x => kid(x.src, x.slug) === id);
function toggleKFav(id) {
  const list = readKFav(), i = list.findIndex(x => kid(x.src, x.slug) === id);
  if (i >= 0) { list.splice(i, 1); store.set(KFAV, list); return false; }
  const s = kIndex.get(id); if (!s) return null;
  list.unshift({ src: s.src, slug: s.slug, title: s.title, poster: s.poster, type: s.type, label: s.label, at: Date.now() });
  store.set(KFAV, list.slice(0, 300));
  return true;
}
const kfavBtn = id => `<button type="button" class="btn ghost lg ${isKFav(id) ? "fav-on" : ""}" data-kfav="${esc(id)}">${ic(isKFav(id) ? "heart-fill" : "heart")}<span class="lbl">${isKFav(id) ? "Favorit" : "Tambah favorit"}</span></button>`;

const readKHist = () => store.get(KHIST, []);
const saveKHist = e => store.set(KHIST, [e, ...readKHist().filter(x => kid(x.src, x.slug) !== kid(e.src, e.slug))].slice(0, 60));
const readKPos = () => store.get(KPOS, {});
const setKPos = (key, v) => { const p = readKPos(); p[key] = v; const ks = Object.keys(p); if (ks.length > 600) delete p[ks[0]]; store.set(KPOS, p); };
const kPosKey = (src, slug, ch) => `${src}|${slug}|${ch}`;

const kDetailCache = new Map();
async function getKDetail(src, slug) {
  const k = kid(src, slug);
  if (!kDetailCache.has(k)) kDetailCache.set(k, await api(`/api/komik/detail?src=${src}&slug=${enc(slug)}`));
  return kDetailCache.get(k);
}
const kChLabel = c => { const n = String(c.number ?? "").trim(); return n ? n : String(c.title || c.id).replace(/^chapter\s*/i, ""); };

function kcard(s, href, sub) {
  const id = kid(s.src, s.slug); kIndex.set(id, s);
  const bad = !s.poster;
  return `<a class="card kcard" href="${href || `#/kdetail/${s.src}/${enc(s.slug)}`}"><div class="poster ${bad ? "image-failed" : ""}">${bad ? "" : `<img loading="lazy" src="${esc(kimg(s.poster, s.src))}" alt="${esc(s.title)}" onerror="this.removeAttribute('src');this.closest('.poster').classList.add('image-failed')">`}<span class="kph">${esc(s.title)}</span>${s.label || s.type ? `<span class="badge">${esc(s.label || kCap(s.type))}</span>` : ""}${s.rating && +s.rating ? `<span class="rate">${ic("star")}${esc(s.rating)}</span>` : ""}</div><h3>${esc(s.title)}</h3>${sub || (s.latest !== undefined && s.latest !== "" ? `<small>Ch. ${esc(s.latest)}</small>` : "")}</a>`;
}

async function komikHome(src, pg, q) {
  loading();
  src = kSrcPref();
  let items, err = "";
  try { items = await api(`/api/komik/list?src=${src}&page=${pg}&q=${enc(q || "")}`); } catch (e) { items = []; err = e.message; }
  const base = q ? `#/komik/cari/${src}/${enc(q)}` : `#/komik/${src}`;
  const hist = readKHist().slice(0, 12);
  const cont = !q && pg === 1 && hist.length
    ? `<section class="sec"><div class="sec-head"><h2>Lanjut baca</h2><a href="#/riwayat">Riwayat${ic("chev-r")}</a></div><div class="rail">${hist.map(x => kcard({ ...x, latest: "" }, `#/baca/${x.src}/${enc(x.slug)}/${enc(x.ch)}`, `<small>Ch. ${esc(x.chLabel || x.ch)}</small>`)).join("")}</div></section>` : "";
  view.innerHTML = page(`<div class="page-head"><h2 class="t">Komik</h2></div>
    <form class="ksearch" id="ksearch" autocomplete="off">${ic("search2")}<input id="kq" type="search" placeholder="Cari manhwa, manga" value="${esc(q || "")}" enterkeyhint="search"><button class="btn" type="submit">Cari</button></form>
    ${cont}
    <h2 class="t" style="margin-bottom:14px">${q ? `Hasil: ${esc(q)}` : "Update terbaru"}</h2>` +
    (items.length ? `<div class="grid">${items.map(s => kcard(s)).join("")}</div>` : err ? `<div class="state" style="padding:60px 10px">Gagal memuat komik: ${esc(err)}<br><br><button class="btn" onclick="route()">Coba lagi</button></div>` : '<div class="state">Tidak ada komik.</div>') +
    (q && src === "voratoon" ? "" : `<div class="pager"><a class="btn ghost" aria-disabled="${pg <= 1}" href="${base}/${pg - 1}" aria-label="Sebelumnya">${ic("chev-l")}</a><b>${pg}</b><a class="btn ghost" aria-disabled="${!items.length || (src === "komikcast" && items.length < 24) || !!q}" href="${base}/${pg + 1}" aria-label="Berikutnya">${ic("chev-r")}</a></div>`));
  $("#ksearch").onsubmit = e => { e.preventDefault(); const v = $("#kq").value.trim(); location.hash = v ? `#/komik/cari/${src}/${enc(v)}/1` : `#/komik/${src}/1`; };
}

async function komikDetail(src, slug) {
  loading();
  const d = await getKDetail(src, slug);
  const id = kid(src, slug);
  kIndex.set(id, { src, slug, title: d.title, poster: d.poster, type: d.type, label: kCap(d.type), rating: d.rating });
  document.title = `${d.title} — renanime`;
  const chs = d.chapters || [];
  const last = readKHist().find(x => kid(x.src, x.slug) === id);
  const first = chs[0], start = last?.ch || first?.id;
  const bg = kimg(d.poster, src);
  const genres = (d.genres || []).map(g => `<span>${esc(g)}</span>`).join("");
  const meta = [d.type && ["Tipe", d.type], d.status && ["Status", d.status], d.author && ["Author", d.author], chs.length && ["Chapter", String(chs.length)]].filter(Boolean);
  const doneSet = readKPos();
  const list = (desc) => (desc ? [...chs].reverse() : chs).map(c => `<a class="${c.id === start ? "on" : doneSet[kPosKey(src, slug, c.id)]?.done ? "read" : ""}" href="#/baca/${src}/${enc(slug)}/${enc(c.id)}">${esc(kChLabel(c))}</a>`).join("");
  view.innerHTML = `
  <div class="detail-hero">
    <div class="detail-bg" style="background-image:url('${esc(bg)}')"></div>
    <div class="wrap detail-inner">
      <div class="detail-poster"><div class="poster">${d.poster ? `<img src="${esc(bg)}" alt="${esc(d.title)}" onerror="this.removeAttribute('src')">` : ""}</div></div>
      <div class="detail-info">
        <h1>${esc(d.title)}</h1>
        ${d.rating && +d.rating ? `<div class="detail-score">${ic("star")}${esc(d.rating)}</div>` : ""}
        ${genres ? `<div class="chips">${genres}</div>` : ""}
        <div class="meta-grid">${meta.map(([l, v]) => `<div class="meta-item"><label>${esc(l)}</label><span>${esc(v)}</span></div>`).join("")}</div>
        <p class="syn">${esc(d.synopsis) || "Sinopsis belum tersedia."}</p>
        <div class="detail-actions">
          ${start ? `<a class="btn lg" href="#/baca/${src}/${enc(slug)}/${enc(start)}">${ic("book")}${last ? "Lanjut Ch " + esc(last.chLabel || last.ch) : "Mulai baca"}</a>` : '<span class="state" style="padding:0">Belum ada chapter.</span>'}
          ${kfavBtn(id)}
        </div>
      </div>
    </div>
  </div>
  <div class="wrap ep-block"><div class="page-head"><h2 class="t">Chapter (${chs.length})</h2><button type="button" class="btn ghost" id="kSort" data-desc="1">Terbaru ↓</button></div><div class="eps kchs" id="kChs">${list(true)}</div></div>`;
  const sortBtn = $("#kSort");
  sortBtn.onclick = () => { const desc = sortBtn.dataset.desc !== "1"; sortBtn.dataset.desc = desc ? "1" : "0"; sortBtn.textContent = desc ? "Terbaru ↓" : "Terlama ↑"; $("#kChs").innerHTML = list(desc); };
}

// ---------- pembaca ----------
let curReader = null;
function destroyReader() { curReader?.destroy(); curReader = null; }

async function readerView(src, slug, chId) {
  loading();
  const [d, ch] = await Promise.all([getKDetail(src, slug), api(`/api/komik/chapter?src=${src}&slug=${enc(slug)}&ch=${enc(chId)}`)]);
  const chs = d.chapters || [], idx = chs.findIndex(c => c.id === chId);
  const cur = chs[idx] || { id: chId, title: `Chapter ${chId}`, number: chId };
  const prev = idx > 0 ? chs[idx - 1] : null, next = idx >= 0 && idx < chs.length - 1 ? chs[idx + 1] : null;
  const hrefOf = c => `#/baca/${src}/${enc(slug)}/${enc(c.id)}`;
  const id = kid(src, slug), pk = kPosKey(src, slug, chId), label = kChLabel(cur);
  document.title = `${d.title} Ch ${label} — renanime`;
  let mode = store.get(KMODE, "webtoon") === "paged" ? "paged" : "webtoon";
  const pages = ch.pages, total = pages.length;
  let pageNo = 0;

  view.innerHTML = `<div class="reader" id="reader">
    <div class="rd-prog"><i id="rdProg"></i></div>
    <div class="rd-top" id="rdTop">
      <a class="icon-btn" href="#/kdetail/${src}/${enc(slug)}" aria-label="Kembali">${ic("arrow-l")}</a>
      <div class="rd-title"><b>${esc(d.title)}</b><span>Chapter ${esc(label)}</span></div>
      <button type="button" class="icon-btn" id="rdMode" aria-label="Ganti mode baca">${ic(mode === "paged" ? "fs" : "tune")}</button>
    </div>
    <div class="rd-strip" id="rdStrip"></div>
    <div class="rd-end" id="rdEnd">
      <p>${next ? `Selesai Chapter ${esc(label)}` : "Kamu sudah sampai chapter terbaru"}</p>
      <div class="rd-end-btns">
        <a class="btn ghost lg" aria-disabled="${!prev}" ${prev ? `href="${hrefOf(prev)}"` : ""}>${ic("chev-l")}Sebelumnya</a>
        ${next ? `<a class="btn lg" href="${hrefOf(next)}">Berikutnya${ic("chev-r")}</a>` : `<a class="btn lg" href="#/kdetail/${src}/${enc(slug)}">Daftar chapter</a>`}
      </div>
    </div>
    <div class="rd-bar" id="rdBar">
      <a class="btn ghost" aria-disabled="${!prev}" ${prev ? `href="${hrefOf(prev)}"` : ""} aria-label="Chapter sebelumnya">${ic("chev-l")}</a>
      <button type="button" class="rd-sel" id="rdSel">Ch ${esc(label)}<small id="rdPg">${total} hal</small></button>
      <a class="btn ghost" aria-disabled="${!next}" ${next ? `href="${hrefOf(next)}"` : ""} aria-label="Chapter berikutnya">${ic("chev-r")}</a>
    </div>
    <div class="rd-sheet" id="rdSheet" hidden><div class="rd-sheet-in"><div class="rd-sheet-head"><b>Pilih chapter</b><button type="button" class="icon-btn" id="rdSheetX" aria-label="Tutup">${ic("close")}</button></div><div class="rd-list" id="rdList">${[...chs].reverse().map(c => `<a class="${c.id === chId ? "on" : ""}" href="${hrefOf(c)}">${esc(kChLabel(c))}</a>`).join("")}</div></div></div>
  </div>`;

  const strip = $("#rdStrip"), reader = $("#reader"), prog = $("#rdProg"), pgLabel = $("#rdPg");
  const imgTag = (u, i) => `<img class="rd-img" data-i="${i}" ${i < 3 ? "" : 'loading="lazy"'} decoding="async" src="${esc(kimg(u, src))}" alt="Halaman ${i + 1}">`;
  const bindImgs = () => $$(".rd-img", strip).forEach(im => {
    im.onload = () => im.classList.add("ok");
    if (im.complete && im.naturalWidth) im.classList.add("ok");
    im.onerror = () => { if (im.dataset.retry) return im.classList.add("bad"); im.dataset.retry = "1"; setTimeout(() => { im.src = kimg(pages[+im.dataset.i], src) + "&_=" + Date.now(); }, 600); };
  });
  const retryBad = e => { const im = e.target.closest(".rd-img.bad"); if (im) { im.classList.remove("bad"); im.dataset.retry = ""; im.src = kimg(pages[+im.dataset.i], src) + "&_=" + Date.now(); } };
  strip.addEventListener("click", retryBad);

  const saved = readKPos()[pk];
  const upd = () => {
    const x = readKPos()[pk] || {};
    setKPos(pk, { ...x, i: mode === "paged" ? pageNo : x.i || 0, done: x.done || false });
  };
  saveKHist({ src, slug, title: d.title, poster: d.poster, type: d.type, label: kCap(d.type), ch: chId, chLabel: label, at: Date.now() });

  let hideTimer = 0, lastY = scrollY, ticking = false;
  const setUi = on => reader.classList.toggle("ui-off", !on);
  const curImg = () => { // gambar yang sedang berada di tengah layar atas
    const ims = $$(".rd-img", strip); let best = 0;
    for (let i = 0; i < ims.length; i++) { if (ims[i].getBoundingClientRect().top <= innerHeight * .35) best = i; else break; }
    return best;
  };
  const onScroll = () => {
    if (mode !== "webtoon" || ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const max = document.documentElement.scrollHeight - innerHeight, y = scrollY;
      prog.style.width = max > 0 ? Math.min(100, y / max * 100) + "%" : "0";
      if (Math.abs(y - lastY) > 8) { setUi(y < lastY || y < 60); lastY = y; }
      const i = curImg(); pgLabel.textContent = `${i + 1} / ${total}`;
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { const x = readKPos()[pk] || {}; setKPos(pk, { i, done: x.done || max - y < 160 }); }, 350);
    });
  };

  const renderWebtoon = () => {
    reader.classList.remove("paged"); reader.classList.add("webtoon");
    strip.innerHTML = pages.map(imgTag).join(""); bindImgs();
    $("#rdEnd").hidden = false; setUi(true);
    const start = saved?.i && !saved.done ? saved.i : 0;
    if (start > 0) { requestAnimationFrame(() => { $$(".rd-img", strip)[start]?.scrollIntoView({ block: "start" }); toast(`Lanjut dari halaman ${start + 1}`); }); }
    onScroll();
  };
  const showPage = n => {
    pageNo = Math.max(0, Math.min(total - 1, n));
    strip.innerHTML = imgTag(pages[pageNo], pageNo); bindImgs();
    [1, 2].forEach(k => { if (pages[pageNo + k]) new Image().src = kimg(pages[pageNo + k], src); });
    prog.style.width = ((pageNo + 1) / total * 100) + "%"; pgLabel.textContent = `${pageNo + 1} / ${total}`;
    const x = readKPos()[pk] || {}; setKPos(pk, { i: pageNo, done: x.done || pageNo === total - 1 });
    scrollTo(0, 0);
  };
  const stepPage = dir => {
    const n = pageNo + dir;
    if (n < 0) { if (prev) location.hash = hrefOf(prev); return; }
    if (n >= total) { if (next) location.hash = hrefOf(next); else toast("Sudah di halaman terakhir"); return; }
    showPage(n);
  };
  const renderPaged = () => {
    reader.classList.remove("webtoon"); reader.classList.add("paged");
    $("#rdEnd").hidden = true; setUi(true);
    showPage(saved?.i && !saved.done ? Math.min(saved.i, total - 1) : 0);
  };
  const render = () => (mode === "paged" ? renderPaged() : renderWebtoon());

  // ketuk: di mode webtoon = tampil/sembunyi bar; di mode halaman = kiri/kanan ganti halaman, tengah = bar
  const onTap = e => {
    if (e.target.closest(".rd-top,.rd-bar,.rd-sheet,.rd-end,.rd-img.bad")) return;
    if (mode === "paged") {
      const x = e.clientX / innerWidth;
      if (x < .3) return stepPage(-1);
      if (x > .7) return stepPage(1);
    }
    setUi(reader.classList.contains("ui-off"));
  };
  reader.addEventListener("click", onTap);
  const onKey = e => {
    if (/input|textarea|select/i.test(e.target.tagName) || !$("#rdSheet").hidden) return;
    const k = e.key.toLowerCase();
    if (mode === "paged" && (k === "arrowright" || k === "d")) stepPage(1);
    else if (mode === "paged" && (k === "arrowleft" || k === "a")) stepPage(-1);
    else if (k === "n" && next) location.hash = hrefOf(next);
    else if (k === "p" && prev) location.hash = hrefOf(prev);
  };
  addEventListener("keydown", onKey);
  addEventListener("scroll", onScroll, { passive: true });

  $("#rdMode").onclick = e => {
    e.stopPropagation();
    mode = mode === "paged" ? "webtoon" : "paged"; store.set(KMODE, mode);
    $("#rdMode use").setAttribute("href", mode === "paged" ? "#i-fs" : "#i-tune");
    scrollTo(0, 0); render(); toast(mode === "paged" ? "Mode halaman: ketuk kiri/kanan" : "Mode scroll (webtoon)");
  };
  const sheet = $("#rdSheet");
  $("#rdSel").onclick = e => { e.stopPropagation(); sheet.hidden = false; $(".on", sheet)?.scrollIntoView({ block: "center" }); };
  const closeSheet = () => { sheet.hidden = true; };
  $("#rdSheetX").onclick = closeSheet;
  sheet.addEventListener("click", e => { if (e.target === sheet || e.target.closest("a")) closeSheet(); });

  render();
  curReader = { destroy() { removeEventListener("scroll", onScroll); removeEventListener("keydown", onKey); clearTimeout(hideTimer); upd(); } };
}

// ---------- dock liquid glass ----------
const DOCK_KEYS = ["home", "ongoing", "movie", "schedule", "fav", "history"];
const chromiumGlass = /\bChrome\/\d+/.test(navigator.userAgent) && !/\bFirefox\//.test(navigator.userAgent);
// peta perpindahan (displacement) untuk efek refraksi di tepi kaca
function glassMap(w, h, r, bezel, power) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d"), id = ctx.createImageData(w, h), d = id.data, hw = w / 2, hh = h / 2;
  const sd = (x, y) => {
    const qx = Math.abs(x) - (hw - r), qy = Math.abs(y) - (hh - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + .5 - hw, py = y + .5 - hh, depth = -sd(px, py);
    let R = 128, G = 128;
    if (depth >= 0 && depth < bezel) {
      const gx = sd(px + .75, py) - sd(px - .75, py), gy = sd(px, py + .75) - sd(px, py - .75), len = Math.hypot(gx, gy) || 1;
      const k = Math.pow(1 - depth / bezel, power);
      R = 128 + 127 * (-gx / len) * k; G = 128 + 127 * (-gy / len) * k;
    }
    const i = (y * w + x) * 4; d[i] = R; d[i + 1] = G; d[i + 2] = 128; d[i + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
  return c.toDataURL();
}
function applyGlass(el, id, o) {
  const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
  if (w < 8 || h < 8) return;
  const NS = "http://www.w3.org/2000/svg", defs = $("#lgdefs");
  let f = document.getElementById(id);
  if (!f) {
    f = document.createElementNS(NS, "filter"); f.id = id;
    f.setAttribute("x", "0"); f.setAttribute("y", "0"); f.setAttribute("width", "100%"); f.setAttribute("height", "100%");
    f.setAttribute("color-interpolation-filters", "sRGB"); defs.appendChild(f);
  }
  f.innerHTML = `<feImage href="${glassMap(w, h, h / 2, o.bezel, o.power)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/><feDisplacementMap in="SourceGraphic" in2="map" scale="${o.scale}" xChannelSelector="R" yChannelSelector="G"/>`;
  const val = `blur(${o.blur}px) url(#${id}) saturate(1.7) brightness(1.08)`;
  el.style.webkitBackdropFilter = val; el.style.backdropFilter = val;
}
function initDock() {
  const dock = $("#dock"), bar = $(".gnav", dock), ind = $("#ind"), tabs = $$(".tab", dock);
  let active = -1, dragging = false, moved = false, startX = 0, downIdx = -1, curX = 0;
  const place = (x, sc = 1) => { curX = x; ind.style.transform = `translateX(${x}px) scale(${sc})`; };
  const mark = i => tabs.forEach((t, k) => t.classList.toggle("on", k === i));
  const nearest = cx => {
    let b = 0, bd = 1e9;
    tabs.forEach((t, k) => { const d = Math.abs(t.offsetLeft + t.offsetWidth / 2 - cx); if (d < bd) { bd = d; b = k; } });
    return b;
  };
  function set(i) {
    active = i; mark(i);
    if (i < 0) { ind.classList.remove("show"); return; }
    const t = tabs[i], first = !ind.classList.contains("show");
    if (first) ind.style.transition = "none";
    ind.style.width = t.offsetWidth + "px"; place(t.offsetLeft);
    if (first) { void ind.offsetWidth; ind.style.transition = ""; }
    ind.classList.add("show");
  }
  dock.addEventListener("pointerdown", e => {
    if (e.button > 0) return;
    const t = e.target.closest(".tab"); if (!t) return;
    downIdx = tabs.indexOf(t); dragging = true; moved = false; startX = e.clientX;
    dock.setPointerCapture(e.pointerId); dock.classList.add("drag");
    if (active < 0) { ind.style.transition = "none"; ind.style.width = t.offsetWidth + "px"; place(t.offsetLeft, 1.12); void ind.offsetWidth; ind.style.transition = ""; ind.classList.add("show"); }
    else place(curX, 1.12);
  });
  dock.addEventListener("pointermove", e => {
    if (!dragging) return;
    if (!moved && Math.abs(e.clientX - startX) > 5) moved = true;
    if (!moved) return;
    const r = dock.getBoundingClientRect(), w = ind.offsetWidth;
    const min = tabs[0].offsetLeft, max = tabs[tabs.length - 1].offsetLeft;
    place(Math.min(max, Math.max(min, e.clientX - r.left - w / 2)), 1.12);
    mark(nearest(curX + w / 2));
  });
  const finish = (e, cancel) => {
    if (!dragging) return;
    dragging = false; dock.classList.remove("drag");
    try { dock.releasePointerCapture(e.pointerId); } catch {}
    const idx = cancel ? -1 : moved ? nearest(curX + ind.offsetWidth / 2) : downIdx;
    const prev = active;
    if (idx < 0) { set(prev); return; }
    set(idx);
    if (idx !== prev) location.hash = tabs[idx].dataset.href;
    else scrollTo({ top: 0 });
  };
  dock.addEventListener("pointerup", e => finish(e, false));
  dock.addEventListener("pointercancel", e => finish(e, true));
  dock.addEventListener("click", e => {
    if (e.detail !== 0) return; // hanya keyboard; mouse/sentuh ditangani pointer
    const t = e.target.closest(".tab"); if (t) location.hash = t.dataset.href;
  });
  const glass = () => {
    if (!chromiumGlass) return;
    applyGlass(bar, "lg-bar", { bezel: 22, scale: 28, power: 1.7, blur: 7 });
    applyGlass(ind, "lg-ind", { bezel: 18, scale: 36, power: 1.4, blur: 2 });
  };
  let raf = 0;
  const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { set(active); glass(); }); });
  ro.observe(bar); ro.observe(ind);
  return { set };
}
const dockApi = initDock();

// ---------- pencarian ----------
const sov = $("#sov"), qIn = $("#q"), sxBody = $("#sxBody"), sxSheet = $("#sxSheet");
const recentQ = () => store.get("rena_sq", []);
const nk = t => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const FORMATS = ["TV", "Movie", "OVA", "ONA", "Special", "Donghua", "Drama China"];
const STATUSES = [["ongoing", "Ongoing"], ["completed", "Completed"]];
const sf = { genre: "", genreName: "", format: "", status: "" };
let genreList = null, sxOpen = "", sxTok = 0, sxTimer;
const statusOf = x => { const t = String(x.status || "").toLowerCase(); return /ongoing|airing|berjalan|tayang|currently/.test(t) ? "ongoing" : /complete|finish|tamat|selesai|ended/.test(t) ? "completed" : ""; };
function syncTools() {
  $$(".sx-chip").forEach(b => {
    const f = b.dataset.f, set = f === "genre" ? sf.genreName : f === "format" ? sf.format : (STATUSES.find(x => x[0] === sf.status)?.[1] || "");
    b.textContent = set ? `${f === "genre" ? "Genre" : f === "format" ? "Format" : "Status"}: ${set}` : f === "genre" ? "Genre" : f === "format" ? "Format" : "Status";
    b.classList.toggle("set", !!set); b.classList.toggle("open", sxOpen === f);
  });
  $("#sxReset").hidden = !(sf.genre || sf.format || sf.status);
  $("#qClear").hidden = !qIn.value;
}
async function showSheet(f) {
  if (sxOpen === f) { sxOpen = ""; sxSheet.hidden = true; syncTools(); return; }
  sxOpen = f; sxSheet.hidden = false;
  if (f === "genre" && !genreList) {
    sxSheet.innerHTML = '<span class="sx-state" style="padding:10px">Memuat genre…</span>';
    try { genreList = await api("/api/genres"); } catch { genreList = []; }
    if (!genreList?.length) genreList = ["Action", "Adventure", "Comedy", "Drama", "Fantasy", "Romance", "Sci-Fi", "Slice of Life", "Supernatural", "Isekai", "School", "Mystery", "Horror", "Sports", "Martial Arts"].map(n => ({ name: n, slug: n.toLowerCase().replace(/ /g, "-") }));
    if (sxOpen !== "genre") return;
  }
  const opts = f === "genre" ? (genreList || []).map(g => [g.slug, g.name]) : f === "format" ? FORMATS.map(x => [x, x]) : STATUSES;
  const cur = f === "genre" ? sf.genre : f === "format" ? sf.format : sf.status;
  sxSheet.innerHTML = opts.length ? `<button type="button" class="sx-opt ${cur ? "" : "on"}" data-v="">Semua</button>` + opts.map(([v, n]) => `<button type="button" class="sx-opt ${cur === v ? "on" : ""}" data-v="${esc(v)}" data-n="${esc(n)}">${esc(n)}</button>`).join("") : '<span class="sx-state" style="padding:10px">Daftar tidak tersedia.</span>';
  syncTools();
}
sxSheet.onclick = e => {
  const o = e.target.closest(".sx-opt"); if (!o) return;
  const v = o.dataset.v, n = o.dataset.n || "";
  if (sxOpen === "genre") { sf.genre = v; sf.genreName = v ? n : ""; } else if (sxOpen === "format") sf.format = v; else sf.status = v;
  sxOpen = ""; sxSheet.hidden = true; syncTools(); runSearch(true);
};
$("#sxTools").onclick = e => {
  if (e.target.closest("#sxReset")) { Object.assign(sf, { genre: "", genreName: "", format: "", status: "" }); sxOpen = ""; sxSheet.hidden = true; syncTools(); runSearch(true); return; }
  const b = e.target.closest(".sx-chip"); if (b) showSheet(b.dataset.f);
};
function renderIdle() {
  const r = recentQ();
  sxBody.innerHTML = r.length
    ? `<div class="sx-label"><span>Pencarian terakhir</span><button type="button" id="sxClearRecent">Hapus semua</button></div>` + r.map(x => `<button type="button" class="sx-recent" data-q="${esc(x)}">${ic("history")}<span>${esc(x)}</span></button>`).join("")
    : '<div class="sx-state">Ketik judul atau pilih filter Genre, Format, dan Status.</div>';
}
const resHref = x => x.mediaType === "movie" ? `#/movie/${enc(x.id || x.detailId)}` : x.mediaType === "drama" ? `#/drama/${enc(x.id)}` : `#/anime/${enc(x.slug)}`;
async function runSearch(now) {
  clearTimeout(sxTimer);
  const q = qIn.value.trim(), hasF = sf.genre || sf.format || sf.status;
  syncTools();
  if (!q && !hasF) { sxTok++; renderIdle(); return; }
  const go = async () => {
    const tok = ++sxTok;
    sxBody.innerHTML = '<div class="sx-skel"></div><div class="sx-skel"></div><div class="sx-skel"></div><div class="sx-skel"></div>';
    let items = [];
    try {
      if (sf.format === "Drama China") {
        items = q ? await api(`/api/list?kind=drama-search&value=${enc(q)}&page=1`) : await api("/api/list?kind=drama&value=&page=1");
      } else if (sf.genre) {
        items = await api(`/api/list?kind=genre&value=${enc(sf.genre)}&page=1`);
        if (q) items = items.filter(x => nk(x.title).includes(nk(q)));
      } else if (q) items = await api(`/api/list?kind=search&value=${enc(q)}&page=1`);
      else {
        const lists = await Promise.allSettled(["ongoing", "trending", "recommendation", "donghua"].map(k => api(`/api/list?kind=${k}&value=&page=1`)));
        const seen = new Set();
        items = lists.flatMap(r => r.status === "fulfilled" ? r.value : []).filter(x => !seen.has(x.slug) && seen.add(x.slug));
      }
    } catch (e) { if (tok === sxTok) sxBody.innerHTML = `<div class="sx-state">Gagal mencari: ${esc(e.message)}</div>`; return; }
    if (tok !== sxTok) return;
    items = items.filter(x => x.poster);
    if (sf.format) items = items.filter(x => String(x.type || "").toLowerCase().includes(sf.format.toLowerCase()));
    if (sf.status) items = items.filter(x => statusOf(x) === sf.status);
    items = items.slice(0, 30);
    items.forEach(x => seriesIndex.set(x.slug, x));
    sxBody.innerHTML = items.length
      ? `<div class="sx-label"><span>${items.length} hasil</span></div>` + items.map(x => `<a class="sx-res" href="${resHref(x)}"><span class="th"><img loading="lazy" src="${esc(img(x.poster))}" alt="" onerror="this.closest('.sx-res').remove()"></span><span><h4>${esc(x.title)}</h4><p>${[x.type, x.status, x.rating && `★ ${x.rating}`].filter(Boolean).map(esc).join(" · ")}</p></span></a>`).join("") + (q && !hasF ? `<a class="sx-more" href="#/search/${enc(q)}/1">Lihat semua hasil</a>` : "")
      : '<div class="sx-state">Tidak ada hasil. Coba kata kunci atau filter lain.</div>';
  };
  if (now) go(); else sxTimer = setTimeout(go, 350);
}
function renderRecent() { renderIdle(); }
function openSearch() {
  sov.classList.add("open"); document.body.classList.add("noscroll");
  qIn.value = ""; sxOpen = ""; sxSheet.hidden = true; syncTools(); runSearch(true);
  setTimeout(() => qIn.focus(), 80);
}
function closeSearch() { sov.classList.remove("open"); document.body.classList.remove("noscroll"); qIn.blur(); }
function saveRecent(q) { store.set("rena_sq", [q, ...recentQ().filter(x => x !== q)].slice(0, 8)); }
function doSearch(q) { q = q.trim(); if (!q) return; saveRecent(q); qIn.value = q; runSearch(true); }
$("#searchBtn").onclick = openSearch;
$("#searchClose").onclick = closeSearch;
$("#searchForm").onsubmit = e => { e.preventDefault(); doSearch(qIn.value); qIn.blur(); };
qIn.addEventListener("input", () => runSearch(false));
$("#qClear").onclick = () => { qIn.value = ""; qIn.focus(); runSearch(true); };
sxBody.onclick = e => {
  if (e.target.closest("#sxClearRecent")) { store.set("rena_sq", []); renderIdle(); return; }
  const b = e.target.closest("[data-q]"); if (b) doSearch(b.dataset.q);
  else if (e.target.closest(".sx-res")) { const q = qIn.value.trim(); if (q) saveRecent(q); }
};
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && sov.classList.contains("open")) closeSearch();
  else if (e.key === "/" && !sov.classList.contains("open") && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); openSearch(); }
});

const topBar = $("#top");
const onScroll = () => topBar.classList.toggle("solid", scrollY > 24);
addEventListener("scroll", onScroll, { passive: true });

// ---------- router ----------
function setNav(a, b) {
  let key = "";
  if (!a) key = "home";
  else if (a === "list") key = ["ongoing", "movie"].includes(b) ? b : ["trending", "recommendation", "donghua", "drama"].includes(b) ? "home" : "";
  else if (["komik", "kdetail", "baca"].includes(a)) key = "home";
  else if (a === "jadwal") key = "schedule";
  else if (a === "favorit") key = "fav";
  else if (a === "riwayat") key = "history";
  dockApi.set(DOCK_KEYS.indexOf(key));
  document.body.classList.toggle("is-home", !a);
  document.body.classList.toggle("is-watch", a === "watch");
  document.body.classList.toggle("is-reader", a === "baca");
}
async function route() {
  const [a, b, c, d, e5] = location.hash.replace(/^#\/?/, "").split("/").map(x => decodeURIComponent(x));
  destroyPlayer();
  destroyReader();
  window.__reelClose?.(true);
  closeSearch();
  setNav(a, b);
  scrollTo(0, 0); onScroll();
  document.title = "ReNaNIME - Stream";
  try {
    if (a === "anime" && b) await animeView(b);
    else if (a === "movie" && b) await movieView(b);
    else if (a === "drama" && b) await dramaView(b);
    else if (a === "watch" && b && c) await watch(b, c);
    else if (a === "list" && b) await listView(b, c || "-", parseInt(d) || 1);
    else if (a === "search" && b) await listView("search", b, parseInt(c) || 1, `Hasil: ${esc(b)}`);
    else if (a === "komik") await (b === "cari" ? komikHome(c, parseInt(e5) || 1, d || "") : komikHome(b, parseInt(c) || 1, ""));
    else if (a === "kdetail" && b && c) await komikDetail(b, c);
    else if (a === "baca" && b && c && d) await readerView(b, c, d);
    else if (a === "jadwal") await scheduleView(b || WEEKDAYS[(new Date().getDay() + 6) % 7]);
    else if (a === "favorit") favView();
    else if (a === "riwayat") historyView();
    else await home();
  } catch (e) { pageFail(e); }
}
window.route = route;
window.addEventListener("hashchange", route);
route();
