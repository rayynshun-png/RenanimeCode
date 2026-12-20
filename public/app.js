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

// dialog konfirmasi sendiri (pengganti confirm() bawaan browser)
function askConfirm({ title, text, ok = "Ya", cancel = "Batal" }) {
  return new Promise(res => {
    const prev = document.activeElement;
    const el = document.createElement("div");
    el.className = "dlg";
    el.innerHTML = `<div class="dlg-box" role="alertdialog" aria-modal="true" aria-labelledby="dlgT">
      <h3 id="dlgT">${esc(title)}</h3><p>${esc(text)}</p>
      <div class="dlg-act"><button type="button" class="btn ghost" data-v="0">${esc(cancel)}</button><button type="button" class="btn dlg-danger" data-v="1">${esc(ok)}</button></div></div>`;
    document.body.appendChild(el);
    document.body.classList.add("noscroll");
    requestAnimationFrame(() => el.classList.add("show"));
    const done = v => {
      document.removeEventListener("keydown", onKey, true);
      el.classList.remove("show");
      document.body.classList.remove("noscroll");
      setTimeout(() => el.remove(), 180);
      try { prev?.focus?.(); } catch {}
      res(v);
    };
    const onKey = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(false); } };
    document.addEventListener("keydown", onKey, true);
    el.addEventListener("click", e => {
      if (e.target === el) return done(false);
      const b = e.target.closest("[data-v]"); if (b) done(b.dataset.v === "1");
    });
    $(".dlg-act .btn:first-child", el).focus();
  });
}

// bottom sheet pilihan (server dll)
function askPick({ title, items }) {
  return new Promise(res => {
    const el = document.createElement("div");
    el.className = "dlg sheet";
    el.innerHTML = `<div class="dlg-box" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><div class="pick-list">${items.map((x, i) => `<button type="button" class="pick ${x.on ? "on" : ""}" data-i="${i}"><b>S${i + 1}</b><span>${esc(x.label)}</span>${ic("check")}</button>`).join("")}</div></div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add("show"));
    const done = v => { el.classList.remove("show"); setTimeout(() => el.remove(), 180); res(v); };
    el.addEventListener("click", e => { if (e.target === el) return done(null); const b = e.target.closest("[data-i]"); if (b) done(+b.dataset.i); });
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
const BADK = "rena_bad";
const badSet = () => { try { return new Set(JSON.parse(localStorage.getItem(BADK) || "[]")); } catch { return new Set(); } };
window.__markBad = id => { if (!id) return; try { const b = badSet(); b.add(String(id)); localStorage.setItem(BADK, JSON.stringify([...b].slice(-500))); } catch {} };
const isBad = id => !!id && badSet().has(String(id));
const posterImg = s => `<img loading="lazy" src="${esc(img(s.poster))}" data-original="${esc(s.poster || "")}" alt="${esc(s.title)}" onerror="if(this.dataset.original && this.src !== this.dataset.original){const u=this.dataset.original;this.dataset.original='';this.src=u;return;}this.closest('.poster, .schedule-poster, .detail-poster')?.classList.add('image-failed');this.removeAttribute('src')">`;
const cardImg = s => s.poster ? posterImg(s).replace("this.closest('.poster, .schedule-poster, .detail-poster')?.classList.add('image-failed');this.removeAttribute('src')", "const c=this.closest('.card');if(c){window.__markBad(c.dataset.bad);c.remove();return;}this.closest('.poster, .schedule-poster, .detail-poster')?.classList.add('image-failed');this.removeAttribute('src')") : "";
const card = (s, href, sub, pct) => !s.poster || (s.mediaType === "movie" && isBad(s.id || s.detailId)) ? "" : (seriesIndex.has(s.slug) && s.type === undefined || seriesIndex.set(s.slug, s), `<a class="card" ${s.mediaType === "movie" ? `data-bad="${esc(s.id || s.detailId)}"` : ""} href="${href || (s.mediaType === "movie" ? `#/movie/${enc(s.id || s.detailId)}` : s.mediaType === "drama" ? `#/drama/${enc(s.id)}` : `#/anime/${enc(s.slug)}`)}"><div class="poster">${cardImg(s)}${s.label || s.type || s.status ? `<span class="badge">${esc(s.label || s.type || s.status)}</span>` : ""}${s.rating ? `<span class="rate">${ic("star")}${esc(s.rating)}</span>` : ""}<span class="hover">${ic("play")}</span>${pct ? `<div class="prog"><i style="width:${pct}%"></i></div>` : ""}</div><h3>${esc(s.title)}</h3>${sub || ""}</a>`);
// ---------- kartu lebar (gaya Rekomendasi) untuk Ongoing ----------
const wideCard = s => {
  seriesIndex.has(s.slug) || seriesIndex.set(s.slug, s);
  const gen = (s.genres || []).slice(0, 3).map(g => `<span class="wg">${esc(typeof g === "object" ? g.name || g.title || "" : g)}</span>`).join("");
  const n = epNum(s.totalEps || s.latestEp);
  return `<a class="wcard" href="#/anime/${enc(s.slug)}" data-w="${esc(s.slug)}"><div class="wposter">${posterImg(s)}<span class="ep-badge" data-wb ${n ? "" : "hidden"}>EPS ${esc(n)}</span></div>
    <div class="wbody"><div class="wchips"><span class="wchip" data-ws>${esc(s.status || "Ongoing")}</span>${s.year ? `<span class="wdate">${esc(s.year)}</span>` : ""}</div>
    <h3>${esc(s.title)}</h3><div class="wgens" data-wg>${gen}</div>
    <div class="wmeta" data-wm>${[s.studio ? esc(s.studio) : "", s.rating ? `${ic("star")}${esc(s.rating)}` : ""].filter(Boolean).join('<i>•</i>')}</div>
    <p class="wsyn" data-wy>${esc(s.synopsis || "")}</p></div></a>`;
};
const wideList = list => `<div class="wlist">${list.filter(s => s.poster).map(wideCard).join("")}</div>`;
function fillWide(list) {
  const todo = list.filter(s => s.poster && (!(s.genres || []).length || !s.synopsis || !epNum(s.totalEps || s.latestEp)));
  let i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const s = todo[i++];
      try {
        const { series: d, episodes } = await getDetail(s.slug);
        const el = view.querySelector(`[data-w="${CSS.escape(s.slug)}"]`); if (!el) continue;
        const eps = episodes || [], mx = eps.reduce((m, e) => Math.max(m, parseFloat(epNum(e.episode)) || 0), 0) || eps.length;
        const bd = el.querySelector("[data-wb]"); if (bd && mx) { bd.textContent = `EPS ${mx}`; bd.hidden = false; }
        const g = el.querySelector("[data-wg]"); if (g && !g.children.length) g.innerHTML = (d.genres || []).slice(0, 3).map(x => `<span class="wg">${esc(x)}</span>`).join("");
        const m = el.querySelector("[data-wm]"); if (m && !m.textContent.trim()) m.innerHTML = [d.studio ? esc(d.studio) : "", d.rating ? `${ic("star")}${esc(d.rating)}` : ""].filter(Boolean).join("<i>•</i>");
        const y = el.querySelector("[data-wy]"); if (y && !y.textContent.trim()) y.textContent = d.synopsis || "";
      } catch {}
    }
  };
  for (let k = 0; k < 3; k++) worker();
}
const wideRow = (title, list, more) => list?.length ? `<section class="sec"><div class="sec-head"><h2>${title}</h2>${more ? `<a href="${more}">Lihat semua${ic("chev-r")}</a>` : ""}</div>${wideList(list.slice(0, 6))}</section>` : "";
const row = (title, list, more) => list?.length ? `<section class="sec"><div class="sec-head"><h2>${title}</h2>${more ? `<a href="${more}">Lihat semua${ic("chev-r")}</a>` : ""}</div><div class="rail">${list.map(s => card(s)).join("")}</div></section>` : "";
const topList = (list, more) => { const l = (list || []).filter(x => x.poster).slice(0, 10); return l.length ? `<section class="sec"><div class="sec-head"><div><h2>Top 10 populer</h2><p class="sub">Yang paling ramai ditonton sekarang</p></div><a href="${more}">Lihat semua${ic("chev-r")}</a></div><div class="rail toprail">${l.map((x, i) => `<div class="topitem"><b class="rk">${i + 1}</b>${card(x)}</div>`).join("")}</div></section>` : ""; };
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
    topList(d.trending, "#/list/trending/-/1") +
    row("Anime Movie", d.animeMovies, "#/list/animemovie/-/1") +
    wideRow("Ongoing terbaru", d.ongoing, "#/list/ongoing/-/1") +
    row("Movie &amp; Special", d.toku, "#/list/toku/-/1") +
    row("Donghua terbaru", d.donghua, "#/list/donghua/-/1") +
    row("Movie terbaru", d.movies, "#/list/movie/-/1") +
    `</div>`;
  initSpotlight();
  fillWide((d.ongoing || []).slice(0, 6));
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
const dropMovie = () => { window.__markBad(id); window.__markBad(m.id); toast("Film tidak bisa diputar, dihapus dari daftar"); location.hash = "#/"; };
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
      mountPlayer(box, streams, { title: m.title, poster: m.poster, key: `movie|${streamId}`, index: start, resume: 0, onIndex: setActive, onDead: dropMovie });
      saveHist({ slug: `movie-${streamId}`, title: m.title, poster: m.poster, type: "Movie", label: "Movie", rating: m.rating, href: `#/movie/${enc(id)}`, sub: "Film", posKey: `movie|${streamId}`, at: Date.now() });
      servers.onclick = e => {
        const b = e.target.closest("button"); if (!b) return;
        const at = curPlayer ? curPlayer.time() : 0;
        mountPlayer(box, streams, { title: m.title, poster: m.poster, key: `movie|${streamId}`, index: +b.dataset.i, resume: at, onIndex: setActive, onDead: dropMovie });
      };
    } catch (e) {
      return dropMovie();
      box.innerHTML = `<div class="state">Streaming film gagal dimuat: ${esc(e.message)}<br><br><button class="btn" id="movieRetry">Coba lagi</button></div>`;
      $("#movieRetry").onclick = startStream;
    }
  };
  $("#moviePlay").onclick = startStream;
}

const WEEKDAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const DAY_ALIAS = [
  ["senin", 0], ["monday", 0], ["selasa", 1], ["tuesday", 1], ["rabu", 2], ["wednesday", 2], ["kamis", 3], ["thursday", 3],
  ["jumat", 4], ["friday", 4], ["sabtu", 5], ["saturday", 5], ["minggu", 6], ["ahad", 6], ["sunday", 6],
  ["mon", 0], ["tue", 1], ["wed", 2], ["thu", 3], ["fri", 4], ["sat", 5], ["sun", 6]
];
const dayKey = value => {
  const v = String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");
  if (!v) return "";
  const hit = DAY_ALIAS.find(([k]) => v.includes(k));
  return hit ? WEEKDAYS[hit[1]] : "";
};
const epNum = v => { const m = String(v ?? "").match(/\d+(?:[.,]\d+)?/); return m ? m[0].replace(",", ".") : ""; };
const epBadge = s => { const n = epNum(s.latestEp); return `<span class="ep-badge" data-badge="${esc(s.slug)}" ${n ? "" : "hidden"}>EPS ${esc(n)}</span>`; };
const epLine = s => { const n = epNum(s.latestEp); return n ? `Update: Episode ${esc(n)}` : "Memeriksa episode…"; };
function fillScheduleEps(list, token) {
  const todo = list.filter(s => !epNum(s.latestEp));
  let i = 0;
  const worker = async () => {
    while (i < todo.length && token === scheduleView.tok) {
      const s = todo[i++];
      let n = "";
      try {
        const { episodes } = await getDetail(s.slug);
        const ok = (episodes || []).filter(e => e.streams?.length);
        const pool = ok.length ? ok : (episodes || []);
        n = pool.reduce((m, e) => Math.max(m, parseFloat(epNum(e.episode)) || 0), 0) || "";
      } catch {}
      s.latestEp = n ? String(n) : "";
      if (token !== scheduleView.tok) return;
      const line = view.querySelector(`[data-upd="${CSS.escape(s.slug)}"]`), bd = view.querySelector(`[data-badge="${CSS.escape(s.slug)}"]`);
      if (line) line.textContent = n ? `Update: Episode ${n}` : "Episode belum tersedia";
      if (bd && n) { bd.textContent = `EPS ${n}`; bd.hidden = false; }
    }
  };
  for (let k = 0; k < 3; k++) worker();
}
let scheduleCache = null;
async function scheduleView(selected = WEEKDAYS[(new Date().getDay() + 6) % 7]) {
  loading();
  if (!scheduleCache) scheduleCache = await api("/api/schedule");
  const items = scheduleCache || [];
  const chosen = WEEKDAYS.includes(selected) ? selected : WEEKDAYS[0];
  const filtered = items.filter(s => dayKey(s.airingDay) === chosen);
  const tabs = WEEKDAYS.map(d => `<button type="button" class="schedule-day ${d === chosen ? "on" : ""}" data-schedule-day="${d}"><span>${d.slice(0,3)}</span><b>${d}</b></button>`).join("");
  const cards = filtered.length
    ? `<div class="schedule-grid">${filtered.map(s => { seriesIndex.set(s.slug, s); return `<a class="schedule-card" href="#/anime/${enc(s.slug)}"><div class="schedule-poster">${posterImg(s)}${epBadge(s)}</div><div class="schedule-info"><span class="schedule-time">${esc(chosen)}</span><h3>${esc(s.title)}</h3><p>${esc(s.type || s.status || "Anime")}${s.rating ? ` · ★ ${esc(s.rating)}` : ""}</p><span class="schedule-upd" data-upd="${esc(s.slug)}">${epLine(s)}</span><span class="schedule-link">Lihat detail ${ic("chev-r")}</span></div></a>`; }).join("")}</div>`
    : `<div class="schedule-empty"><div class="schedule-empty-icon">${ic("calendar")}</div><h3>Belum ada jadwal untuk ${chosen}</h3><p>Data hari tayang belum tersedia dari sumber anime. Jadwal akan muncul otomatis jika informasi hari tayang disediakan scraper.</p><a class="btn ghost" href="#/list/ongoing/-/1">Lihat semua anime ongoing</a></div>`;
  view.innerHTML = page(`<div class="schedule-heading"><span class="eyebrow">RENA WEEKLY</span><h1>Jadwal <em>Anime</em></h1><p>Pantau anime yang tayang setiap hari.</p></div><div class="schedule-week">${tabs}</div><div class="schedule-results"><div class="sec-head"><h2>${chosen}</h2><span>${filtered.length} anime</span></div>${cards}</div>`);

  fillScheduleEps(filtered, scheduleView.tok = (scheduleView.tok || 0) + 1);
}



const KIND_TITLE = { trending: "Sedang tren", ongoing: "Ongoing", movie: "Movie", donghua: "Donghua", animemovie: "Anime Movie", toku: "Tokusatsu", recommendation: "Rekomendasi" };
async function listView(kind, value, pg, titleOverride) {
  loading();
  const v = value === "-" ? "" : value;
  const isToku = kind === "toku";
  const [items, secs] = await Promise.all([
    api(`/api/list?kind=${enc(kind)}&value=${enc(v)}&page=${pg}`),
    []
  ]);
  const tokuSecs = ""; // chip bagian (Kamen Rider, Ultraman, dst) dihapus: hanya "Tokusatsu"
  const base = kind === "search" ? `#/search/${enc(v)}` : `#/list/${kind}/${enc(value)}`;
  const title = titleOverride || (kind === "toku" ? "Movie &amp; Special" : kind === "genre" ? `Genre: ${esc(v)}` : KIND_TITLE[kind] || kind);
  const kinds = KIND_TITLE[kind] ? `<div class="kinds">${Object.entries(KIND_TITLE).map(([k, t]) => `<a class="genre-chip ${k === kind ? "on" : ""}" href="#/list/${k}/-/1">${t}</a>`).join("")}</div>` : "";
  view.innerHTML = page(`<h2 class="t" style="margin-bottom:14px">${title}</h2>` + kinds + tokuSecs +
    (items.length ? (kind === "ongoing" ? wideList(items) : `<div class="grid">${items.map(s => card(s)).join("")}</div>`) : '<div class="state">Tidak ada hasil.</div>') +
    `<div class="pager"><a class="btn ghost" aria-disabled="${pg <= 1}" href="${base}/${pg - 1}" aria-label="Sebelumnya">${ic("chev-l")}</a><b>${pg}</b><a class="btn ghost" aria-disabled="${items.length < (isToku ? 1 : 24)}" href="${base}/${pg + 1}" aria-label="Berikutnya">${ic("chev-r")}</a></div>`);
  if (kind === "ongoing") fillWide(items);
}

// ---------- format tanggal & views ----------
const BULAN = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
function fmtDate(v) {
  if (!v) return "";
  let d = typeof v === "number" || /^\d{10,13}$/.test(String(v)) ? new Date(+v < 1e12 ? +v * 1000 : +v) : new Date(v);
  if (isNaN(d)) return String(v).length < 24 ? String(v) : "";
  return `${d.getDate()} ${BULAN[d.getMonth()]}, ${d.getFullYear()}`;
}
function fmtViews(v) {
  const n = parseFloat(String(v).replace(/[^\d.]/g, ""));
  if (!v || !isFinite(n) || n <= 0) return "";
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(".", ",").replace(",0", "") + " jt";
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(".", ",").replace(",0", "") + " rb";
  return String(Math.round(n));
}

// ---------- sequel & lanjutan ----------
const normT = t => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const baseTitle = t => String(t || "").split(/[:\u2013\u2014]| - /)[0]
  .replace(/\b(season|musim|s)\s*\d+\b/gi, "").replace(/\b\d+(st|nd|rd|th)\s+season\b/gi, "")
  .replace(/\b(part|cour|bagian)\s*\d+\b/gi, "").replace(/\b(movie|ova|oad|special|sub indo|subtitle indonesia)\b/gi, "")
  .replace(/\s+[ivx]{1,4}$/i, "").replace(/\s+\d+$/, "").replace(/\s+/g, " ").trim();
const seasonNo = t => {
  const m = String(t).match(/(?:season|musim|s)\s*(\d+)/i) || String(t).match(/(\d+)(?:st|nd|rd|th)\s+season/i) || String(t).match(/\bpart\s*(\d+)/i);
  return m ? +m[1] : 1;
};
const seasonLabel = t => {
  const m = String(t).match(/(?:season|musim)\s*(\d+)/i) || String(t).match(/(\d+)(?:st|nd|rd|th)\s+season/i);
  if (m) return `Season ${m[1]}`;
  const p = String(t).match(/\bpart\s*(\d+)/i); if (p) return `Part ${p[1]}`;
  if (/movie|film/i.test(t)) return "Movie"; if (/ova|oad/i.test(t)) return "OVA"; if (/special/i.test(t)) return "Special";
  return "";
};
async function loadRelated(s, slug) {
  const box = $("#dtRel"); if (!box) return;
  const base = baseTitle(s.title), nb = normT(base), me = normT(s.title);
  let found = [];
  try {
    if (nb.length >= 3) found = (await api(`/api/list?kind=search&value=${enc(base)}&page=1`)) || [];
  } catch {}
  const seen = new Set([me]);
  const rel = found.filter(x => {
    const k = normT(x.title);
    if (!x.slug || x.slug === slug || !x.poster || !k || seen.has(k)) return false;
    if (!k.includes(nb)) return false;
    seen.add(k); return true;
  }).sort((p, q) => seasonNo(p.title) - seasonNo(q.title) || (+p.year || 0) - (+q.year || 0)).slice(0, 12);
  const cur = $("#dtRel"); if (!cur || cur !== box) return;
  $("#dtRelN").textContent = rel.length || "";
  box.innerHTML = rel.length
    ? `<div class="rel-list">${rel.map(x => { seriesIndex.set(x.slug, x); const lb = seasonLabel(x.title); return `<a class="rel-row" href="#/anime/${enc(x.slug)}"><div class="rel-p">${posterImg(x)}</div><div class="rel-i"><span class="rel-k">${esc(lb || "Lanjutan")}</span><h3>${esc(x.title)}</h3><p>${[x.type, x.status, x.year].filter(Boolean).map(esc).join(" · ")}${x.rating ? ` · ★ ${esc(x.rating)}` : ""}</p></div>${ic("chev-r")}</a>`; }).join("")}</div>`
    : '<div class="rel-none">Belum ada sequel atau lanjutan yang ditemukan untuk anime ini.</div>';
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
  const facts = [s.type, s.status, s.year, s.studio].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join("");
  const syn = s.synopsis || "Sinopsis belum tersedia.";
  const thumbFor = e => e.thumb || s.banner || s.poster || "";
  const tiles = eps.map(e => `<a class="ep-row ${e.streams.length ? (e.episode === start ? "on" : "") : "off"}" href="#/watch/${enc(slug)}/${enc(e.episode)}"><div class="ep-th">${thumbFor(e) ? `<img loading="lazy" src="${esc(img(thumbFor(e)))}" alt="" onerror="this.remove()">` : ""}<span class="ep-pl">${e.streams.length ? ic("play") : ""}</span></div><div class="ep-tx"><strong>Episode ${esc(e.episode)}</strong>${fmtDate(e.date) ? `<small>${esc(fmtDate(e.date))}</small>` : (e.title && e.title !== e.episode ? `<small>${esc(e.title)}</small>` : "")}</div>${fmtViews(e.views) ? `<span class="ep-vw"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>${esc(fmtViews(e.views))}</span>` : ""}</a>`).join("");
  view.innerHTML = `
  <div class="dt" style="--cover:url('${esc(bg)}')">
    <div class="dt-hero">
      <button type="button" class="dt-ic" onclick="history.length > 1 ? history.back() : (location.hash = '#/')" aria-label="Kembali">${ic("arrow-l")}</button>
      <button type="button" class="dt-ic ${isFav(slug) ? "fav-on" : ""}" data-fav="${esc(slug)}" aria-label="Favorit">${favIcon(slug)}</button>
    </div>
    <div class="dt-head">
      <div class="dt-poster">${posterImg(s)}</div>
      <div class="dt-id">
        <h1>${esc(s.title)}</h1>
        ${s.rating ? `<div class="dt-rate">${ic("star")}${esc(s.rating)}</div>` : ""}
        <div class="dt-facts">${facts}</div>
      </div>
    </div>
    ${start ? `<a class="btn lg dt-play" href="#/watch/${enc(slug)}/${enc(start)}">${ic("play")}${last ? "Lanjut episode " + esc(start) : "Tonton sekarang"}</a>` : '<p class="dt-none">Belum ada episode yang bisa ditonton.</p>'}
    <div class="dt-tabs" role="tablist"><button type="button" class="on" data-t="eps">Episode <em>${eps.length}</em></button><button type="button" data-t="info">Ringkasan</button><button type="button" data-t="rel">Sequel <em id="dtRelN"></em></button></div>
    <div class="dt-pane" id="dtEps"><div class="ep-list">${tiles}</div></div>
    <div class="dt-pane" id="dtRelPane" hidden><div id="dtRel"><div class="rel-none">Mencari sequel…</div></div></div>
    <div class="dt-pane" id="dtInfo" hidden>
      <p class="dt-syn" id="dtSyn">${esc(syn)}</p>
      ${syn.length > 220 ? '<button type="button" class="dt-link" id="dtMore">Baca selengkapnya</button>' : ""}
      ${genres ? `<div class="dt-genres">${genres}</div>` : ""}
    </div>
  </div>`;
  $$(".dt-tabs button").forEach(b => b.onclick = () => {
    $$(".dt-tabs button").forEach(x => x.classList.toggle("on", x === b));
    $("#dtEps").hidden = b.dataset.t !== "eps"; $("#dtInfo").hidden = b.dataset.t !== "info"; $("#dtRelPane").hidden = b.dataset.t !== "rel";
  });
  loadRelated(s, slug);
  const mb = $("#dtMore");
  if (mb) { $("#dtSyn").classList.add("clamp"); mb.onclick = () => { const o = $("#dtSyn").classList.toggle("clamp") === false; mb.textContent = o ? "Tutup" : "Baca selengkapnya"; }; }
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
  let bri = +store.get("rena_bri", 100) || 100;
  const applyBri = () => { v.style.filter = bri === 100 ? "" : `brightness(${bri / 100})`; };
  const slider = (id, min, max, step, val, txt) => `<div class="ms"><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"><b>${txt}</b></div>`;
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
    } else if (panel === "bright") {
      menu.innerHTML = head("Kecerahan") + slider("mBri", 40, 160, 5, bri, bri + "%") +
        `<button type="button" class="mi" data-reset="bri"><span>Atur ulang (100%)</span></button>`;
    } else if (panel === "vol") {
      const vv = v.muted ? 0 : Math.round(v.volume * 100);
      menu.innerHTML = head("Suara") + slider("mVol", 0, 100, 5, vv, vv + "%");
    } else if (panel === "server") {
      menu.innerHTML = head("Server") + S.map((s, i) => item(i, s.name, i === idx)).join("");
    } else {
      menu.innerHTML =
        `<button type="button" class="mi" data-go="quality"><span>Kualitas</span><em>${esc(qLabel())}</em>${ic("chev-r")}</button>` +
        `<button type="button" class="mi" data-go="speed"><span>Kecepatan</span><em>${v.playbackRate === 1 ? "Normal" : v.playbackRate + "x"}</em>${ic("chev-r")}</button>` +
        `<button type="button" class="mi" data-go="bright"><span>Kecerahan</span><em>${bri}%</em>${ic("chev-r")}</button>` +
        `<button type="button" class="mi" data-go="vol"><span>Suara</span><em>${v.muted ? 0 : Math.round(v.volume * 100)}%</em>${ic("chev-r")}</button>` +
        (S.length > 1 ? `<button type="button" class="mi" data-go="server"><span>Server</span><em>${esc(S[idx].name || "")}</em>${ic("chev-r")}</button>` : "");
    }
  }
  const openMenu = () => { menuOpen = true; panel = "main"; renderMenu(); menu.hidden = false; showUI(); };
  const closeMenu = () => { menuOpen = false; menu.hidden = true; showUI(); };
  menu.addEventListener("click", e => {
    e.stopPropagation();
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.go) { panel = b.dataset.go; renderMenu(); return; }
    if (b.dataset.reset === "bri") { bri = 100; store.set("rena_bri", bri); applyBri(); renderMenu(); return; }
    if (b.dataset.pick != null) {
      const i = +b.dataset.pick;
      if (panel === "quality") qItems()[i].run();
      else if (panel === "speed") v.playbackRate = SPEEDS[i];
      else if (panel === "server") { if (i !== idx) load(i, v.currentTime, !v.paused); }
      updateQ(); closeMenu();
    }
  });

  menu.addEventListener("input", e => {
    const r = e.target; if (r.type !== "range") return;
    const out = r.nextElementSibling;
    if (r.id === "mBri") { bri = +r.value; store.set("rena_bri", bri); applyBri(); out.textContent = bri + "%"; }
    else if (r.id === "mVol") { v.volume = r.value / 100; v.muted = v.volume === 0; store.set("rena_vol", v.volume); out.textContent = r.value + "%"; }
    showUI();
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
  const failedSrc = new Set();
  // Sumber gagal diputar -> otomatis coba server berikutnya (termasuk embed/iframe) sebelum menampilkan error.
  function fail() {
    failedSrc.add(idx);
    const nxt = S.findIndex((_, k) => !failedSrc.has(k));
    if (nxt >= 0 && !dead) { toast("Server gagal, mencoba server lain…"); return load(nxt, 0, true, true); }
    if (o.onDead) return o.onDead();
    spin(false); errEl.hidden = false; vp.classList.remove("idle");
  }
  async function load(i, at = 0, play = true, auto = false) {
    if (!auto) failedSrc.clear();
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

  v.volume = store.get("rena_vol", 1); applyBri(); setVolUI(); setProgress(0);
  const openQuality = () => { menuOpen = true; panel = "quality"; renderMenu(); menu.hidden = false; showUI(); };
  return { load, destroy, openQuality, time: () => v.currentTime || 0, playing: () => !v.paused };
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
  const cover = s.banner || s.poster || "", nth = next && (next.thumb || cover);
  const shareIt = async () => {
    const data = { title: `${s.title} Episode ${ep.episode}`, url: location.href };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(data.url); toast("Tautan disalin"); } } catch {}
  };
  view.innerHTML = `<div class="wrap page watch wv" style="--cover:url('${esc(img(cover))}')">
    <div class="watch-top"><a class="icon-btn" href="#/anime/${enc(slug)}" aria-label="Kembali">${ic("arrow-l")}</a>
      <div><h1>${esc(s.title)}</h1></div><span style="margin-left:auto">${favRound(slug)}</span></div>
    <div class="player" id="player"></div>
    <div class="wv-info"><div class="wv-ep"><small>${esc(s.title)}</small><h2>Episode ${esc(ep.episode)}</h2>${ep.title && ep.title !== ep.episode ? `<p>${esc(ep.title)}</p>` : fmtDate(ep.date) ? `<p>${esc(fmtDate(ep.date))}</p>` : ""}</div>
      <div class="wv-ct"><b>${idx + 1}</b><span>/ ${eps.length}</span></div></div>
    <div class="wv-bar">
      <button type="button" class="wv-chip" id="wvQ"><i id="wvQb">Auto</i><span>Ganti</span></button>
      ${ep.streams.length > 1 ? `<button type="button" class="wv-chip" id="wvS"><i id="wvSb">S1</i><span>Ganti Server</span></button>` : ""}
      <a class="wv-chip ic-only ${prev ? "" : "dis"}" ${prev ? `href="${href(prev)}"` : ""} aria-label="Episode sebelumnya">${ic("chev-l")}</a>
      <a class="wv-chip ic-only ${next ? "pri" : "dis"}" ${next ? `href="${href(next)}"` : ""} aria-label="Episode berikutnya">${ic("chev-r")}</a>
    </div>
    <div class="wv-bar" id="wvStrip">
      <a class="wv-chip" href="#/anime/${enc(slug)}">${ic("tune")}Detail</a>
      <button type="button" class="wv-chip" id="wvShare">${ic("fwd10")}Bagikan</button>
      ${eps.map(e => `<a class="wv-ep-chip ${e.episode === ep.episode ? "on" : e.streams.length ? "" : "off"}" href="${href(e)}">${esc(e.episode)}</a>`).join("")}
    </div>
    ${next ? `<a class="wv-next" href="${href(next)}"><div class="wv-nth">${nth ? `<img loading="lazy" src="${esc(img(nth))}" alt="" onerror="this.remove()">` : ""}<span>${ic("play")}</span></div><div><small>SELANJUTNYA</small><strong>Episode ${esc(next.episode)}</strong>${fmtDate(next.date) ? `<em>${esc(fmtDate(next.date))}</em>` : ""}</div></a>` : ""}
    <section class="cm" id="cm"></section>
  </div>`;
  mountComments($("#cm"), `${slug}|${ep.episode}`);
  $("#wvShare").onclick = shareIt;
  $("#wvQ").onclick = () => { if (curPlayer?.openQuality) curPlayer.openQuality(); else toast("Kualitas diatur dari pemutar bawaan"); };
  { const t = setInterval(() => { const q = $("#wvQb"); if (!q || !document.body.contains(q)) return clearInterval(t); const l = $(".ql", $("#player")); if (l && l.textContent) q.textContent = l.textContent; }, 700); }
  { const st = $("#wvStrip"), on = st && st.querySelector(".wv-ep-chip.on"); if (on) st.scrollLeft = on.offsetLeft - st.clientWidth / 2 + on.clientWidth / 2; }
  const box = $("#player");
  if (!ep.streams.length) box.innerHTML = '<div class="state">Episode ini belum punya tautan streaming.</div>';
  else {
    const key = `${slug}|${ep.episode}`;
    let curSrv = 0;
    const setActive = i => { curSrv = i; const b = $("#wvSb"); if (b) b.textContent = "S" + (i + 1); };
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
    const switchServer = i => { const at = curPlayer ? curPlayer.time() : 0; setActive(i); mountPlayer(box, ep.streams, { ...ctx, index: i, resume: at }); };
    const sb = $("#wvS");
    if (sb) sb.onclick = () => askPick({ title: "Pilih server", items: ep.streams.map((x, k) => ({ label: x.name, on: k === curSrv })) }).then(k => { if (k != null && k !== curSrv) switchServer(k); });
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
function historyView() {
  const hist = readHist();
  view.innerHTML = page(`<div class="page-head"><h2 class="t">Riwayat tonton</h2>${hist.length ? `<button type="button" class="btn ghost" data-clear="1">${ic("trash")}Hapus semua</button>` : ""}</div>` +
    (hist.length
      ? `<div class="grid">${hist.map(x => item(
          card(x, histHref(x), `<small>${esc(histSub(x))}${x.at ? ` · ${ago(x.at)}` : ""}</small>`, progOf(x)),
          `<button type="button" class="rm" data-rmh="${esc(x.slug)}" aria-label="Hapus dari riwayat">${ic("close")}</button>`)).join("")}</div>`
      : `<div class="empty">${ic("history")}<p>Belum ada riwayat. Tokusatsu, anime, donghua, dan film yang kamu tonton akan muncul di sini.</p><a class="btn" href="#/">Cari anime</a></div>`));
}
function favView() {
  const favs = readFav();
  view.innerHTML = page(`<div class="page-head"><h2 class="t">Favorit</h2></div>` +
    (favs.length
      ? `<div class="grid">${favs.map(x => item(card(x),
          `<button type="button" class="rm fav-on" data-fav="${esc(x.slug)}" aria-label="Hapus dari favorit">${ic("heart-fill")}</button>`)).join("")}</div>`
      : `<div class="empty">${ic("heart")}<p>Belum ada favorit. Tekan ikon hati di halaman judul untuk menyimpannya.</p><a class="btn" href="#/">Cari anime</a></div>`));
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
  const day = e.target.closest("[data-schedule-day]");
  if (day) { scheduleView(day.dataset.scheduleDay).catch(pageFail); return; }
  const r = e.target.closest("[data-rmh]");
  if (r) { e.preventDefault(); store.set(HIST, readHist().filter(x => x.slug !== r.dataset.rmh)); route(); return; }
  if (e.target.closest("[data-clear]")) {
    askConfirm({ title: "Hapus semua riwayat?", text: "Semua anime yang pernah kamu tonton akan dihapus dari riwayat. Tindakan ini tidak bisa dibatalkan.", ok: "Hapus semua", cancel: "Batal" })
      .then(yes => { if (yes) { store.set(HIST, []); route(); toast("Riwayat dihapus"); } });
  }
});

// =====================================================================
//  PROFIL PENGGUNA & KOMENTAR
// =====================================================================
const PROF = "rena_profile";
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).toLowerCase();
function readProf() {
  let p = store.get(PROF, null);
  if (!p || !p.id) { p = { id: newId(), name: "Penonton" + Math.floor(1000 + Math.random() * 9000), bio: "", avatar: "", created: Date.now() }; store.set(PROF, p); }
  return p;
}
const hueOf = s => { let h = 0; for (const c of String(s || "?")) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const avatarHtml = (u, cls = "") => u?.avatar && String(u.avatar).startsWith("data:image/")
  ? `<span class="av ${cls}"><img src="${esc(u.avatar)}" alt=""></span>`
  : `<span class="av ${cls}" style="--h:${hueOf(u?.name)}">${esc(String(u?.name || "?").trim().charAt(0).toUpperCase())}</span>`;
function renderProfBtn() { const b = $("#profBtn"); if (b) b.innerHTML = avatarHtml(readProf(), "sm"); }
renderProfBtn();

async function apiPost(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }).catch(() => { throw new Error("Tidak bisa terhubung ke server"); });
  const j = await r.json().catch(() => null);
  if (!j || j.status === false) throw new Error(j?.message || "Permintaan gagal");
  return j.data;
}
let profSynced = false;
async function syncProfile(force = false) {
  if (profSynced && !force) return;
  const p = readProf();
  await apiPost("/api/profile", { id: p.id, name: p.name, bio: p.bio, avatar: p.avatar });
  profSynced = true;
}

// foto profil: potong persegi 128px lalu kompres
function resizeAvatar(file) {
  return new Promise((ok, no) => {
    if (!file || !/^image\//.test(file.type)) return no(new Error("Pilih file gambar"));
    const fr = new FileReader();
    fr.onerror = () => no(new Error("Gagal membaca gambar"));
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => no(new Error("Gambar tidak valid"));
      im.onload = () => {
        const S = 128, c = document.createElement("canvas"); c.width = c.height = S;
        const m = Math.min(im.width, im.height), sx = (im.width - m) / 2, sy = (im.height - m) / 2;
        c.getContext("2d").drawImage(im, sx, sy, m, m, 0, 0, S, S);
        ok(c.toDataURL("image/jpeg", 0.82));
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

function openSheet(inner, cls = "") {
  const el = document.createElement("div");
  el.className = "dlg sheet " + cls;
  el.innerHTML = `<div class="dlg-box" role="dialog" aria-modal="true">${inner}</div>`;
  document.body.appendChild(el);
  document.body.classList.add("noscroll");
  requestAnimationFrame(() => el.classList.add("show"));
  const close = () => { el.classList.remove("show"); document.body.classList.remove("noscroll"); setTimeout(() => el.remove(), 180); };
  el.addEventListener("click", e => { if (e.target === el) close(); });
  return { el, close };
}

function editProfile() {
  const p = { ...readProf() };
  let av = p.avatar;
  const { el, close } = openSheet(`<h3>Edit profil</h3>
    <div class="ep-av"><button type="button" class="ep-pick" id="epPick" aria-label="Ganti foto">${avatarHtml({ ...p, avatar: av }, "xl")}<span class="ep-cam">${ic("camera")}</span></button>
      <div><button type="button" class="btn ghost" id="epChange">Ganti foto</button><button type="button" class="dt-link" id="epDel">Hapus foto</button></div>
      <input type="file" id="epFile" accept="image/*" hidden></div>
    <label class="fld"><span>Nama</span><input id="epName" maxlength="24" value="${esc(p.name)}" autocomplete="off"></label>
    <label class="fld"><span>Bio <em id="epCnt">${p.bio.length}/160</em></span><textarea id="epBio" rows="3" maxlength="160" placeholder="Ceritakan sedikit tentang dirimu…">${esc(p.bio)}</textarea></label>
    <div class="dlg-act"><button type="button" class="btn ghost" id="epCancel">Batal</button><button type="button" class="btn" id="epSave">Simpan</button></div>`);
  const paint = () => { $("#epPick .av", el).outerHTML = avatarHtml({ name: $("#epName", el).value || p.name, avatar: av }, "xl"); };
  const pick = () => $("#epFile", el).click();
  $("#epPick", el).onclick = pick; $("#epChange", el).onclick = pick;
  $("#epDel", el).onclick = () => { av = ""; paint(); };
  $("#epName", el).oninput = () => { if (!av) paint(); };
  $("#epBio", el).oninput = e => { $("#epCnt", el).textContent = `${e.target.value.length}/160`; };
  $("#epFile", el).onchange = async e => {
    try { av = await resizeAvatar(e.target.files[0]); paint(); } catch (er) { toast(er.message); }
    e.target.value = "";
  };
  $("#epCancel", el).onclick = close;
  $("#epSave", el).onclick = async () => {
    const name = $("#epName", el).value.replace(/\s+/g, " ").trim(), bio = $("#epBio", el).value.trim();
    if (name.length < 2) return toast("Nama minimal 2 karakter");
    store.set(PROF, { ...p, name, bio, avatar: av });
    renderProfBtn(); close();
    try { await syncProfile(true); toast("Profil disimpan"); }
    catch (er) { profSynced = false; toast("Tersimpan di perangkat. Sinkron ke server gagal: " + er.message); }
    if (location.hash.startsWith("#/profil") || location.hash.startsWith("#/watch")) route();
  };
}

async function showUserCard(uid) {
  const me = readProf();
  const { el, close } = openSheet(`<div class="uc"><div class="state">Memuat profil…</div></div>`);
  try {
    const u = uid === me.id ? { ...me, joined: me.created } : await api(`/api/profile?id=${enc(uid)}`);
    let n = "";
    try { n = (await api(`/api/profile?id=${enc(uid)}`)).comments; } catch {}
    $(".uc", el).innerHTML = `${avatarHtml(u, "xl")}<h3>${esc(u.name)}${uid === me.id ? ' <em class="you">Kamu</em>' : ""}</h3>
      <p class="uc-bio">${u.bio ? esc(u.bio) : '<span class="mute">Belum ada bio.</span>'}</p>
      <div class="uc-stats">${n !== "" ? `<div><b>${n}</b><span>Komentar</span></div>` : ""}<div><b>${u.joined ? new Date(u.joined).toLocaleDateString("id-ID", { month: "short", year: "numeric" }) : "-"}</b><span>Bergabung</span></div></div>
      ${uid === me.id ? '<button type="button" class="btn" id="ucEdit">Edit profil</button>' : '<button type="button" class="btn ghost" id="ucClose">Tutup</button>'}`;
    const ed = $("#ucEdit", el); if (ed) ed.onclick = () => { close(); editProfile(); };
    const cl = $("#ucClose", el); if (cl) cl.onclick = close;
  } catch (e) { $(".uc", el).innerHTML = `<div class="state">${esc(e.message)}</div><button type="button" class="btn ghost" id="ucClose">Tutup</button>`; $("#ucClose", el).onclick = close; }
}

let profTab = "hist";
function profileView() {
  const p = readProf(), hist = readHist(), favs = readFav(), st = store.get(STREAK, { count: 0, best: 0 });
  const histHtml = hist.length
    ? `<div class="grid">${hist.map(x => item(card(x, histHref(x), `<small>${esc(histSub(x))}${x.at ? ` · ${ago(x.at)}` : ""}</small>`, progOf(x)), `<button type="button" class="rm" data-rmh="${esc(x.slug)}" aria-label="Hapus dari riwayat">${ic("close")}</button>`)).join("")}</div>`
    : `<div class="empty">${ic("history")}<p>Belum ada riwayat tonton.</p><a class="btn" href="#/">Cari anime</a></div>`;
  const favHtml = favs.length
    ? `<div class="grid">${favs.map(x => card(x)).join("")}</div>`
    : `<div class="empty">${ic("heart")}<p>Belum ada favorit.</p></div>`;
  view.innerHTML = page(`<div class="pv">
    <div class="pv-cover" style="--h:${hueOf(p.name)}"></div>
    <div class="pv-head">${avatarHtml(p, "xxl")}
      <div class="pv-id"><h1>${esc(p.name)}</h1><p class="pv-bio">${p.bio ? esc(p.bio) : '<span class="mute">Belum ada bio. Ketuk Edit profil untuk menulis.</span>'}</p></div>
      <button type="button" class="btn" id="pvEdit">${ic("edit")}Edit profil</button></div>
    <div class="pv-stats"><div><b>${hist.length}</b><span>Riwayat</span></div><div><b>${favs.length}</b><span>Favorit</span></div><div><b id="pvCm">-</b><span>Komentar</span></div><div><b>${st.best || 0}</b><span>Rekor streak</span></div></div>
    <div class="dt-tabs pv-tabs"><button type="button" data-pt="hist" class="${profTab === "hist" ? "on" : ""}">Riwayat</button><button type="button" data-pt="fav" class="${profTab === "fav" ? "on" : ""}">Favorit</button></div>
    ${profTab === "hist" && hist.length ? `<div class="pv-clear"><button type="button" class="btn ghost" data-clear="1">${ic("trash")}Hapus semua riwayat</button></div>` : ""}
    <div id="pvBody">${profTab === "hist" ? histHtml : favHtml}</div></div>`);
  $("#pvEdit").onclick = editProfile;
  $$(".pv-tabs button").forEach(b => b.onclick = () => { profTab = b.dataset.pt; profileView(); });
  api(`/api/profile?id=${enc(p.id)}`).then(r => { const e = $("#pvCm"); if (e) e.textContent = r.comments; }).catch(() => { const e = $("#pvCm"); if (e) e.textContent = "0"; });
}

// ---------- komentar ----------
function mountComments(box, key) {
  let sort = "new", openReply = "";
  const me = () => readProf();
  box.innerHTML = `<div class="cm-head"><h3>Komentar <em id="cmN"></em></h3><div class="cm-sort"><button type="button" class="on" data-s="new">Terbaru</button><button type="button" data-s="top">Teratas</button></div></div>
    <div class="cm-as">Berkomentar sebagai <b>${esc(me().name)}</b> · <a href="#/profil">ubah profil</a></div>
    <div class="cm-form">${avatarHtml(me(), "md")}<textarea id="cmText" rows="1" maxlength="500" placeholder="Tulis komentar…"></textarea><button type="button" class="cm-send" id="cmSend" aria-label="Kirim">${ic("send")}</button></div>
    <div class="cm-list" id="cmList"><div class="rel-none">Memuat komentar…</div></div>`;
  const list = $("#cmList", box), ta = $("#cmText", box);
  const grow = t => { t.style.height = "auto"; t.style.height = Math.min(120, t.scrollHeight) + "px"; };
  ta.oninput = () => grow(ta);
  const one = (c, isReply) => `<article class="cm-item ${isReply ? "rep" : ""}" data-id="${esc(c.id)}">
    <button type="button" class="cm-av" data-user="${esc(c.user.id)}" aria-label="Lihat profil">${avatarHtml(c.user, "md")}</button>
    <div class="cm-main"><div class="cm-top"><b data-user="${esc(c.user.id)}">${esc(c.user.name)}</b><span>${ago(c.at)}</span></div>
      <p class="cm-tx">${esc(c.text)}</p>
      <div class="cm-act"><button type="button" class="${c.liked ? "liked" : ""}" data-like="${esc(c.id)}">${ic("thumb")}<span>${c.likes || ""}</span></button>
        ${isReply ? "" : `<button type="button" data-reply="${esc(c.id)}">Balas${c.replies?.length ? ` (${c.replies.length})` : ""}</button>`}
        ${c.mine ? `<button type="button" class="del" data-del="${esc(c.id)}">Hapus</button>` : ""}</div>
      ${isReply ? "" : `${c.replies?.length ? `<div class="cm-reps">${c.replies.map(r => one(r, true)).join("")}</div>` : ""}<div class="cm-rform" data-rf="${esc(c.id)}" ${openReply === c.id ? "" : "hidden"}><textarea rows="1" maxlength="500" placeholder="Balas ${esc(c.user.name)}…"></textarea><button type="button" class="cm-send" data-rsend="${esc(c.id)}" aria-label="Kirim balasan">${ic("send")}</button></div>`}
    </div></article>`;
  async function load() {
    try {
      const r = await api(`/api/comments?key=${enc(key)}&sort=${sort}&uid=${enc(me().id)}`);
      $("#cmN", box).textContent = r.total ? `(${r.total})` : "";
      list.innerHTML = r.items.length ? r.items.map(c => one(c, false)).join("") : '<div class="rel-none">Belum ada komentar. Jadilah yang pertama!</div>';
    } catch (e) { list.innerHTML = `<div class="rel-none">Komentar belum bisa dimuat: ${esc(e.message)}</div>`; }
  }
  async function post(text, parent = "") {
    text = text.trim(); if (!text) return toast("Komentar tidak boleh kosong");
    try {
      await syncProfile();
      await apiPost("/api/comments", { uid: me().id, key, text, parent });
      openReply = ""; await load(); return true;
    } catch (e) { profSynced = false; toast(e.message); }
  }
  $("#cmSend", box).onclick = async () => { if (await post(ta.value)) { ta.value = ""; grow(ta); } };
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("#cmSend", box).click(); } });
  box.addEventListener("input", e => { if (e.target.matches(".cm-rform textarea")) grow(e.target); });
  box.addEventListener("click", async e => {
    const s = e.target.closest("[data-s]");
    if (s) { sort = s.dataset.s; $$(".cm-sort button", box).forEach(x => x.classList.toggle("on", x === s)); return load(); }
    const u = e.target.closest("[data-user]"); if (u) return showUserCard(u.dataset.user);
    const lk = e.target.closest("[data-like]");
    if (lk) { try { await syncProfile(); await apiPost("/api/comments/like", { uid: me().id, id: lk.dataset.like }); await load(); } catch (er) { profSynced = false; toast(er.message); } return; }
    const rp = e.target.closest("[data-reply]");
    if (rp) { openReply = openReply === rp.dataset.reply ? "" : rp.dataset.reply; $$(".cm-rform", box).forEach(f => { f.hidden = f.dataset.rf !== openReply; }); const f = $(`.cm-rform[data-rf="${CSS.escape(openReply)}"] textarea`, box); if (f) f.focus(); return; }
    const rs = e.target.closest("[data-rsend]");
    if (rs) { const t = $("textarea", rs.parentElement); if (await post(t.value, rs.dataset.rsend)) t.value = ""; return; }
    const dl = e.target.closest("[data-del]");
    if (dl) {
      if (!(await askConfirm({ title: "Hapus komentar?", text: "Komentar beserta balasannya akan dihapus.", ok: "Hapus", cancel: "Batal" }))) return;
      try { await apiPost("/api/comments/delete", { uid: me().id, id: dl.dataset.del }); await load(); toast("Komentar dihapus"); } catch (er) { toast(er.message); }
    }
  });
  load();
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
const FORMATS = ["TV", "Movie", "OVA", "ONA", "Special", "Donghua"];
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
      if (sf.genre) {
        items = await api(`/api/list?kind=genre&value=${enc(sf.genre)}&page=1`);
        if (q) items = items.filter(x => nk(x.title).includes(nk(q)));
      } else if (q) items = await api(`/api/list?kind=search&value=${enc(q)}&page=1`);
      else {
        const lists = await Promise.allSettled(["ongoing", "trending", "recommendation", "donghua", "toku"].map(k => api(`/api/list?kind=${k}&value=&page=1`)));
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
  else if (a === "list") key = ["ongoing", "movie"].includes(b) ? b : ["trending", "recommendation", "donghua", "toku", "animemovie"].includes(b) ? "home" : "";
  else if (a === "jadwal") key = "schedule";
  else if (a === "favorit") key = "fav";
  else if (a === "riwayat") key = "history";
  dockApi.set(DOCK_KEYS.indexOf(key));
  document.body.classList.toggle("is-home", !a);
  document.body.classList.toggle("is-watch", a === "watch");
  document.body.classList.toggle("is-detail", a === "anime");
}
async function route() {
  const [a, b, c, d, e5] = location.hash.replace(/^#\/?/, "").split("/").map(x => decodeURIComponent(x));
  destroyPlayer();
  closeSearch();
  setNav(a, b);
  scrollTo(0, 0); onScroll();
  document.title = "ReNaNIME - Stream";
  try {
    if (a === "anime" && b) await animeView(b);
    else if (a === "movie" && b) await movieView(b);
    else if (a === "watch" && b && c) await watch(b, c);
    else if (a === "list" && b) await listView(b, c || "-", parseInt(d) || 1);
    else if (a === "search" && b) await listView("search", b, parseInt(c) || 1, `Hasil: ${esc(b)}`);
    else if (a === "jadwal") await scheduleView(b || WEEKDAYS[(new Date().getDay() + 6) % 7]);
    else if (a === "favorit") favView();
    else if (a === "riwayat") historyView();
    else if (a === "profil") profileView();
    else await home();
  } catch (e) { pageFail(e); }
}
window.route = route;
window.addEventListener("hashchange", route);
route();
