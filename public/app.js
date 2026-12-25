const $ = (s, e = document) => e.querySelector(s);
const $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const enc = encodeURIComponent;
const img = u => (u ? `/api/image?url=${enc(u)}${/komiku\.|kiryuu\./i.test(u) ? `&ref=${enc(/komiku\./i.test(u) ? "https://komiku.org/" : "https://v8.kiryuu.to/")}` : ""}` : "");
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
  if (i >= 0) { list.splice(i, 1); store.set(FAV, list); try { pushLists(); } catch {} return false; }
  const s = seriesIndex.get(slug);
  if (!s) return null;
  list.unshift({ slug, id: s.id, mediaType: s.mediaType, title: s.title, poster: s.poster, type: s.type, label: s.label, rating: s.rating, at: Date.now() });
  store.set(FAV, list.slice(0, 300)); try { pushLists(); } catch {}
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
    el.innerHTML = `<div class="dlg-box" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><div class="pick-list">${items.map((x, i) => `<button type="button" class="pick ${x.on ? "on" : ""}" data-i="${i}">${x.tag === "" ? "" : `<b>${esc(x.tag ?? "S" + (i + 1))}</b>`}<span>${esc(x.label)}</span>${ic("check")}</button>`).join("")}</div></div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add("show"));
    const done = v => { el.classList.remove("show"); setTimeout(() => el.remove(), 180); res(v); };
    el.addEventListener("click", e => { if (e.target === el) return done(null); const b = e.target.closest("[data-i]"); if (b) done(+b.dataset.i); });
  });
}

function toast(m) {
  const t = $("#toast"); t.textContent = m; t.classList.toggle("err", /gagal|tidak|belum|kurang|habis|berakhir/i.test(m)); t.classList.add("show");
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
const saveHist = e => { store.set(HIST, [e, ...readHist().filter(x => x.slug !== e.slug)].slice(0, 60)); try { pushLists(); } catch {} };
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
const card = (s, href, sub, pct) => !s.poster || (s.mediaType === "movie" && isBad(s.id || s.detailId)) ? "" : (seriesIndex.has(s.slug) && s.type === undefined || seriesIndex.set(s.slug, s), `<a class="card" ${s.mediaType === "movie" ? `data-bad="${esc(s.id || s.detailId)}"` : ""} href="${href || (s.mediaType === "movie" ? `#/movie/${enc(s.id || s.detailId)}` : s.mediaType === "komik" ? `#/kdetail/${enc(s.slug)}` : s.mediaType === "drama" ? `#/drama/${enc(s.id)}` : `#/anime/${enc(s.slug)}`)}"><div class="poster">${cardImg(s)}${s.label || s.type || s.status ? `<span class="badge">${esc(s.label || s.type || s.status)}</span>` : ""}${s.rating ? `<span class="rate">${ic("star")}${esc(s.rating)}</span>` : ""}<span class="hover">${ic("play")}</span>${pct ? `<div class="prog"><i style="width:${pct}%"></i></div>` : ""}</div><h3>${esc(s.title)}</h3>${sub || ""}</a>`);
// ---------- kartu lebar (gaya Rekomendasi) untuk Ongoing ----------
const wideCard = s => {
  const mt = s.mediaType, movie = mt === "movie";
  if (movie && isBad(s.id || s.detailId)) return "";
  const href = movie ? `#/movie/${enc(s.id || s.detailId)}` : mt === "komik" ? `#/kdetail/${enc(s.slug)}` : mt === "drama" ? `#/drama/${enc(s.id)}` : `#/anime/${enc(s.slug)}`;
  const pic = mt === "komik" ? `<img loading="lazy" src="${esc(kimg(s.poster))}" alt="${esc(s.title)}" onerror="this.remove()">`
    : movie ? posterImg(s).replace("this.closest('.poster, .schedule-poster, .detail-poster')?.classList.add('image-failed');this.removeAttribute('src')", "const c=this.closest('.wcard');window.__markBad(c.dataset.bad);c.remove()")
    : posterImg(s);
  seriesIndex.has(s.slug) || seriesIndex.set(s.slug, s);
  const gen = (s.genres || []).slice(0, 3).map(g => `<span class="wg">${esc(typeof g === "object" ? g.name || g.title || "" : g)}</span>`).join("");
  const up = s.provider === "anilist";
  const n = up ? "" : epNum(s.totalEps || s.latestEp);
  const when = up && s.start ? fmtDate(s.start) : s.year;
  return `<a class="wcard" href="${href}" data-w="${esc(s.slug)}" ${movie ? `data-bad="${esc(s.id || s.detailId)}"` : ""}><div class="wposter">${pic}<span class="ep-badge" data-wb ${n ? "" : "hidden"}>EPS ${esc(n)}</span></div>
    <div class="wbody"><div class="wchips"><span class="wchip" data-ws>${esc(s.status || s.label || s.type || "Ongoing")}</span>${when ? `<span class="wdate">${esc(when)}</span>` : ""}</div>
    <h3>${esc(s.title)}</h3><div class="wgens" data-wg>${gen}</div>
    <div class="wmeta" data-wm>${[s.studio ? esc(s.studio) : "", s.latest ? esc(s.latest) : "", s.rating ? `${ic("star")}${esc(s.rating)}` : ""].filter(Boolean).join('<i>•</i>')}</div>
    <p class="wsyn" data-wy>${esc(s.synopsis || "")}</p></div></a>`;
};
const wideList = list => `<div class="wlist">${list.filter(s => s.poster).map(wideCard).join("")}</div>`;
function fillWide(list) {
  const todo = list.filter(s => s.poster && (s.mediaType === "movie" ? !s.synopsis : !(s.genres || []).length || !s.synopsis || (s.provider !== "anilist" && !epNum(s.totalEps || s.latestEp))));
  let i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const s = todo[i++];
      try {
        let d, episodes;
        if (s.mediaType === "drama") { d = await api(`/api/drama?slug=${enc(s.id)}`); episodes = (d.episodes || []).map(n => ({ episode: n })); }
        else if (s.mediaType === "movie") d = await api(`/api/movie-detail?id=${enc(s.id || s.detailId)}`);
        else if (s.mediaType === "komik") {
          const k = await api(`/api/komik/detail?slug=${enc(s.slug)}`);
          const g = Array.isArray(k.genre) ? k.genre : String(k.genre || "").split(",").map(x => x.trim()).filter(Boolean);
          d = { genres: g, synopsis: k.synopsis || k.description || "", studio: k.author };
        } else ({ series: d, episodes } = await getDetail(s.slug));
        const el = view.querySelector(`[data-w="${CSS.escape(s.slug)}"]`); if (!el) continue;
        const eps = episodes || [], mx = eps.reduce((m, e) => Math.max(m, parseFloat(epNum(e.episode)) || 0), 0) || eps.length;
        const bd = el.querySelector("[data-wb]"); if (bd && mx) { bd.textContent = `EPS ${mx}`; bd.hidden = false; }
        const g = el.querySelector("[data-wg]"); if (g && !g.children.length) g.innerHTML = (d.genres || []).slice(0, 3).map(x => `<span class="wg">${esc(x)}</span>`).join("");
        const m = el.querySelector("[data-wm]"); if (m && !m.textContent.trim()) m.innerHTML = [d.studio ? esc(d.studio) : "", d.rating ? `${ic("star")}${esc(d.rating)}` : ""].filter(Boolean).join("<i>•</i>");
        const y = el.querySelector("[data-wy]"); if (y && !y.textContent.trim()) y.textContent = d.synopsis || "";
      } catch {}
    }
  };
  // drama lewat Cloudflare di server: ambil satu-satu saja
  for (let k = 0; k < (list[0]?.mediaType === "drama" ? 1 : 3); k++) worker();
}
const wideRow = (title, list, more) => list?.length ? `<section class="sec"><div class="sec-head"><h2>${title}</h2>${more ? `<a href="${more}">Lihat semua${ic("chev-r")}</a>` : ""}</div>${wideList(list.slice(0, 6))}</section>` : "";
const row = (title, list, more) => list?.length ? `<section class="sec"><div class="sec-head"><h2>${title}</h2>${more ? `<a href="${more}">Lihat semua${ic("chev-r")}</a>` : ""}</div><div class="rail">${list.map(s => card(s)).join("")}</div></section>` : "";
const topList = (list, more) => { const l = (list || []).filter(x => x.poster).slice(0, 10); return l.length ? `<section class="sec"><div class="sec-head"><div><h2>Trending minggu ini</h2><p class="sub">Anime yang lagi ramai ditonton minggu ini</p></div><a href="${more}">Lihat semua${ic("chev-r")}</a></div><div class="rail toprail">${l.map((x, i) => `<div class="topitem"><b class="rk">${i + 1}</b>${card(x)}</div>`).join("")}</div></section>` : ""; };
const page = html => `<div class="wrap page">${html}</div>`;
const spinner = (txt = "Memuat…") => `<div class="state loader" role="status" aria-label="${txt}"><div class="spin"></div></div>`;
const loading = () => { view.innerHTML = spinner(); };
const pageFail = e => { view.innerHTML = page(`<div class="state err">Yah, gagal dimuat: ${esc(e.message)}<br><br><button class="btn" onclick="route()">Coba lagi</button></div>`); };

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
        <span class="spot-rank">#${i + 1} Spotlight</span>
        <h1><span class="spot-led" data-led-at="0.15">${esc(s.title)}</span></h1>
        ${meta ? `<div class="spot-meta">${meta}</div>` : ""}
        ${s.synopsis ? `<p>${esc(s.synopsis)}</p>` : ""}
        <div class="spot-actions">
          <a class="btn lg spot-play" href="#/anime/${enc(s.slug)}">${ic("play")}Tonton sekarang</a>
          <a class="btn ghost lg spot-info" href="#/anime/${enc(s.slug)}">Detail ${ic("chev-r")}</a>
          ${favRound(s.slug)}
        </div>
      </div>
      ${s.type ? `<div class="spot-tag">${esc(s.type)}</div>` : ""}
    </article>`;
  }).join("");
  const segs = list.map((s, i) => `<button type="button" style="--p:url('${esc(img(s.poster || s.banner))}')" class="${i ? "" : "on"}" data-go="${i}" aria-label="Slide ${i + 1}"><span></span></button>`).join("");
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


// leaderboard: border hanya tampil bila pengguna memang memasang border (tanpa border otomatis dari level)
const onlyEquipped = u => ({ ...u, bd: Number.isInteger(u?.bd) && u.bd > 0 ? u.bd : 0 });

// ---------- halaman ----------
let lbPeriod = "all";
async function fillLeader() {
  const box = $("#homeLb"); if (!box) return;
  const p = lbPeriod;
  const tabs = [["all", "Total"], ["day", "Harian"], ["week", "Mingguan"], ["month", "Bulanan"]].map(([k, l]) => `<button type="button" data-p="${k}" class="${p === k ? "on" : ""}">${l}</button>`).join("");
  let it = null; try { it = p === "all" ? (await api("/api/leaderboard")).items.slice(0, 8).map(u => ({ ...u, gain: u.xp })) : (await api(`/api/leaderboard/top?period=${p}`)).items; } catch {}
  if (!box.isConnected || p !== lbPeriod) return;
  const frame = u => onlyEquipped(u);
  const pod = (pos, f) => { const u = it[pos - 1]; return u
    ? `<button type="button" class="lb-pod p${pos}" data-user="${esc(u.id)}"><span>#${pos}</span>${avatarHtml(frame(u), "xl")}<b>${nameHtml(u)}</b>${tagsHtml(u)}<em>${fmtN(u.gain)} XP</em></button>`
    : `<div class="lb-pod p${pos}"><span>#${pos}</span><small>Masih kosong</small></div>`; };
  const body = !it ? `<div class="state">Peringkat gagal dimuat. Ketuk tab untuk coba lagi.</div>`
    : !it.length ? `<div class="state">Belum ada XP di periode ini. Nonton anime, baca komik, atau kirim komentar untuk jadi nomor 1.</div>`
    : `<div class="lb-top">${pod(2, 5)}${pod(1, 8)}${pod(3, 1)}</div>${it.slice(3).map((u, i) => `<button type="button" class="lb-row" data-user="${esc(u.id)}"><span>${i + 4}</span>${avatarHtml(onlyEquipped(u), "md")}<div><b>${nameHtml(u)}</b><small>${esc(u.title)}</small>${tagsHtml(u)}</div><em>${fmtN(u.gain)}</em></button>`).join("")}`;
  box.innerHTML = `<div class="lb-head"><h2>${ic("trophy")}Top Leaderboard</h2><div class="lb-tabs">${tabs}</div></div><div class="lb-card">${body}<a class="btn ghost lb-all" href="#/ranking">Papan peringkat lengkap</a></div>`;
  box.onclick = e => {
    const t = e.target.closest("[data-p]"); if (t) { lbPeriod = t.dataset.p; return fillLeader(); }
    const u = e.target.closest("[data-user]"); if (u) showUserCard(u.dataset.user);
  };
}
// ---------- beranda: hero, kategori, trending, update, koleksi ----------
const hxHead = (icon, title, more) => `<div class="hx-head"><h2>${ic(icon)}${title}</h2><a href="${more}">Lihat Semua${ic("chev-r")}</a></div>`;
function hxHero(items) {
  const list = items.filter(s => s.banner || s.poster).slice(0, 5);
  if (!list.length) return "";
  const slides = list.map(s => { seriesIndex.set(s.slug, s); return `<article class="hx-slide tk">
    <div class="tk-art" style="background-image:url('${esc(img(s.banner || s.poster))}')"><h1>${esc(s.title)}</h1></div>
    <div class="tk-stub">${s.synopsis ? `<p>${esc(s.synopsis)}</p>` : "<p>Lagi ramai ditonton.</p>"}<a href="#/anime/${enc(s.slug)}" aria-label="Tonton ${esc(s.title)}">${ic("play")}Tonton</a></div></article>`; }).join("");
  return `<section class="hx-hero" aria-label="Anime trending"><div class="hx-frame tk-frame"><div class="hx-track" id="hxTrack">${slides}</div><span class="tk-count" id="hxCount">1 / ${list.length}</span></div>
    <div class="hx-dots tk-bars">${list.map((s, i) => `<button type="button" class="${i ? "" : "on"}" data-go="${i}" aria-label="${esc(s.title)}"></button>`).join("")}</div></section>`;
}
function initHxHero() {
  const t = $("#hxTrack"); if (!t) return;
  const dots = $$(".hx-dots button"), n = dots.length;
  const at = () => Math.round(t.scrollLeft / (t.clientWidth || 1));
  const go = i => t.scrollTo({ left: i * t.clientWidth, behavior: "smooth" });
  t.addEventListener("scroll", () => { const i = at(); $("#hxCount").textContent = `${i + 1} / ${n}`; dots.forEach((d, k) => d.classList.toggle("on", k === i)); }, { passive: true });
  dots.forEach((d, i) => d.onclick = () => go(i));
  clearInterval(initHxHero.t);
  if (n < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let touched = 0;
  t.addEventListener("pointerdown", () => { touched = Date.now(); });
  initHxHero.t = setInterval(() => { if (!t.isConnected) return clearInterval(initHxHero.t); if (!document.hidden && Date.now() - touched > 8000) go((at() + 1) % n); }, 6000);
}
const CAT_ICONS = {
  rank: '<path d="M4 20v-7h5v7M9 20V6h6v14M15 20v-10h5v10M3 20h18"/>',
  find: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  dm: '<path d="M21 4 3 11l7 3 3 7zM10 14 21 4"/>',
  shop: '<path d="M5 8h14l-1 12H6zM9 10V7a3 3 0 0 1 6 0v3"/>',
  tv: '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="m8 3 4 4 4-4"/>',
  reel: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 4v16M16 4v16"/>',
  clap: '<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5 3.5-5 3.5z"/>',
  manga: '<path d="M12 7C9 5 6 5 3 6v13c3-1 6-1 9 1 3-2 6-2 9-1V6c-3-1-6-1-9 1v13"/>'
};
const catIcon = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${CAT_ICONS[n]}</svg>`;
const hxCats = () => `<nav class="hx-cats" aria-label="Kategori">${[["tv", "Anime", "ongoing"], ["reel", "Film", "movie"], ["clap", "Drama", "drakor"], ["manga", "Manga", "komik"]].map(([i, l, k]) => `<a href="#/list/${k}/-/1">${catIcon(i)}<span>${l}</span></a>`).join("")}</nav>`;
function hxTrending(list) {
  const l = (list || []).filter(s => s.poster).slice(0, 10);
  if (!l.length) return "";
  return `<section class="hx-sec">${hxHead("spark", "Trending", "#/list/trending/-/1")}<div class="hx-rail">${l.map(s => { seriesIndex.set(s.slug, s); return `<a class="hx-card" href="#/anime/${enc(s.slug)}">${posterImg(s)}${s.type ? `<span class="hx-type">${esc(s.type)}</span>` : ""}<div><b>${esc(s.title)}</b>${s.rating ? `<span>${ic("star")}${esc(s.rating)}</span>` : ""}</div></a>`; }).join("")}</div></section>`;
}
function hxUpdates(list) {
  const l = (list || []).filter(s => s.poster).slice(0, 3);
  if (!l.length) return "";
  return `<section class="hx-sec">${hxHead("calendar", "Update Terbaru", "#/list/ongoing/-/1")}<div class="hx-ups">${l.map(s => { seriesIndex.set(s.slug, s); const n = epNum(s.latestEp); return `<a class="hx-up" href="#/anime/${enc(s.slug)}"><img loading="lazy" src="${esc(img(s.banner || s.poster))}" alt="" onerror="this.style.visibility='hidden'"><span class="hx-ut"><b>${esc(s.title)}</b><small data-hxep="${esc(s.slug)}">${n ? `Episode ${esc(n)}` : "Memeriksa episode…"}</small></span><em>${esc(dayKey(s.airingDay) || "Baru")}</em><i>${ic("play")}</i></a>`; }).join("")}</div></section>`;
}
function fillHxEps(list) {
  (list || []).filter(s => s.poster).slice(0, 3).filter(s => !epNum(s.latestEp)).forEach(async s => {
    let n = 0;
    try { const { episodes } = await getDetail(s.slug); n = (episodes || []).reduce((m, e) => Math.max(m, parseFloat(epNum(e.episode)) || 0), 0); } catch {}
    const el = view.querySelector(`[data-hxep="${CSS.escape(s.slug)}"]`); if (el) el.textContent = n ? `Episode ${n}` : "Lihat episode";
  });
}
// data beranda disimpan di perangkat: tampil langsung, diperbarui di belakang
const HOME_KEY = "rena_home";
let homeData = (() => { try { return JSON.parse(localStorage.getItem(HOME_KEY)); } catch { return null; } })(), homeReq = null;
const fetchHome = () => homeReq ||= api("/api/home").then(d => { homeData = d; try { localStorage.setItem(HOME_KEY, JSON.stringify(d)); } catch {} return d; }).finally(() => { homeReq = null; });
async function home() {
  let d = homeData;
  const fresh = fetchHome();
  if (d) fresh.catch(() => {});
  else {
    loading();
    const here = location.hash;
    window.homeReady = fresh.catch(() => {});
    d = await fresh;
    if (location.hash !== here) return;
  }
  // spotlight = anime populer (trending); banner hanya cadangan bila trending kosong
  const popular = (d.trending?.length ? d.trending : d.banners) || [];
  const hero = hxHero(popular);
  const hist = readHist().slice(0, 14);
  const cont = hist.length
    ? `<section class="sec"><div class="sec-head"><h2>Lanjut nonton &amp; baca</h2><a href="#/riwayat">Riwayat${ic("chev-r")}</a></div><div class="rail">${hist.map(x => card(x, histHref(x), `<small>${esc(histSub(x))}</small>`, progOf(x))).join("")}</div></section>`
    : "";
  const quick = `<nav class="pin" aria-label="Pintasan"><a href="#/ranking"><i>${catIcon("rank")}</i><span>Peringkat</span></a><button type="button" id="homeSearch"><i>${catIcon("find")}</i><span>Cari</span></button><a id="frBtn" href="#/teman"><i>${catIcon("dm")}</i><span>DM</span></a><a href="#/border"><i>${catIcon("shop")}</i><span>Shop</span></a></nav>`;
  const chatSec = `<a class="hc" href="#/chat" id="homeChat" aria-label="Buka chat publik"><div class="hc-empty">Memuat chat…</div></a>`;
  view.innerHTML = `<div class="wrap page hx">` + hero + hxCats() + hxTrending(d.trending) + hxUpdates(d.ongoing) + quick + chatSec +
    cont +
    row("Favoritmu", readFav().slice(0, 20), "#/favorit") +
    `<section class="sec" id="homeChars" hidden></section>` +
    `<section class="sec" id="homeLb"><div class="state">Memuat peringkat…</div></section>` +
    row("Anime Movie", d.animeMovies, "#/list/animemovie/-/1") +
    wideRow("Upcoming Anime", d.upcoming, "#/list/upcoming/-/1") +
    wideRow("Ongoing Anime", d.ongoing, "#/list/ongoing/-/1") +
    row("Tokusatsu", d.toku, "#/list/toku/-/1") +
    row("Donghua terbaru", d.donghua, "#/list/donghua/-/1") +
    `<section class="sec" id="homeKomik"></section>` +
    `<div id="homeDrama"></div>` +
    row("Movie terbaru", d.movies, "#/list/movie/-/1") +
    `</div>`;
  $("#homeSearch").onclick = openSearch;
  initHxHero();
  fillHxEps(d.ongoing);
  fillLeader();
  fillWide((d.ongoing || []).slice(0, 6));
  fillWide((d.upcoming || []).slice(0, 6));
  homeChat();
  fillKomik("#homeKomik");
  api("/api/list?kind=drakor&page=1").then(l => { const el = $("#homeDrama"); if (el) el.innerHTML = row("Drama Korea", l, "#/list/drakor/-/1"); }).catch(() => {});
  fillChars();
}

// karakter populer (Jikan/AniList lewat /api/characters)
const fmtFav = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(".", ",").replace(",0", "") + " jt" : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(".", ",").replace(",0", "") + " rb" : String(n || 0);
async function fillChars() {
  const box = $("#homeChars"); if (!box) return;
  let list = [];
  try { list = await api("/api/characters"); } catch { return; }
  if (!box.isConnected || !list?.length) return;
  box.innerHTML = `<div class="sec-head"><div><h2>Karakter populer</h2><p class="sub">Paling banyak difavoritkan penggemar</p></div></div><div class="rail charrail">${list.map((c, i) => `<button type="button" class="char" data-i="${i}"><span class="av"><img src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span><b>${esc(c.name)}</b><small>${ic("heart")}${fmtFav(c.favorites)}</small></button>`).join("")}</div>`;
  box.hidden = false;
  $$(".char", box).forEach(b => b.onclick = () => {
    const c = list[+b.dataset.i];
    const o = document.createElement("div"); o.className = "char-pop";
    o.innerHTML = `<div class="char-card" role="dialog" aria-label="${esc(c.name)}"><button type="button" class="x" aria-label="Tutup">×</button><img src="${esc(c.image)}" alt="" referrerpolicy="no-referrer"><h3>${esc(c.name)}</h3>${c.kanji ? `<p class="kj">${esc(c.kanji)}</p>` : ""}<p class="fv">${ic("heart")}${fmtFav(c.favorites)} favorit</p>${c.about ? `<p class="ab">${esc(c.about)}</p>` : ""}${c.url ? `<a class="btn ghost" href="${esc(c.url)}" target="_blank" rel="noopener">Lihat profil</a>` : ""}</div>`;
    o.onclick = e => { if (e.target === o || e.target.closest(".x")) o.remove(); };
    document.body.appendChild(o);
  });
}

// pratinjau chat terakhir di beranda (diperbarui tiap 10 detik selama masih di beranda)
async function homeChat() {
  const box = $("#homeChat"); if (!box) return;
  try {
    const r = await api("/api/chat?after=0"), m = r.items[r.items.length - 1];
    const head = `<span class="hc-ic">${ic("comment")}</span><b class="hc-ttl">Public Chat</b>`;
    box.innerHTML = head + (m
      ? `<span class="hc-msg">${avatarHtml(m.user, "xs")}<span class="hc-t"><em>${nameHtml(m.user)}</em>: ${m.sticker && !m.text ? "🖼 Stiker" : esc(m.text)}</span></span>`
      : `<span class="hc-t mute">Belum ada pesan, mulai obrolan!</span>`) + `<span class="hc-go">${ic("chev-r")}</span>`;
  } catch { box.innerHTML = `<span class="hc-ic">${ic("comment")}</span><b class="hc-ttl">Public Chat</b><span class="hc-t mute">Ketuk untuk membuka</span><span class="hc-go">${ic("chev-r")}</span>`; }
  clearTimeout(homeChat.t);
  homeChat.t = setTimeout(() => { if (document.body.contains($("#homeChat"))) homeChat(); }, 10000);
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
  <div class="dt dt2" style="--cover:url('${esc(bg)}')">
    ${dtTop()}
    ${dtHead({ title: m.title, poster: posterImg(m), rating: m.rating, type: "Movie", status: m.year, syn: m.synopsis })}
    <div class="dt-act"><button type="button" class="btn lg dt-play" id="moviePlay">${ic("play")}Tonton sekarang</button></div>
    <h3 class="dt-h">Ringkasan</h3><p class="dt-syn">${esc(m.synopsis) || "Sinopsis belum tersedia."}</p>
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
        mountPlayer(box, streams, { title: m.title, poster: m.poster, key: `movie|${streamId}`, index: +b.dataset.i, resume: at, manual: true, onIndex: setActive, onDead: dropMovie });
      };
    } catch (e) {
      return dropMovie();
      box.innerHTML = `<div class="state err">Streaming film gagal dimuat: ${esc(e.message)}<br><br><button class="btn" id="movieRetry">Coba lagi</button></div>`;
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



const KIND_TITLE = { upcoming: "Upcoming Anime", trending: "Trending minggu ini", ongoing: "Ongoing", movie: "Movie", donghua: "Donghua", animemovie: "Anime Movie", toku: "Tokusatsu", drakor: "Drama Korea", recommendation: "Rekomendasi", komik: "Komik" };
async function listView(kind, value, pg, titleOverride) {
  loading();
  const v = value === "-" ? "" : value;
  const isToku = kind === "toku", isKomik = kind === "komik", isWide = !!KIND_TITLE[kind];
  const fetchPage = n => isKomik ? api(`/api/komik/list?type=${enc(v)}&page=${n}`).then(l => l.map(x => ({ ...x, mediaType: "komik" }))) : api(`/api/list?kind=${enc(kind)}&value=${enc(v)}&page=${n}${kind === "search" ? "&komik=1" : ""}`);
  const [items, spot] = await Promise.all([fetchPage(pg), KIND_TITLE[kind] ? api("/api/home").then(d => (d.trending?.length ? d.trending : d.banners) || []).catch(() => []) : []]);
  const tokuSecs = isKomik ? `<div class="kinds">${[["-", "Semua"], ["manga", "Manga"], ["manhwa", "Manhwa"], ["manhua", "Manhua"]].map(([k, l]) => `<a class="genre-chip ${(v || "-") === k ? "on" : ""}" href="#/list/komik/${k}/1">${l}</a>`).join("")}</div>` : "";
  const title = titleOverride || (kind === "toku" ? "Tokusatsu" : kind === "genre" ? `Genre: ${esc(v)}` : KIND_TITLE[kind] || kind);
  const chipIc = { upcoming: "calendar", trending: "star", ongoing: "calendar", movie: "play", donghua: "tv", animemovie: "clap", toku: "spark", drakor: "clap", recommendation: "star", komik: "manga" };
  const kinds = KIND_TITLE[kind] ? `<nav class="fmt-bar" aria-label="Format"><div class="fmt-in">${Object.entries(KIND_TITLE).map(([k, t]) => `<a class="fmt-b ${k === kind ? "on" : ""}" href="#/list/${k}/-/1">${ic(chipIc[k])}${t}</a>`).join("")}</div></nav>` : "";
  const meta = s => { const y = s.year || (String(s.title).match(/\((\d{4})\)/) || [])[1]; return `<div class="lvx-meta">${y ? `<span>${ic("calendar")}${esc(y)}</span>` : ""}${s.rating ? `<span>${ic("star")}${esc(s.rating)}</span>` : ""}<i>${ic("play")}</i></div></a>`; };
  const one = s => isKomik ? kcard(s) : card(s).replace(/<\/a>$/, () => meta(s));
  const body = items.length
    ? (isWide ? `<div class="wlist" id="lvList">${items.filter(s => s.poster).map(wideCard).join("")}</div>` : `<div class="grid" id="lvList">${items.map(one).join("")}</div>`)
    : '<div class="state">Tidak ada hasil.</div>';
  view.innerHTML = page(`<div class="lvx"><div class="lvx-head">${hxHero(spot)}<div class="list-title-row"><div><h2 class="t">${ic("clap")}${title}</h2><small>Koleksi ${title}, siap ditonton!</small></div></div></div>` + kinds + tokuSecs + body + `<div class="lv-more" id="lvMore" style="text-align:center;padding:18px;opacity:.6;font-size:13px"></div></div>`);
  const loadedItems = [...items];
  initHxHero();
  if (isWide) fillWide(items);
  { const fi = $(".fmt-in"), fo = $(".fmt-b.on", fi || document); if (fi && fo) fi.scrollLeft = fo.offsetLeft - (fi.clientWidth - fo.offsetWidth) / 2; }
  const list = $("#lvList"), more = $("#lvMore");
  if (!list || !items.length) { more?.remove(); return; }
  const keyOf = s => s.slug || s.id || s.title;
  const seen = new Set(items.map(keyOf));
  let next = pg + 1, busy = false, done = false;
  const minFull = isToku || isKomik || kind === "drakor" ? 1 : 24;
  if (items.length < minFull) done = true;
  const io = new IntersectionObserver(async es => {
    if (!es.some(e => e.isIntersecting) || busy || done) return;
    if (!more.isConnected) { io.disconnect(); return; }
    busy = true; more.textContent = "Memuat…";
    try {
      const more_ = (await fetchPage(next++)).filter(s => { const k = keyOf(s); if (seen.has(k)) return false; seen.add(k); return true; });
      if (!more.isConnected) return io.disconnect();
      if (!more_.length) { done = true; more.textContent = "Sudah sampai akhir"; io.disconnect(); return; }
      loadedItems.push(...more_);
      list.insertAdjacentHTML("beforeend", more_.map(s => isWide ? wideCard(s) : one(s)).join(""));
      if (isWide) fillWide(more_);
      more.textContent = "";
    } catch { more.textContent = "Gagal memuat, scroll lagi untuk mencoba"; next--; }
    busy = false;
  }, { rootMargin: "600px" });
  if (done) { more.textContent = ""; } else io.observe(more);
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

// ---------- tampilan detail seragam ----------
// ingat apakah halaman stream dibuka dari halaman detail
let fromDetail = false;
addEventListener("hashchange", e => {
  const old = new URL(e.oldURL).hash;
  if (location.hash.startsWith("#/watch/") && !old.startsWith("#/watch/")) fromDetail = old.startsWith("#/anime/");
});
const goBackHome = () => history.length > 1 ? history.back() : (location.hash = "#/");
const dtTop = () => `<div class="dt-hero"><button type="button" class="dt-ic" data-back aria-label="Kembali">${ic("arrow-l")}</button><button type="button" class="dt-ic" data-find aria-label="Cari">${ic("search")}</button></div>`;
function dtHead({ title, poster, rating, type, status, syn }) {
  const chip = (i, x) => x ? `<span class="dt-chip">${ic(i)}${esc(x)}</span>` : "";
  return `<div class="dt-head"><div class="dt-poster">${poster}</div><div class="dt-id"><h1>${esc(title)}</h1><div class="dt-meta">${rating ? `<span class="dt-rate">${ic("star")}${esc(rating)}</span>` : ""}${chip("clap", type)}${chip("check", status)}</div>${syn ? `<p class="dt-short">${esc(syn)}</p>` : ""}</div></div>`;
}
const dtTab = (t, i, label, n = "", on) => `<button type="button" ${on ? 'class="on"' : ""} data-t="${t}">${ic(i)}<span>${label}</span><em>${n}</em></button>`;
addEventListener("click", e => {
  if (e.target.closest("[data-wvq]")) $("#wvQ")?.click();
  if (e.target.closest("[data-wvs]")) $("#wvS")?.click();
  if (e.target.closest("[data-back]")) { if (location.hash.startsWith("#/anime/")) location.replace("#/"); else goBackHome(); }
  else if (e.target.closest("[data-find]")) openSearch();
});

// ---------- daftar episode/bab (detail) ----------
const SEEN_KEY = "rena_seen_v1";
const seenKey = h => { try { return decodeURIComponent(h); } catch { return h; } };
const chRow = (href, title, sub = "", off, cover = "") => `<a class="rel-row chl ${off ? "off" : store.get(SEEN_KEY, []).includes(seenKey(href)) ? "read" : ""}" href="${href}"><div class="rel-p">${cover ? `<img loading="lazy" src="${esc(cover)}" alt="" onerror="this.remove()">` : ""}</div><div class="rel-i"><h3>${esc(title)}</h3>${sub ? `<p>${esc(sub)}</p>` : ""}</div>${ic("chev-r")}</a>`;
addEventListener("hashchange", () => {
  if (!/^#\/(watch|baca|drama)\/[^/]+\/./.test(location.hash)) return;
  const k = seenKey(location.hash), list = store.get(SEEN_KEY, []);
  if (!list.includes(k)) store.set(SEEN_KEY, [...list, k].slice(-3000));
});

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
  const tiles = eps.map(e => chRow(`#/watch/${enc(slug)}/${enc(e.episode)}`, `Episode ${e.episode}`, fmtDate(e.date) || "", !e.streams.length, s.poster ? img(s.poster) : "")).join("");
  view.innerHTML = `
  <div class="dt dt2" style="--cover:url('${esc(bg)}')">
    ${dtTop()}
    ${dtHead({ title: s.title, poster: posterImg(s), rating: s.rating, type: s.type, status: s.status, syn: s.synopsis })}
    <div class="dt-act">${start ? `<a class="btn lg dt-play" href="#/watch/${enc(slug)}/${enc(start)}">${ic("play")}${last ? "Lanjut episode " + esc(start) : "Tonton sekarang"}</a>` : '<p class="dt-none">Belum ada episode yang bisa ditonton.</p>'}
    <button type="button" class="dt-fav ${isFav(slug) ? "fav-on" : ""}" data-fav="${esc(slug)}" aria-label="Favorit">${favIcon(slug)}</button></div>
    <div class="dt-tabs" role="tablist">${dtTab("eps", "play", "Episode", eps.length, true)}${dtTab("info", "list", "Ringkasan")}<button type="button" data-t="rel">${ic("replay")}<span>Sequel</span><em id="dtRelN"></em></button></div>
    <h3 class="dt-h">${eps.length} episode</h3>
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
  let hideT, saveT, tapT, lastTap = 0;

  box.innerHTML = `<div class="vp paused" tabindex="0">
    <video playsinline preload="metadata" disableremoteplayback></video>
    <div class="vp-tap"></div>
    <div class="vp-spin" hidden></div><div class="vp-2x" hidden>2x ▶▶</div>
    <div class="vp-flash l"><span></span></div><div class="vp-flash r"><span></span></div>
    <div class="vp-ui">
      <div class="vp-top"><span class="vp-title">${esc(o.title)}</span></div>
      <button type="button" class="vp-big" data-a="play" aria-label="Putar">${ic("play")}</button>${o.hasPrev ? `<button type="button" class="vc prev" data-a="prev" aria-label="Episode sebelumnya">⏮</button>` : ""}<button type="button" class="vc back" data-a="b10" aria-label="Mundur 10 detik">${ic("back10")}</button><button type="button" class="vc fwd" data-a="f10" aria-label="Maju 10 detik">${ic("fwd10")}</button>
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
          <button type="button" class="vb q" data-a="set" aria-label="Pengaturan kualitas dan kecepatan">${ic("tune")}<span class="ql">Auto</span></button><button type="button" class="vb spd" data-a="spd" aria-label="Kecepatan">1x</button>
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
      next: () => o.goNext?.(), prev: () => o.goPrev?.(), mute: toggleMute,
      spd: () => { menuOpen = true; panel = "speed"; renderMenu(); menu.hidden = false; showUI(); },
      set: () => (menuOpen ? closeMenu() : openMenu()),
      pip: togglePip, fs: toggleFs,
      replay: () => { v.currentTime = 0; v.play().catch(() => {}); },
      retry: () => load(idx, v.currentTime || 0, true),
      embed: () => o.onEmbed(idx)
    }[b.dataset.a])?.();
  });
  // tahan video = 2x, lepas = kembali ke kecepatan semula
  let holdT, holdRate = 0, hx = 0, hy = 0;
  const badge = $(".vp-2x", vp);
  const endHold = () => { clearTimeout(holdT); if (!holdRate) return false; v.playbackRate = holdRate; holdRate = 0; badge.hidden = true; return true; };
  tap.addEventListener("pointerdown", e => {
    if (e.button > 0 || menuOpen) return;
    hx = e.clientX; hy = e.clientY; clearTimeout(holdT);
    holdT = setTimeout(() => { if (v.paused) return; clearTimeout(tapT); holdRate = v.playbackRate; v.playbackRate = 2; badge.hidden = false; vp.classList.add("idle"); }, 400);
  });
  tap.addEventListener("pointermove", e => { if (!holdRate && Math.hypot(e.clientX - hx, e.clientY - hy) > 12) clearTimeout(holdT); });
  tap.addEventListener("pointercancel", endHold);
  tap.addEventListener("pointerleave", endHold);
  tap.addEventListener("contextmenu", e => e.preventDefault());
  tap.addEventListener("pointerup", e => {
    if (endHold()) { lastTap = 0; return; }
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
  v.addEventListener("ratechange", () => { $(".spd", vp).textContent = v.playbackRate + "x"; if (menuOpen) renderMenu(); });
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
  let bootT = 0, failing = false, lastAt = 0;
  const clearBoot = () => { clearTimeout(bootT); bootT = 0; };
  // Server berikutnya yang belum gagal. Sumber video/HLS didahulukan karena bisa dicek gagal-tidaknya;
  // embed (iframe) hanya dipakai bila tidak ada pilihan lain. onlyPlayable=true -> kembalikan -1 bila hanya ada embed.
  async function pickNext(onlyPlayable, skip = -1) {
    const rest = S.map((_, k) => k).filter(k => !failedSrc.has(k) && k !== skip);
    if (!rest.length) return -1;
    const kinds = await Promise.all(rest.map(k => kindOf(S[k].url, S[k].ref || "")));
    const ok = rest.find((k, n) => kinds[n] !== "embed");
    return ok !== undefined ? ok : onlyPlayable ? -1 : rest[0];
  }
  // Sumber gagal diputar / macet -> otomatis pindah ke server lain (posisi tonton dipertahankan) sebelum menampilkan error.
  async function fail() {
    if (dead || failing) return;
    failing = true; clearBoot();
    const at = v.currentTime > 1 ? v.currentTime : lastAt;
    failedSrc.add(idx);
    const nxt = await pickNext(false);
    failing = false;
    if (dead) return;
    if (nxt >= 0) { toast("Server gagal, pindah ke server lain…"); return load(nxt, at, true, true); }
    if (o.onDead) return o.onDead();
    spin(false); errEl.hidden = false; vp.classList.remove("idle");
  }
  async function load(i, at = 0, play = true, auto = false, preferPlayable = false) {
    if (!auto) failedSrc.clear();
    failing = false; clearBoot(); lastAt = at;
    idx = i; o.onIndex?.(i);
    const st = S[i], my = ++tok;
    errEl.hidden = true; endEl.hidden = true; spin(true);
    teardownHls(); levels = []; lvl = -1; netRetry = 0; updateQ();
    if (st.host === "drive.google.com") return o.onEmbed(i); // Drive: langsung pemutar pratinjau
    const kind = await kindOf(st.url, st.ref || "");
    if (dead || my !== tok) return;
    if (kind === "embed") {
      // server pilihan awal berupa embed: bila ada server video/HLS yang bisa diputar langsung, pakai itu dulu
      if (preferPlayable && !failedSrc.has(i)) {
        const alt = await pickNext(true, i);
        if (dead || my !== tok) return;
        if (alt >= 0) return load(alt, at, play, true);
      }
      return o.onEmbed(i);
    }
    const src = `/api/video?url=${enc(st.url)}${st.ref ? `&ref=${enc(st.ref)}` : ""}`;
    v.onerror = () => { if (!dead && my === tok) fail(); };
    bootT = setTimeout(() => { if (!dead && my === tok && v.readyState < 2) fail(); }, 20000);
    v.onloadeddata = clearBoot;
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
    clearInterval(saveT); clearTimeout(hideT); clearTimeout(tapT);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("fullscreenchange", onFs);
    document.removeEventListener("webkitfullscreenchange", onFs);
    if (fsEl()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {} }
    if (document.pictureInPictureElement === v) { try { document.exitPictureInPicture(); } catch {} }
    teardownHls();
    clearBoot(); v.onerror = null; v.onloadeddata = null; v.pause(); v.removeAttribute("src"); v.load();
    if ("mediaSession" in navigator) { try { navigator.mediaSession.metadata = null; } catch {} }
    box.innerHTML = "";
  }

  v.volume = store.get("rena_vol", 1); applyBri(); setVolUI(); setProgress(0);
  const openQuality = () => { menuOpen = true; panel = "quality"; renderMenu(); menu.hidden = false; showUI(); };
  // ----- auto next episode -----
  if (o.hasNext || o.hasPrev) {
    const vpEl = box.querySelector(".vp"), css = "position:absolute;right:12px;z-index:6;border:0;border-radius:99px;padding:9px 15px;font-weight:700;background:#000c;color:#fff";
    const add = (style, text) => { const b = document.createElement("button"); b.type = "button"; b.style.cssText = css + ";" + style; b.textContent = text; vpEl.append(b); return b; };
    const isOn = () => { try { return localStorage.getItem("rena_autonext") !== "0"; } catch { return true; } };
    const auto = add("top:10px;font-size:11px", ""), nextBtn = add("bottom:120px", "");
    nextBtn.hidden = true;
    const label = () => { auto.textContent = `Auto Next: ${isOn() ? "ON" : "OFF"}`; };
    let timer;
    const stop = () => { clearInterval(timer); nextBtn.hidden = true; };
    label();
    auto.onclick = e => { e.stopPropagation(); try { localStorage.setItem("rena_autonext", isOn() ? "0" : "1"); } catch {} label(); stop(); };
    nextBtn.onclick = e => { e.stopPropagation(); stop(); };
    v.addEventListener("play", stop);
    v.addEventListener("seeking", stop);
    v.addEventListener("ended", () => {
      if (!o.hasNext || !isOn()) return;
      let n = 5;
      const tick = () => { nextBtn.textContent = `Episode berikutnya ${n}… (Batal)`; };
      stop(); tick(); nextBtn.hidden = false;
      timer = setInterval(() => {
        if (!v.isConnected) return stop();
        if (--n > 0) return tick();
        stop(); o.goNext?.();
      }, 1000);
    });
  }

  return { load, destroy, openQuality, time: () => v.currentTime || 0, playing: () => !v.paused };
}

let curPlayer = null;
function destroyPlayer() { curPlayer?.destroy(); curPlayer = null; }
function mountPlayer(box, streams, ctx) {
  destroyPlayer();
  const CAT_SVG = `<svg viewBox="0 0 100 100" width="84" height="84"><ellipse cx="50" cy="60" rx="34" ry="30" fill="#fff"/><path d="M20 38 28 14 42 34Z" fill="#fff"/><path d="M80 38 72 14 58 34Z" fill="#fff"/><path d="M24 34 29 20 38 32Z" fill="#ffb3c6"/><path d="M76 34 71 20 62 32Z" fill="#ffb3c6"/><circle cx="36" cy="58" r="4.2" fill="#2b2b3a"/><circle cx="64" cy="58" r="4.2" fill="#2b2b3a"/><ellipse cx="25" cy="68" rx="7" ry="4.5" fill="#ffb3c6" opacity=".7"/><ellipse cx="75" cy="68" rx="7" ry="4.5" fill="#ffb3c6" opacity=".7"/><path d="M44 70q6 5 12 0" stroke="#2b2b3a" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M50 64v4" stroke="#2b2b3a" stroke-width="2" stroke-linecap="round"/></svg>`;
  const embed = i => {
    destroyPlayer();
    const u = streams[i].url;
    const driveId = streams[i].host === "drive.google.com" ? (u.match(/[?&]id=([\w-]+)/) || u.match(/\/d\/([\w-]+)/) || [])[1] : "";
    if (driveId) {
      // tidak bisa diputar langsung: pakai pemutar pratinjau resmi Google Drive
      box.innerHTML = `<div style="position:absolute;inset:0;overflow:hidden"><iframe src="https://drive.google.com/file/d/${driveId}/preview" allowfullscreen allow="autoplay; fullscreen" style="position:absolute;top:0;left:0;width:200%;height:200%;max-width:none;max-height:none;transform:scale(.5);transform-origin:0 0"></iframe></div>`;
      box.style.position = "relative";
    } else {
      box.innerHTML = streams[i].type === "video" ? `<video src="${esc(streams[i].url)}" controls autoplay playsinline style="width:100%;max-height:75vh;background:#000;border-radius:12px"></video>` : `<iframe src="${esc(streams[i].url)}" allowfullscreen referrerpolicy="no-referrer" allow="autoplay; fullscreen; encrypted-media; picture-in-picture"></iframe>`;
    }
    ctx.onIndex?.(i);
  };
  curPlayer = createPlayer(box, { ...ctx, streams, onEmbed: embed });
  curPlayer.load(ctx.index, ctx.resume || 0, true, false, !ctx.manual);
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
  view.innerHTML = `<div class="wrap page watch wbk">
    <a class="wb-back" href="#/anime/${enc(slug)}" aria-label="Kembali">${ic("arrow-l")}</a>
    <div class="player" id="player"></div>
    <div class="wb-head"><a href="#/anime/${enc(slug)}"><img src="${esc(img(s.poster || cover))}" alt=""></a><div><h1>${esc(s.title)}</h1><small>Episode ${esc(ep.episode)}${fmtDate(ep.date) ? " · " + esc(fmtDate(ep.date)) : ""}</small></div></div>
    <h2>Episode List</h2>
    <div class="wb-row" id="wvStrip">${eps.map(e => `<a class="wb-ep ${e.episode === ep.episode ? "on" : e.streams.length ? "" : "off"}" href="${href(e)}">${esc(e.episode)}</a>`).join("")}</div>
    <div class="wb-row wb-act">
      ${favRound(slug)}
      ${ep.streams.length > 1 ? `<button type="button" class="wb-btn" id="wvS">${ic("server")}Server <i id="wvSb">S1</i></button>` : ""}
      <button type="button" class="wb-btn" id="wvShare">${ic("share")}Bagikan</button>
      <a class="wb-btn" href="#/anime/${enc(slug)}">${ic("info")}Detail</a>
    </div>
    ${s.synopsis ? `<p class="wb-syn">${esc(s.synopsis)}</p>` : ""}
    <p class="wb-note">Jangan lupa untuk membuat komentar yang sopan dan santun.</p>
    <section class="cm" id="cm"></section>
  </div>`;
  // back: stream > detail > beranda, ganti episode tidak menumpuk riwayat
  $(".wb-back").onclick = e => { e.preventDefault(); if (fromDetail) history.back(); else location.replace(`#/anime/${enc(slug)}`); };
  $("#wvStrip").onclick = e => { const a = e.target.closest("a"); if (a) { e.preventDefault(); location.replace(a.getAttribute("href")); } };
  mountComments($("#cm"), `${slug}|${ep.episode}`);
  $("#wvShare").onclick = shareIt;
  { const st = $("#wvStrip"), on = $(".wb-ep.on", st); if (on) st.scrollLeft = on.offsetLeft - st.clientWidth / 2 + on.clientWidth / 2; }
  const box = $("#player");
  if (!ep.streams.length) box.innerHTML = '<div class="state">Episode ini belum punya tautan streaming.</div>';
  else {
    const key = `${slug}|${ep.episode}`;
    let curSrv = 0;
    const setActive = i => { curSrv = i; const b = $("#wvSb"); if (b) b.textContent = "S" + (i + 1); };
    const ctx = {
      title: `${s.title} · Eps ${ep.episode}`, poster: s.poster, key,
      hasPrev: !!prev, hasNext: !!next,
      goPrev: () => { if (prev) location.replace(href(prev)); },
      goNext: () => { if (next) location.replace(href(next)); },
      onIndex: setActive
    };
    const start = pickStart(ep.streams);
    setActive(start);
    mountPlayer(box, ep.streams, { ...ctx, index: start, resume: getPos(key)?.t || 0 });
    if (getPos(key)?.t) toast(`Lanjut dari ${fmt(getPos(key).t)}`);
    const switchServer = i => { const at = curPlayer ? curPlayer.time() : 0; setActive(i); mountPlayer(box, ep.streams, { ...ctx, index: i, resume: at, manual: true }); };
    const sb = $("#wvS");
    if (sb) sb.onclick = () => askPick({ title: "Pilih server", items: ep.streams.map((x, k) => ({ label: x.name, on: k === curSrv })) }).then(k => { if (k != null && k !== curSrv) switchServer(k); });
  }
  saveHist({ slug, title: s.title, poster: s.poster, type: s.type, label: seriesIndex.get(slug)?.label || s.label, rating: s.rating, ep: ep.episode, at: Date.now() });
}

// ---------- riwayat & favorit ----------
const AGO = {
  id: { now: "baru saja", m: n => `${n} menit lalu`, h: n => `${n} jam lalu`, d: n => `${n} hari lalu`, loc: "id-ID" },
  en: { now: "just now", m: n => `${n}m ago`, h: n => `${n}h ago`, d: n => `${n}d ago`, loc: "en-US" },
  ja: { now: "たった今", m: n => `${n}分前`, h: n => `${n}時間前`, d: n => `${n}日前`, loc: "ja-JP" }
};
const ago = ts => {
  const A = AGO[FX.lang] || AGO.id, m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return A.now;
  if (m < 60) return A.m(m);
  const h = Math.floor(m / 60); if (h < 24) return A.h(h);
  const d = Math.floor(h / 24); if (d < 30) return A.d(d);
  return new Date(ts).toLocaleDateString(A.loc, { day: "numeric", month: "short", year: "numeric" });
};
const item = (cardHtml, btn) => `<div class="item">${cardHtml}${btn}</div>`;
function historyView() {
  const hist = readHist();
  view.innerHTML = page(`<div class="page-head"><h2 class="t">Riwayat</h2>${hist.length ? `<button type="button" class="btn ghost" data-clear="1">${ic("trash")}Hapus semua</button>` : ""}</div>` +
    (hist.length
      ? `<div class="grid">${hist.map(x => item(
          card(x, histHref(x), `<small>${esc(histSub(x))}${x.at ? ` · ${ago(x.at)}` : ""}</small>`, progOf(x)),
          `<button type="button" class="rm" data-rmh="${esc(x.slug)}" aria-label="Hapus dari riwayat">${ic("close")}</button>`)).join("")}</div>`
      : `<div class="empty">${ic("history")}<p>Belum ada riwayat. Tokusatsu, anime, donghua, film, dan komik yang kamu tonton atau baca akan muncul di sini.</p><a class="btn" href="#/">Cari anime</a></div>`));
}
function favView() {
  const favs = readFav();
  view.innerHTML = page(`<div class="page-head"><h2 class="t">Favorit</h2></div>` +
    (favs.length
      ? `<div class="grid">${favs.map(x => item(card(x),
          `<button type="button" class="rm fav-on" data-fav="${esc(x.slug)}" aria-label="Hapus dari favorit">${ic("heart-fill")}</button>`)).join("")}</div>`
      : `<div class="empty">${ic("heart")}<p>Belum ada favorit. Tekan ikon hati di halaman judul untuk menyimpannya.</p><a class="btn" href="#/">Cari anime</a></div>`));
}
// ---------- Library & koleksi lintas format ----------
const COL_KEY = "rena_collections_v1";
const readCollections = () => store.get(COL_KEY, []);
const saveCollections = v => store.set(COL_KEY, v);
const mediaRecord = (s, kind = "") => ({ slug: String(s.slug || s.id || s.title), id: s.id || s.slug, title: s.title || s.name || "Tanpa judul", poster: s.poster || s.image || "", type: s.type || s.kind || (kind === "drakor" ? "Drama Korea" : kind === "komik" ? "Komik" : kind === "movie" || kind === "animemovie" ? "Movie" : kind === "donghua" ? "Donghua" : "Anime"), mediaType: s.mediaType || (kind === "komik" ? "komik" : kind === "drakor" ? "drama" : kind === "movie" || kind === "animemovie" ? "movie" : "anime"), label: s.label || s.type || "", rating: s.rating || "" });
function libraryView(tab = "all") {
  const favs = readFav(), hist = readHist(), cols = readCollections();
  const tabs = [["all","Semua"],["history","Riwayat"],["fav","Favorit"],["collections","Koleksi"]];
  const content = tab === "history" ? `<div class="lib-history-head">${hist.length ? `<span>${hist.length} aktivitas tersimpan</span><button type="button" class="btn ghost" data-clear="1">${ic("trash")} Hapus semua</button>` : `<span>Belum ada aktivitas</span>`}</div>` + (hist.length ? `<div class="grid">${hist.map(x => item(card(x, histHref(x), `<small>${esc(histSub(x))} · ${ago(x.at || Date.now())}</small>`, progOf(x)), `<button class="rm" data-rmh="${esc(x.slug)}">${ic("close")}</button>`)).join("")}</div>` : `<div class="empty">${ic("history")}<p>Belum ada riwayat tontonan atau bacaan.</p></div>`) :
    tab === "fav" ? (favs.length ? `<div class="grid">${favs.map(x => item(card(x), `<button class="rm fav-on" data-fav="${esc(x.slug)}">${ic("heart-fill")}</button>`)).join("")}</div>` : `<div class="empty">${ic("heart")}<p>Belum ada favorit.</p></div>`) :
    tab === "collections" ? `<div class="col-actions"><button class="btn" id="colCreate">＋ Buat koleksi</button></div>${cols.length ? `<div class="collection-grid">${cols.map(c => `<a class="collection-card" href="#/koleksi/${enc(c.id)}"><span class="collection-icon">▤</span><b>${esc(c.name)}</b><small>${c.items.length} judul</small></a>`).join("")}</div>` : `<div class="empty"><p>Buat koleksi untuk mengelompokkan anime, film, drakor, donghua, atau komik.</p></div>`}` : `<div class="library-overview"><button class="library-tile" data-libtab="history"><span>${ic("history")}</span><b>Riwayat</b><small>${hist.length} judul</small></button><button class="library-tile" data-libtab="fav"><span>${ic("heart")}</span><b>Favorit</b><small>${favs.length} judul</small></button><button class="library-tile" data-libtab="collections"><span>▤</span><b>Koleksi</b><small>${cols.length} playlist</small></button></div><h3 class="lib-section-title">Terakhir ditonton</h3>${hist.length ? `<div class="grid">${hist.slice(0,6).map(x => card(x, histHref(x), `<small>${esc(histSub(x))}</small>`, progOf(x))).join("")}</div>` : `<div class="empty"><p>Riwayat tontonan dan bacaan akan muncul di sini.</p></div>`}`;
  view.innerHTML = page(`<div class="library-head"><span class="eyebrow">YOUR SPACE</span><h1>Library</h1><p>Semua tontonan, bacaan, dan koleksi tersimpan di satu tempat.</p></div><div class="library-tabs">${tabs.map(([k,l]) => `<button data-libtab="${k}" class="${tab===k?'on':''}">${l}</button>`).join("")}</div>${content}`);
  $$("[data-libtab]").forEach(b => b.addEventListener("click", () => libraryView(b.dataset.libtab)));
  const create = $("#colCreate"); if (create) create.onclick = () => collectionNameDialog();
}
function collectionView(id) {
  const all = readCollections(), c = all.find(x => x.id === id);
  if (!c) { libraryView("collections"); return; }
  view.innerHTML = page(`<div class="page-head"><div><span class="eyebrow">YOUR COLLECTION</span><h1 class="t">${esc(c.name)}</h1><p class="sub">${c.items.length} judul · Semua format</p></div><button class="btn ghost" id="colRename">Ubah nama</button></div><div class="collection-tools"><button class="btn" id="colAddSearch">＋ Cari &amp; tambah judul</button><button class="btn ghost" id="colDelete">Hapus koleksi</button></div>${c.items.length ? `<div class="grid">${c.items.map(x => item(card(x), `<button class="rm" data-colrm="${esc(x.slug)}">${ic("close")}</button>`)).join("")}</div>` : `<div class="empty"><p>Koleksi ini masih kosong. Tambahkan anime, film, drakor, donghua, atau komik dari halaman katalog.</p></div>`}`);
  $("#colAddSearch").onclick = () => collectionSearchDialog(id);
  $("#colRename").onclick = () => collectionNameDialog(c.name, name => { c.name=name; saveCollections(all); collectionView(id); });
  $("#colDelete").onclick = async () => { if (await askConfirm({ title: "Hapus koleksi?", text: `“${c.name}” akan dihapus.`, ok: "Hapus" })) { saveCollections(all.filter(x=>x.id!==id)); location.hash="#/library"; } };
  $$('[data-colrm]').forEach(b => b.onclick = () => { c.items=c.items.filter(x=>x.slug!==b.dataset.colrm); saveCollections(all); collectionView(id); });
}
function collectionNameDialog(initial = "", onSave) {
  const el = document.createElement("div"); el.className = "dlg col-dlg";
  el.innerHTML = `<div class="dlg-box" role="dialog" aria-modal="true"><div class="col-dlg-head"><span class="eyebrow">RENANIME LIBRARY</span><button type="button" class="col-close" data-close>×</button></div><h3>${initial ? "Ubah nama koleksi" : "Buat koleksi baru"}</h3><p>Kelompokkan anime, film, drakor, donghua, dan bacaan dalam satu tempat.</p><input class="col-input" maxlength="40" placeholder="Contoh: Watchlist akhir tahun" value="${esc(initial)}"><div class="dlg-act"><button class="btn ghost" data-close>Batal</button><button class="btn" data-save>Simpan</button></div></div>`;
  document.body.appendChild(el); requestAnimationFrame(() => el.classList.add("show"));
  const input = $(".col-input", el); input.focus();
  const close = () => { el.classList.remove("show"); setTimeout(() => el.remove(),180); };
  el.addEventListener("click", e => { if (e.target === el || e.target.closest("[data-close]")) return close(); if (e.target.closest("[data-save]")) { const name=input.value.trim(); if(!name) return input.focus(); if(onSave) onSave(name); else { const all=readCollections(); all.unshift({id:"c"+Date.now().toString(36),name:name.slice(0,40),items:[]}); saveCollections(all); libraryView("collections"); toast("Koleksi dibuat"); } close(); } });
  input.addEventListener("keydown", e => { if(e.key === "Enter") $("[data-save]",el).click(); if(e.key === "Escape") close(); });
}
function collectionSearchDialog(collectionId) {
  const el=document.createElement("div"); el.className="dlg col-dlg col-search-dlg";
  el.innerHTML=`<div class="dlg-box" role="dialog" aria-modal="true"><div class="col-dlg-head"><span class="eyebrow">ADD TO COLLECTION</span><button type="button" class="col-close" data-close>×</button></div><h3>Cari judul</h3><p>Cari anime, film, drakor, donghua, tokusatsu, manga, manhwa, atau manhua.</p><div class="col-searchbar"><span>${ic("search2")}</span><input id="colSearchInput" type="search" placeholder="Ketik judul yang ingin ditambahkan…" autocomplete="off"></div><div class="col-search-results" id="colSearchResults"><div class="col-search-empty">Mulai ketik judul untuk mencari.</div></div></div>`;
  document.body.appendChild(el); requestAnimationFrame(()=>el.classList.add("show"));
  const input=$("#colSearchInput",el), results=$("#colSearchResults",el); let timer, token=0, found=[];
  const close=()=>{el.classList.remove("show");setTimeout(()=>el.remove(),180);};
  el.addEventListener("click",async e=>{
    if(e.target===el||e.target.closest("[data-close]")) return close();
    const add=e.target.closest("[data-add-col]"); if(add){ const raw=found[Number(add.dataset.addCol)]; if(!raw)return; addOne(raw); add.textContent="Ditambahkan"; add.disabled=true; return; }
    if(e.target.closest("[data-add-all-col]")){ found.forEach(addOne); collectionView(collectionId); close(); toast(`${found.length} judul ditambahkan`); }
  });
  function addOne(raw){ const cols=readCollections(), c=cols.find(x=>x.id===collectionId); if(!c)return; const item=mediaRecord(raw); if(!c.items.some(x=>x.slug===item.slug)) c.items.push(item); saveCollections(cols); }
  input.addEventListener("input",()=>{clearTimeout(timer); const q=input.value.trim(); const t=++token; if(q.length<2){results.innerHTML='<div class="col-search-empty">Ketik minimal 2 karakter untuk mencari.</div>';found=[];return;} results.innerHTML='<div class="col-search-empty">Mencari judul…</div>'; timer=setTimeout(async()=>{try{const rows=await api(`/api/list?kind=search&value=${enc(q)}&page=1&komik=1`);if(t!==token)return;found=(rows||[]).filter(x=>x.poster).slice(0,30); results.innerHTML=found.length?`<div class="col-search-count">${found.length} hasil ditemukan</div>${found.map((x,i)=>`<div class="col-search-item"><img src="${esc(img(x.poster))}" alt="" loading="lazy"><span><b>${esc(x.title)}</b><small>${esc(x.type||x.mediaType||"Media")}${x.year?` · ${esc(x.year)}`:""}</small></span><button type="button" data-add-col="${i}">＋</button></div>`).join("")}<button type="button" class="btn col-add-all" data-add-all-col>Tambahkan semua hasil</button>`:'<div class="col-search-empty">Tidak ada hasil. Coba kata kunci lain.</div>'; }catch(err){results.innerHTML=`<div class="col-search-empty">Pencarian gagal: ${esc(err.message)}</div>`;}},350); });
  input.focus();
}
function addItemsToCollection(items, kind = "") {
  const all=readCollections(); if(!all.length){ collectionNameDialog("", name=>{const cols=readCollections();const c={id:"c"+Date.now().toString(36),name,items:[]};cols.unshift(c);for(const raw of items)c.items.push(mediaRecord(raw,kind));saveCollections(cols);libraryView("collections");toast(`${items.length} judul ditambahkan`);});return; }
  const el=document.createElement("div");el.className="dlg col-dlg";el.innerHTML=`<div class="dlg-box"><div class="col-dlg-head"><span class="eyebrow">ADD TO COLLECTION</span><button class="col-close" data-close>×</button></div><h3>Pilih koleksi</h3><p>${items.length} judul siap ditambahkan.</p><div class="col-pick-list">${all.map(c=>`<button type="button" data-colpick="${esc(c.id)}"><span>▤</span><b>${esc(c.name)}</b><small>${c.items.length} judul</small></button>`).join("")}</div><button class="btn ghost" data-newcol>＋ Buat koleksi baru</button></div>`;document.body.appendChild(el);requestAnimationFrame(()=>el.classList.add("show"));
  const close=()=>{el.classList.remove("show");setTimeout(()=>el.remove(),180);};el.addEventListener("click",e=>{if(e.target===el||e.target.closest("[data-close]"))return close();if(e.target.closest("[data-newcol]")){close();collectionNameDialog("",name=>{const cols=readCollections(),c={id:"c"+Date.now().toString(36),name,items:[]};cols.unshift(c);for(const raw of items)c.items.push(mediaRecord(raw,kind));saveCollections(cols);toast(`${items.length} judul ditambahkan`);});}const b=e.target.closest("[data-colpick]");if(b){const cols=readCollections(),c=cols.find(x=>x.id===b.dataset.colpick),seen=new Set(c.items.map(x=>x.slug));let n=0;for(const raw of items){const x=mediaRecord(raw,kind);if(!seen.has(x.slug)){c.items.push(x);seen.add(x.slug);n++;}}saveCollections(cols);close();toast(`${n} judul ditambahkan ke ${c.name}`);}});
}

document.addEventListener("click", e => {
  const f = e.target.closest("[data-fav]");
  if (f) {
    e.preventDefault(); e.stopPropagation();
    const slug = f.dataset.fav, r = toggleFav(slug);
    if (r === null) return toast("Gagal menyimpan favorit");
    syncFav(slug); toast(r ? "Ditambahkan ke favorit" : "Dihapus dari favorit");
    if (location.hash.startsWith("#/favorit") || location.hash.startsWith("#/library")) libraryView("fav");
    return;
  }
  const day = e.target.closest("[data-schedule-day]");
  if (day) { scheduleView(day.dataset.scheduleDay).catch(pageFail); return; }
  const r = e.target.closest("[data-rmh]");
  if (r) { e.preventDefault(); store.set(HIST, readHist().filter(x => x.slug !== r.dataset.rmh)); pushLists(true); route(); return; }
  if (e.target.closest("[data-clear]")) {
    askConfirm({ title: "Hapus semua riwayat?", text: "Semua anime yang pernah kamu tonton akan dihapus dari riwayat. Tindakan ini tidak bisa dibatalkan.", ok: "Hapus semua", cancel: "Batal" })
      .then(yes => { if (yes) { store.set(HIST, []); pushLists(true); if (location.hash.startsWith("#/library")) libraryView("history"); else route(); toast("Riwayat dihapus"); } });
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
  if (!p.key) { p = { ...p, key: newId() + newId() }; store.set(PROF, p); }
  return p;
}
const rawHue = s => { let h = 0; for (const c of String(s || "?")) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const hueOf = x => { const h = rawHue(x) % 360; return h >= 225 && h <= 310 ? (h + 110) % 360 : h; };
const avatarRaw = (u, cls) => u?.avatar && String(u.avatar).startsWith("data:image/")
  ? `<span class="av ${cls}"><img src="${esc(u.avatar)}" alt=""></span>`
  : `<span class="av ${cls}" style="--h:${hueOf(u?.name)}">${esc(String(u?.name || "?").trim().charAt(0).toUpperCase())}</span>`;
// avatar + border bertema Jepang (Sakura, Torii, Raijin, Oni, Kitsune, Tsuki, Celestial); tambahkan kelas "nob" untuk tanpa border
const avatarHtml = (u, cls = "") => {
  const raw = avatarRaw(u, cls), bd = /\bnob\b/.test(cls) ? 0 : FX.borderOf(u);
  if (!bd) return raw;
  const z = (cls.match(/\b(xs|sm|md|xl|xxl|pub|hero)\b/) || [, "def"])[1];
  return `<span class="avb b${bd} z-${z}">${raw}${FX.borderArt(bd)}</span>`;
};
function renderProfBtn() { const b = $("#profBtn"); if (!b) return; const p = readProf(); b.innerHTML = p.google ? avatarHtml(p, "sm") : `<span class="av sm guest-av">${ic("user")}</span>`; }
renderProfBtn();

async function apiPost(path, body) {
  const me = readProf();
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: me.key, token: me.token, ...body }), signal: AbortSignal.timeout(20000) }).catch(() => { throw new Error("Tidak bisa terhubung ke server"); });
  const j = await r.json().catch(() => null);
  if (!j || j.status === false) throw new Error(j?.message || "Permintaan gagal");
  return j.data;
}
let profSynced = false;
async function syncProfile(force = false, handle) {
  if (profSynced && !force) return;
  const p = readProf();
  const r = await apiPost("/api/profile", { id: p.id, name: p.name, bio: p.bio, avatar: p.avatar, ...(handle ? { handle } : {}) });
  profSynced = true;
  store.set(PROF, { ...readProf(), handle: r.handle, synced: true });
  pushLists();
}
// favorit & riwayat dikirim ke server hanya jika profilmu sudah terdaftar (pernah komentar/edit/login)
let listsT = 0;
function pushLists(now = false) {
  clearTimeout(listsT);
  const send = (tries = 0) => {
    const p = readProf(); if (!p.synced && !p.google) return;
    // now = true: dipakai saat hapus riwayat, supaya salinan di server ikut hilang (bukan hanya localStorage)
    apiPost("/api/profile/lists", { id: p.id, favs: readFav().slice(0, 60), hist: readHist().slice(0, 30), clear: now || undefined })
      .catch(() => { if (now && tries < 2) setTimeout(() => send(tries + 1), 3000); });
  };
  if (now) send(); else listsT = setTimeout(send, 4000);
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

const bnrHtml = src => src ? `<div class="bnr" style="background-image:url('${esc(src)}')"></div>` : "";
// potong tengah jadi 3:1 lalu kompres sampai muat
async function resizeBanner(file) {
  const bm = await createImageBitmap(file), c = document.createElement("canvas");
  c.width = 900; c.height = 300;
  const k = Math.max(900 / bm.width, 300 / bm.height), w = bm.width * k, h = bm.height * k;
  c.getContext("2d").drawImage(bm, (900 - w) / 2, (300 - h) / 2, w, h);
  for (let q = .85; q > .2; q -= .1) { const d = c.toDataURL("image/jpeg", q); if (d.length <= 60000) return d; }
  throw new Error("Gambar terlalu rumit, pilih yang lain");
}
function editProfile() {
  const p = { ...readProf() };
  let av = p.avatar;
  const { el, close } = openSheet(`<h3>${T("e.title")}</h3>
    <div class="ep-av"><button type="button" class="ep-pick" id="epPick" aria-label="Ganti foto">${avatarHtml({ ...p, avatar: av }, "xl nob")}<span class="ep-cam">${ic("camera")}</span></button>
      <div><button type="button" class="btn ghost" id="epChange">${T("e.change")}</button><button type="button" class="dt-link" id="epDel">${T("e.del")}</button></div>
      <input type="file" id="epFile" accept="image/*" hidden></div>
    <div class="bnr-edit"><button type="button" class="btn ghost" id="bnPick">Pasang banner</button><button type="button" class="dt-link" id="bnDel">Hapus banner</button><input type="file" id="bnFile" accept="image/*" hidden></div>
    <label class="fld"><span>${T("e.name")}</span><input id="epName" maxlength="24" value="${esc(p.name)}" autocomplete="off"></label>
    <label class="fld"><span>${T("e.user")} <em id="epUCnt"></em></span><div class="ep-user"><i>@</i><input id="epUser" maxlength="20" value="${esc(p.handle || "")}" placeholder="username" autocomplete="off" autocapitalize="none" spellcheck="false"></div><small class="ep-hint">${T("e.userHint")}</small></label>
    <label class="fld"><span>${T("e.bio")} <em id="epCnt">${p.bio.length}/160</em></span><textarea id="epBio" rows="3" maxlength="160" placeholder="${T("e.bioPh")}">${esc(p.bio)}</textarea></label>
    <div class="dlg-act"><button type="button" class="btn ghost" id="epCancel">${T("e.cancel")}</button><button type="button" class="btn" id="epSave">${T("e.save")}</button></div>`);
  const paint = () => { $("#epPick .av", el).outerHTML = avatarHtml({ name: $("#epName", el).value || p.name, avatar: av }, "xl nob"); };
  const pick = () => $("#epFile", el).click();
  $("#epPick", el).onclick = pick; $("#epChange", el).onclick = pick;
  $("#epDel", el).onclick = () => { av = ""; paint(); };
  $("#epName", el).oninput = () => { if (!av) paint(); };
  $("#epBio", el).oninput = e => { $("#epCnt", el).textContent = `${e.target.value.length}/160`; };
  $("#epUser", el).oninput = e => { e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ""); };
  $("#epFile", el).onchange = async e => {
    try { av = await resizeAvatar(e.target.files[0]); paint(); } catch (er) { toast(er.message); }
    e.target.value = "";
  };
  $("#epCancel", el).onclick = close;
  const saveBnr = async banner => {
    try { await apiPost("/api/profile/banner", { id: p.id, banner }); toast(banner ? "Banner terpasang" : "Banner dihapus"); close(); route(); } catch (er) { toast(er.message); }
  };
  $("#bnPick", el).onclick = () => $("#bnFile", el).click();
  $("#bnDel", el).onclick = () => saveBnr("");
  $("#bnFile", el).onchange = async e => { try { await saveBnr(await resizeBanner(e.target.files[0])); } catch (er) { toast(er.message); } e.target.value = ""; };
  $("#epSave", el).onclick = async () => {
    const name = $("#epName", el).value.replace(/\s+/g, " ").trim(), bio = $("#epBio", el).value.trim();
    if (name.length < 2) return toast("Nama minimal 2 karakter");
    const user = $("#epUser", el).value.trim().replace(/^@/, "").toLowerCase(), userChanged = !!user && user !== (p.handle || "");
    if (userChanged && (!/^[a-z0-9_.]{3,20}$/.test(user) || /^[._]|[._]$|\.\./.test(user))) return toast(T("e.userBad"));
    store.set(PROF, { ...p, name, bio, avatar: av });
    renderProfBtn();
    try { await syncProfile(true, userChanged ? user : undefined); close(); toast(T("e.saved")); }
    catch (er) {
      profSynced = false;
      if (/username/i.test(er.message)) return toast(er.message); // sheet tetap terbuka supaya bisa dicoba username lain
      close(); toast("Tersimpan di perangkat. Sinkron ke server gagal: " + er.message);
    }
    if (location.hash.startsWith("#/profil") || location.hash.startsWith("#/setting") || location.hash.startsWith("#/watch")) route();
  };
}

// ---------- efek kartu nama ----------
const CARD_FX = { // warna topeng, corak, asap, partikel
  101: ["#f6f1f4", "#a3243f", "#f3e9f0", "#ffc4da", "Topeng putih, asap, dan sakura"],
  102: ["#171a2e", "#52d6ff", "#6fb8ff", "#8ff0ff", "Api rubah biru yang menyala"],
  103: ["#f4d47a", "#7a1f16", "#ffe09a", "#fff0b8", "Rubah emas dengan kilau dewa"],
  104: ["#2a0f16", "#ff4668", "#bdbbbf", "#ff6f91", "Rubah malam dan bulan sabit"],
  105: ["#ffd9e6", "#d9467a", "#ffb7d0", "#ffc4da", "Bingkai merah muda dan kelopak sakura berguguran"]
};
// kartu tema: [warna1, warna2, partikel, gerak, ornamen, deskripsi] — ornamen di kanvas 100x100, a = warna1, b = warna2
const NC = {
  106: ["#e8333a", "#fff", "snow", "fall", '<path class="a" d="M14 66Q30 8 80 30L68 40L84 70Z"/><rect class="b" x="8" y="64" width="84" height="16" rx="8"/><circle class="b" cx="82" cy="30" r="10"/>', "Topi Santa dan salju turun"],
  107: ["#1f9d55", "#ffd45e", "dot", "twinkle", '<path class="a" d="M50 6L74 38H62L84 66H66L90 90H10L34 66H16L38 38H26Z"/><path class="b" d="M50 0l4 10 10 1-8 6 3 10-9-6-9 6 3-10-8-6 10-1ZM34 55a5 5 0 1 0 1 0M64 72a5 5 0 1 0 1 0M46 80a4 4 0 1 0 1 0"/>', "Pohon natal dengan lampu berkelip"],
  108: ["#7fd4ff", "#fff", "star", "fall", '<g class="s">' + [0, 60, 120].map(r => `<path transform="rotate(${r} 50 50)" d="M50 8V92M38 16L50 28L62 16M38 84L50 72L62 84"/>`).join("") + '</g>', "Kristal salju biru es"],
  109: ["#d9a441", "#e8333a", "snow", "fall", '<path class="a" d="M50 14C24 16 28 56 14 72H86C72 56 76 16 50 14Z"/><circle class="a" cx="50" cy="82" r="8"/><path class="b" d="M50 16L26 2V28ZM50 16L74 2V28Z"/>', "Lonceng emas berpita merah"],
  110: ["#ff8fba", "#ffe3ee", "petal", "fall", '<path class="s" d="M4 8Q50 20 96 92M42 30Q70 20 84 32"/>' + [[28, 18], [62, 50], [84, 30], [86, 80]].map(([x, y]) => `<g transform="translate(${x} ${y})">${[0, 72, 144, 216, 288].map(r => `<ellipse class="a" cy="-8" rx="5" ry="8" transform="rotate(${r})"/>`).join("")}<circle class="b" r="3"/></g>`).join(""), "Ranting sakura mekar"],
  111: ["#b48cff", "#ffd1ec", "petal", "rise", '<path class="b" d="M62 8A40 40 0 1 0 94 62A32 32 0 0 1 62 8Z"/><path class="a" d="M22 66q8-18 16 0q18 2 4 14q4 18-12 8q-16 10-12-8q-14-12 4-14Z"/>', "Bulan malam dan kelopak ungu"],
  112: ["#e23d3d", "#ffb7d0", "petal", "fall", '<path class="a" d="M2 18Q50 30 98 18L94 34Q50 44 6 34ZM14 46H86V55H14ZM22 34H33V94H22ZM67 34H78V94H67Z"/><circle class="b" cx="50" cy="70" r="9"/>', "Gerbang torii dan hujan kelopak"],
  113: ["#ff6fa5", "#fff", "petal", "rise", '<path class="a" d="M50 90L6 40Q50-2 94 40Z"/><path class="s" d="M50 90L20 30M50 90L38 20M50 90L62 20M50 90L80 30"/>', "Kipas sakura dan kelopak naik"],
  114: ["#e62e2e", "#ffcf4a", "dot", "rise", '<path class="s" d="M50 0V16"/><ellipse class="a" cx="50" cy="46" rx="36" ry="28"/><path class="b" d="M32 14H68V22H32ZM32 70H68V78H32ZM46 78H54V98H46Z"/>', "Lampion merah dan cahaya emas"],
  115: ["#19b889", "#ffd45e", "star", "twinkle", '<path class="s" style="stroke-width:11" d="M8 88C70 100 6 46 50 46S96 40 70 16"/><path class="b" d="M70 16L58 2L74 8L80 0L82 10L96 16L82 28Z"/><circle class="b" cx="24" cy="22" r="10"/>', "Naga giok mengejar mutiara"],
  116: ["#ffc93c", "#b3261e", "coin", "fall", '<circle class="a" cx="50" cy="50" r="42"/><circle class="s" cx="50" cy="50" r="33"/><rect class="b" x="38" y="38" width="24" height="24"/>', "Hujan koin keberuntungan"],
  117: ["#ff4b33", "#ffd45e", "confetti", "fall", '<path class="s" d="M50 0V92"/>' + [14, 34, 54, 74].map((y, i) => `<rect class="a" x="${i % 2 ? 52 : 22}" y="${y}" width="26" height="14" rx="3" transform="rotate(${i % 2 ? 24 : -24} 50 ${y})"/>`).join("") + '<path class="b" d="M50 82l5 9 11 1-9 6 4 2-11-5-11 5 5-9-8-5 10-1Z"/>', "Petasan merah dan serpihan"],
  118: ["#ffd45e", "#ff5d8f", "star", "twinkle", '<g class="s">' + Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30} 50 50)" d="M50 6V30"/>`).join("") + '</g><circle class="b" cx="50" cy="50" r="10"/>', "Kembang api emas"],
  119: ["#52d6ff", "#c77dff", "confetti", "fall", '<path class="a" d="M10 92L36 34L68 66Z"/><path class="s" d="M46 32Q52 8 66 16T90 4M62 46Q80 30 96 40"/><circle class="b" cx="76" cy="62" r="7"/>', "Pesta konfeti warna-warni"],
  120: ["#f4d47a", "#fff", "dot", "rise", '<text class="a" x="50" y="56" text-anchor="middle" font-size="38" font-weight="900">2027</text><path class="b" d="M20 70H80V76H20ZM74 4l4 12 12 4-12 4-4 12-4-12-12-4 12-4Z"/>', "Angka 2027 emas berkilau"],
  121: ["#7c9cff", "#ffd45e", "star", "rise", '<circle class="s" cx="50" cy="50" r="40"/><path class="s" style="stroke-width:6" d="M50 50V22M50 50L34 36"/><circle class="b" cx="50" cy="50" r="6"/>', "Jam hitung mundur tengah malam"]
};
for (const [i, n] of Object.entries(NC)) CARD_FX[i] = [n[0], n[1], n[0], n[1], n[5]];
const CARD_GROUPS = [["🎄 Natal", [106, 107, 108, 109]], ["🌸 Sakura", [110, 111, 112, 113]], ["🏮 China", [114, 115, 116, 117]], ["🎆 Tahun Baru 2027", [118, 119, 120, 121]], ["🦊 Kitsune & Klasik", [101, 102, 103, 104, 105]]];
function themeFx(id) {
  const [a, b, bit, move, art] = NC[id];
  const bits = Array.from({ length: 12 }, (_, i) => `<i class="${bit}" style="left:${(i * 37 + 5) % 94}%;top:${(i * 53 + 7) % 90}%;animation-delay:-${(i * 0.73).toFixed(1)}s;animation-duration:${4 + i % 4}s"></i>`).join("");
  return `<div class="kfx ncx" aria-hidden="true" style="--c:${a};--c2:${b};--glow:${a}"><div class="nc-bits nc-${move}">${bits}</div><svg class="nc-a" viewBox="0 0 100 100">${art}</svg><svg class="nc-z" viewBox="0 0 100 100">${art}</svg></div>`;
}
function cardFx(id) {
  if (NC[id]) return themeFx(id);
  const c = CARD_FX[id]; if (!c) return "";
  if (id == 105) return `<div class="kfx skr-card" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i style="left:${(i * 37 + 4) % 96}%;width:${8 + i % 3 * 3}px;animation-duration:${4 + i % 4}s;animation-delay:-${(i * 0.7).toFixed(1)}s"></i>`).join("")}</div>`;
  const [mask, mark, smoke, dot] = c;
  const flame = (x, y, s) => `<path class="kf-tw" transform="translate(${x} ${y}) scale(${s})" fill="${dot}" d="M0-14C7-5 10 0 8 7C6 14-6 14-8 7C-10 0-2-3 0-14Z"/>`;
  const petal = (x, y, s) => `<g class="kf-tw" transform="translate(${x} ${y}) scale(${s})" fill="${dot}">${[0, 72, 144, 216, 288].map(r => `<ellipse rx="4" ry="7" cy="-7" transform="rotate(${r})"/>`).join("")}<circle r="2" fill="${mark}"/></g>`;
  const star = (x, y, s) => `<path class="kf-tw" transform="translate(${x} ${y}) scale(${s})" fill="#fff" d="M0-10L2-2L10 0L2 2L0 10L-2 2L-10 0L-2-2Z"/>`;
  const bit = id == 102 ? flame : id == 103 ? star : petal;
  const wisp = d => `<path d="${d}" fill="none" stroke="${smoke}" stroke-width="9" stroke-linecap="round" opacity=".28"/><path class="kf-flow" d="${d}" fill="none" stroke="${smoke}" stroke-width="2.5" stroke-linecap="round"/>`;
  return `<div class="kfx" aria-hidden="true" style="--glow:${smoke}">
    <svg class="kf-top" viewBox="0 0 130 210">${wisp("M4 40C30 14 48 50 78 34S112 30 112 62")}
      <g class="kf-bob"><path fill="${mask}" d="M62 38L60 4L82 28Q92 26 100 28L120 8L118 46Q126 62 112 78L94 104Q88 110 82 104L62 76Q52 58 62 38Z"/>
      <path fill="${mark}" d="M65 14L78 29L66 34ZM115 17L113 36L104 29ZM68 56Q80 56 87 68Q74 70 68 56ZM112 58Q101 57 95 69Q107 71 112 58ZM90 36L95 46L90 54L85 46Z"/>
      <circle cx="88" cy="101" r="4" fill="#111"/><path d="M90 108q-8 22 6 36" fill="none" stroke="${mark}" stroke-width="3"/><path fill="${mark}" d="M91 144h11l7 44h-24Z"/></g>${star(30, 70, .7)}${bit(46, 22, .7)}</svg>
    <svg class="kf-bot" viewBox="0 0 150 250">${wisp("M128 4C96 46 150 78 118 122S96 182 126 190S70 226 14 240")}${wisp("M134 90C108 120 146 160 96 214")}
      ${bit(118, 70, 1.3)}${bit(104, 206, 1.7)}${bit(72, 224, 1.1)}${star(130, 34, .8)}${bit(138, 154, .7)}</svg>
    <svg class="kf-left" viewBox="0 0 120 80">${wisp("M6 4C0 44 34 40 48 58S96 66 114 72")}${bit(20, 62, .7)}</svg>
    ${id == 104 ? '<svg class="kf-moon" viewBox="0 0 40 40"><path fill="#ffe7a8" d="M26 3A18 18 0 1 0 37 29A15 15 0 0 1 26 3Z"/></svg>' : ""}
  </div>`;
}
function wearCardFx(el, id) {
  const box = $(".uc", el)?.parentElement;
  if (!box || !CARD_FX[id]) return;
  box.classList.add("kfx-on", "kfx-" + id);
  box.insertAdjacentHTML("beforeend", cardFx(id));
}

async function showUserCard(uid) {
  const me = readProf();
  const { el, close } = openSheet(`<div class="uc"><div class="state">Memuat profil…</div></div>`);
  try {
    const u = uid === me.id ? { ...me, joined: me.created, level: me.lv } : await api(`/api/profile?id=${enc(uid)}`);
    let p = {};
    try { p = await api(`/api/profile?id=${enc(uid)}`); } catch {}
    const stat = (v, label) => v === undefined ? "" : `<div><b>${v}</b><span>${label}</span></div>`;
    $(".uc", el).innerHTML = `<button type="button" class="uc-x" id="ucX" aria-label="Tutup">${ic("close")}</button>
      ${bnrHtml(p.banner)}${avatarHtml({ ...u, lv: u.level || u.lv }, "xl")}<h3>${nameHtml(u)}</h3>${u.handle ? `<small class="uc-at">@${esc(u.handle)}</small>` : ""}
      <div class="uc-tags">${lvTag(u)}${p.top ? `<span class="uc-top">${ic("trophy")}Top ${p.top}</span>` : ""}${uid === me.id ? '<em class="you">Kamu</em>' : ""}</div>
      <p class="uc-bio">${u.bio ? esc(u.bio) : '<span class="mute">Belum ada bio.</span>'}</p>
      <div class="uc-stats">${stat(p.xp, "Total XP")}${stat(p.comments, "Komentar")}${stat(u.joined ? new Date(u.joined).toLocaleDateString("id-ID", { month: "short", year: "2-digit" }) : "-", "Bergabung")}</div>
      <div class="uc-btns"><button type="button" class="btn ghost" id="ucClose">Tutup</button><a class="btn" href="${uid === me.id ? "#/profil" : "#/user/" + enc(uid)}" id="ucGo">Lihat Profil</a></div>
      ${uid === me.id ? '<button type="button" class="btn ghost uc-wide" id="ucEdit">Edit profil</button>' : ""}`;
    $("#ucX", el).onclick = close;
    wearCardFx(el, p.cfx);
    const go = $("#ucGo", el); if (go) go.onclick = close;
    const ed = $("#ucEdit", el); if (ed) ed.onclick = () => { close(); editProfile(); };
    const cl = $("#ucClose", el); if (cl) cl.onclick = close;
    if (uid !== me.id && u.google) {
      $(".uc", el).insertAdjacentHTML("beforeend", '<button type="button" class="btn ghost uc-wide" id="ucAdd">Tambah teman</button>');
      $("#ucAdd", el).onclick = async () => {
        if (!readProf().google) { close(); return openLogin("menambah teman"); }
        try { await social("add", { to: uid }); toast("Permintaan terkirim"); } catch (er) { toast(er.message); }
      };
    }
  } catch (e) { $(".uc", el).innerHTML = `<div class="state">${esc(e.message)}</div><button type="button" class="btn ghost" id="ucClose">Tutup</button>`; $("#ucClose", el).onclick = close; }
}

// ---------- peringkat (leaderboard, khusus akun Google) ----------
const fmtN = n => Number(n || 0).toLocaleString("id-ID");
async function rankingView() {
  loading();
  const d = await api(`/api/leaderboard?uid=${enc(readProf().id)}`);
  const it = d.items, [r1, r2, r3] = [it[0], it[1], it[2]];
  const pod = (u, pos) => u ? `<button type="button" class="pd p${pos}" data-user="${esc(u.id)}">${pos === 1 ? `<span class="crown">${ic("trophy")}</span>` : ""}${avatarHtml(onlyEquipped(u), pos === 1 ? "xxl" : "xl")}<b>${nameHtml(u)}</b>${tagsHtml(u)}<small class="pd-xp">${fmtN(u.xp)} XP</small><div class="blk">${pos}</div></button>` : `<div class="pd p${pos} empty"><div class="blk">${pos}</div></div>`;
  const me = d.me, mine = readProf().id;
  const meCard = me
    ? `<div class="rk-me"><div class="rk-me-t"><div><small>Posisimu</small><strong>#${me.rank}</strong> <em>dari ${d.total}</em></div><div class="r"><small>Total XP</small><strong>${fmtN(me.xp)}</strong></div></div>
        <div class="rk-bar"><i style="width:${me.pct}%"></i></div>
        <p>${me.rank === 1 ? "Kamu di puncak peringkat!" : `${fmtN(me.gap + 1)} XP lagi untuk melewati ${esc(me.aboveName)}`} · Lv. ${me.level}</p></div>`
    : `<div class="rk-me"><p style="margin:0 0 12px">Masuk dengan Google untuk ikut peringkat. Nonton anime = +30 XP per judul, baca chapter komik = +20 XP, nonton +20 XP tiap 5 menit.</p><button type="button" class="btn" data-login="ikut peringkat">Masuk dengan Google</button></div>`;
  const rankRows = it.map((u,i) => `<button type="button" class="rk-modern-row rank-${i+1} ${u.id===mine?"me":""}" data-user="${esc(u.id)}"><span class="rk-place">${String(u.rank).padStart(2,"0")}</span>${avatarHtml(onlyEquipped(u), "md")}<span class="rk-user"><b>${nameHtml(u)}</b><small>Level ${u.level||1} ${tagsHtml(u)}</small></span><span class="rk-score"><b>${fmtN(u.xp)}</b><small>XP</small></span>${i<3?`<i class="rk-medal">${["✦","◆","●"][i]}</i>`:""}</button>`).join("");
  view.innerHTML = page(`<div class="rk rk-modern"><div class="rk-head"><div class="rk-ttl"><span class="rk-ico">${ic("trophy")}</span><div><h1>Leaderboard</h1><p>${d.total} kreator dalam peringkat</p></div></div><button type="button" class="icon-btn" id="rkInfo" aria-label="Info">${ic("info")}</button></div>
    <div class="rk-season"><span class="rk-season-dot"></span><div><b>Hall of Fame</b><small>Perolehan XP tertinggi</small></div><span class="rk-season-count">${it.length} pemain</span></div>
    ${meCard}
    ${it.length ? `<div class="rk-list rk-modern-list"><div class="rk-list-title"><h3>Semua peringkat</h3><span>XP TERKUMPUL</span></div>${rankRows}</div>` : '<div class="state">Belum ada peringkat. Jadilah yang pertama!</div>'}</div>`);
  $("#rkInfo").onclick = () => openSheet(`<h3>Cara dapat XP</h3><p style="margin:0 0 14px;color:var(--mute);line-height:1.7">Nonton 5 menit: <b>+20 XP</b><br>Nonton anime (riwayat): <b>+30 XP</b> per judul.<br>Baca chapter komik: <b>+20 XP</b> (sekali per chapter).<br>Kirim komentar: <b>+40 XP</b>.<br>Komentarmu dapat like: <b>+10 XP</b> per like.<br>Favorit: <b>+10 XP</b>.<br><br>Hanya akun yang masuk dengan Google yang masuk peringkat.</p>`);
  view.onclick = e => { const u = e.target.closest("[data-user]"); if (u) return showUserCard(u.dataset.user); const lg = e.target.closest("[data-login]"); if (lg) openLogin(lg.dataset.login); };
}

// ---------- toko border (koin) ----------
const BD_INFO = {
  1: ["Sakura", "Kelopak sakura jatuh"], 2: ["Torii", "Gerbang merah Jepang"], 3: ["Raijin", "Petir menyambar"], 4: ["Oni", "Tanduk oni merah"],
  5: ["Kitsune", "Api rubah berputar dengan topeng kitsune"], 6: ["Tsuki", "Bulan sabit dan bintang"], 7: ["Celestial", "Cincin pelangi langit"], 8: ["Naga", "Naga zamrud melingkar"],
  9: ["Kitsune Neon", "Api rubah biru-ungu berputar dengan topeng kitsune"], 10: ["Kitsune Emas", "Api rubah emas berputar dengan topeng kitsune"],
  11: ["Kitsune Api", "Api rubah merah berputar dengan topeng kitsune"], 12: ["Kitsune Bulan", "Api rubah biru es berputar dengan topeng kitsune"],
  13: ["Sakura Hanami", "Lingkaran bunga sakura mekar, kelopak berguguran"], 14: ["Sakura Fubuki", "Badai kelopak sakura berputar mengelilingi avatar"], 15: ["Sakura Ranting", "Ranting sakura berbunga dengan aura merah muda"],
  16: ["Natal Santa", "Topi Santa, lampu natal berkelip, daun holly, dan salju turun"], 17: ["Natal Rusa", "Tanduk rusa kutub berhias lonceng, kristal salju, dan salju turun"],
  18: ["Sakura Yozakura", "Bulan malam dan bunga sakura ungu"],
  19: ["Sakura Mankai", "Mahkota sakura mekar penuh"],
  20: ["Lampion Imlek", "Lampion merah, motif awan, dan koin emas"],
  21: ["Naga Giok", "Dua naga giok dan emas mengejar mutiara"],
  22: ["Ombak Samudra", "Ombak berputar dan gelembung"],
  23: ["Terumbu Karang", "Karang, bintang laut, dan ikan kecil"],
  24: ["Galaksi Nebula", "Nebula berputar penuh bintang"],
  25: ["Orbit Planet", "Cincin planet, satelit, dan roket"],
  26: ["Lolipop", "Lolipop berputar dan taburan meses"],
  27: ["Donat", "Cincin donat berlapis gula"],
  28: ["Stroberi Susu", "Stroberi segar dan bunga putih"],
  29: ["Permen Kapas", "Gumpalan permen kapas lembut"],
  30: ["Balon Udara", "Balon udara melayang di awan"],
  31: ["Pelangi", "Lengkung pelangi dan awan"],
  32: ["Pesawat Kertas", "Pesawat kertas berkeliling"],
  33: ["Matahari Pagi", "Sinar matahari hangat"],
  34: ["Kipas Merah", "Kipas lipat merah berbingkai emas"],
  35: ["Petasan Imlek", "Petasan merah dan percikan emas"],
  36: ["Ubur-ubur", "Ubur-ubur bercahaya"],
  37: ["Mutiara Laut", "Kerang dan mutiara"],
  38: ["Astronot", "Helm astronot mengorbit bintang"],
  39: ["Komet", "Komet berekor panjang"]
};
let shopTab = "col";
const SHOP_GROUPS = [["🎄 Event Natal", "Gratis selama event", [16, 17], "natal"], ["Kitsune", "Api rubah dan topeng kitsune", [9, 10, 11, 12]], ["Sakura", "Kelopak musim semi", [13, 14, 15, 18, 19]], ["China", "Lampion dan naga keberuntungan", [20, 21, 34, 35]], ["Laut", "Ombak dan dunia bawah air", [22, 23, 36, 37]], ["Luar Angkasa", "Nebula, bintang, dan planet", [24, 25, 38, 39]], ["Permen", "Manis dan berwarna", [26, 27, 28, 29]], ["Langit Cerah", "Balon, pelangi, dan matahari", [30, 31, 32, 33]]];
async function shopView() {
  const p = readProf();
  loading();
  // lihat-lihat tidak perlu login; beli & redeem butuh akun Google
  let w = p.google ? await apiPost("/api/wallet", { uid: p.id }) : { ...(await api("/api/shop")), coins: 0, owned: [] };
  const needIn = () => { openLogin("membeli border & koin"); };
  const lv = p.lv || 1, owner = !!p.owner;
  let cur = Number.isInteger(p.bd) ? p.bd : -1;
  const sample = i => avatarHtml({ name: p.name, avatar: p.avatar, lv, bd: i }, "xl");
  const has = i => owner || w.owned.includes(i);
  const rankOpen = i => owner || lv >= FX.BORDER_MIN[i];
  const coin = n => `<span class="sc"><i></i>${fmtN(n)}</span>`;
  const card = (i, state, foot) => `<div class="shop-it g${i} ${state}">
    <div class="si-stage"><span class="si-glow"></span>${sample(i)}${cur === i ? '<em class="si-tag on">Dipakai</em>' : state === "owned" ? '<em class="si-tag">Dimiliki</em>' : state === "lock" ? '<em class="si-tag lk">Terkunci</em>' : ""}</div>
    <div class="si-info"><b>${BD_INFO[i][0]}</b><small>${BD_INFO[i][1]}</small></div><div class="si-foot">${foot}</div></div>`;
  const useBtn = i => `<button type="button" class="btn ${cur === i ? "" : "ghost"}" data-use="${i}" ${cur === i ? "disabled" : ""}>${cur === i ? "Sedang dipakai" : "Pakai"}</button>`;
  const draw = () => {
    let html = "";
    if (shopTab === "col") html = SHOP_GROUPS.map(([t, sub, ids, ev]) => {
      const E = ev && w.events?.[ev], on = !!E?.active, list = ids.filter(i => w.shop[i]);
      if (ev && !on && !list.some(has)) return "";
      const foot = i => has(i) ? useBtn(i) : w.shop[i].event && !w.shop[i].price ? (on ? `<button type="button" class="btn claim" data-buy="${i}">Klaim gratis</button>` : '<span class="lvneed">Event berakhir</span>') : w.shop[i].event && !on ? '<span class="lvneed">Event berakhir</span>' : `<button type="button" class="btn buy" data-buy="${i}">${coin(w.shop[i].price)}<span>Beli</span></button>`;
      return `<section class="shop-sec"><div class="shop-h"><h2>${t}</h2><span>${sub}</span></div>${ev && on ? `<div class="shop-ev"><span>🎁</span><div>Border event gratis untuk semua!<small>Klaim sebelum ${esc(E.endText)}. Yang sudah diklaim tetap jadi milikmu selamanya.</small></div></div>` : ""}<div class="shop-grid">${list.map(i => card(i, has(i) ? "owned" : "", foot(i))).join("")}</div></section>`;
    }).join("");
    else if (shopTab === "card") html = CARD_GROUPS.map(([t, ids]) => `<section class="shop-sec"><div class="shop-h"><h2>${t}</h2><span>Efek kartu nama</span></div><div class="shop-grid">${ids.filter(i => w.cards?.[i]).map(i => { const it = w.cards[i]; return `<div class="shop-it"><div class="si-stage kf-stage"><div class="kf-mini kfx-${i}">${avatarHtml({ name: p.name, avatar: p.avatar, lv, bd: cur }, "md")}<b>${esc(p.name)}</b>${cardFx(i)}</div></div><div class="si-info"><b>${it.name}</b><small>${CARD_FX[i][4]}</small></div><div class="si-foot">${has(i) ? `<button type="button" class="btn ${p.cfx === i ? "" : "ghost"}" data-cfx="${p.cfx === i ? 0 : i}">${p.cfx === i ? "Lepas" : "Pakai"}</button>` : !it.event || (it.price && w.events?.[it.event]?.active) ? `<button type="button" class="btn buy" data-cbuy="${i}">${coin(it.price)}<span>Beli</span></button>` : w.events?.[it.event]?.active ? `<button type="button" class="btn claim" data-cbuy="${i}">Klaim gratis</button>` : '<span class="lvneed">Event berakhir</span>'}</div></div>`; }).join("")}</div></section>`).join("");
    else if (shopTab === "rank") html = `<section class="shop-sec"><div class="shop-h"><h2>Border Rank</h2><span>Terbuka otomatis saat naik level</span></div><div class="shop-grid">${[1, 2, 3, 4, 5, 6, 7, 8].map(i => card(i, rankOpen(i) ? "owned" : "lock", rankOpen(i) ? useBtn(i) : `<span class="lvneed">Butuh Level ${FX.BORDER_MIN[i]}</span>`)).join("")}</div></section>`;
    else {
      const mine = [...[1, 2, 3, 4, 5, 6, 7, 8].filter(rankOpen), ...Object.keys(w.shop).map(Number).filter(has)];
      html = `<section class="shop-sec"><div class="shop-h"><h2>Koleksimu</h2><span>${mine.length} border</span></div>${mine.length ? `<div class="shop-grid">${mine.map(i => card(i, "owned", useBtn(i))).join("")}</div>` : '<div class="state">Belum punya border.</div>'}${cur >= 0 ? '<button type="button" class="btn ghost shop-off" data-use="-1">Lepas border (otomatis)</button>' : ""}</section>`;
    }
    $("#shopBody").innerHTML = html;
    const cb = $("#shopCoin"); if (cb) cb.textContent = fmtN(w.coins);
    $$(".shop-tabs button").forEach(b => b.classList.toggle("on", b.dataset.t === shopTab));
    requestAnimationFrame(() => { const ind = $(".shop-tabs .tab-ind"), on = $(".shop-tabs .on"); if (ind && on) { ind.style.width = on.offsetWidth + "px"; ind.style.transform = `translateX(${on.offsetLeft}px)`; } });
  };
  view.innerHTML = page(`<div class="shop">
    <div class="shop-hero"><div class="sh-l"><small>Border Avatar</small><h1>Toko Border</h1><p>Pilih gaya avatar yang paling kamu banget.</p></div>
      <div class="sh-r">${p.google ? `<div class="sh-bal"><small>Saldo koin</small><div class="coin-big"><i></i><b id="shopCoin">${fmtN(w.coins)}</b></div></div>` : `<button type="button" class="btn" id="shopIn">Masuk untuk membeli</button>`}</div></div>
    <form class="rdm" id="rdmForm"><span class="rdm-ic">${ic("sticker")}</span><input id="rdmCode" placeholder="Punya kode redeem?" maxlength="40" autocomplete="off" aria-label="Kode redeem"><button class="btn">Tukar</button></form>
    <div class="shop-tabs"><span class="tab-ind"></span>${[["col", "Koleksi"], ["card", "Kartu"], ["rank", "Rank"], ["own", "Punya"]].map(([k, l]) => `<button type="button" data-t="${k}">${l}</button>`).join("")}</div>
    <div id="shopBody"></div></div>`);
  draw();
  const si = $("#shopIn"); if (si) si.onclick = needIn;
  $(".shop-tabs").onclick = e => { const b = e.target.closest("[data-t]"); if (b) { shopTab = b.dataset.t; draw(); } };
  $("#rdmForm").onsubmit = async e => {
    e.preventDefault(); if (!p.google) return needIn(); const code = $("#rdmCode").value.trim(); if (!code) return;
    try { const r = await apiPost("/api/redeem", { uid: p.id, code }); w = r; $("#rdmCode").value = ""; toast(`+${fmtN(r.gained)} koin!`); draw(); } catch (er) { toast(er.message); }
  };
  $("#shopBody").onclick = async e => {
    const cbuy = e.target.closest("[data-cbuy]"), cuse = e.target.closest("[data-cfx]");
    if (cbuy || cuse) {
      if (!p.google) return needIn();
      try {
        if (cbuy) {
          const i = +cbuy.dataset.cbuy, it = w.cards[i];
          if (!(await askConfirm({ title: `${it.event && !it.price ? "Klaim" : "Beli"} ${it.name}?`, text: it.event && !it.price ? "Gratis selama event dan jadi milikmu selamanya." : `${fmtN(it.price)} koin akan dipakai.`, ok: it.event && !it.price ? "Klaim" : "Beli" }))) return;
          w = await apiPost("/api/shop/buy", { uid: p.id, id: i }); toast(it.event && !it.price ? "Efek kartu diklaim!" : "Efek kartu dibeli!");
        } else {
          const me = readProf(), r = await apiPost("/api/profile", { id: me.id, name: me.name, bio: me.bio, avatar: me.avatar, cfx: +cuse.dataset.cfx });
          p.cfx = r.cfx || 0; store.set(PROF, { ...readProf(), cfx: p.cfx }); toast(p.cfx ? "Efek dipakai" : "Efek dilepas");
        }
        draw();
      } catch (er) { toast(er.message); }
      return;
    }
    const buy = e.target.closest("[data-buy]"), use = e.target.closest("[data-use]");
    if ((buy || use) && !p.google) return needIn();
    if (buy) {
      const i = +buy.dataset.buy;
      const free = !!w.shop[i].event && !w.shop[i].price;
      if (!(await askConfirm({ title: free ? `Klaim ${BD_INFO[i][0]}?` : `Beli ${BD_INFO[i][0]}?`, text: free ? "Gratis selama event berlangsung dan jadi milikmu selamanya." : `${fmtN(w.shop[i].price)} koin akan dipakai.`, ok: free ? "Klaim" : "Beli" }))) return;
      try { w = await apiPost("/api/shop/buy", { uid: p.id, id: i }); toast(free ? "Border diklaim!" : "Border dibeli!"); draw(); } catch (er) { toast(er.message); }
    } else if (use) {
      const i = +use.dataset.use, me = readProf();
      try { const r = await apiPost("/api/profile", { id: me.id, name: me.name, bio: me.bio, avatar: me.avatar, bd: i }); store.set(PROF, { ...readProf(), bd: Number.isInteger(r.bd) ? r.bd : -1 }); renderProfBtn(); cur = Number.isInteger(r.bd) ? r.bd : -1; toast("Border dipakai"); draw(); } catch (er) { toast(er.message); }
    }
  };
}

// ---------- lonceng informasi ----------
const NSEEN = "rena_notice_seen";
let notices = [];
const fmtWhen = ts => { try { return new Date(ts).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
const linkify = t => esc(t).replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
const unreadCount = () => { const seen = store.get(NSEEN, 0); return notices.filter(n => n.at > seen).length; };
function paintBell(ring = false) {
  const n = unreadCount(), dot = $("#bellN"), btn = $("#bellBtn"); if (!dot || !btn) return;
  dot.hidden = !n; dot.textContent = n > 9 ? "9+" : String(n);
  btn.setAttribute("aria-label", n ? `Informasi, ${n} belum dibaca` : "Informasi");
  if (ring && n) { btn.classList.remove("ring"); void btn.offsetWidth; btn.classList.add("ring"); }
}
async function pollNotices() {
  try {
    const r = await fetch("/api/notices", { cache: "no-store", signal: AbortSignal.timeout(10000) }), j = await r.json();
    if (!j?.status || !Array.isArray(j.data)) return;
    const before = unreadCount(); notices = j.data;
    // pengunjung baru: hanya informasi 7 hari terakhir yang dihitung belum dibaca
    if (store.get(NSEEN, null) === null) store.set(NSEEN, Date.now() - 7 * 864e5);
    paintBell(unreadCount() > before);
  } catch {}
}
function openNotices() {
  const seen = store.get(NSEEN, 0);
  const { el } = openSheet(`<div class="nt-sheet"><h3>${ic("bell")} Informasi</h3><div class="nt-list">${notices.length ? notices.map(n => `<div class="nt ${n.at > seen ? "new" : ""}"><div class="nt-h"><span class="nt-k ${esc(n.kind)}">${esc(n.kind)}</span>${n.pin ? '<span class="nt-p">📌 Disematkan</span>' : ""}<b>${esc(n.title)}</b></div><p>${linkify(n.body)}</p><small>${esc(fmtWhen(n.at))}</small></div>`).join("") : '<div class="nt-none">Belum ada informasi.</div>'}</div>
    <div class="dlg-act"><button type="button" class="btn ghost" id="ntClose">Tutup</button></div></div>`);
  $("#ntClose", el).onclick = () => el.click();
  store.set(NSEEN, Math.max(Date.now(), ...notices.map(n => n.at)));
  paintBell();
}
$("#topSearch")?.addEventListener("click", openSearch);
$("#bellBtn")?.addEventListener("click", async () => { await pollNotices(); openNotices(); });
pollNotices();
setInterval(pollNotices, 120000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") pollNotices(); });

// ---------- panel admin ----------
async function adminView() {
  loading();
  const me = readProf();
  let st;
  try { st = await apiPost("/api/admin/stats", { uid: me.id }); }
  catch (e) { view.innerHTML = page(`<div class="state">${esc(e.message)}<br><br><a class="btn" href="#/">Beranda</a></div>`); return; }
  const card2 = (n, l) => `<div class="ad-c"><b>${fmtN(n)}</b><span>${l}</span></div>`;
  view.innerHTML = page(`<div class="ad"><h1>Panel Admin</h1><p class="ad-sub">Pilih menu untuk mulai mengelola RENANIME.</p>
    <nav class="ad-tabs" role="tablist"><button type="button" role="tab" data-tab="home" aria-selected="true">Ringkasan</button><button type="button" role="tab" data-tab="user" aria-selected="false">Pengguna</button><button type="button" role="tab" data-tab="coin" aria-selected="false">Koin</button><button type="button" role="tab" data-tab="info" aria-selected="false">Pengumuman</button><button type="button" role="tab" data-tab="db" aria-selected="false">Cadangan</button><button type="button" role="tab" data-tab="src" aria-selected="false">Sumber</button><button type="button" role="tab" data-tab="log" aria-selected="false">Log</button></nav>
    <div role="tabpanel" data-pane="home"><section class="ad-box"><h3>Server</h3><p class="ad-sub" id="sysSub">Memuat data server…</p><div class="ad-g" id="sysBox"></div></section><section class="ad-box"><h3>Mode maintenance</h3><p class="ad-sub" id="mtSub">Memuat status…</p>
    <form class="ad-note" id="mtForm"><textarea id="mtMsg" maxlength="200" placeholder="Pesan untuk pengguna (opsional)"></textarea><button class="btn" type="submit" id="mtBtn" style="width:100%" disabled>Nyalakan maintenance</button></form></section><section class="ad-box"><h3>Pengguna</h3><p class="ad-sub">Jumlah akun dan yang aktif minggu ini.</p>
    <div class="ad-g">${card2(st.users.google, "Akun Google")}${card2(st.users.guests, "Profil tamu")}${card2(st.users.active7d, "Aktif 7 hari")}${card2(st.users.admins, "Admin")}</div></section><section class="ad-box"><h3>Aktivitas</h3><p class="ad-sub">Apa yang dilakukan pengguna.</p>
    <div class="ad-g">${card2(st.activity.comments, "Komentar")}${card2(st.activity.chat, "Pesan chat")}${card2(st.activity.reads, "Chapter dibaca")}${card2(st.activity.favs, "Total favorit")}${card2(st.activity.xp, "Total XP")}</div></section><section class="ad-box"><h3>Katalog</h3><p class="ad-sub">Judul unik yang pernah tampil di situs, bukan total isi sumber.</p>
    <div class="ad-g">${card2(st.catalog.anime, "Anime")}${card2(st.catalog.donghua, "Donghua")}${card2(st.catalog.animemovie, "Anime Movie")}${card2(st.catalog.komik, "Komik")}${card2(st.catalog.movie, "Movie / Film")}${card2(st.catalog.toku, "Tokusatsu")}</div></section></div>
    <div role="tabpanel" data-pane="user" hidden><section class="ad-box"><h3>Kelola pengguna</h3><p class="ad-sub">Cari nama, lalu ketuk untuk mengatur XP, level, koin, verifikasi, atau blokir.</p>
    <form class="ad-s" id="adSearch"><input id="adQ" type="search" placeholder="Cari nama pengguna…" maxlength="40" autocomplete="off"><button class="btn" type="submit">Cari</button></form>
    <div class="ad-list" id="adList"></div></section></div>
    <div role="tabpanel" data-pane="coin" hidden><section class="ad-box"><h3>Beri koin langsung</h3><p class="ad-sub">Kosongkan @username untuk akunmu sendiri. Angka minus mengurangi.</p>
    <form class="ad-s" id="adCoinDirect" style="flex-wrap:wrap"><input id="cdDUser" placeholder="@username (kosong = akunku)" maxlength="30" autocomplete="off"><input id="cdDAmt" type="number" inputmode="numeric" placeholder="Jumlah koin" required><button class="btn" type="submit" style="width:100%">Tambah koin</button></form></section><section class="ad-box"><h3>Buat kode redeem</h3><p class="ad-sub">Koin dibagikan ke orang tercepat sesuai jumlah yang kamu tentukan.</p>
    <form class="ad-s" id="adCode" style="flex-wrap:wrap"><input id="cdCode" placeholder="Kode (kosong = acak)" maxlength="24" autocomplete="off"><input id="cdCoins" type="number" inputmode="numeric" min="1" placeholder="Koin" required><input id="cdMax" type="number" inputmode="numeric" min="1" placeholder="Jumlah orang" required>
      <label class="pv-priv" style="width:100%;margin:6px 0 0"><span><b>Kirim ke Public Chat</b></span><input type="checkbox" id="cdAnn" checked></label><button class="btn" type="submit" style="width:100%">Buat kode</button></form>
    <div class="ad-list" id="cdList"></div></section><section class="ad-box"><h3>Harga shop</h3><p class="ad-sub">Ubah harga lalu tekan Simpan. Item event dengan harga 0 jadi klaim gratis.</p><div id="prList"></div></section></div>
    <div role="tabpanel" data-pane="info" hidden><section class="ad-box"><h3>Update aplikasi</h3><p class="ad-sub">Pengguna disuruh install versi ini. Kosongkan versi untuk mematikan.</p><form class="ad-note" id="upForm"><input name="version" placeholder="Versi, misal 2.0" maxlength="20"><input name="link" type="url" placeholder="https://link-download" maxlength="500"><textarea name="note" placeholder="Apa yang baru (opsional)" maxlength="300"></textarea><label><input type="checkbox" name="force"> Wajib update (tanpa tombol Nanti)</label><button class="btn" style="width:100%">Simpan update</button></form></section><section class="ad-box"><h3>Kirim pengumuman</h3><p class="ad-sub">Muncul di ikon lonceng semua pengguna.</p>
    <form class="ad-note" id="adNote"><input id="ntTitle" placeholder="Judul informasi" maxlength="80" autocomplete="off" required><textarea id="ntBody" placeholder="Isi informasi (link https:// otomatis bisa diklik)" maxlength="1000" required></textarea>
      <div class="ad-row2"><select id="ntKind"><option value="info">Info</option><option value="update">Update</option><option value="maintenance">Maintenance</option><option value="promo">Promo</option></select>
      <label class="pv-priv" style="margin:0"><span><b>Sematkan</b></span><input type="checkbox" id="ntPin"></label></div><button class="btn" type="submit" style="width:100%">Kirim informasi</button></form>
    <div class="ad-list" id="ntList"></div></section></div>
    <div role="tabpanel" data-pane="db" hidden><section class="ad-box"><h3>Cadangan database</h3><p class="ad-sub">Otomatis tiap 6 jam bila ada perubahan. Unduh sebelum pindah hosting.</p>
    <div class="ad-db"><div class="ad-g" id="dbInfo"></div><button type="button" class="btn" id="dbDl" style="width:100%">Unduh DB sekarang (.json)</button>
      <button type="button" class="btn ghost" id="dbUp" style="width:100%">Pulihkan dari file…</button><input type="file" id="dbFile" accept=".json,application/json" hidden></div>
    <div class="ad-list" id="dbBk"></div></section></div>
    <div role="tabpanel" data-pane="src" hidden><section class="ad-box"><h3>Status sumber scrape</h3><p class="ad-sub" id="srcSub">Tekan tombol untuk mengetes semua sumber. Bisa butuh sekitar 30 detik.</p>
    <button type="button" class="btn" id="srcRun" style="width:100%;margin-bottom:10px">Cek sekarang</button><div class="ad-list" id="srcList"></div></section></div>
    <div role="tabpanel" data-pane="log" hidden><section class="ad-box"><h3>Log aktivitas admin</h3><p class="ad-sub">100 aktivitas terbaru.</p><div class="ad-list" id="logList"></div></section></div></div>`);
  const tabBar = $(".ad-tabs");
  tabBar.onclick = e => {
    const t = e.target.closest("[data-tab]"); if (!t) return;
    for (const b of tabBar.children) b.setAttribute("aria-selected", String(b === t));
    for (const p of document.querySelectorAll(".ad [data-pane]")) p.hidden = p.dataset.pane !== t.dataset.tab;
    window.scrollTo(0, 0);
    if (t.dataset.tab === "src") loadSrc(false);
    if (t.dataset.tab === "log") loadLog();
  };
  async function loadSrc(run) {
    const btn = $("#srcRun"), box = $("#srcList");
    if (run) { btn.disabled = true; btn.textContent = "Mengecek…"; }
    try {
      const r = await fetch("/api/admin/sources", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: readProf().key, token: readProf().token, uid: me.id, run }), signal: AbortSignal.timeout(60000) });
      const j = await r.json(); if (!j.status) throw new Error(j.message);
      $("#srcSub").textContent = `Proxy aktif: ${j.data.proxy}. Tekan tombol untuk mengetes ulang.`;
      box.innerHTML = j.data.items.map(x => `<div class="ad-u"><span class="n">${x.ok ? "🟢" : "🔴"}</span><div class="m"><b>${esc(x.name)}</b><small>${x.ok ? `${x.items} item · ${(x.ms / 1000).toFixed(1)} dtk` : esc(x.error)}<br>Dicek ${esc(fmtWhen(x.at))}${x.ok ? "" : ` · terakhir sukses ${x.lastOk ? esc(fmtWhen(x.lastOk)) : "belum pernah"}`}</small></div></div>`).join("") || '<div class="rel-none">Belum pernah dicek.</div>';
    } catch (er) { toast(er.name === "TimeoutError" ? "Pengecekan terlalu lama, coba lagi" : er.message); }
    btn.disabled = false; btn.textContent = "Cek sekarang";
  }
  $("#srcRun").onclick = () => loadSrc(true);
  async function loadLog() {
    try {
      const rows = await apiPost("/api/admin/log", { uid: me.id });
      $("#logList").innerHTML = rows.map(x => `<div class="ad-u"><div class="m"><b>${esc(x.action)}</b><small style="display:block;overflow-wrap:anywhere">${esc(x.detail)}</small><small>${esc(x.by)} · ${esc(fmtWhen(x.at))}</small></div></div>`).join("") || '<div class="rel-none">Belum ada aktivitas.</div>';
    } catch (er) { $("#logList").innerHTML = `<div class="rel-none">${esc(er.message)}</div>`; }
  }
  // --- monitor server (diperbarui tiap 5 detik selama panel terbuka) ---
  const size = n => n >= 1073741824 ? (n / 1073741824).toFixed(1) + " GB" : n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.round(n / 1024) + " KB";
  const meter = (label, val, pct, note) => `<div class="ad-c"><span>${label}</span><b>${val}</b>${pct == null ? "" : `<i class="ad-bar"><i style="width:${pct}%" class="${pct > 85 ? "hot" : ""}"></i></i>`}<span>${note}</span></div>`;
  const box = $("#sysBox");
  (async function sys() {
    if (!document.body.contains(box)) return;
    try {
      const x = await apiPost("/api/admin/system", { uid: me.id });
      const rp = Math.round(100 * x.ram.used / x.ram.total), dp = x.disk ? Math.round(100 * x.disk.used / x.disk.total) : null;
      box.innerHTML = meter("CPU", x.cpu.percent == null ? "–" : x.cpu.percent + "%", x.cpu.percent, x.cpu.percent == null ? "Tidak terbaca di perangkat ini" : `${x.cpu.cores} core`)
        + meter("RAM", rp + "%", rp, `${size(x.ram.used)} / ${size(x.ram.total)} · app ${size(x.ram.app)}`)
        + meter(x.vercel ? "Disk /tmp" : "Disk", dp == null ? "–" : dp + "%", dp, x.disk ? `${size(x.disk.used)} / ${size(x.disk.total)}` : "Tidak terbaca")
        + meter("Total database", size(x.db.total), null, `Utama ${size(x.db.store)} + cadangan`);
      $("#sysSub").textContent = x.vercel ? "Vercel: angka milik satu instance, dan database file di sini tidak tersimpan permanen." : `Server nyala ${Math.floor(x.uptime / 3600)} jam ${Math.floor(x.uptime / 60) % 60} menit.`;
    } catch (er) { $("#sysSub").textContent = `Gagal memuat: ${er.message}`; }
    setTimeout(sys, 5000);
  })();
  // --- maintenance ---
  let mtOn = false;
  const paintMt = m => {
    mtOn = m.on; $("#mtBtn").disabled = false;
    $("#mtBtn").textContent = m.on ? "Matikan maintenance" : "Nyalakan maintenance";
    $("#mtSub").textContent = m.on ? "🔴 Menyala: pengguna tidak bisa membuka aplikasi." : "🟢 Mati: aplikasi berjalan normal.";
    if (m.on) $("#mtMsg").value = m.message;
  };
  api("/api/maintenance").then(paintMt).catch(e => { $("#mtSub").textContent = e.message; });
  $("#mtForm").onsubmit = async e => {
    e.preventDefault();
    if (!mtOn && !await askConfirm({ title: "Nyalakan maintenance?", text: "Semua pengguna tidak bisa memakai aplikasi sampai kamu mematikannya.", ok: "Nyalakan", cancel: "Batal" })) return;
    try { paintMt(await apiPost("/api/admin/maintenance", { uid: me.id, on: !mtOn, message: $("#mtMsg").value })); toast(mtOn ? "Maintenance menyala" : "Maintenance mati"); checkMaintenance(); }
    catch (er) { toast(er.message); }
  };
  const list = $("#adList");
  const cdList = $("#cdList");
  const paintCodes = cs => { cdList.innerHTML = cs.map(c => `<div class="ad-u"><div class="m"><b>${esc(c.code)}</b><small>${fmtN(c.coins)} koin · terpakai ${c.used}/${c.max}</small></div><button type="button" class="btn ghost" data-delcode="${esc(c.code)}">Hapus</button></div>`).join("") || '<div class="rel-none">Belum ada kode.</div>'; };
  const codeCall = async body => { try { paintCodes(await apiPost("/api/admin/code", { uid: me.id, ...body })); } catch (er) { toast(er.message); } };
  codeCall({ act: "list" });
  const upForm = $("#upForm"), upCall = body => apiPost("/api/admin/update", { uid: me.id, ...body }).then(u => {
    for (const k of ["version", "link", "note"]) upForm.elements[k].value = u[k];
    upForm.elements.force.checked = u.force;
  });
  upCall({}).catch(er => toast(er.message));
  upForm.onsubmit = e => {
    e.preventDefault(); const f = upForm.elements;
    upCall({ act: "set", version: f.version.value, link: f.link.value, note: f.note.value, force: f.force.checked }).then(() => toast("Update disimpan")).catch(er => toast(er.message));
  };
  const prList = $("#prList");
  let prItems = [], prType = "Border";
  const paintPrices = items => {
    if (items) prItems = items;
    const pv = x => x.type === "Border" ? avatarHtml({ name: me.name, avatar: me.avatar, lv: me.lv || 1, bd: x.id }, "md") : `<span class="pr-sw" style="--sw:${CARD_FX[x.id]?.[0] || "#888"}"></span>`;
    prList.innerHTML = `<div class="pr-tabs">${["Border", "Kartu nama"].map(t => `<button type="button" data-pt="${t}" class="${t === prType ? "on" : ""}">${t}</button>`).join("")}</div><div class="pr-grid">${prItems.filter(x => x.type === prType).map(x => `<form class="pr-card" data-id="${x.id}">${pv(x)}<b>${esc(x.name)}</b><label><i></i><input type="number" inputmode="numeric" min="0" max="1000000" value="${x.price}" required aria-label="Harga ${esc(x.name)}"></label><button class="btn">Simpan</button></form>`).join("")}</div>`;
  };
  prList.onclick = e => { const t = e.target.closest("[data-pt]"); if (t) { prType = t.dataset.pt; paintPrices(); } };
  apiPost("/api/admin/price", { uid: me.id }).then(paintPrices).catch(er => { prList.textContent = er.message; });
  prList.onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    try { prItems = await apiPost("/api/admin/price", { uid: me.id, act: "set", id: +f.dataset.id, price: $("input", f).value }); toast("Harga disimpan"); } catch (er) { toast(er.message); }
  };
  $("#adCode").onsubmit = async e => { e.preventDefault(); await codeCall({ act: "create", code: $("#cdCode").value, coins: $("#cdCoins").value, max: $("#cdMax").value, announce: $("#cdAnn").checked }); $("#cdCode").value = ""; toast("Kode dibuat"); };
  cdList.onclick = e => { const d = e.target.closest("[data-delcode]"); if (d) codeCall({ act: "delete", code: d.dataset.delcode }); };
  $("#adCoinDirect").onsubmit = async e => {
    e.preventDefault();
    const n = Math.trunc(Number($("#cdDAmt").value)); if (!n) return toast("Isi jumlah koin");
    try { const r = await apiPost("/api/admin/coins", { uid: me.id, handle: $("#cdDUser").value, amount: n }); toast(`${r.name}: koin sekarang ${fmtN(r.coins)}`); $("#cdDAmt").value = ""; }
    catch (er) { toast(er.message); }
  };
  // --- informasi lonceng ---
  const ntList = $("#ntList");
  const paintNotes = ns => { ntList.innerHTML = ns.map(n => `<div class="ad-u"><div class="m"><b>${n.pin ? "📌 " : ""}${esc(n.title)}</b><small>${esc(n.kind)} · ${esc(fmtWhen(n.at))}</small></div><div class="ad-act"><button type="button" class="btn ghost" data-pin="${esc(n.id)}">${n.pin ? "Lepas" : "Sematkan"}</button><button type="button" class="btn ghost" data-delnt="${esc(n.id)}">Hapus</button></div></div>`).join("") || '<div class="rel-none">Belum ada informasi.</div>'; };
  const noteCall = async body => { try { const r = await apiPost("/api/admin/notice", { uid: me.id, ...body }); paintNotes(r); return true; } catch (er) { toast(er.message); return false; } };
  noteCall({ act: "list" });
  $("#adNote").onsubmit = async e => { e.preventDefault(); if (await noteCall({ act: "create", title: $("#ntTitle").value, body: $("#ntBody").value, kind: $("#ntKind").value, pin: $("#ntPin").checked })) { $("#ntTitle").value = ""; $("#ntBody").value = ""; $("#ntPin").checked = false; toast("Informasi terkirim"); pollNotices(); } };
  ntList.onclick = async e => {
    const d = e.target.closest("[data-delnt]"), p = e.target.closest("[data-pin]");
    if (p) { await noteCall({ act: "pin", id: p.dataset.pin }); pollNotices(); }
    else if (d && await askConfirm({ title: "Hapus informasi", text: "Informasi ini akan hilang dari lonceng semua pengguna.", ok: "Hapus", cancel: "Batal" })) { await noteCall({ act: "delete", id: d.dataset.delnt }); pollNotices(); }
  };
  // --- database ---
  const fmtBytes = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  async function dlDb(name = "") {
    const me2 = readProf();
    try {
      const r = await fetch("/api/admin/db/download", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: me2.key, token: me2.token, uid: me.id, name }) });
      if (!r.ok) { const j = await r.json().catch(() => null); throw new Error(j?.message || "Gagal mengunduh DB"); }
      const fname = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") || "")?.[1] || "renanime-db.json";
      // di APK: WebView tidak bisa mengunduh blob, jadi aplikasi Android yang menyimpan ke folder Download
      if (window.RenaFile) {
        window.RenaFile.onmessage = e => toast(e.data);
        window.RenaFile.postMessage(fname + "\n" + await r.text());
        return;
      }
      const blob = await r.blob(), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = fname;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast("DB diunduh");
    } catch (er) { toast(er.message); }
  }
  async function loadDb() {
    try {
      const i = await apiPost("/api/admin/db/info", { uid: me.id });
      $("#dbInfo").innerHTML = card2(i.users, "Profil") + card2(i.comments, "Komentar") + card2(i.notices, "Informasi") + `<div class="ad-c"><b>${fmtBytes(i.size)}</b><span>Ukuran DB</span></div>`;
      $("#dbBk").innerHTML = i.backups.map(b => `<div class="ad-u"><div class="m"><b>${esc(b.name)}</b><small>${esc(fmtWhen(b.at))} · ${fmtBytes(b.size)}</small></div><button type="button" class="btn ghost" data-bk="${esc(b.name)}">Unduh</button></div>`).join("") || '<div class="rel-none">Backup otomatis pertama muncul beberapa detik setelah server jalan.</div>';
    } catch (er) { $("#dbBk").innerHTML = `<div class="rel-none">${esc(er.message)}</div>`; }
  }
  loadDb();
  $("#dbDl").onclick = () => dlDb();
  $("#dbBk").onclick = e => { const b = e.target.closest("[data-bk]"); if (b) dlDb(b.dataset.bk); };
  $("#dbUp").onclick = () => $("#dbFile").click();
  $("#dbFile").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    let data; try { data = JSON.parse(await f.text()); } catch { return toast("File bukan JSON yang valid"); }
    if (!data || typeof data.users !== "object") return toast("File bukan DB Renanime");
    if (!await askConfirm({ title: "Pulihkan DB", text: "Semua data sekarang akan diganti isi file ini. Backup otomatis dibuat dulu sebelum ditimpa.", ok: "Pulihkan", cancel: "Batal" })) return;
    try { const r = await apiPost("/api/admin/db/restore", { uid: me.id, data }); toast(`DB dipulihkan: ${fmtN(r.users)} profil`); loadDb(); noteCall({ act: "list" }); pollNotices(); }
    catch (er) { toast(er.message); }
  };
  async function load(q = "") {
    list.innerHTML = '<div class="rel-none">Memuat…</div>';
    try {
      const us = await apiPost("/api/admin/users", { uid: me.id, q });
      list.innerHTML = us.length ? us.map(u => `<button type="button" class="ad-u" data-id="${esc(u.id)}"><span class="n">${u.rank ? "#" + u.rank : "—"}</span><div class="m"><b>${nameHtml(u)}${u.banned ? `<span class="ban-chip">${T("a.banned")}</span>` : ""}${u.mutedUntil ? `<span class="ban-chip">MUTE</span>` : ""}</b><small>@${esc(u.handle)} · ${u.reads} baca · ${u.comments} komen${u.bonus ? ` · bonus ${u.bonus > 0 ? "+" : ""}${fmtN(u.bonus)}` : ""}</small></div><div class="x"><b>Lv. ${u.level}</b><small>${fmtN(u.xp)} XP</small></div></button>`).join("") : '<div class="rel-none">Tidak ada pengguna.</div>';
      list._us = us;
    } catch (e) { list.innerHTML = `<div class="rel-none">${esc(e.message)}</div>`; }
  }
  $("#adSearch").onsubmit = e => { e.preventDefault(); load($("#adQ").value.trim()); };
  list.onclick = e => {
    const b = e.target.closest(".ad-u"); if (!b) return;
    const u = list._us.find(x => x.id === b.dataset.id); if (!u) return;
    const { el, close } = openSheet(`<h3>${esc(u.name)}</h3><p style="margin:0 0 12px;color:var(--mute)">Lv. ${u.level} · ${fmtN(u.xp)} XP · peringkat #${u.rank}</p>
      <label class="fld"><span>Tambah / kurangi XP (boleh minus)</span><input id="adXp" type="number" inputmode="numeric" placeholder="mis. 500 atau -200"></label>
      <label class="fld"><span>Atur ke level</span><input id="adLv" type="number" inputmode="numeric" min="1" placeholder="mis. 25"></label>
      <div class="dlg-act" style="flex-wrap:wrap"><button type="button" class="btn" id="adAdd">Tambah XP</button><button type="button" class="btn" id="adSet">Set level</button></div>
      <p class="ad-sec">Koin (punya ${fmtN(u.coins || 0)})</p>
      <label class="fld"><input id="adCoin" type="number" inputmode="numeric" placeholder="Tambah / kurangi koin, mis. 500 atau -100"></label>
      <button type="button" class="btn" id="adCoinGo" style="width:100%;margin-bottom:6px">Beri koin</button>
      <p class="ad-sec">${T("a.tools")}</p>
      <div class="ad-roles">
        <button type="button" class="ad-role ${u.verified || u.owner ? "on" : ""}" id="adVer" ${u.owner ? "disabled" : ""}><span>${T("a.verified")}</span><i>${u.verified || u.owner ? T("a.on") : T("a.off")}</i></button>
        <small class="ad-hint">${u.locked ? T("a.locked") : u.id === me.id && u.owner ? T("a.ownerSelf") : T("a.ownerWarn")}</small></div>
      <div class="ad-two" style="margin-top:10px"><button type="button" class="btn ghost" id="adRxp">${T("a.resetXp")}</button><button type="button" class="btn ghost" id="adRlv">${T("a.resetLv")}</button></div>
      <p class="ad-sec">Mute sementara</p>
      ${u.mutedUntil ? `<p class="ad-hint" style="margin:0 0 8px">Di-mute sampai ${esc(new Date(u.mutedUntil).toLocaleString("id-ID"))}${u.muteReason ? " · " + esc(u.muteReason) : ""}</p><button type="button" class="btn ghost" id="adUnmute" style="width:100%">Buka mute</button>`
      : `<label class="fld" style="margin-bottom:8px"><input id="adMuteWhy" maxlength="120" placeholder="Alasan mute (opsional)" autocomplete="off"></label><div class="ad-two">${[[10, "10 menit"], [60, "1 jam"], [1440, "1 hari"], [10080, "7 hari"]].map(([m, l]) => `<button type="button" class="btn ghost" data-mute="${m}" ${u.owner || u.id === me.id ? "disabled" : ""}>${l}</button>`).join("")}</div>`}
      <p class="ad-sec">${u.banned ? T("a.banned") : T("a.ban")}</p>
      ${u.banned ? `<p class="ad-hint" style="margin:0 0 8px">${esc(u.banReason || "")}</p>` : `<label class="fld" style="margin-bottom:8px"><input id="adWhy" maxlength="120" placeholder="${T("a.banReason")}" autocomplete="off"></label>`}
      <button type="button" class="ad-ban ${u.banned ? "un" : ""}" id="adBan" ${!u.banned && (u.owner || u.id === me.id) ? "disabled" : ""}>${u.banned ? T("a.unban") : T("a.ban")}</button>
      <div class="dlg-act" style="margin-top:8px"><button type="button" class="btn ghost" id="adReset">Reset bonus</button><button type="button" class="btn ghost" id="adClose">Tutup</button></div>`);
    const act = async (mode, value) => {
      try { const r = await apiPost("/api/admin/xp", { uid: me.id, target: u.id, mode, value }); toast(mode === "resetxp" || mode === "resetlevel" ? T("a.resetDone") : `Sekarang Lv. ${r.level} · ${fmtN(r.xp)} XP`); close(); load($("#adQ").value.trim()); }
      catch (er) { toast(er.message); }
    };
    $("#adAdd", el).onclick = () => { const v = $("#adXp", el).value; if (v === "") return toast("Isi jumlah XP"); act("add", v); };
    $("#adSet", el).onclick = () => { const v = $("#adLv", el).value; if (v === "") return toast("Isi levelnya"); act("setlevel", v); };
    const role = async (r, v) => {
      try { await apiPost("/api/admin/role", { uid: me.id, target: u.id, role: r, value: v }); toast(T("a.saved")); close(); load($("#adQ").value.trim()); }
      catch (er) { toast(er.message); }
    };
    $("#adCoinGo", el).onclick = async () => {
      const n = Math.trunc(Number($("#adCoin", el).value)); if (!n) return toast("Isi jumlah koin");
      try { const r = await apiPost("/api/admin/coins", { uid: me.id, target: u.id, amount: n }); toast(`Koin sekarang ${fmtN(r.coins)}`); close(); load($("#adQ").value.trim()); } catch (er) { toast(er.message); }
    };
    $("#adVer", el).onclick = () => role("verified", !u.verified);
    const ask = (text, ok) => askConfirm({ title: u.name, text, ok: ok || T("a.confirm"), cancel: T("e.cancel") });
    $("#adRxp", el).onclick = async () => { if (await ask(T("a.resetAsk", { what: T("a.xp"), n: u.name }))) act("resetxp", 0); };
    $("#adRlv", el).onclick = async () => { if (await ask(T("a.resetAsk", { what: T("a.level"), n: u.name }))) act("resetlevel", 0); };
    $("#adBan", el).onclick = async () => {
      const on = !u.banned;
      if (on && !(await ask(T("a.banAsk", { n: u.name }), T("a.ban")))) return;
      try { await apiPost("/api/admin/ban", { uid: me.id, target: u.id, value: on, reason: on ? ($("#adWhy", el)?.value || "") : "" }); toast(on ? T("a.banDone") : T("a.unbanDone")); close(); load($("#adQ").value.trim()); }
      catch (er) { toast(er.message); }
    };
    $("#adReset", el).onclick = () => act("reset", 0);
    const mute = async minutes => {
      try { await apiPost("/api/admin/mute", { uid: me.id, target: u.id, minutes, reason: $("#adMuteWhy", el)?.value || "" }); toast(minutes ? "Pengguna di-mute" : "Mute dibuka"); close(); load($("#adQ").value.trim()); }
      catch (er) { toast(er.message); }
    };
    el.querySelectorAll("[data-mute]").forEach(b => b.onclick = () => mute(+b.dataset.mute));
    if ($("#adUnmute", el)) $("#adUnmute", el).onclick = () => mute(0);
    $("#adClose", el).onclick = close;
  };
  load();
}

// =====================================================================
//  PROFIL (tampilan baru) + PENGATURAN
// =====================================================================
const T = (k, v) => FX.t(k, v);
const nameHtml = u => `${esc(u?.name)}${FX.badge(u)}`;
// pil level beranimasi; dipakai di semua tempat nama tampil
const lvTag = (u, extra = "sm") => { const lv = u?.level || u?.lv || 1; return FX.lvPill(lv, FX.fxTier({ lv, fx: u?.fx }), extra); };
const tagsHtml = u => `<span class="utags">${lvTag(u)}</span>`;
const monthsSince = ts => ts ? Math.max(0, Math.floor((Date.now() - ts) / 2629800000)) : 0;
// simpan info peran/level terbaru ke profil lokal (untuk cincin di header & tautan Admin)
function learnMe(r) {
  if (!r) return;
  const p = readProf();
  store.set(PROF, { ...p, lv: r.level || 1, fx: Number.isInteger(r.fx) ? r.fx : -1, bd: Number.isInteger(r.bd) ? r.bd : -1, verified: !!r.verified, owner: !!r.owner, admin: p.google ? !!r.owner : p.admin });
  renderProfBtn();
}
const goBack = () => history.length > 1 ? history.back() : (location.hash = "#/");
const pfBar = right => `<div class="pf-bar"><button type="button" class="pf-back" id="pfBack" aria-label="${T("p.back")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z" fill="currentColor"/></svg></button>${right}</div>`;

let pfTab = "all";
function puGrid(list, hrefOf) {
  return `<div class="pu-grid">${list.map(x => `<a class="pu-it" href="${esc(hrefOf(x))}" title="${esc(x.title)}">${x.poster ? `<img loading="lazy" src="${esc(img(x.poster))}" alt="${esc(x.title)}" onerror="this.remove()">` : `<span>${esc(x.title)}</span>`}</a>`).join("")}</div>`;
}
const pubHref = x => x.href || (x.ep ? `#/watch/${enc(x.slug)}/${enc(x.ep)}` : `#/anime/${enc(x.slug)}`);

// riwayat & favorit di profil: kartu lebar seperti Ongoing
function pfWide(list, hrefOf, isHist, removable) {
  return `<div class="wlist">${list.map(x => {
    const pct = removable ? progOf(x) : 0;
    const a = `<a class="wcard" href="${esc(hrefOf(x))}"><div class="wposter">${x.poster ? `<img loading="lazy" src="${esc(img(x.poster))}" alt="" onerror="this.remove()">` : ""}</div>
      <div class="wbody"><div class="wchips"><span class="wchip">${isHist ? esc(histSub(x)) : esc(x.label || x.status || "Favorit")}</span>${isHist && x.at ? `<span class="wdate">${ago(x.at)}</span>` : ""}</div><h3>${esc(x.title)}</h3>${pct ? `<div class="pf-prog"><i style="width:${pct}%"></i></div>` : ""}</div></a>`;
    return removable ? `<div class="item pf-item">${a}<button type="button" class="rm" data-rmh="${esc(x.slug)}" aria-label="Hapus dari riwayat">${ic("close")}</button></div>` : a;
  }).join("")}</div>`;
}
function profilePage(u, self) {
  document.title = `${u.name} — renanime`;
  const lv = u.level || u.lv || 1, tier = FX.fxTier({ lv, fx: u.fx });
  const hist = u.hist || [], favs = u.favs || [], recent = u.recent || [];
  const histHrefOf = self ? histHref : pubHref;
  const cmList = list => list.length ? `<div class="pf-cms">${list.map(c => `<div class="pf-cm"><p>${esc(c.text)}</p><div><span>${ago(c.at)}</span><span>${ic("thumb")}${c.likes || 0}</span></div></div>`).join("")}</div>` : `<div class="empty"><p>${T("p.noComments")}</p></div>`;
  const sec = (title, body) => `<h3 class="pf-h">${title}</h3>${body}`;
  const selfHist = () => hist.length
    ? `<div class="pv-clear"><button type="button" class="btn ghost" data-clear="1">${ic("trash")}${T("p.clearHist")}</button></div>${pfWide(hist, histHref, true, true)}`
    : `<div class="empty">${ic("history")}<p>${T("p.noHist")}</p><a class="btn" href="#/">Cari anime</a></div>`;
  const body = () => {
    if (pfTab === "cm") return cmList(recent);
    if (pfTab === "hist") return self ? selfHist() : (u.histPublic === false ? `<div class="empty"><p>${T("p.histHidden")}</p></div>` : hist.length ? pfWide(hist, pubHref, true) : `<div class="empty"><p>${T("p.noHist")}</p></div>`);
    const parts = [];
    if (recent.length) parts.push(sec(T("p.tabComments"), cmList(recent.slice(0, 3))));
    if (hist.length) parts.push(sec(T("p.tabHistory"), pfWide(hist.slice(0, 9), histHrefOf, true)));
    if (favs.length) parts.push(sec(T("p.tabFav"), pfWide(favs.slice(0, 12), pubHref, false)));
    return parts.length ? parts.join("") : `<div class="empty"><p>${T("p.noAll")}</p></div>`;
  };
  const avatar = avatarHtml({ name: u.name, avatar: u.avatar, lv, bd: u.bd }, "hero");
  view.innerHTML = `<div class="pf t${tier}">
    ${pfBar(self ? `<a class="pf-set pf-gear" href="#/setting" aria-label="${T("p.setting")}" title="${T("p.setting")}">${ic("gear")}</a>` : "<span></span>")}
    <div class="pf-hero ${u.banner ? "has-bnr" : ""}">${bnrHtml(u.banner)}
      <div class="pf-av">${FX.fxHero(avatar, tier)}${self ? `<button type="button" class="pf-cam" id="pfCam" aria-label="${T("e.change")}">${ic("camera")}</button>` : ""}</div>
      <div class="pf-identity"><h1 class="pf-name"><span>${nameHtml(u)}</span>${u.num ? `<small>#${u.num}</small>` : ""}</h1>${u.handle ? `<p class="pf-handle">@${esc(u.handle)}</p>` : ""}
      <div class="pf-tags">${FX.lvPill(lv, FX.tierOf(lv))}${u.owner ? FX.ownerChip(u) : ""}${u.banned ? `<span class="ban-chip">${T("b.banned")}</span>` : ""}</div></div>
      <p class="pf-tt">${T("title." + FX.tierOf(lv))}${u.rank ? ` · <a href="#/ranking">#${u.rank}</a>` : ""}</p>
      ${u.bio ? `<p class="pf-bio">${esc(u.bio)}</p>` : ""}
    </div>
    <div class="pf-stats"><div><b>${fmtN(u.xp || 0)}</b><span>${T("p.exp")}</span></div><div><b>${fmtN(u.comments || 0)}</b><span>${T("p.comments")}</span></div><div><b>${monthsSince(u.joined)}</b><span>${T("p.months")}</span></div><div><b>${favs.length}</b><span>${T("p.fav")}</span></div></div>
    ${self ? `<div class="pf-act"><button type="button" class="pf-pill" id="pfEdit">${ic("edit")}<span>${T("p.edit")}</span></button><a class="pf-pill" href="#/border"><span>Border &amp; koin</span></a></div>` : ""}
    <div class="pf-tabs">${[["all", T("p.all")], ["cm", T("p.tabComments")], ["hist", T("p.tabHistory")]].map(([k, l]) => `<button type="button" data-pt="${k}" class="${pfTab === k ? "on" : ""}">${l}</button>`).join("")}</div>
    <div class="pf-body" id="pfBody">${body()}</div></div>`;
  $("#pfBack").onclick = goBack;
  $$(".pf-tabs button").forEach(b => b.onclick = () => { pfTab = b.dataset.pt; $$(".pf-tabs button").forEach(x => x.classList.toggle("on", x === b)); $("#pfBody").innerHTML = body(); });
  if (self) {
    $("#pfEdit").onclick = editProfile;
    $("#pfCam").onclick = () => {
      const i = document.createElement("input"); i.type = "file"; i.accept = "image/*";
      i.onchange = async () => {
        try {
          const av = await resizeAvatar(i.files[0]);
          store.set(PROF, { ...readProf(), avatar: av }); renderProfBtn();
          try { await syncProfile(true); toast(T("e.saved")); } catch (er) { profSynced = false; toast(er.message); }
          profileView();
        } catch (er) { toast(er.message); }
      };
      i.click();
    };
  }
}

async function profileView() {
  const p = readProf();
  if (!p.google) {
    view.innerHTML = page(`<div class="guest-prof"><span class="gp-ic">${ic("user")}</span><h2>Belum masuk</h2><p>Kamu sedang memakai mode tamu, jadi belum punya profil. Masuk dengan Google untuk punya profil, XP &amp; peringkat, komentar, dan chat dengan teman.</p><div class="g-slot" id="gpSlot"></div><div class="gp-links"><a class="btn ghost" href="#/favorit">Favorit</a><a class="btn ghost" href="#/setting">Pengaturan</a></div></div>`);
    mountGoogleBtn($("#gpSlot"), () => {});
    return;
  }
  loading();
  let r = null; try { r = await api(`/api/profile?id=${enc(p.id)}`); } catch {}
  learnMe(r);
  const lv = r?.level || 1;
  profilePage({
    ...(r || {}), id: p.id, num: r?.num, name: p.name, bio: p.bio, avatar: p.avatar, joined: r?.joined || p.created,
    level: lv, lv, xp: r?.xp || 0, comments: r?.comments || 0, likes: r?.likes || 0, recent: r?.recent || [],
    verified: !!r?.verified, owner: !!r?.owner, fx: Number.isInteger(r?.fx) ? r.fx : -1, hist: readHist(), favs: readFav(), histPublic: !!r?.histPublic
  }, true);
}

// ---------- pengaturan ----------
const isApk = /; wv\)/.test(navigator.userAgent);
function setLite(on) {
  document.documentElement.classList.toggle("ringan", on);
  document.documentElement.classList.toggle("lite", on || isApk);
}
const liteName = () => document.documentElement.classList.contains("ringan") ? "Nyala" : "Mati";
const themeName = () => document.documentElement.classList.contains("light") ? "Cerah" : "Gelap";
async function settingsView() {
  loading();
  const p = readProf();
  let r = null; try { r = await api(`/api/profile?id=${enc(p.id)}`); } catch {}
  learnMe(r);
  const lv = r?.level || 1, owner = !!r?.owner, xp = Math.max(0, Number(r?.xp || 0));
  const xpAt = n => { const v = Math.max(0, n - 1); return 40 * v + Math.floor(v * v / 4); };
  const xpFrom = xpAt(lv), xpTo = xpAt(lv + 1), xpPct = Math.max(0, Math.min(100, Math.round((xp - xpFrom) / Math.max(1, xpTo - xpFrom) * 100)));
  const me = { name: p.name, avatar: p.avatar, lv, bd: Number.isInteger(r?.bd) ? r.bd : -1 };
  const user = { ...me, owner, admin: !!p.admin, verified: !!r?.verified };
  const row = (icon, title, sub, action, extra = '') => `<button type="button" class="ps-row" data-ps="${action}"><span class="ps-icon">${ic(icon)}</span><span class="ps-copy"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${extra}<span class="ps-chevron">›</span></button>`;
  view.innerHTML = `<div class="pf ps-page">
    ${pfBar(`<h2 class="st-ttl">Profil &amp; Pengaturan</h2><span class="st-top-mark">RENANIME</span>`)}
    <section class="ps-hero ${r?.banner ? "has-bnr" : ""}">${bnrHtml(r?.banner)}
      <div class="ps-hero-art" aria-hidden="true"></div>
      <div class="ps-avatar">${avatarHtml(me, "hero")}</div>
      <h1>${nameHtml(user)}</h1>
      ${owner ? `<span class="ps-admin">Admin</span>` : (p.admin ? `<span class="ps-admin">Admin</span>` : '')}
      <div class="ps-level">${FX.lvPill(lv, FX.tierOf(lv))}</div>
      <div class="ps-xp-line"><span>${fmtN(xp)} XP</span><span>${fmtN(Math.max(0, xpTo - xp))} XP menuju Lv. ${lv + 1}</span></div>
      <div class="ps-progress"><i style="width:${xpPct}%"></i></div>
      <button type="button" class="ps-edit" id="stEdit">${ic("edit")} Edit profil</button>
    </section>

    <h3 class="ps-section-title">Aktivitas</h3>
    <section class="ps-group">
      ${row("list", "Statistik", "Waktu nonton & baca, episode, chapter, EXP", "stats")}
      ${row("star", "Peran & Lencana", "Koleksi badge dan identitas akun", "badges")}
    </section>

    <h3 class="ps-section-title">Akun</h3>
    <section class="ps-group">
      ${row("user", "Profil", "Ubah nama, foto, dan bio", "profile")}
      ${row("tune", "Privasi", "Atur visibilitas aktivitas akun", "privacy", `<span class="ps-state">${r?.histPublic ? "Publik" : "Pribadi"}</span>`)}
      ${row("info", "Keamanan & Akun", "Kelola sesi dan akses akun", "security")}
      ${row("comment", "Tampilan Chat", "Atur wallpaper percakapan", "chat")}
      ${row("tune", "Bahasa", "Bahasa Indonesia", "language", `<span class="ps-state">${FX.lang === "en" ? "English" : "Indonesia"}</span>`)}
      ${p.google ? row("user", "Keluar akun", "Keluar atau ganti akun Google", "logout") : row("user", "Masuk akun", "Masuk dengan Google", "login")}
    </section>

    <h3 class="ps-section-title">Lainnya</h3>
    <section class="ps-group">
      ${row("tune", "Tampilan", "Ganti cerah atau gelap", "theme", `<span class="ps-state" id="themeState">${themeName()}</span>`)}
      ${row("gear", "Mode Ringan", "Kurangi animasi & efek untuk HP kentang", "lite", `<span class="ps-state" id="liteState">${liteName()}</span>`)}
      ${row("gear", "Pengaturan Aplikasi", "Preferensi dan sesi aplikasi", "app")}
      ${row("info", "Tentang Renanime", "Informasi singkat tentang aplikasi", "about")}
    </section>

    <section class="ps-panel" id="psPrivacy" hidden>
      <div class="ps-panel-head"><b>Privasi riwayat</b><small>Pilih apakah orang lain dapat melihat riwayat tontonanmu.</small></div>
      <label class="pv-priv"><span><b>Tampilkan riwayat di profil</b><small>Nonaktifkan agar riwayat hanya terlihat olehmu.</small></span><input type="checkbox" id="histPub" ${r?.histPublic ? "checked" : ""}></label>
    </section>
    <section class="ps-panel" id="psSecurity" hidden>
      <div class="ps-panel-head"><b>Keamanan &amp; Akun</b><small>Kelola sesi akun Renanime.</small></div>
      <div class="ps-actions">${p.google && p.admin ? `<a class="btn ghost" href="#/admin">Panel Admin</a>` : ''}</div>
    </section>
    <section class="ps-panel" id="psChat" hidden><div class="ps-panel-head"><b>Tampilan Chat</b><small>Pilih wallpaper untuk percakapan.</small></div><div id="stWall"></div></section>
    <section class="ps-panel" id="psLanguage" hidden><div class="ps-panel-head"><b>Bahasa aplikasi</b><small>Pilih bahasa antarmuka.</small></div><div class="st-opts">${Object.entries(FX.LANGS).map(([k, n]) => `<button type="button" class="st-opt ${FX.lang === k ? "on" : ""}" data-lang="${k}"><span>${n}</span>${FX.lang === k ? ic("check") : ""}</button>`).join("")}</div></section>
    <section class="ps-panel" id="psApp" hidden><div class="ps-panel-head"><b>Pengaturan Aplikasi</b><small>Kelola sesi dan data akun di perangkat ini.</small></div><div class="ps-actions"><a class="btn ghost" href="#/riwayat">Buka riwayat</a><button type="button" class="btn ghost danger" id="stDel">Hapus akun</button></div></section>
    <section class="ps-about" id="psAbout"><div class="ps-about-brand"><span class="ps-logo">R</span><span><b>Renanime</b><small>Anime · Film · Drama · Manga</small></span><em>ABOUT</em></div><p>Renanime adalah ruang hiburan untuk menjelajahi anime, film, drama, dan bacaan favorit dalam satu tempat. Temukan judul baru, lanjutkan tontonan, simpan ke Library, dan susun koleksi sesuai seleramu.</p><div class="ps-tags"><span>Discover</span><span>Watch</span><span>Read</span><span>Collect</span></div><small class="ps-credit">Dibuat untuk menemani waktu luangmu. <b>RENANIME</b></small></section>
  </div>`;
  $('[data-ps="lite"]').addEventListener("click", () => {
    const on = !document.documentElement.classList.contains("ringan");
    try { localStorage.setItem("rena_lite", on ? "1" : ""); } catch {}
    setLite(on); $("#liteState").textContent = liteName();
  });
  $('[data-ps="theme"]').addEventListener("click", () => {
    const light = document.documentElement.classList.toggle("light");
    try { localStorage.setItem("rena_theme", light ? "light" : "dark"); } catch {}
    $("#themeState").textContent = themeName();
    $('meta[name="theme-color"]').content = light ? "#ffffff" : "#000000";
  });

  $("#pfBack").onclick = goBack;
  $("#stEdit").onclick = editProfile;
  const panels = { privacy: "#psPrivacy", security: "#psSecurity", chat: "#psChat", language: "#psLanguage", app: "#psApp" };
  $$("[data-ps]").forEach(b => b.onclick = () => {
    const action = b.dataset.ps;
    if (action === "stats") { location.hash = "#/statistik"; return; }
    if (action === "badges") { location.hash = "#/border"; return; }
    if (action === "profile") { editProfile(); return; }
    if (action === "about") { $("#psAbout").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    if (action === "logout") { logout(); return; }
    if (action === "login") { openLogin(""); return; }
    const target = panels[action];
    if (target) { const panel = $(target), willOpen = panel.hidden; Object.values(panels).forEach(sel => { $(sel).hidden = true; }); panel.hidden = !willOpen; if (willOpen) panel.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
  });
  $("#stDel").onclick = async () => {
    if (!(await askConfirm({ title: "Hapus akun?", text: "Profil, koin, teman, pesan, note, dan komentarmu dihapus permanen. Tidak bisa dibatalkan.", ok: "Hapus akun", cancel: "Batal" }))) return;
    try {
      await apiPost("/api/account/delete", { uid: readProf().id });
      Object.keys(localStorage).filter(k => k.startsWith("rena")).forEach(k => localStorage.removeItem(k));
      location.hash = "#/"; location.reload();
    } catch (e) { toast(e.message); }
  };
  const hp = $("#histPub");
  if (hp) hp.onchange = async () => {
    const on = hp.checked;
    try {
      await apiPost("/api/profile", { id: p.id, name: p.name, bio: p.bio, avatar: p.avatar, histPublic: on });
      store.set(PROF, { ...readProf(), synced: true }); pushLists(true);
      toast(on ? T("p.histPubOn") : T("p.histPubOff"));
    } catch (er) { hp.checked = !on; toast(er.message); }
  };
  mountWallPicker($("#stWall"));
  if ($("#stIn")) $("#stIn").onclick = () => openLogin("");
  if ($("#stOut")) $("#stOut").onclick = logout;
  $$(".st-opt").forEach(b => b.onclick = () => { FX.setLang(b.dataset.lang); toast(T("s.langSaved")); settingsView(); });
}

// ---------- stiker ----------
const STK = "rena_stk";
const readStk = () => store.get(STK, []);
const hasPack = url => readStk().some(p => p.url === url);
function togglePack(p) {
  const l = readStk(), i = l.findIndex(x => x.url === p.url);
  if (i >= 0) { l.splice(i, 1); store.set(STK, l); return false; }
  l.unshift({ title: p.title, url: p.url, thumb: p.thumb || p.images?.[0] || "", images: p.images.slice(0, 60) });
  store.set(STK, l.slice(0, 40)); return true;
}
const packHref = u => `#/stiker/pack/${enc(u)}`;
let stkQuery = "", stkRes = null;
async function stickerView() {
  const mine = readStk();
  const mineHtml = mine.length
    ? `<div class="stk-mine">${mine.map(p => `<div class="stk-m"><a href="${packHref(p.url)}"><div class="stk-th">${p.thumb ? `<img loading="lazy" src="${esc(img(p.thumb))}" alt="">` : ""}</div><b>${esc(p.title)}</b><small>${p.images.length} stiker</small></a><button type="button" class="rm" data-stkrm="${esc(p.url)}" aria-label="Hapus pack">${ic("close")}</button></div>`).join("")}</div>`
    : `<div class="empty"><p>Belum ada stiker. Cari pack di bawah lalu ketuk "Tambah ke Stikerku".</p></div>`;
  view.innerHTML = page(`<div class="page-head"><h2 class="t">Stiker</h2></div>
    <section class="sec"><div class="sec-head"><h2>Stikerku</h2></div>${mineHtml}</section>
    <section class="sec"><div class="sec-head"><h2>Cari stiker</h2></div>
      <form class="stk-form" id="stkForm"><input id="stkQ" type="search" placeholder="Contoh: anime, kucing, meme…" value="${esc(stkQuery)}" maxlength="60" autocomplete="off"><button class="btn" type="submit">${ic("search2")}Cari</button></form>
      <div id="stkOut"></div></section>`);
  const out = $("#stkOut");
  const paint = r => { out.innerHTML = r.length
    ? `<div class="stk-res">${r.map(p => `<a class="stk-r" href="${packHref(p.url)}"><div class="stk-th">${p.thumb ? `<img loading="lazy" src="${esc(img(p.thumb))}" alt="" onerror="this.remove()">` : ""}</div><b>${esc(p.title)}</b><small>${esc(p.author || "")}${p.count ? ` · ${p.count} stiker` : ""}${p.animated ? " · GIF" : ""}</small></a>`).join("")}</div>`
    : '<div class="rel-none">Pack tidak ditemukan. Coba kata kunci lain.</div>'; };
  if (stkRes) paint(stkRes);
  $("#stkForm").onsubmit = async e => {
    e.preventDefault(); stkQuery = $("#stkQ").value.trim();
    if (stkQuery.length < 2) return toast("Ketik minimal 2 huruf");
    out.innerHTML = spinner();
    try { stkRes = await api(`/api/stickers/search?q=${enc(stkQuery)}`); paint(stkRes); }
    catch (er) { out.innerHTML = `<div class="rel-none err">Gagal mencari: ${esc(er.message)}</div>`; }
  };
  $$("[data-stkrm]").forEach(b => b.onclick = async () => {
    if (!(await askConfirm({ title: "Hapus pack?", text: "Pack ini dihapus dari Stikerku.", ok: "Hapus", cancel: "Batal" }))) return;
    store.set(STK, readStk().filter(p => p.url !== b.dataset.stkrm)); stickerView();
  });
}
async function stickerPackView(url) {
  loading();
  const p = await api(`/api/stickers/pack?url=${enc(url)}`);
  document.title = `${p.title} — renanime`;
  const paintBtn = () => { const b = $("#stkAdd"); b.classList.toggle("ghost", !hasPack(url)); b.innerHTML = hasPack(url) ? `${ic("check")}Ada di Stikerku` : "Tambah ke Stikerku"; b.classList.toggle("btn", true); };
  view.innerHTML = page(`<div class="page-head"><a class="icon-btn" href="#/stiker" aria-label="Kembali">${ic("arrow-l")}</a><h2 class="t">${esc(p.title)}</h2></div>
    <div class="stk-act"><button type="button" class="btn" id="stkAdd"></button><a class="btn ghost" id="stkZip" href="/api/stickers/zip?url=${enc(url)}" download>${ic("download")}Download ZIP</a></div>
    <p class="stk-n">${p.author ? esc(p.author) + " · " : ""}${p.images.length} stiker</p>
    ${p.images.length ? `<div class="stk-grid">${p.images.map(u => `<div class="stk-i"><img loading="lazy" src="${esc(img(u))}" alt="stiker"></div>`).join("")}</div>` : '<div class="empty"><p>Stiker pada pack ini tidak ditemukan.</p></div>'}`);
  paintBtn();
  $("#stkAdd").onclick = () => { if (!p.images.length) return toast("Pack kosong"); const on = togglePack({ ...p, thumb: p.images[0] }); paintBtn(); toast(on ? "Ditambahkan ke Stikerku" : "Dihapus dari Stikerku"); };
  $("#stkZip").onclick = () => toast("Menyiapkan ZIP, tunggu sebentar…");
}

// ---------- komik (Kiryuu) ----------
const KREF = "https://v8.kiryuu.to/", KPOS = "rena_kpos";
const kRefFor = u => /shngm|shinigami/i.test(u) ? "https://11.shinigami.asia/" : /komiku/i.test(u) ? "https://komiku.org/" : /kiryuu/i.test(u) ? KREF : "";
const kimg = u => (u ? `/api/image?url=${enc(u)}${kRefFor(u) ? `&ref=${enc(kRefFor(u))}` : ""}` : "");
const kPos = () => store.get(KPOS, {});
const kcard = s => s.poster ? `<a class="card kc" href="#/kdetail/${enc(s.slug)}"><div class="poster"><img loading="lazy" src="${esc(kimg(s.poster))}" alt="${esc(s.title)}" onerror="const c=this.closest('.card');if(c)c.remove()">${s.label ? `<span class="badge">${esc(s.label)}</span>` : ""}</div><h3>${esc(s.title)}</h3>${s.latest ? `<small>${esc(s.latest)}</small>` : ""}</a>` : "";

// Komik tidak boleh mengganggu bagian lain: bagian disembunyikan dulu, dan bila sumber belum bisa diakses
// dicoba lagi di latar belakang (maks. 6x) lalu muncul sendiri begitu datanya ada.
async function fillKomik(sel, tries = 0, o = {}) {
  const box = $(sel); if (!box) return;
  const limit = o.limit || 30;
  try {
    const l = (await api(`/api/komik/list?page=${o.page || 1}`)).slice(0, limit);
    if (!box.isConnected) return;
    if (!l.length) throw new Error("kosong");
    box.innerHTML = `<div class="sec-head"><h2>${o.title || "Komik terbaru"}</h2><a href="#/list/komik/-/1">Lihat semua${ic("chev-r")}</a></div>` +
      (o.grid ? `<div class="grid">${l.map(kcard).join("")}</div>` : `<div class="rail">${l.map(kcard).join("")}</div>`);
  } catch {
    if (tries < 6 && box.isConnected) setTimeout(() => fillKomik(sel, tries + 1, o), 15000 + tries * 10000);
  }
}

async function kdetailView(slug) {
  loading();
  const d = await api(`/api/komik/detail?slug=${enc(slug)}`);
  document.title = `${d.title || "Komik"} - ReNaNIME`;
  const chNo = c => { const m = String(c.title || c.slug).match(/(\d+(?:[.,]\d+)?)/); return m ? parseFloat(m[1].replace(",", ".")) : NaN; };
  // terbaru di atas, chapter 1 di paling bawah (kaya daftar episode anime)
  const chs = (d.chapters || []).map((c, i) => ({ c, i, n: chNo(c) })).sort((a, b) => isNaN(a.n) || isNaN(b.n) ? a.i - b.i : b.n - a.n || a.i - b.i).map(x => x.c), pos = kPos()[slug];
  const first = chs[chs.length - 1], newest = chs[0], resume = pos && chs.find(c => c.slug === pos);
  const rd = c => `#/baca/${enc(slug)}/${enc(c.slug)}`;
  const chip = x => x ? `<span class="wchip">${esc(x)}</span>` : "";
  const chLabel = c => /chapter|ch\.?\s*\d/i.test(c.title || "") ? c.title : `Chapter ${c.title || c.slug}`;
  const chItem = c => chRow(rd(c), chLabel(c), c.date ? String(fmtDate(c.date) || c.date) : "", false, d.cover ? kimg(d.cover) : "");
  const LIM = 100;
  view.innerHTML = `<div class="dt dt2" style="--cover:url('${d.cover ? esc(kimg(d.cover)) : ""}')">
    ${dtTop()}
    ${dtHead({ title: d.title, poster: d.cover ? `<img src="${esc(kimg(d.cover))}" alt="${esc(d.title)}">` : "", type: d.label || "Komik", status: d.status, syn: d.synopsis })}
    <div class="dt-act">${resume || first ? `<a class="btn lg dt-play" href="${rd(resume || first)}">${ic("book")}${resume ? "Lanjut baca" : "Mulai baca"}</a>` : ""}</div>
    <div class="kd-act">${resume && first ? `<a class="btn ghost" href="${rd(first)}">Dari awal</a>` : ""}${newest && newest !== first ? `<a class="btn ghost" href="${rd(newest)}">Chapter terbaru</a>` : ""}</div>
    ${d.synopsis || d.author || d.genre ? `<details class="dt-info"><summary>Ringkasan</summary><p class="dt-syn">${esc([d.altTitle, d.author, d.genre].filter(Boolean).join(", "))}</p><p class="dt-syn">${esc(d.synopsis || "")}</p></details>` : ""}
    <h3 class="dt-h">${chs.length} bab</h3>
    ${chs.length ? `<div class="ep-list" id="kdChs">${chs.slice(0, LIM).map(chItem).join("")}</div>${chs.length > LIM ? `<button type="button" class="btn ghost kd-more" id="kdMore">Tampilkan semua chapter</button>` : ""}` : '<div class="state" style="padding:30px 10px">Belum ada chapter.</div>'}
  </div>`;
  const more = $("#kdMore");
  if (more) more.onclick = () => { $("#kdChs").innerHTML = chs.map(chItem).join(""); more.remove(); };
}

let krOff = null;
function krCleanup() { krOff?.(); krOff = null; }
async function bacaView(slug, chSlug) {
  loading();
  const [c, d] = await Promise.all([api(`/api/komik/chapter?slug=${enc(chSlug)}&manga=${enc(slug)}`), api(`/api/komik/detail?slug=${enc(slug)}`).catch(() => null)]);
  const chs = d?.chapters || [], i = chs.findIndex(x => x.slug === chSlug);
  const next = i > 0 ? chs[i - 1] : null, prev = i >= 0 && i < chs.length - 1 ? chs[i + 1] : null;
  const go = x => `#/baca/${enc(slug)}/${enc(x.slug)}`;
  const title = (i >= 0 ? chs[i].title : "") || c.title || "Chapter";
  store.set(KPOS, { ...kPos(), [slug]: chSlug });
  // komik yang dibaca ikut masuk Riwayat
  saveHist({ slug: `komik-${slug}`, title: d?.title || c.title || "Komik", poster: d?.cover || "", type: "Komik", label: d?.label || "Komik", href: `#/baca/${enc(slug)}/${enc(chSlug)}`, sub: /chapter|ch\.?\s*\d/i.test(title) ? title : `Chapter ${title}`, at: Date.now() });
  document.title = `${title} - ReNaNIME`;
  const nav = `<div class="kr-nav">${prev ? `<a class="btn ghost" href="${go(prev)}">${ic("chev-l")}Sebelumnya</a>` : `<span></span>`}${next ? `<a class="btn" href="${go(next)}">Berikutnya${ic("chev-r")}</a>` : `<a class="btn ghost" href="#/kdetail/${enc(slug)}">Selesai</a>`}</div>`;
  view.innerHTML = `<div class="kr ui" id="kr">
    <div class="kr-bar"><a class="icon-btn" href="#/kdetail/${enc(slug)}" aria-label="Kembali ke detail">${ic("arrow-l")}</a><a class="icon-btn" href="#/" aria-label="Ke beranda">${ic("home")}</a><b>${esc(title)}</b></div>
    <div class="kr-pages" id="krPages">${c.panels.map((p, n) => `<img src="${esc(kimg(p.url))}" alt="Halaman ${p.index}" loading="${n < 3 ? "eager" : "lazy"}">`).join("")}</div>${nav}
    <div class="kr-dock">${prev ? `<a class="icon-btn" href="${go(prev)}" aria-label="Chapter sebelumnya">${ic("chev-l")}</a>` : `<span class="icon-btn off"></span>`}
      <button type="button" class="btn ghost kr-pick" id="krPick">${esc(title)}${chs.length ? ` · ${i + 1 > 0 ? chs.length - i : "?"}/${chs.length}` : ""}</button>
      ${next ? `<a class="icon-btn" href="${go(next)}" aria-label="Chapter berikutnya">${ic("chev-r")}</a>` : `<span class="icon-btn off"></span>`}</div></div>`;
  const kr = $("#kr");
  // +20 XP setelah halaman terakhir terlihat (minimal 8 detik di chapter, sekali per chapter)
  if (readProf().google) {
    const opened = Date.now(), last = $("#krPages img:last-of-type");
    if (last) {
      const io = new IntersectionObserver(([e]) => {
        if (!last.isConnected) return io.disconnect();
        if (!e.isIntersecting || !last.naturalHeight) return;
        io.disconnect();
        setTimeout(async () => {
          if (!last.isConnected) return;
          try { const r = await apiPost("/api/xp/read", { uid: readProf().id, key: `${slug}|${chSlug}` }); if (r?.gained) toast(`+${r.gained} XP`); } catch {}
        }, Math.max(0, 8500 - (Date.now() - opened)));
      });
      io.observe(last);
      last.addEventListener("load", () => { io.unobserve(last); io.observe(last); }); // gambar telat dimuat
    }
  }
  // ketuk layar = tampil/sembunyi bar; scroll turun = sembunyi, scroll naik atau mentok bawah = tampil
  $("#krPages").addEventListener("click", e => { if (!e.target.closest("a,button")) kr.classList.toggle("ui"); });
  let lastY = scrollY;
  const onScr = () => {
    const y = scrollY, dy = y - lastY;
    if (innerHeight + y >= document.documentElement.scrollHeight - 60) { kr.classList.add("ui"); lastY = y; return; }
    if (Math.abs(dy) < 10) return;
    kr.classList.toggle("ui", dy < 0 || y < 80);
    lastY = y;
  };
  addEventListener("scroll", onScr, { passive: true });
  // ----- auto next chapter -----
  const isOn = () => { try { return localStorage.getItem("rena_autonext") !== "0"; } catch { return true; } };
  const acss = "position:fixed;right:12px;z-index:60;border:0;border-radius:99px;padding:9px 15px;font-weight:700;background:#000d;color:#fff";
  kr.insertAdjacentHTML("beforeend", next ? `<button type="button" id="krAuto" style="${acss};bottom:96px;font-size:11px"></button><button type="button" id="krCount" style="${acss};bottom:140px" hidden></button>` : "");
  const autoBtn = $("#krAuto"), count = $("#krCount");
  let timer, cancelled = false;
  const stop = () => { clearInterval(timer); timer = 0; if (count) count.hidden = true; };
  const label = () => { if (autoBtn) autoBtn.textContent = `Auto Next: ${isOn() ? "ON" : "OFF"}`; };
  label();
  if (autoBtn) autoBtn.onclick = () => { try { localStorage.setItem("rena_autonext", isOn() ? "0" : "1"); } catch {} label(); stop(); };
  if (count) count.onclick = () => { cancelled = true; stop(); };
  // Mulai hitung mundur hanya bila sudah scroll sampai bawah dan halaman terakhir sudah termuat.
  const onEnd = () => {
    const last = $("#krPages").lastElementChild;
    const atEnd = scrollY > 200 && innerHeight + scrollY >= document.documentElement.scrollHeight - 40 && last?.complete && last.naturalHeight > 0;
    if (!atEnd) { cancelled = false; return stop(); }
    if (!next || !isOn() || cancelled || timer) return;
    let n = 5;
    const tick = () => { count.textContent = `Chapter berikutnya ${n}… (Batal)`; };
    tick(); count.hidden = false;
    timer = setInterval(() => {
      if (!kr.isConnected) return stop();
      if (--n > 0) return tick();
      stop(); location.hash = go(next);
    }, 1000);
  };
  addEventListener("scroll", onEnd, { passive: true });
  krOff = () => { stop(); removeEventListener("scroll", onScr); removeEventListener("scroll", onEnd); };
  const pick = $("#krPick");
  if (pick && chs.length) pick.onclick = () => askPick({ title: "Pilih chapter", items: chs.map((x, k) => ({ label: x.title, on: k === i, tag: "" })) }).then(k => { if (k != null && k !== i) location.hash = go(chs[k]); });
}

// ---------- chat publik ----------
let chatTimer = 0;
// tray stiker (dipakai chat publik & DM): cari, tambah ke Stikerku, dan kirim lewat onPick(url)
function stickerTray(onPick, me) {
  const tray = $("#stkTray"), sb = $("#stkBody"), sq = $("#stkQ2"), sback = $("#stkBack");
  let lastRes = null, cur = null, mode = "mine";
  const stkBtn = u => `<button type="button" data-send="${esc(u)}"><img loading="lazy" src="${esc(img(u))}" alt="stiker"></button>`;
  const showMine = () => {
    mode = "mine"; sback.hidden = true;
    const all = readStk().flatMap(p => p.images);
    sb.innerHTML = all.length ? `<div class="stk-lbl">Stikerku</div><div class="stk-tg">${all.map(stkBtn).join("")}</div>` : '<div class="rel-none">Belum ada stiker. Cari di atas, lalu ketuk "Tambah".</div>';
  };
  const showRes = r => {
    mode = "res"; sback.hidden = false; lastRes = r;
    sb.innerHTML = r.length ? `<div class="stk-pl">${r.map(p => `<button type="button" class="stk-pr" data-pack="${esc(p.url)}"><span class="stk-pth">${p.thumb ? `<img loading="lazy" src="${esc(img(p.thumb))}" alt="" onerror="this.remove()">` : ""}</span><span class="stk-pt"><b>${esc(p.title)}</b><small>${esc(p.author || "")}${p.count ? ` · ${p.count} stiker` : ""}${p.animated ? " · GIF" : ""}</small></span></button>`).join("")}</div>` : '<div class="rel-none">Pack tidak ditemukan. Coba kata kunci lain.</div>';
  };
  const showPack = async url => {
    mode = "pack"; sback.hidden = false; sb.innerHTML = '<div class="rel-none">Memuat stiker…</div>';
    try {
      const p = cur = await api(`/api/stickers/pack?url=${enc(url)}`);
      const btn = () => hasPack(url) ? `${ic("check")}Ditambahkan` : "+ Tambah";
      sb.innerHTML = `<div class="stk-ph"><div><b>${esc(p.title)}</b><small>${p.author ? esc(p.author) + " · " : ""}${p.images.length} stiker</small></div><button type="button" class="btn ${hasPack(url) ? "ghost" : ""}" id="stkAddIn">${btn()}</button><a class="btn ghost" href="/api/stickers/zip?url=${enc(url)}" download aria-label="Download ZIP">${ic("download")}</a></div>` +
        (p.images.length ? `<div class="stk-tg">${p.images.map(stkBtn).join("")}</div>` : '<div class="rel-none">Pack kosong.</div>');
      $("#stkAddIn", sb).onclick = e => { const on = togglePack({ ...p, thumb: p.images[0] }); e.currentTarget.className = "btn " + (on ? "ghost" : ""); e.currentTarget.innerHTML = btn(); toast(on ? "Ditambahkan ke Stikerku" : "Dihapus dari Stikerku"); };
    } catch (er) { sb.innerHTML = `<div class="rel-none err">Gagal memuat: ${esc(er.message)}</div>`; }
  };
  $("#chStk").onclick = () => { tray.hidden = !tray.hidden; if (!tray.hidden) (mode === "res" && lastRes ? showRes(lastRes) : mode === "pack" && cur ? showPack(cur.url) : showMine()); };
  sback.onclick = () => { if (mode === "pack" && lastRes) showRes(lastRes); else showMine(); };
  $("#stkSf").onsubmit = async e => {
    e.preventDefault(); const q = sq.value.trim();
    if (!q) return showMine();
    if (q.length < 2) return toast("Ketik minimal 2 huruf");
    sback.hidden = false; sb.innerHTML = '<div class="rel-none">Mencari…</div>';
    try { showRes(await api(`/api/stickers/search?q=${enc(q)}`)); } catch (er) { sb.innerHTML = `<div class="rel-none err">Gagal mencari: ${esc(er.message)}</div>`; }
  };
  sb.addEventListener("click", async e => {
    const pk = e.target.closest("[data-pack]"); if (pk) return showPack(pk.dataset.pack);
    const b = e.target.closest("[data-send]"); if (!b) return;
    if (!me.google) return openLogin("chat");
    try { await onPick(b.dataset.send); tray.hidden = true; }
    catch (er) { profSynced = false; toast(er.message); }
  });
}
// wallpaper chat: diatur di Pengaturan, disimpan di perangkat ini saja
const WALLS = ["", "linear-gradient(160deg,#28282a,#0d0b12 70%)", "linear-gradient(160deg,#06303a,#0d0b12 75%)", "linear-gradient(160deg,#3a1030,#141314 75%)", "radial-gradient(rgba(186,185,189,.22) 1.5px,transparent 2px) 0 0/22px 22px,#121213"];
const WALL_KEY = "rena_wall";
const readWall = () => { try { return localStorage.getItem(WALL_KEY) || ""; } catch { return ""; } };
const wallCss = v => v.startsWith("data:") ? `linear-gradient(rgba(0,0,0,.45),rgba(0,0,0,.45)),url("${v}") center/cover` : v;
const applyWall = el => { el.style.background = wallCss(readWall()); };
function mountWallPicker(box) {
  const paint = () => {
    const cur = readWall();
    box.innerHTML = `<div class="wl-grid">${WALLS.map((w, i) => `<button type="button" data-w="${i}" aria-pressed="${w === cur}" aria-label="${i ? `Wallpaper ${i}` : "Polos"}" style="background:${w || "var(--bg)"}">${i ? "" : "Polos"}</button>`).join("")}</div><label class="btn wl-up">Pilih dari galeri<input type="file" accept="image/*" hidden></label>`;
    box.querySelectorAll("[data-w]").forEach(b => b.onclick = () => save(WALLS[b.dataset.w]));
    box.querySelector("input").onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const bmp = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas"); c.width = bmp.width * k; c.height = bmp.height * k;
        c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        save(c.toDataURL("image/jpeg", .8));
      } catch { toast("Gambar tidak bisa dibaca"); }
    };
  };
  const save = v => {
    try { v ? localStorage.setItem(WALL_KEY, v) : localStorage.removeItem(WALL_KEY); toast("Wallpaper chat diganti"); }
    catch { toast("Gambar terlalu besar untuk disimpan"); }
    paint();
  };
  paint();
}
// geser pesan ke kanan untuk membalas
function swipeReply(list, rowSel, onReply) {
  let row = null, x = 0, y = 0, dx = 0, swiped = false;
  const end = e => {
    if (!row) return;
    row.style.translate = ""; row.classList.remove("swiping", "ready");
    if (e.type === "pointerup" && dx > 56) onReply(row);
    row = null;
  };
  list.addEventListener("pointerdown", e => { swiped = false; dx = 0; row = e.target.closest(rowSel); x = e.clientX; y = e.clientY; });
  list.addEventListener("pointermove", e => {
    if (!row) return;
    const mx = e.clientX - x, my = e.clientY - y;
    if (!swiped) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { row = null; return; }
      if (mx < 10) return;
      swiped = true; row.classList.add("swiping"); list.setPointerCapture(e.pointerId);
    }
    dx = Math.max(0, Math.min(80, mx));
    row.style.translate = `${dx}px`; row.classList.toggle("ready", dx > 56);
  });
  list.addEventListener("pointerup", end);
  list.addEventListener("pointercancel", end);
  list.addEventListener("click", e => { if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; } }, true);
}
async function chatView() {
  clearInterval(chatTimer);
  const me = readProf();
  view.innerHTML = `<div class="chat-full pc">
    <div class="ch-top"><button type="button" class="icon-btn" id="chBack" aria-label="Kembali"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
      <div class="ch-ttl"><h2>Public Chat</h2></div><a class="icon-btn" href="#/teman" aria-label="Chat teman">${ic("comment")}</a></div>
    <div class="ch-list" id="chList"><div class="rel-none">Memuat chat…</div></div>
    <div class="stk-tray" id="stkTray" hidden>
      <form class="stk-sf" id="stkSf"><button type="button" class="icon-btn" id="stkBack" aria-label="Kembali" hidden>${ic("arrow-l")}</button><input id="stkQ2" type="search" placeholder="Cari stiker…" maxlength="60" autocomplete="off"><button class="btn" type="submit">Cari</button></form>
      <div id="stkBody"></div></div>
    <button type="button" class="ch-down" id="chDown" aria-label="Ke pesan terbaru" hidden>↓</button>
    <div class="ch-re" id="chRe" hidden><div><b></b><span></span></div><button type="button" aria-label="Batal membalas">×</button></div>
    <div class="ch-form">${avatarHtml(me, "md")}<div class="pc-in"><button type="button" class="ch-stkbtn" id="chRec" aria-label="Bagikan film, anime, atau komik">${ic("star")}</button><textarea id="chText" rows="1" maxlength="300" placeholder="Tulis pesan…"></textarea><button type="button" class="ch-stkbtn" id="chStk" aria-label="Stiker">${ic("sticker")}</button><small class="ch-count" id="chCount">0/300</small><button type="button" class="cm-send" id="chSend" aria-label="Kirim">${ic("send")}</button></div></div></div>`;
  $("#chBack").onclick = () => history.length > 1 ? history.back() : (location.hash = "#/");
  const list = $("#chList"), ta = $("#chText");
  applyWall(list);
  let last = 0, first = true, seen = new Set();
  const timeOf = t => new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  let prev = null;
  // hari ini: jam saja; hari lain: "3 Des 23.08"
  const stamp = t => new Date(t).toDateString() === new Date().toDateString() ? timeOf(t) : `${new Date(t).toLocaleDateString("id-ID", { day: "numeric", month: "short" })} ${timeOf(t)}`;
  const dayOf = t => new Date(t).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });
  const row = m => {
    const newDay = !prev || dayOf(prev.at) !== dayOf(m.at), cont = !newDay && prev.user.id === m.user.id && m.at - prev.at < 5 * 60e3;
    prev = m;
    return `<div class="ch-m ${m.user.id === me.id ? "mine" : ""} ${cont ? "cont" : ""}" data-id="${esc(m.id)}" data-name="${esc(m.user.name)}">
    <button type="button" class="cm-av" data-user="${esc(m.user.id)}" aria-label="Lihat profil">${avatarHtml(m.user, "md")}</button>
    <div class="ch-col"><div class="ch-b ${m.sticker ? "stk" : ""}">${m.re ? `<button type="button" class="ch-q" data-q="${esc(m.re.id)}"><b>${esc(m.re.name)}</b><span>${esc(m.re.text)}</span></button>` : ""}<div class="ch-n"><b data-user="${esc(m.user.id)}" style="color:hsl(${hueOf(m.user.name)} 85% 80%)">${nameHtml(m.user)}</b></div><div class="ch-tags">${tagsHtml(m.user)}${m.user.owner ? FX.ownerChip(m.user) : ""}</div>${m.sticker ? `<img class="ch-stk" loading="lazy" src="${esc(img(m.sticker))}" alt="stiker">` : ""}${m.rec ? recCard(m.rec) : ""}${m.text ? `<p>${esc(m.text)}</p>` : ""}${m.code ? `<div class="ch-code"><span>${m.codeLeft > 0 ? `Sisa ${m.codeLeft} slot` : "Habis"}</span><button type="button" class="btn" data-claim="${esc(m.code)}" ${m.codeLeft > 0 ? "" : "disabled"}>Claim</button></div>` : ""}<time class="ch-time">${stamp(m.at)}</time></div></div></div>`;
  };
  async function poll() {
    if (!document.body.contains(list)) return clearInterval(chatTimer);
    try {
      const r = await api(`/api/chat?after=${last}`);
      if ((r.gone || []).some(id => seen.has(id))) { // ada pesan dihapus: gambar ulang
        const top = list.scrollTop; seen.clear(); last = 0; first = true; prev = null; await poll(); list.scrollTop = top; return;
      }
      const fresh = r.items.filter(m => !seen.has(m.id));
      if (first) { list.innerHTML = fresh.length ? "" : '<div class="rel-none">Belum ada pesan. Sapa duluan!</div>'; }
      if (fresh.length) {
        if (!first) $(".rel-none", list)?.remove();
        const near = list.scrollHeight - list.scrollTop - list.clientHeight < 120;
        fresh.forEach(m => { seen.add(m.id); last = Math.max(last, m.at); });
        list.insertAdjacentHTML("beforeend", fresh.map(row).join(""));
        if (first || near) list.scrollTop = list.scrollHeight;
      }
      first = false;
    } catch {}
  }
  let replyTo = "";
  const reBox = $("#chRe"), down = $("#chDown");
  const setReply = (id, name, text) => {
    replyTo = id; reBox.hidden = !id;
    if (id) { $("b", reBox).textContent = `Balas ${name}`; $("span", reBox).textContent = text; ta.focus(); }
  };
  $("button", reBox).onclick = () => setReply("");
  down.onclick = () => list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  list.onscroll = () => { down.hidden = list.scrollHeight - list.scrollTop - list.clientHeight < 240; };
  swipeReply(list, ".ch-m", rw => {
    if (!me.google) return openLogin("chat");
    setReply(rw.dataset.id, rw.dataset.name, $(".ch-b > p", rw)?.textContent || $(".rec-card b", rw)?.textContent || "Stiker");
  });
  const msgMenu = rw => {
    const bub = $(".ch-b", rw), text = $("p", bub)?.textContent || "", name = rw.dataset.name;
    const can = rw.classList.contains("mine") || me.admin;
    const { el, close } = openSheet(`<div class="ch-menu"><button type="button" class="btn" data-m="re">Balas</button>${text ? '<button type="button" class="btn ghost" data-m="copy">Salin teks</button>' : ""}${can ? '<button type="button" class="btn ghost danger" data-m="del">Hapus pesan</button>' : ""}</div>`);
    $(".ch-menu", el).onclick = async e => {
      const act = e.target.closest("[data-m]")?.dataset.m; if (!act) return;
      close();
      if (act === "re") return setReply(rw.dataset.id, name, text || "Stiker");
      if (act === "copy") return navigator.clipboard?.writeText(text).then(() => toast("Teks disalin")).catch(() => toast("Gagal menyalin"));
      if (!(await askConfirm({ title: "Hapus pesan?", text: "Pesan ini hilang untuk semua orang.", ok: "Hapus" }))) return;
      try { await apiPost("/api/chat/delete", { uid: me.id, id: rw.dataset.id }); await poll(); } catch (er) { toast(er.message); }
    };
  };
  const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(110, ta.scrollHeight) + "px"; };
  ta.oninput = () => { grow(); $("#chCount").textContent = `${ta.value.length}/300`; };
  if (!me.google) { ta.readOnly = true; ta.placeholder = "Masuk dulu untuk chat"; ta.onfocus = () => { ta.blur(); openLogin("chat"); }; }
  const send = async () => {
    if (!me.google) return openLogin("chat");
    const text = ta.value.trim(); if (!text) return;
    try { await syncProfile(); await apiPost("/api/chat", { uid: me.id, text, replyTo }); ta.value = ""; setReply(""); ta.oninput(); await poll(); list.scrollTop = list.scrollHeight; }
    catch (e) { profSynced = false; toast(e.message); }
  };
  $("#chSend").onclick = send;
  ["#chSend", "#chRec"].forEach(q => $(q).onpointerdown = e => e.preventDefault()); // fokus tetap di kolom ketik
  $("#chRec").onclick = () => {
    if (!me.google) return openLogin("chat");
    openRecPicker(async (rec, caption) => {
      await syncProfile(); await apiPost("/api/chat", { uid: me.id, text: caption, rec, replyTo });
      ta.value = ""; setReply(""); ta.oninput(); await poll(); list.scrollTop = list.scrollHeight;
    }, ta.value.trim());
  };
  stickerTray(async url => { await syncProfile(); await apiPost("/api/chat", { uid: me.id, text: "", sticker: url, replyTo }); setReply(""); await poll(); list.scrollTop = list.scrollHeight; }, me);
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
  list.addEventListener("click", async e => {
    const cl = e.target.closest("[data-claim]");
    if (cl) {
      if (!me.google) return openLogin("klaim koin");
      try { const r = await apiPost("/api/redeem", { uid: me.id, code: cl.dataset.claim }); toast(`+${fmtN(r.gained)} koin! Total ${fmtN(r.coins)}`); cl.disabled = true; cl.previousElementSibling.textContent = r.left > 0 ? `Sisa ${r.left} slot` : "Habis"; }
      catch (er) { toast(er.message); if (/habis/i.test(er.message)) cl.disabled = true; }
      return;
    }
    const u = e.target.closest("[data-user]"); if (u) return showUserCard(u.dataset.user);
    const q = e.target.closest("[data-q]");
    if (q) { const t = $(`.ch-m[data-id="${CSS.escape(q.dataset.q)}"]`, list); if (t) { t.scrollIntoView({ block: "center", behavior: "smooth" }); t.classList.add("hit"); setTimeout(() => t.classList.remove("hit"), 1200); } return; }
    const bub = !e.target.closest("a,button") && e.target.closest(".ch-b"), rw = bub && bub.closest(".ch-m");
    if (rw && me.google) msgMenu(rw);
  });
  await poll();
  // mode ringan: cek pesan lebih jarang, dan berhenti saat layar tidak dibuka
  const ringan = document.documentElement.classList.contains("ringan");
  chatTimer = setInterval(() => { if (!ringan || !document.hidden) poll(); }, ringan ? 7000 : 3000);
}

// ---------- profil publik (melihat profil orang lain) ----------
const social = (act, body) => apiPost(`/api/social/${act}`, { uid: readProf().id, ...body });
const needLogin = () => {
  view.innerHTML = page(`<div class="state">Masuk dengan Google dulu untuk berteman dan chat.<br><br><button type="button" class="btn" id="soIn">Masuk dengan Google</button></div>`);
  $("#soIn").onclick = () => openLogin("berteman dan chat");
};
// ---------- teman, DM ala Instagram, story teks, afinitas (sistem ACC) ----------
const STORY_BGS = 8;
const hhmm = t => new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const dayLabel = t => {
  const d = new Date(t), same = (a, b) => a.toDateString() === b.toDateString();
  return `${same(d, new Date()) ? "Hari ini" : same(d, new Date(Date.now() - 864e5)) ? "Kemarin" : d.toLocaleDateString("id-ID", { day: "numeric", month: "short" })} ${hhmm(t)}`;
};
const storyTime = t => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? "baru saja" : m < 60 ? `${m} mnt` : m < 1440 ? `${Math.floor(m / 60)} j` : `${Math.floor(m / 1440)} h`; };

// ---------- note (24 jam) ala IG / TikTok ----------
const CLIP = 30; // lagu note selalu diputar 30 detik
const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const toSecs = d => String(d || "").split(":").reduce((n, x) => n * 60 + (+x || 0), 0);
const clipFrame = m => `<iframe src="https://www.youtube-nocookie.com/embed/${esc(m.id)}?autoplay=1&playsinline=1&start=${+m.start || 0}&end=${(+m.start || 0) + CLIP}" allow="autoplay; encrypted-media" title="Pemutar lagu" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
function openNote(g, done) {
  const n = g.items.at(-1); if (!n) return;
  if (!g.me && !n.seen) { n.seen = true; social("storyview", { id: n.id }).catch(() => {}); }
  const quote = n.text || `♪ ${n.music?.title}`;
  const { el, close } = openSheet(`<div class="nt-view">${avatarHtml({ ...g.user, bd: 0 }, "xl nob")}<b>${nameHtml(g.user)}</b>${n.text ? `<p>${esc(n.text)}</p>` : ""}${n.music ? `<div class="mu-play"><b>♪ ${esc(n.music.title)}</b><small>${esc(n.music.artist)}</small><button type="button" class="btn ghost mu-again">▶ Putar lagu</button><div class="mu-hide">${clipFrame(n.music)}</div></div>` : ""}<small>${storyTime(n.at)}</small></div>
    ${g.me ? "" : `<div class="nt-reply"><div class="ch-re"><div><b>Balas ${esc(g.user.name)}</b><span>${esc(quote)}</span></div></div>
    <form class="igd-form" id="ntRe"><input id="ntTx" maxlength="500" placeholder="Kirim pesan…" autocomplete="off" aria-label="Balasan"><button class="igd-send" type="submit" hidden>Kirim</button></form></div>`}`);
  const again = $(".mu-again", el); if (again) again.onclick = () => { $(".mu-hide", el).innerHTML = clipFrame(n.music); };
  const form = $("#ntRe", el); if (!form) return;
  const inp = $("#ntTx", el), go = $(".igd-send", el);
  inp.oninput = () => { go.hidden = !inp.value.trim(); };
  form.onsubmit = async e => {
    e.preventDefault(); const t = inp.value.trim(); if (!t || go.disabled) return;
    go.disabled = true;
    try { await social("send", { to: g.user.id, text: t, story: n.id }); toast("Balasan terkirim"); close(); done?.(); } catch (er) { go.disabled = false; toast(er.message); }
  };
}
function openNoteComposer(mine, done) {
  const cur = mine?.items.at(-1);
  const { el, close } = openSheet(`<h3>${cur ? "Ganti note" : "Note baru"}</h3><form class="nt-view" id="ntF"><input id="ntNew" maxlength="60" placeholder="Bagikan pikiranmu…" autocomplete="off" aria-label="Isi note" value="${esc(cur?.text || "")}">
    <input id="muQ" type="search" placeholder="Tambah lagu: cari judul atau penyanyi" maxlength="80" autocomplete="off" aria-label="Cari lagu"><div class="rec-list" id="muList"></div>
    <small>Maksimal 60 karakter, hilang setelah 24 jam, terlihat oleh teman.</small><button class="btn">Bagikan</button>${cur ? '<button type="button" class="btn ghost" id="ntDel">Hapus note</button>' : ""}</form>`);
  const run = async (act, body, msg) => { try { await social(act, body); toast(msg); close(); done?.(); } catch (er) { toast(er.message); } };
  let music = cur?.music && { ...cur.music }, muTimer = 0, found = [];
  const muQ = $("#muQ", el), muList = $("#muList", el);
  let muDeb = 0;
  const muPicked = () => {
    clearTimeout(muDeb);
    if (!music) { muList.innerHTML = ""; return; }
    const dur = Math.max(CLIP, music.dur || 600), max = dur - CLIP;
    music.start = Math.min(music.start || 0, max);
    const range = () => `${mmss(music.start)} – ${mmss(music.start + CLIP)}`;
    const bars = Array.from({ length: Math.ceil(dur / 1.2) }, (_, i) => `<i style="height:${8 + ((i * 37 + i * i * 11) % 29)}px"></i>`).join("");
    muList.innerHTML = `<div class="mu-cut"><div class="mu-song"><img src="https://i.ytimg.com/vi/${esc(music.id)}/default.jpg" alt=""><span><b>${esc(music.title)}</b><small>${esc(music.artist)}</small></span><button type="button" data-x aria-label="Lepas lagu">×</button></div>
      <output>${range()}</output>
      <div class="mu-wave"><div class="mu-strip" tabindex="0" aria-label="Geser untuk memilih bagian lagu"><div class="mu-bars">${bars}</div></div><div class="mu-win"><s></s></div></div>
      <small>Geser gelombang untuk memilih 30 detik</small>
      <button type="button" class="mu-btn" data-play>▶ Dengarkan</button><div class="mu-play"></div></div>`;
    const strip = $(".mu-strip", muList), box = $(".mu-play", muList), win = $(".mu-win", muList);
    const pps = strip.clientWidth * .6 / CLIP; // jendela = 60% lebar = 30 detik
    $(".mu-bars", muList).style.width = `${dur * pps}px`;
    strip.scrollLeft = music.start * pps;
    const btn = () => $(".mu-btn", muList);
    const stop = () => { box.innerHTML = ""; win.classList.remove("on"); btn().classList.remove("on"); btn().innerHTML = "&#9654; Dengarkan"; };
    const play = () => {
      stop(); box.innerHTML = clipFrame(music); btn().classList.add("on"); btn().innerHTML = "&#9612;&#9612; Jeda";
      $("iframe", box).onload = () => { void win.offsetWidth; win.classList.add("on"); };
    };
    strip.onscroll = () => {
      const v = Math.max(0, Math.min(max, Math.round(strip.scrollLeft / pps)));
      if (v === music.start) return;
      music.start = v; $("output", muList).textContent = range(); stop();
      clearTimeout(muDeb); muDeb = setTimeout(play, 450);
    };
    $("[data-play]", muList).onclick = () => { if ($(".mu-btn", muList).classList.contains("on")) stop(); else play(); };
    play();
  };
  muPicked();
  muQ.onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
  muQ.oninput = () => {
    clearTimeout(muTimer); clearTimeout(muDeb); const v = muQ.value.trim(); if (!v) return muPicked();
    muTimer = setTimeout(async () => {
      muList.innerHTML = '<p class="mute">Mencari lagu…</p>';
      try {
        const r = await api(`/api/music?q=${enc(v)}`); if (muQ.value.trim() !== v) return;
        found = r; muList.innerHTML = r.map((m, i) => `<button type="button" data-i="${i}"><img src="https://i.ytimg.com/vi/${esc(m.id)}/default.jpg" alt=""><span><b>${esc(m.title)}</b><small>${esc(m.artist)} ${esc(m.duration)}</small></span></button>`).join("") || '<p class="mute">Lagu tidak ditemukan.</p>';
      } catch { muList.innerHTML = '<p class="mute err">Gagal mencari lagu. Coba lagi.</p>'; }
    }, 500);
  };
  muList.onclick = e => {
    if (e.target.closest("[data-x]")) { music = undefined; return muPicked(); }
    const b = e.target.closest("[data-i]"); if (b) { const m = found[+b.dataset.i]; music = { ...m, start: 0, dur: toSecs(m.duration) }; muQ.value = ""; muPicked(); }
  };
  $("#ntF", el).onsubmit = e => { e.preventDefault(); const text = $("#ntNew", el).value.trim(); if (text || music) run("storyadd", { text, music }, "Note dibagikan"); };
  const d = $("#ntDel", el); if (d) d.onclick = () => run("storydel", { id: cur.id }, "Note dihapus");
}

// ---------- rekomendasi judul lewat pesan ----------
const recHref = s => recHrefRaw(s).replace(/'/g, "%27"); // server menolak tanda petik
const recHrefRaw = s => s.mediaType === "movie" ? `#/movie/${enc(s.id || s.detailId)}` : s.mediaType === "komik" ? `#/kdetail/${enc(s.slug)}` : s.mediaType === "drama" ? `#/drama/${enc(s.id)}` : `#/anime/${enc(s.slug)}`;
const recKind = s => s.mediaType === "komik" ? "Manga / Komik" : s.mediaType === "movie" ? "Film" : s.mediaType === "drama" ? "Drama" : s.label || "Anime";
const recCard = r => `<a class="rec-card" href="${esc(r.href)}">${r.poster ? `<img loading="lazy" src="${esc(img(r.poster))}" alt="">` : ""}<span><b>${esc(r.title)}</b><small>${esc(r.kind)}</small><em>Ketuk untuk detail</em></span></a>`;
function openRecPicker(onPick, draft = "") {
  const { el, close } = openSheet(`<h3>Kirim rekomendasi</h3>
    <div class="rec-step"><input class="rec-q" type="search" placeholder="Cari judul apa saja…" maxlength="60" autocomplete="off" aria-label="Cari judul">
      <div class="rec-tabs">${[["trending", "Populer"], ["movie", "Film"], ["animemovie", "Anime Movie"], ["donghua", "Donghua"], ["toku", "Tokusatsu"]].map(([k, l], i) => `<button type="button" data-k="${k}" class="${i ? "" : "on"}">${l}</button>`).join("")}</div>
      <div class="rec-list"></div></div>
    <form class="rec-send" hidden><div class="rec-prev"></div>
      <textarea class="rec-cap" rows="3" maxlength="300" placeholder="Tulis caption, misalnya: wajib nonton ini" aria-label="Caption"></textarea>
      <p class="rec-err" role="alert"></p><div class="rec-act"><button type="button" class="btn ghost">Ganti judul</button><button class="btn">Kirim</button></div></form>`);
  const q = $(".rec-q", el), list = $(".rec-list", el), step = $(".rec-step", el), form = $(".rec-send", el), cap = $(".rec-cap", el), tabs = $(".rec-tabs", el);
  let items = [], timer = 0, tok = 0, busy = false, kind = "trending", pick = null;
  cap.value = draft;
  const load = async () => {
    const t = ++tok, v = q.value.trim();
    tabs.hidden = !!v; list.innerHTML = '<p class="mute">Mencari…</p>';
    try {
      const r = await api(v ? `/api/list?kind=search&value=${enc(v)}&page=1&komik=1` : `/api/list?kind=${kind}&value=&page=1`);
      if (t !== tok) return;
      items = r.filter(s => s.title && s.poster).slice(0, 40);
      list.innerHTML = items.map((s, i) => `<button type="button" data-i="${i}"><img loading="lazy" src="${esc(img(s.poster))}" alt=""><span><b>${esc(s.title)}</b><small>${esc(recKind(s))}</small></span></button>`).join("") || '<p class="mute">Judul tidak ditemukan. Coba kata kunci lain.</p>';
    } catch { if (t === tok) list.innerHTML = '<p class="mute err">Gagal memuat. Ketik ulang untuk mencoba lagi.</p>'; }
  };
  q.oninput = () => { tok++; clearTimeout(timer); timer = setTimeout(load, 400); };
  tabs.onclick = e => { const b = e.target.closest("[data-k]"); if (!b) return; kind = b.dataset.k; $$("button", tabs).forEach(x => x.classList.toggle("on", x === b)); load(); };
  list.onclick = e => {
    const b = e.target.closest("[data-i]"); if (!b) return;
    const s = items[+b.dataset.i];
    pick = { href: recHref(s), title: s.title, poster: s.poster, kind: recKind(s) };
    $(".rec-prev", el).innerHTML = recCard(pick).replace(/ href="[^"]*"/, "");
    step.hidden = true; form.hidden = false; $(".rec-err", el).textContent = ""; // tanpa fokus otomatis, supaya keyboard tidak menutupi tombol Kirim
  };
  $(".rec-act .ghost", el).onclick = () => { form.hidden = true; step.hidden = false; };
  form.onsubmit = async e => {
    e.preventDefault(); if (busy) return; busy = true;
    try { await onPick(pick, cap.value.trim()); close(); toast("Rekomendasi terkirim"); }
    catch (er) { busy = false; $(".rec-err", el).textContent = `Gagal kirim: ${er.message}`; }
  };
  load();
}

// daftar pesan ala Instagram: baris story di atas, lalu percakapan terbaru
async function friendsView() {
  if (!readProf().google) return needLogin();
  loading();
  const [d, sg] = await Promise.all([social("state"), social("stories").catch(() => ({ groups: [] }))]);
  if (location.hash !== "#/teman") return;
  let groups = sg.groups || [];
  const me = readProf(), gOf = id => groups.find(g => g.user.id === id && g.items.length);
  view.innerHTML = page(`<div class="ig-top"><h1>Pesan</h1><span>@${esc(me.handle)}</span></div>
    <input class="ig-search" id="igQ" type="search" placeholder="Cari" autocomplete="off" aria-label="Cari teman">
    <div id="igBody"></div>
    <details class="ig-addbox"><summary>Tambah teman</summary><form class="fr-add" id="frAdd"><input id="frH" placeholder="Username teman" autocomplete="off" aria-label="Username teman"><button class="btn">Tambah</button></form></details>`);
  const paint = () => {
    const mine = groups.find(g => g.me), others = groups.filter(g => !g.me && g.items.length);
    const note = (g, u, label, attr) => { const n = g?.items.at(-1), t = n?.music ? `♪ ${n.music.title}${n.text ? " · " + n.text : ""}` : n?.text; return `<button type="button" class="nt-it" ${attr}><span class="nt-bub${t ? "" : " empty"}"><span>${t ? esc(t) : "Note…"}</span></span>${avatarHtml({ ...u, bd: 0 }, "md nob")}<small>${label}</small>${attr === "data-own" && t ? '<i class="nt-x" data-ndel aria-label="Hapus note">×</i>' : ""}</button>`; };
    const tray = `<div class="nt-tray">${note(mine, me, "Note kamu", "data-own")}${others.map(g => note(g, g.user, esc(g.user.name), `data-sg="${esc(g.user.id)}"`)).join("")}</div>`;
    const prevTxt = f => !f.last ? "Mulai chat" : (f.last.mine && !f.last.sys ? "Kamu: " : "") + f.last.text;
    const row = f => { const gs = gOf(f.id); return `<a class="ig-row${f.unread ? " unread" : ""}" href="#/dm/${enc(f.id)}"><span class="ig-av${gs ? (gs.unseen ? " new" : " seen") : ""}">${avatarHtml({ ...f, bd: 0 }, "md nob")}</span><span class="ig-mid"><b>${nameHtml(f)}</b><small>${esc(prevTxt(f))}${f.last ? ` · ${storyTime(f.last.at)}` : ""}</small></span>${f.unread ? `<i class="ig-dot">${f.unread > 9 ? "9+" : f.unread}</i>` : `<span class="ig-lv lv${Math.min(8, f.af.lv)}">${ic("heart-fill")}${f.af.lv}</span>`}</a>`; };
    const req = d.requests.length ? `<div class="ig-sec"><b>Permintaan pertemanan</b><span>${d.requests.length}</span></div>${d.requests.map(u => `<div class="fr-row">${avatarHtml(u, "md")}<div><b>${nameHtml(u)}</b><small>@${esc(u.handle)}</small></div><button type="button" class="btn" data-act="accept" data-id="${esc(u.id)}">Terima</button><button type="button" class="btn ghost" data-act="reject" data-id="${esc(u.id)}">Tolak</button></div>`).join("")}` : "";
    $("#igBody").innerHTML = tray + req + `<div class="ig-sec"><b>Pesan</b></div><div class="ig-list">${d.friends.map(row).join("") || '<p class="mute">Belum ada teman. Tambahkan lewat username di bawah.</p>'}</div>`;
  };
  const refresh = async () => { try { groups = (await social("stories")).groups || []; } catch {} if (location.hash === "#/teman") { paint(); filter(); } };
  const run = async (act, body, msg) => { try { await social(act, body); if (msg) toast(msg); friendsView(); } catch (e) { toast(e.message); } };
  const filter = () => { const v = $("#igQ").value.trim().toLowerCase(); $$(".ig-row", view).forEach(r => { r.hidden = !!v && !$("b", r).textContent.toLowerCase().includes(v); }); };
  $("#igQ").oninput = filter;
  paint();
  view.firstElementChild.addEventListener("click", e => {
    if (location.hash !== "#/teman") return;
    const own = e.target.closest("[data-own]"), sg = e.target.closest("[data-sg]"), act = e.target.closest("[data-act]");
    if (e.target.closest("[data-ndel]")) {
      const n = groups.find(x => x.me)?.items.at(-1);
      if (n) askConfirm({ title: "Hapus note?", text: "Note ini hilang dari semua temanmu.", ok: "Hapus" }).then(ok => ok && social("storydel", { id: n.id }).then(refresh).catch(er => toast(er.message)));
      return;
    }
    if (own) return openNoteComposer(groups.find(x => x.me), refresh);
    if (sg) { const g = groups.find(x => x.user.id === sg.dataset.sg); if (g) openNote(g, refresh); return; }
    if (act) run(act.dataset.act, { to: act.dataset.id });
  });
  $("#frAdd").onsubmit = e => { e.preventDefault(); const handle = $("#frH").value.trim(); if (handle) run("add", { handle }, "Permintaan terkirim"); };
}
// obrolan ala Instagram: gelembung berkelompok, avatar lawan, "Dilihat", pil input
async function dmView(to) {
  if (!readProf().google) return needLogin();
  loading();
  const [d, st] = await Promise.all([social("messages", { to }), social("stories").catch(() => ({ groups: [] }))]), hash = location.hash;
  let curAf = d.af || null, peerSeen = d.peerSeen || 0;
  const grp = (st.groups || []).find(g => g.user.id === to && g.items.length);
  view.innerHTML = `<div class="chat-full igd">
    <div class="igd-top"><a class="icon-btn" href="#/teman" aria-label="Kembali">${ic("arrow-l")}</a>
      <a class="igd-who" href="#/user/${enc(to)}"><span class="igd-av${grp ? (grp.unseen ? " new" : " seen") : ""}" id="igAv">${avatarHtml({ ...d.user, bd: 0 }, "md nob")}</span><span class="igd-nm"><b>${nameHtml(d.user)}</b><small>@${esc(d.user.handle)}</small></span></a>
      <button type="button" class="af-chip" id="afChip" hidden></button></div>
    <div class="igd-list" id="dmList"></div>
    <div class="stk-tray" id="stkTray" hidden>
      <form class="stk-sf" id="stkSf"><button type="button" class="icon-btn" id="stkBack" aria-label="Kembali" hidden>${ic("arrow-l")}</button><input id="stkQ2" type="search" placeholder="Cari stiker…" maxlength="60" autocomplete="off"><button class="btn" type="submit">Cari</button></form>
      <div id="stkBody"></div></div>
    <div class="ch-re" id="chRe" hidden><div><b></b><span></span></div><button type="button" aria-label="Batal membalas">×</button></div>
    <form class="igd-form" id="dmForm"><button type="button" class="igd-ic" id="chStk" aria-label="Stiker">${ic("sticker")}</button><button type="button" class="igd-ic" id="dmRec" aria-label="Kirim rekomendasi film, anime, atau manga">${ic("star")}</button><input id="dmText" maxlength="500" placeholder="Kirim pesan…" autocomplete="off" aria-label="Pesan"><button class="igd-send" id="dmGo" type="submit" hidden>Kirim</button></form></div>`;
  const box = $("#dmList"); let seen = "", painted = false, shown = [], replyTo = 0;
  applyWall(box);
  const reBox = $("#chRe");
  const setReply = (at, name, text) => {
    replyTo = at; reBox.hidden = !at;
    if (at) { $("b", reBox).textContent = `Balas ${name}`; $("span", reBox).textContent = text; $("#dmText").focus(); }
  };
  $("button", reBox).onclick = () => setReply(0);
  const paint = items => {
    shown = items; const sig = `${items.length}:${items.at(-1)?.at}:${peerSeen}:${curAf?.lv}`; if (sig === seen) return; seen = sig;
    const stick = !painted || box.scrollHeight - box.scrollTop - box.clientHeight < 140 || items.at(-1)?.from !== to; painted = true;
    let html = `<div class="igd-intro">${avatarHtml(d.user, "xl")}<b>${nameHtml(d.user)}</b><small>@${esc(d.user.handle)}${curAf ? ` · Afinitas Lv.${curAf.lv} ${esc(curAf.name)}` : ""}</small><a class="btn ghost" href="#/user/${enc(to)}">Lihat profil</a></div>`;
    const lastMine = [...items].reverse().find(m => m.from !== to && !m.gift); let prev = null;
    items.forEach((m, k) => {
      if (!prev || m.at - prev.at > 15 * 60e3) html += `<div class="igd-time">${dayLabel(m.at)}</div>`;
      if (m.gift) { html += `<div class="igd-sys">${esc(m.text)}</div>`; prev = m; return; }
      const mine = m.from !== to, nx = items[k + 1];
      const cont = prev && !prev.gift && prev.from === m.from && m.at - prev.at < 15 * 60e3, more = nx && !nx.gift && nx.from === m.from && nx.at - m.at < 15 * 60e3;
      html += `<div class="igd-m ${mine ? "me" : "th"}${cont ? " cont" : ""}${more ? " more" : ""}${m.sticker ? " stk" : ""}">${mine ? "" : `<span class="igd-mav">${more ? "" : avatarHtml({ ...d.user, bd: 0 }, "xs nob")}</span>`}<div class="igd-col">${m.re ? `<small class="igd-rl">${esc(m.re.story ? (mine ? `Kamu membalas note ${d.user.name}` : "Membalas note kamu") : mine ? (m.re.from === to ? `Kamu membalas ${d.user.name}` : "Kamu membalas pesanmu") : (m.re.from === to ? "Membalas pesannya sendiri" : "Membalas pesanmu"))}</small><span class="igd-qt">${esc(m.re.text)}</span>` : ""}<div class="igd-b" data-at="${m.at}" title="${hhmm(m.at)}">${m.sticker ? `<img class="ch-stk" loading="lazy" src="${esc(img(m.sticker))}" alt="stiker">` : ""}${m.rec ? recCard(m.rec) : ""}${m.rec && m.text === `🎬 Rekomendasi: ${m.rec.title}` ? "" : esc(m.text)}</div></div></div>`;
      if (m === lastMine) html += `<div class="igd-seen">${peerSeen >= m.at ? "Dilihat" : "Terkirim"}</div>`;
      prev = m;
    });
    box.innerHTML = html; if (stick) box.scrollTop = box.scrollHeight;
  };
  // ---- afinitas (chip di header) ----
  const chip = $("#afChip");
  const setAf = a => {
    if (!a) return; const old = curAf?.lv; curAf = a;
    const ask = (a.up && !a.up.mine) || (a.pending && !a.pending.mine);
    chip.hidden = false; chip.className = `af-chip lv${Math.min(8, a.lv)}${ask ? " ask" : ""}`;
    chip.innerHTML = `${ic("heart-fill")}<span>Lv.${a.lv}</span>${a.rel ? `<em>${a.relE}</em>` : ""}`;
    if (old && a.lv > old) toast(`Afinitas naik! Lv.${a.lv} ${a.name}`);
  };
  const pull = async () => { try { const r = await social("messages", { to }); if (location.hash !== hash) return; peerSeen = r.peerSeen || 0; setAf(r.af); paint(r.items); } catch {} };
  setAf(curAf); paint(d.items);
  chip.onclick = () => openAfinity(to, d.user, a => { setAf(a); pull(); });
  if (grp) $("#igAv").onclick = e => { e.preventDefault(); openNote(grp); };
  clearInterval(chatTimer); chatTimer = setInterval(pull, 3500);
  stickerTray(async url => { await social("send", { to, text: "", sticker: url, replyTo }); setReply(0); pull(); }, readProf());
  const inp = $("#dmText"), go = $("#dmGo"), stkB = $("#chStk");
  swipeReply(box, ".igd-m", rw => {
    const m = shown.find(x => x.at === +$(".igd-b", rw).dataset.at);
    if (m) setReply(m.at, m.from !== to ? "Kamu" : d.user.name, m.text || "Stiker");
  });
  box.addEventListener("click", e => {
    const b = e.target.closest(".igd-b"); if (!b || e.target.closest("a")) return;
    const m = shown.find(x => x.at === +b.dataset.at); if (!m) return;
    const mine = m.from !== to;
    const { el, close } = openSheet(`<div class="ch-menu"><button type="button" class="btn" data-m="re">Balas</button>${m.text ? '<button type="button" class="btn ghost" data-m="copy">Salin teks</button>' : ""}${mine ? '<button type="button" class="btn ghost danger" data-m="del">Hapus pesan</button>' : ""}</div>`);
    $(".ch-menu", el).onclick = async ev => {
      const act = ev.target.closest("[data-m]")?.dataset.m; if (!act) return;
      close();
      if (act === "re") return setReply(m.at, mine ? "Kamu" : d.user.name, m.text || "Stiker");
      if (act === "copy") return navigator.clipboard?.writeText(m.text).then(() => toast("Teks disalin")).catch(() => toast("Gagal menyalin"));
      if (!(await askConfirm({ title: "Hapus pesan?", text: "Pesan ini hilang untuk kalian berdua.", ok: "Hapus" }))) return;
      try { await social("msgdel", { to, at: m.at }); seen = ""; pull(); } catch (er) { toast(er.message); }
    };
  });
  inp.oninput = () => { const has = !!inp.value.trim(); go.hidden = !has; };
  $("#dmRec").onclick = () => openRecPicker(async (rec, caption) => {
    await social("send", { to, rec, text: caption, replyTo });
    inp.value = ""; inp.oninput(); setReply(0); pull();
  }, inp.value.trim());
  $("#dmForm").onsubmit = async e => {
    e.preventDefault(); const text = inp.value.trim(); if (!text) return;
    const re = replyTo; inp.value = ""; inp.oninput();
    try { await social("send", { to, text, replyTo: re }); setReply(0); pull(); } catch (er) { inp.value = text; inp.oninput(); toast(er.message); }
  };
}
// sheet Afinitas: jenjang naik lewat ajakan yang harus di-ACC lawan (tanpa poin)
async function openAfinity(to, user, onChange) {
  let info;
  try { info = await social("afinity", { to }); } catch (e) { return toast(e.message); }
  const { el, close } = openSheet("", "af-sheet");
  const box = el.querySelector(".dlg-box");
  const paint = () => {
    const a = info.af;
    const upBlock = a.up
      ? (a.up.mine
        ? `<div class="af-rel"><span>💗 Menunggu ${esc(user.name)} meng-ACC afinitas Lv.${a.up.lv} ${esc(a.up.name)}</span><button type="button" class="btn ghost" data-a="aflno">Batalkan</button></div>`
        : `<div class="af-rel ask"><span>💗 ${esc(user.name)} mengajak afinitas naik ke <b>Lv.${a.up.lv} ${esc(a.up.name)}</b></span><div class="af-two"><button type="button" class="btn" data-a="aflyes">ACC</button><button type="button" class="btn ghost" data-a="aflno">Tolak</button></div></div>`)
      : a.max ? `<p class="af-hint">Afinitas kalian sudah di jenjang tertinggi 🎉</p>`
        : `<p class="af-hint">Ketuk <b>Ajak</b> pada jenjang yang dituju. ${esc(user.name)} harus meng-ACC dulu, baru jenjang berubah.</p>`;
    const relBlock = a.rel
      ? `<div class="af-rel on"><b>${a.relE} ${esc(a.relName)}</b><button type="button" class="btn ghost" data-a="relend">Akhiri</button></div>`
      : a.pending
        ? (a.pending.mine
          ? `<div class="af-rel"><span>${a.pending.e} Menunggu ${esc(user.name)} meng-ACC ${esc(a.pending.name)}</span><button type="button" class="btn ghost" data-a="relno">Batalkan</button></div>`
          : `<div class="af-rel ask"><span>${a.pending.e} ${esc(user.name)} mengajak jadi <b>${esc(a.pending.name)}</b></span><div class="af-two"><button type="button" class="btn" data-a="relyes">ACC</button><button type="button" class="btn ghost" data-a="relno">Tolak</button></div></div>`)
        : a.canRel
          ? `<div class="af-types">${info.rels.map(r => `<button type="button" class="af-type" data-rel="${esc(r.id)}"><span>${r.e}</span>${esc(r.n)}</button>`).join("")}</div>`
          : `<p class="af-hint">Hubungan terbuka di Lv.${info.relLv} (${esc(info.levels[info.relLv - 1].name)}).</p>`;
    box.innerHTML = `<div class="af-head lv${Math.min(8, a.lv)}"><div class="af-pair">${avatarHtml({ ...readProf(), bd: 0 }, "md nob")}<span class="af-hrt">${ic("heart-fill")}<b>${a.lv}</b></span>${avatarHtml({ ...user, bd: 0 }, "md nob")}</div>
        <h3>${esc(a.name)}</h3><p class="af-sub">Afinitas dengan ${esc(user.name)}</p></div>
      <p class="ad-sec">Jenjang</p>${upBlock}
      <div class="af-lvls">${info.levels.map(l => `<div class="${l.lv === a.lv ? "cur" : l.lv < a.lv ? "done" : ""}"><i class="lv${Math.min(8, l.lv)}">${ic("heart-fill")}</i><span>Lv.${l.lv} ${esc(l.name)}</span>${l.lv === a.lv ? "<small>sekarang</small>" : l.lv > a.lv && !a.up ? `<button type="button" class="af-ask" data-lv="${l.lv}">Ajak</button>` : ""}</div>`).join("")}</div>
      <p class="ad-sec">Hubungan</p>${relBlock}
      <div class="dlg-act"><button type="button" class="btn ghost" id="afRm">Hapus teman</button><button type="button" class="btn ghost" id="afX">Tutup</button></div>`;
    $("#afX", box).onclick = close;
    $("#afRm", box).onclick = async () => {
      if (!(await askConfirm({ title: "Hapus teman?", text: "Kalian tidak bisa chat lagi dan afinitas direset.", ok: "Hapus" }))) return;
      try { await social("remove", { to }); close(); toast("Teman dihapus"); location.hash = "#/teman"; } catch (e) { toast(e.message); }
    };
  };
  const call = async (act, body, msg) => {
    try { const r = await social(act, { to, ...body }); info = { ...info, af: r.af ?? info.af }; if (msg) toast(msg); paint(); onChange?.(info.af); }
    catch (e) { toast(e.message); }
  };
  box.onclick = async e => {
    const lv = e.target.closest("[data-lv]"), r = e.target.closest("[data-rel]"), a = e.target.closest("[data-a]");
    if (lv) {
      const L = info.levels[lv.dataset.lv - 1];
      if (await askConfirm({ title: `Ajak naik ke Lv.${L.lv} ${L.name}?`, text: `${user.name} akan menerima ajakanmu dan bisa meng-ACC atau menolaknya.`, ok: "Ajak", cancel: "Batal" })) call("aflv", { lv: L.lv }, "Ajakan terkirim");
    } else if (r) {
      const t = info.rels.find(x => x.id === r.dataset.rel);
      if (await askConfirm({ title: `Ajak jadi ${t.n}?`, text: `${user.name} akan menerima ajakanmu dan bisa meng-ACC atau menolaknya.`, ok: "Ajak", cancel: "Batal" })) call("rel", { type: t.id }, "Ajakan terkirim");
    } else if (a) {
      if (a.dataset.a === "relend" && !(await askConfirm({ title: "Akhiri hubungan?", text: "Jenjang afinitas tetap, hanya status hubungannya yang dihapus.", ok: "Akhiri", cancel: "Batal" }))) return;
      call(a.dataset.a, {}, a.dataset.a === "aflyes" ? "Afinitas naik!" : a.dataset.a === "relyes" ? "Hubungan dimulai" : "");
    }
  };
  paint();
}
async function friendDot() {
  if (!readProf().google || document.hidden) return;
  try { const d = await social("state"); $("#frBtn")?.classList.toggle("dot", d.requests.length > 0 || d.unread > 0); } catch {}
}
setInterval(friendDot, 30000); setTimeout(friendDot, 2000);
async function publicProfileView(uid) {
  if (uid === readProf().id) { location.replace("#/profil"); return; }
  loading();
  const u = await api(`/api/profile?id=${enc(uid)}`);
  profilePage({ ...u, level: u.level, lv: u.level }, false);
}


// =====================================================================
//  LOGIN GOOGLE (Google Identity Services)
// =====================================================================
let gCfg = null, gsiP = null;
async function authCfg() { if (!gCfg) gCfg = await api("/api/config").catch(() => ({})); return gCfg; }
const loadGsi = () => gsiP || (gsiP = new Promise((ok, no) => {
  if (window.google?.accounts?.id) return ok();
  const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
  s.onload = ok; s.onerror = () => { gsiP = null; no(new Error("Gagal memuat Google")); }; document.head.appendChild(s);
}));
let gDone = null;
async function googleCallback(r) {
  try {
    const d = await apiPost("/api/auth/google", { credential: r.credential });
    const old = readProf();
    store.set(PROF, { ...old, id: d.user.id, name: d.user.name, handle: d.user.handle, bio: d.user.bio || "", avatar: d.user.avatar || "", google: true, token: d.token, synced: true, admin: !!d.admin });
    profSynced = true; renderProfBtn(); pushLists();
    toast(`Halo, ${d.user.name}!`);
    gDone?.(); route();
  } catch (e) { toast(e.message); }
}
async function mountGoogleBtn(box, onDone) {
  const c = await authCfg();
  if (!c.googleClientId) { box.innerHTML = '<p class="login-err">Login Google belum diaktifkan di server (isi GOOGLE_CLIENT_ID).</p>'; return; }
  // di APK: Google menolak login di WebView, jadi pakai pemilih akun bawaan Android
  if (window.RenaAuth) {
    box.innerHTML = '<button type="button" class="btn">Lanjutkan dengan Google</button>';
    box.firstChild.onclick = () => {
      window.RenaAuth.onmessage = async e => {
        const d = JSON.parse(e.data);
        if (d.error) return toast(d.error);
        gDone = onDone; await googleCallback(d);
      };
      window.RenaAuth.postMessage(c.googleClientId);
    };
    return;
  }
  try { await loadGsi(); } catch (e) { box.innerHTML = `<p class="login-err">${esc(e.message)}</p>`; return; }
  gDone = onDone;
  google.accounts.id.initialize({ client_id: c.googleClientId, callback: googleCallback, ux_mode: "popup" });
  google.accounts.id.renderButton(box, { theme: "filled_black", size: "large", shape: "pill", text: "continue_with", logo_alignment: "left", width: Math.min(300, innerWidth - 80) });
}
function openLogin(why = "") {
  const { el, close } = openSheet(`<h3>Masuk dengan Google</h3><p>${why ? `Kamu perlu masuk dulu untuk ${esc(why)}. ` : ""}Komentar dan chat publik hanya untuk akun Google. Menonton tetap bebas.</p><div class="g-slot" id="gSlot"></div><div class="dlg-act"><button type="button" class="btn ghost" id="gLater">Nanti saja</button></div>`);
  $("#gLater", el).onclick = close;
  mountGoogleBtn($("#gSlot", el), close);
}
async function logout() {
  if (!(await askConfirm({ title: "Keluar?", text: "Kamu bisa masuk lagi kapan saja dengan Google.", ok: "Keluar", cancel: "Batal" }))) return;
  const p = readProf(); apiPost("/api/auth/logout", { id: p.id, token: p.token }).catch(() => {});
  store.set(PROF, null); profSynced = false; renderProfBtn(); toast("Kamu sudah keluar"); route();
}
// ---------- komentar ----------
function mountComments(box, key) {
  let sort = "new", openReply = "";
  const me = () => readProf();
  box.innerHTML = `<div class="cm-head"><h3>Komentar <em id="cmN"></em></h3><div class="cm-sort"><button type="button" class="on" data-s="new">Terbaru</button><button type="button" data-s="top">Teratas</button></div></div>
    ${me().google ? `<div class="cm-as">Berkomentar sebagai <b>${esc(me().name)}</b> · <a href="#/profil">ubah profil</a></div>
    <div class="cm-form">${avatarHtml(me(), "md")}<textarea id="cmText" rows="1" maxlength="500" placeholder="Tulis komentar…"></textarea><button type="button" class="cm-send" id="cmSend" aria-label="Kirim">${ic("send")}</button></div>`
    : `<div class="login-cta"><p>Masuk dengan Google untuk ikut berkomentar.</p><button type="button" class="btn" data-login="berkomentar">Masuk dengan Google</button></div>`}
    <div class="cm-list" id="cmList"><div class="rel-none">Memuat komentar…</div></div>`;
  const list = $("#cmList", box), ta = $("#cmText", box);
  const grow = t => { t.style.height = "auto"; t.style.height = Math.min(120, t.scrollHeight) + "px"; };
  if (ta) ta.oninput = () => grow(ta);
  const one = (c, isReply) => `<article class="cm-item ${isReply ? "rep" : ""}" data-id="${esc(c.id)}">
    <button type="button" class="cm-av" data-user="${esc(c.user.id)}" aria-label="Lihat profil">${avatarHtml(c.user, "md")}</button>
    <div class="cm-main"><div class="cm-top"><b data-user="${esc(c.user.id)}">${nameHtml(c.user)}</b><span>${ago(c.at)}</span></div>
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
    if (!me().google) return openLogin("berkomentar");
    text = text.trim(); if (!text) return toast("Komentar tidak boleh kosong");
    try {
      await syncProfile();
      await apiPost("/api/comments", { uid: me().id, key, text, parent });
      openReply = ""; await load(); return true;
    } catch (e) { profSynced = false; toast(e.message); }
  }
  if (ta) {
    $("#cmSend", box).onclick = async () => { if (await post(ta.value)) { ta.value = ""; grow(ta); } };
    ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("#cmSend", box).click(); } });
  }
  box.addEventListener("input", e => { if (e.target.matches(".cm-rform textarea")) grow(e.target); });
  box.addEventListener("click", async e => {
    const lg = e.target.closest("[data-login]"); if (lg) return openLogin(lg.dataset.login);
    const s = e.target.closest("[data-s]");
    if (s) { sort = s.dataset.s; $$(".cm-sort button", box).forEach(x => x.classList.toggle("on", x === s)); return load(); }
    const u = e.target.closest("[data-user]"); if (u) return showUserCard(u.dataset.user);
    const lk = e.target.closest("[data-like]");
    if (lk) { if (!me().google) return openLogin("memberi like"); try { await syncProfile(); await apiPost("/api/comments/like", { uid: me().id, id: lk.dataset.like }); await load(); } catch (er) { profSynced = false; toast(er.message); } return; }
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

// ---------- floating glass dock (CSS-only, ringan) ----------
const DOCK_KEYS = ["home", "schedule", "library", "profile"];
function initDock() {
  const dock = $("#dock"), ind = $("#ind"), tabs = $$(".tab", dock);
  let active = -1, dragging = false, moved = false, startX = 0, downIdx = -1, curX = 0;
  const place = x => { curX = x; ind.style.transform = `translateX(${x}px)`; };
  const mark = i => tabs.forEach((t, k) => t.classList.toggle("on", k === i));
  const nearest = cx => {
    let best = 0, distance = Infinity;
    tabs.forEach((t, k) => { const d = Math.abs(t.offsetLeft + t.offsetWidth / 2 - cx); if (d < distance) { distance = d; best = k; } });
    return best;
  };
  function set(i) {
    active = i; mark(i);
    if (i < 0) { ind.classList.remove("show"); return; }
    const t = tabs[i];
    ind.style.width = t.offsetWidth + "px"; place(t.offsetLeft); ind.classList.add("show");
  }
  dock.addEventListener("pointerdown", e => {
    if (e.button > 0) return;
    const t = e.target.closest(".tab"); if (!t) return;
    downIdx = tabs.indexOf(t); dragging = true; moved = false; startX = e.clientX;
    try { dock.setPointerCapture(e.pointerId); } catch {}
  });
  dock.addEventListener("pointermove", e => {
    if (!dragging) return;
    if (!moved && Math.abs(e.clientX - startX) > 7) moved = true;
    if (!moved) return;
    const rect = dock.getBoundingClientRect(), w = ind.offsetWidth || tabs[downIdx].offsetWidth;
    const min = tabs[0].offsetLeft, max = tabs[tabs.length - 1].offsetLeft;
    if (!ind.classList.contains("show")) { ind.style.width = w + "px"; ind.classList.add("show"); }
    place(Math.min(max, Math.max(min, e.clientX - rect.left - w / 2)));
    mark(nearest(curX + w / 2));
  });
  const finish = (e, cancel) => {
    if (!dragging) return;
    dragging = false;
    try { dock.releasePointerCapture(e.pointerId); } catch {}
    const idx = cancel ? active : moved ? nearest(curX + ind.offsetWidth / 2) : downIdx;
    if (idx < 0) { set(active); return; }
    const previous = active; set(idx);
    if (idx !== previous) location.hash = tabs[idx].dataset.href;
    else if (!moved) scrollTo({top:0,behavior:"smooth"});
  };
  dock.addEventListener("pointerup", e => finish(e, false));
  dock.addEventListener("pointercancel", e => finish(e, true));
  dock.addEventListener("click", e => {
    if (e.detail !== 0) return;
    const t = e.target.closest(".tab"); if (t) location.hash = t.dataset.href;
  });
  window.addEventListener("resize", () => { if (active >= 0) set(active); }, {passive:true});
  return {set};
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
    if (b.dataset.f === "find") return b.classList.toggle("open", sxOpen === "find");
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
  const o = e.target.closest(".sx-opt[data-v]"); if (!o) return;
  const v = o.dataset.v, n = o.dataset.n || "";
  if (sxOpen === "genre") { sf.genre = v; sf.genreName = v ? n : ""; } else if (sxOpen === "format") sf.format = v; else sf.status = v;
  sxOpen = ""; sxSheet.hidden = true; syncTools(); runSearch(true);
};
$("#sxTools").onclick = e => {
  if (e.target.closest("#sxReset")) { Object.assign(sf, { genre: "", genreName: "", format: "", status: "" }); sxOpen = ""; sxSheet.hidden = true; syncTools(); runSearch(true); return; }
  const b = e.target.closest(".sx-chip"); if (b) b.dataset.f === "find" ? findPanel() : showSheet(b.dataset.f);
};
function renderIdle() {
  const r = recentQ();
  sxBody.innerHTML = r.length
    ? `<div class="sx-label"><span>Pencarian terakhir</span><button type="button" id="sxClearRecent">Hapus semua</button></div>` + r.map(x => `<button type="button" class="sx-recent" data-q="${esc(x)}">${ic("history")}<span>${esc(x)}</span></button>`).join("")
    : '';
  sxBody.insertAdjacentHTML("beforeend", '<div id="sxHot"></div>');
  renderHot();
}
// isi layar pencarian yang masih kosong: trending anime & movie
let hotCache = null;
async function renderHot() {
  const box = $("#sxHot"); if (!box) return;
  if (!hotCache) {
    box.innerHTML = '<div class="sx-skel"></div><div class="sx-skel"></div>';
    const res = await Promise.allSettled(["trending", "movie"].map(k => api(`/api/list?kind=${k}&value=&page=1`)));
    const lists = res.map(r => r.status === "fulfilled" ? (r.value || []).filter(x => x.poster).slice(0, 12) : []);
    if (lists.every(l => l.length)) hotCache = lists;
    if (!box.isConnected) return;
    paintHot(box, lists);
  } else paintHot(box, hotCache);
}
function paintHot(box, lists) {
  box.innerHTML = lists.map((l, k) => l.length ? `<div class="sx-label"><span>${k ? "Movie terbaru" : "Trending anime"}</span></div><div class="sx-hot">${l.map(x => `<a href="${resHref(x)}"><img loading="lazy" src="${esc(img(x.poster))}" alt="" onerror="this.parentNode.remove()"><span>${esc(x.title)}</span></a>`).join("")}</div>` : "").join("") || '<div class="sx-state">Ketik judul atau pilih filter Genre, Format, dan Status.</div>';
}
const resHref = x => x.mediaType === "movie" ? `#/movie/${enc(x.id || x.detailId)}` : x.mediaType === "komik" ? `#/kdetail/${enc(x.slug)}` : x.mediaType === "drama" ? `#/drama/${enc(x.id)}` : `#/anime/${enc(x.slug)}`;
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
      } else if (q) items = await api(`/api/list?kind=search&value=${enc(q)}&page=1&komik=1`);
      else {
        const lists = await Promise.allSettled(["ongoing", "trending", "recommendation", "donghua", "toku"].map(k => api(`/api/list?kind=${k}&value=&page=1`)));
        const seen = new Set();
        items = lists.flatMap(r => r.status === "fulfilled" ? r.value : []).filter(x => !seen.has(x.slug) && seen.add(x.slug));
      }
    } catch (e) { if (tok === sxTok) sxBody.innerHTML = `<div class="sx-state err">Gagal mencari: ${esc(e.message)}</div>`; return; }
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
$("#searchClose").onclick = closeSearch;
// Find Anime: chip di baris filter, perilakunya sama seperti chip Genre.
$("#sxTools").insertAdjacentHTML("afterbegin", '<button type="button" class="sx-chip" data-f="find">Find Anime</button>');
$("#searchForm").onsubmit = e => { e.preventDefault(); doSearch(qIn.value); qIn.blur(); };
qIn.addEventListener("input", () => { if (sxOpen === "find") { sxOpen = ""; sxSheet.hidden = true; syncTools(); } runSearch(false); });
$("#qClear").onclick = () => { qIn.value = ""; qIn.focus(); runSearch(true); };
sxBody.onclick = e => {
  if (e.target.closest(".fa-card a")) { closeSearch(); return; }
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
  else if (a === "list") key = ["ongoing", "movie"].includes(b) ? "home" : b === "komik" ? "home" : ["trending", "recommendation", "donghua", "toku", "animemovie", "upcoming"].includes(b) ? "home" : "";
  else if (["komik", "kdetail", "baca"].includes(a)) key = "home";
  else if (a === "jadwal") key = "schedule";
  else if (["favorit", "library", "riwayat", "koleksi"].includes(a)) key = "library";
  else if (["profil", "setting", "border"].includes(a)) key = "profile";
  dockApi.set(DOCK_KEYS.indexOf(key));
  document.body.classList.toggle("is-home", !a);
  document.body.classList.toggle("is-watch", a === "watch" || a === "baca" || (a === "drama" && !!location.hash.split("/")[3]));
  document.body.classList.toggle("is-baca", a === "baca");
  document.body.classList.toggle("is-chat", a === "chat");
  document.body.classList.toggle("is-detail", a === "anime" || a === "movie" || a === "kdetail" || (a === "drama" && !location.hash.split("/")[3]));
  document.body.classList.toggle("is-prof", a === "profil" || a === "user" || a === "setting");
}
let dramaCleanup = () => {};
// Drama Korea: tampilan tonton sama seperti anime.
async function dramaWatch(m, slug, n, { base, key, remember }) {
  if (!m.episodes.includes(n)) n = m.episodes[0];
  const here = location.hash, i = m.episodes.indexOf(n), prev = m.episodes[i - 1], next = m.episodes[i + 1];
  const href = e => `${base}/${e}`;
  view.innerHTML = `<div class="wrap page watch wv" style="--cover:url('${esc(img(m.poster))}')">
    <div class="watch-top"><a class="icon-btn" href="${base}" aria-label="Kembali ke detail">${ic("arrow-l")}</a><a class="icon-btn" href="#/" aria-label="Ke beranda">${ic("home")}</a>
      <div><h1>${esc(m.title)}</h1></div><span style="margin-left:auto">${favRound(key)}</span></div>
    <div class="player" id="player"><div class="state">Memuat episode…</div></div>
    <div class="wv-info"><div class="wv-ep"><small>${esc(m.title)}</small><h2>Episode ${n}</h2></div><div class="wv-ct"><b>${i + 1}</b><span>/ ${m.episodes.length}</span></div></div>
    <div class="wv-bar">
      <button type="button" class="wv-chip" id="wvQ">${ic("video")}<i id="wvQb">Auto</i> ▾</button>
      <button type="button" class="wv-chip" data-wvq>${ic("swap")}Ganti</button><span class="wv-sep"></span>
      <button type="button" class="wv-chip" id="wvS" hidden>${ic("server")}<i id="wvSb">S1</i></button><button type="button" class="wv-chip" data-wvs>Ganti Server ▾</button>
    </div>
    <div class="wv-bar" id="wvStrip">
      <a class="wv-chip" href="${base}">${ic("info")}Detail</a>
      <button type="button" class="wv-chip" id="wvShare">${ic("share")}Bagikan</button>
      ${m.episodes.map(e => `<a class="wv-ep-chip ${e === n ? "on" : ""}" href="${href(e)}">${e}</a>`).join("")}
    </div>
    <section class="cm" id="cm"></section>
  </div>`;
  const id = `drama-${slug}|${n}`;
  mountComments($("#cm"), id);
  remember(n);
  $("#wvShare").onclick = async () => {
    try { if (navigator.share) await navigator.share({ title: `${m.title} Episode ${n}`, url: location.href }); else { await navigator.clipboard.writeText(location.href); toast("Tautan disalin"); } } catch {}
  };
  $("#wvQ").onclick = () => curPlayer?.openQuality ? curPlayer.openQuality() : toast("Kualitas diatur dari pemutar bawaan");
  const t = setInterval(() => { const q = $("#wvQb"); if (!q || location.hash !== here) return clearInterval(t); const l = $(".ql", $("#player")); if (l?.textContent) q.textContent = l.textContent; }, 700);
  const st = $("#wvStrip"), on = $(".wv-ep-chip.on", st);
  if (on) st.scrollLeft = on.offsetLeft - st.clientWidth / 2;
  const box = $("#player");
  let streams;
  try { streams = await api(`/api/drama-stream?slug=${enc(slug)}&ep=${n}`); }
  catch (e) {
    if (location.hash !== here) return;
    box.innerHTML = `<div class="state">${esc(e.message)}<br><button type="button" class="btn" id="dwRetry">Coba lagi</button></div>`;
    $("#dwRetry").onclick = () => route();
    return;
  }
  if (location.hash !== here) return;
  let srv = pickStart(streams);
  const label = k => { srv = k; $("#wvSb").textContent = "S" + (k + 1); };
  const ctx = { title: `${m.title} · Eps ${n}`, poster: m.poster, key: id, hasPrev: !!prev, hasNext: !!next,
    goPrev: () => { if (prev) location.hash = href(prev); }, goNext: () => { if (next) location.hash = href(next); }, onIndex: label };
  label(srv);
  mountPlayer(box, streams, { ...ctx, index: srv, resume: getPos(id)?.t || 0 });
  const sb = $("#wvS");
  sb.hidden = streams.length < 2;
  sb.onclick = () => askPick({ title: "Pilih server", items: streams.map((x, k) => ({ label: x.name, on: k === srv })) }).then(k => {
    if (k == null || k === srv) return;
    const at = curPlayer ? curPlayer.time() : 0;
    label(k); mountPlayer(box, streams, { ...ctx, index: k, resume: at, manual: true });
  });
}

async function dramaView(slug, ep) {
  view.innerHTML = spinner();
  const here = location.hash;
  let m;
  try { m = await api(`/api/drama?slug=${enc(slug)}`); }
  catch (e) { if (location.hash === here) view.innerHTML = page(`<div class="state">${esc(e.message)}</div>`); return; }
  if (location.hash !== here) return;
  document.title = `${m.title} — renanime`;
  const kind = "Drama Korea", base = `#/drama/${enc(slug)}`;
  const remember = n => saveHist({ slug: `drama-${slug}`, title: m.title, poster: m.poster, type: kind, label: kind, href: `${base}/${n}`, sub: `Episode ${n}`, posKey: `drama|${slug}`, at: Date.now() });

  const key = `drakor-${slug}`;
  seriesIndex.set(key, { id: slug, slug: key, mediaType: "drama", title: m.title, poster: m.poster, type: kind, label: kind });
  const favBtn = cls => `<button type="button" class="${cls} ${isFav(key) ? "fav-on" : ""}" data-fav="${esc(key)}" aria-label="Favorit">${favIcon(key)}</button>`;
  const last = +readHist().find(x => x.slug === `drama-${slug}`)?.href.split("/").pop() || 0;

  if (!ep) {
    const facts = [kind, `${m.episodes.length} Episode`, ...(m.genres || []).slice(0, 2)].map(x => `<span>${esc(x)}</span>`).join("");
    view.innerHTML = `<div class="dt dt2" style="--cover:url('${esc(img(m.poster))}')">
      ${dtTop()}
      ${dtHead({ title: m.title, poster: posterImg(m), rating: m.rating, type: "Drama", syn: m.synopsis })}
      <div class="dt-act"><a class="btn lg dt-play" href="${base}/${last || 1}">${ic("play")}${last ? "Lanjut episode " + last : "Tonton sekarang"}</a>${favBtn("dt-fav")}</div>
      <div class="dt-tabs" role="tablist">${dtTab("eps", "play", "Episode", m.episodes.length, true)}${dtTab("info", "list", "Ringkasan")}</div>
      <h3 class="dt-h">${m.episodes.length} episode</h3>
      <div class="dt-pane" id="dtEps"><div class="ep-list">${m.episodes.map(n => chRow(`${base}/${n}`, `Episode ${n}`, "Drama Korea", false, m.poster ? img(m.poster) : "")).join("")}</div></div>
      <div class="dt-pane" id="dtInfo" hidden><p class="dt-syn">${esc(m.synopsis) || "Sinopsis belum tersedia."}</p></div>
    </div>`;
    $$(".dt-tabs button").forEach(b => b.onclick = () => {
      $$(".dt-tabs button").forEach(x => x.classList.toggle("on", x === b));
      $("#dtEps").hidden = b.dataset.t !== "eps"; $("#dtInfo").hidden = b.dataset.t !== "info";
    });
    return;
  }

  return dramaWatch(m, slug, ep, { base, key, remember });
}

function findPanel() {
  if (sxOpen === "find") { sxOpen = ""; sxSheet.hidden = true; syncTools(); runSearch(true); return; }
  clearTimeout(sxTimer); sxTok++; sxOpen = "find"; sxSheet.hidden = false; syncTools(); qIn.blur();
  sxSheet.innerHTML = `<label class="sx-opt">Upload gambar / video<input id="faFile" type="file" accept="image/*,video/*" hidden></label>
    <form id="faForm" style="display:flex;gap:8px;width:100%"><input id="faUrl" placeholder="atau tempel link gambar" style="flex:1;min-width:0;padding:8px 14px;border-radius:99px;border:1px solid #fff3;background:transparent;color:inherit"><button class="sx-opt">Cari</button></form>`;
  sxBody.innerHTML = '<div id="faPrev"></div><div id="faOut"></div>';
  const out = $("#faOut"), prev = $("#faPrev");
  const search = async (url, options) => {
    out.innerHTML = '<div class="state">Mencari…</div>';
    try {
      const res = await fetch(url, options), j = await res.json().catch(() => ({}));
      if (!j.status) throw new Error(j.message || (res.status === 413 ? "Gambar terlalu besar" : "Pencarian gagal"));
      const x = [...j.data].sort((p, q) => q.similarity - p.similarity)[0];
      prev.innerHTML = "";
      out.innerHTML = x ? `<div style="display:flex;gap:14px;padding:12px;border-radius:18px;background:#ffffff0d;border:1px solid #ffffff1f">
        <img src="${esc(x.image)}" alt="" style="width:110px;height:150px;flex:none;object-fit:cover;border-radius:12px">
        <div style="display:grid;gap:6px;align-content:center;min-width:0"><b>${esc(x.title)}</b><small>${x.episode != null ? `Episode ${esc(x.episode)} · ` : ""}menit ${Math.floor(x.from / 60)}:${String(Math.floor(x.from % 60)).padStart(2, "0")}</small>
        <small>Kemiripan ${Number(x.similarity) || 0}%${x.similarity < 90 ? " (kurang yakin)" : ""}</small>
        <a class="btn" href="#/search/${enc(x.title)}">${ic("play")}Cari &amp; tonton</a></div></div>` : '<div class="state">Tidak ketemu.</div>';
    } catch (e) { out.innerHTML = `<div class="state">${esc(e.message)}</div>`; }
  };
  // Perkecil ke JPEG dulu supaya upload cepat.
  const send = (source, w, h) => {
    const c = document.createElement("canvas"), k = Math.min(1, 640 / w);
    c.width = w * k; c.height = h * k;
    c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
    c.toBlob(body => search("/api/find-anime", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body }), "image/jpeg", 0.9);
  };
  $("#faFile").onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    const src = URL.createObjectURL(f);
    out.innerHTML = "";
    if (f.type.startsWith("video/")) {
      prev.innerHTML = `<video src="${src}" controls playsinline muted style="width:100%;max-height:45vh"></video><button type="button" class="btn" id="faFrame">Cari dari frame ini</button>`;
      const v = prev.querySelector("video");
      $("#faFrame").onclick = () => v.videoWidth ? send(v, v.videoWidth, v.videoHeight) : (out.innerHTML = '<div class="state">Video belum siap.</div>');
      return;
    }
    prev.innerHTML = `<img src="${src}" alt="" style="width:100%;max-height:45vh;object-fit:contain">`;
    const im = prev.querySelector("img");
    im.onload = () => send(im, im.naturalWidth, im.naturalHeight);
    im.onerror = () => { out.innerHTML = '<div class="state">Gambar tidak bisa dibaca.</div>'; };
  };
  $("#faForm").onsubmit = e => { e.preventDefault(); search(`/api/find-anime?url=${enc($("#faUrl").value.trim())}`, { method: "POST" }); };
}

async function route() {
  const [a, b, c, d, e5] = location.hash.replace(/^#\/?/, "").split("/").map(x => decodeURIComponent(x));
  destroyPlayer();
  dramaCleanup();
  krCleanup();
  clearInterval(chatTimer);
  closeSearch();
  setNav(a, b);
  scrollTo(0, 0); onScroll();
  document.title = "ReNaNIME - Stream";
  try {
    if (a === "anime" && b) await animeView(b);
    else if (a === "movie" && b) await movieView(b);
    else if (a === "drama" && b) await dramaView(b, parseInt(c) || 0);
    else if (a === "watch" && b && c) await watch(b, c);
    else if (a === "list" && b) await listView(b, c || "-", parseInt(d) || 1);
    else if (a === "search" && b) await listView("search", b, parseInt(c) || 1, `Hasil: ${esc(b)}`);
    else if (a === "jadwal") await scheduleView(b || WEEKDAYS[(new Date().getDay() + 6) % 7]);
    else if (["favorit", "library"].includes(a)) libraryView();
    else if (a === "riwayat") historyView();
    else if (a === "koleksi") collectionView(b);
    else if (a === "ranking") await rankingView();
    else if (a === "admin") await adminView();
    else if (a === "border") await shopView();
    else if (a === "profil") await profileView();
    else if (a === "setting") await settingsView();
    else if (a === "statistik") await statsView();
    else if (a === "user" && b) await publicProfileView(b);
    else if (a === "komik") { location.replace(`#/list/komik/${!b || b === "all" ? "-" : enc(b)}/${parseInt(d) || 1}`); return; }
    else if (a === "kdetail" && b) await kdetailView(b);
    else if (a === "baca" && b && c) await bacaView(b, c);
    else if (a === "chat") await chatView();
    else if (a === "teman") await friendsView();
    else if (a === "dm" && b) await dmView(b);
    else if (a === "stiker" && b === "pack" && c) await stickerPackView(c);
    else if (a === "stiker") await stickerView();
    else await home();
  } catch (e) { pageFail(e); }
}
window.route = route;
// semua halaman selain beranda wajib punya tombol kembali
new MutationObserver(() => {
  const h = location.hash;
  if (!h || h === "#/" || view.querySelector('[data-back], .pf-back, [aria-label="Kembali"], .g-back, .state .spin')) return;
  if (view.firstElementChild) view.insertAdjacentHTML("afterbegin", `<button type="button" class="dt-ic g-back" data-back aria-label="Kembali">${ic("arrow-l")}</button>`);
}).observe(view, { childList: true });
window.addEventListener("hashchange", route);
route();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

// mode ringan di APK: tanpa blur, animasi dijeda selagi scroll
{
  const root = document.documentElement; let t;
  if (/; wv\)/.test(navigator.userAgent)) root.classList.add("lite");
  addEventListener("scroll", () => {
    if (!root.classList.contains("lite")) return;
    root.classList.add("scrolling"); clearTimeout(t);
    t = setTimeout(() => root.classList.remove("scrolling"), 150);
  }, { passive: true, capture: true });
}

// =====================================================================
//  LAYAR MAINTENANCE (dicek saat dibuka, tiap 30 detik, dan saat kembali ke aplikasi)
// =====================================================================
let mtInfo = { on: false }, mtShown = false;
function paintMaintenance() {
  const block = mtInfo.on && !(readProf().admin && location.hash.startsWith("#/admin"));
  let el = $("#mtGate");
  document.body.classList.toggle("is-mt", block);
  if (!block) return el?.remove();
  document.querySelectorAll("video, audio").forEach(m => m.pause());
  if (el) { el.querySelector("p").textContent = mtInfo.message; el.querySelector("#mtAdmin").hidden = !readProf().admin; return; }
  el = document.createElement("div"); el.id = "mtGate"; el.className = "mt-gate"; el.setAttribute("role", "alertdialog");
  el.innerHTML = `<div class="mt-box"><img src="/cat-sedih.svg" alt="" width="120" height="120"><h2>Sedang maintenance</h2><p></p>
    <button type="button" class="btn" id="mtRetry">Coba lagi</button><a class="btn ghost" id="mtAdmin" href="#/admin">Buka panel admin</a>
    <button type="button" class="mt-login" id="mtLogin">Masuk admin</button><div class="g-slot" id="mtG"></div></div>`;
  el.querySelector("p").textContent = mtInfo.message;
  el.querySelector("#mtAdmin").hidden = !readProf().admin;
  el.querySelector("#mtLogin").hidden = !!readProf().google;
  el.querySelector("#mtRetry").onclick = async () => { await checkMaintenance(); if (mtInfo.on) toast("Masih maintenance"); };
  el.querySelector("#mtLogin").onclick = e => { e.target.hidden = true; mountGoogleBtn(el.querySelector("#mtG"), () => { el.remove(); paintMaintenance(); }); };
  document.body.appendChild(el);
}
async function checkMaintenance() {
  try { mtInfo = await api("/api/maintenance"); } catch { return; } // offline: biarkan tampilan apa adanya
  if (mtShown && !mtInfo.on) return location.reload(); // sudah normal: muat ulang isi halaman
  mtShown = mtInfo.on && !(readProf().admin && location.hash.startsWith("#/admin"));
  paintMaintenance();
}
addEventListener("hashchange", () => { mtShown = mtInfo.on && !(readProf().admin && location.hash.startsWith("#/admin")); paintMaintenance(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkMaintenance(); });
setInterval(checkMaintenance, 30000);
checkMaintenance();

// ---------- statistik nonton & baca (disimpan di perangkat) ----------
var STAT = "rena_stat";
function readStat() { return { w: 0, r: 0, eps: [], chs: [], days: {}, ...store.get(STAT, {}) }; }
let stTouch = Date.now(), stKey = "", stOn = 0;
["pointerdown", "scroll", "keydown", "touchstart"].forEach(e => addEventListener(e, () => { stTouch = Date.now(); }, { passive: true, capture: true }));
setInterval(() => {
  const h = location.hash, read = h.startsWith("#/baca/"), watch = /^#\/(watch|movie|drama)\//.test(h);
  if (document.hidden || !(read || watch)) return;
  const v = view.querySelector("video");
  // pemutar iframe tidak bisa dibaca statusnya, jadi dihitung selama halamannya terbuka
  if (read ? Date.now() - stTouch > 90e3 : v ? v.paused : !view.querySelector("iframe")) return;
  if (stKey !== h) { stKey = h; stOn = 0; }
  stOn += 10;
  const s = readStat(), d = new Date().toLocaleDateString("sv"), day = s.days[d] || [0, 0];
  s[read ? "r" : "w"] += 10; day[read ? 1 : 0] += 10; s.days[d] = day;
  const list = read ? s.chs : s.eps;
  if (stOn >= (read ? 20 : 60) && !list.includes(h)) list.push(h);
  store.set(STAT, s);
}, 10e3);
async function statsView() {
  loading();
  const p = readProf(), s = readStat();
  let r = null; if (p.google) try { r = await api(`/api/profile?id=${enc(p.id)}`); } catch {}
  if (!location.hash.startsWith("#/statistik")) return;
  const min = sec => fmtMin(Math.floor(sec / 60));
  const days = [6, 5, 4, 3, 2, 1, 0].map(n => { const d = new Date(Date.now() - n * 864e5), x = s.days[d.toLocaleDateString("sv")] || [0, 0]; return { l: d.toLocaleDateString("id-ID", { weekday: "short" }), w: x[0], r: x[1] }; });
  const top = Math.max(60, ...days.map(d => d.w + d.r));
  const tile = (label, val) => `<div><b>${val}</b><span>${label}</span></div>`;
  const line = (label, val) => `<li><span>${label}</span><b>${val}</b></li>`;
  let xpBox = `<p class="stx-note">Masuk dengan Google buat lihat EXP dan level.</p>`;
  if (r) {
    const xp = r.xp || 0, parts = [["Baca chapter", (r.reads || 0) * 40], ["Komentar", (r.comments || 0) * 40], ["Like diterima", (r.likes || 0) * 10]];
    const rest = Math.max(0, xp - parts.reduce((a, x) => a + x[1], 0));
    xpBox = `<div class="stx-grid">${tile("Total EXP", fmtN(xp))}${tile("Level sekarang", r.level || 1)}${tile("Level didapat", Math.max(0, (r.level || 1) - 1))}${tile("Peringkat", r.rank ? "#" + r.rank : "-")}</div>
      ${r.prog ? `<div class="stx-bar"><i style="width:${r.prog.pct}%"></i></div><p class="stx-note">${fmtN(r.prog.to - xp)} EXP lagi ke level ${r.prog.level + 1}</p>` : ""}
      <ul>${parts.map(x => line(x[0], fmtN(x[1]) + " EXP")).join("")}${line("Nonton, favorit &amp; bonus", fmtN(rest) + " EXP")}</ul>`;
  }
  view.innerHTML = page(`<div class="stx"><h2 class="t">Statistik</h2>
    <div class="stx-grid">${tile("Episode ditonton", s.eps.length)}${tile("Chapter dibaca", Math.max(s.chs.length, r?.reads || 0))}${tile("Waktu nonton", min(s.w))}${tile("Waktu baca", min(s.r))}</div>
    <h3>7 hari terakhir</h3><div class="stx-days">${days.map(d => `<div title="${Math.round((d.w + d.r) / 60)} menit"><span><i class="r" style="height:${d.r / top * 100}%"></i><i style="height:${d.w / top * 100}%"></i></span><small>${d.l}</small></div>`).join("")}</div>
    <p class="stx-note">Putih: nonton. Merah muda: baca.</p>
    <h3>EXP dan level</h3>${xpBox}
    <h3>Lainnya</h3><ul>${line("Total waktu", min(s.w + s.r))}${line("Hari aktif", Object.keys(s.days).length)}${line("Judul di riwayat", readHist().length)}${line("Favorit", readFav().length)}${r ? line("Komentar", r.comments || 0) : ""}</ul>
    <p class="stx-note">Episode, chapter, dan menit dicatat di perangkat ini mulai sekarang.</p></div>`);
}
function fmtMin(m) { return m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} j ${m % 60} mnt`; }

// ---------- kartu profil di beranda (pengganti logo di header) ----------
let meXp = null, meXpAt = 0;
async function paintMeCard() {
  if (!document.body.classList.contains("is-home") || !view.firstElementChild) return;
  let box = $("#meCard");
  if (!box) { view.insertAdjacentHTML("afterbegin", `<div class="me-card" id="meCard"></div>`); box = $("#meCard"); meCardDraw(box); }
  const p = readProf();
  if (p.google && Date.now() - meXpAt > 30000) {
    meXpAt = Date.now();
    try { meXp = await api(`/api/profile?id=${enc(p.id)}`); const b = $("#meCard"); if (b) meCardDraw(b); } catch {}
  }
}
function meCardDraw(box) {
  const p = readProf(), u = p.google ? meXp : null, pr = u?.prog, xp = u?.xp || 0, unread = unreadCount();
  box.innerHTML = `<a class="me-av" href="${p.google ? "#/profil" : "#/setting"}" aria-label="Profil">${p.google ? avatarHtml(p, "md") : `<span class="av md guest-av">${ic("user")}</span>`}</a>
    <div class="me-id"><b>${p.google ? nameHtml(p) : "Tamu"}</b><div>${u ? `<span class="me-title">${esc(u.owner ? "Admin" : u.title)}</span><span class="me-lv">${ic("star")}Lvl. ${u.level}</span>` : `<span class="me-lv">${p.google ? "Memuat…" : "Masuk untuk dapat EXP"}</span>`}</div></div>
    <button type="button" class="me-btn" data-me="topSearch" aria-label="Cari">${ic("search")}</button>
    <button type="button" class="me-btn" data-me="bellBtn" aria-label="Informasi">${ic("bell")}${unread ? `<i>${unread > 9 ? "9+" : unread}</i>` : ""}</button>
    <div class="me-exp"><span>EXP</span><div><i style="width:${pr?.pct || 0}%"></i></div><span>${pr ? `${fmtN(xp)} / ${fmtN(pr.to)}` : "0"}</span></div>`;
}
addEventListener("click", e => {
  const b = e.target.closest("[data-me]");
  if (b) { e.stopPropagation(); $("#" + b.dataset.me)?.click(); }
}, true);
new MutationObserver(paintMeCard).observe(view, { childList: true });
paintMeCard();

// XP menonton: lapor tiap 1 menit selama video berjalan (player iframe tidak bisa dicek jeda, jadi dihitung selama terbuka)
setInterval(async () => {
  if (document.hidden || !readProf().google || /^#\/(chat|dm|teman)/.test(location.hash)) return;
  const v = $("#view video");
  if (!(v ? !v.paused : $("#view iframe"))) return;
  try { const r = await apiPost("/api/xp/watch", { uid: readProf().id }); if (r?.gained) toast(`+${r.gained} XP`); } catch {}
}, 60e3);

// ---------- tombol back di semua halaman (kecuali beranda) ----------
{
  const top = document.getElementById("top"), main = document.getElementById("view");
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "bell-btn gback"; btn.setAttribute("aria-label", "Kembali");
  btn.innerHTML = '<svg class="ic"><use href="#i-arrow-l"/></svg>';
  let steps = 0;
  btn.onclick = () => { if (steps) history.back(); else location.hash = "#/"; };
  const update = () => {
    const home = ["", "#", "#/"].includes(location.hash);
    // halaman yang sudah punya tombol back sendiri tidak perlu yang kedua
    const own = main.querySelector('.g-back, .pf-back, .wb-back, [data-back], [aria-label^="Kembali"]');
    btn.hidden = home || !!own;
    const hiddenTop = getComputedStyle(top).display === "none";
    btn.classList.toggle("float", hiddenTop);
    const parent = hiddenTop ? document.body : top;
    if (btn.parentNode !== parent) parent.prepend(btn);
  };
  addEventListener("hashchange", () => { steps++; update(); });
  new MutationObserver(update).observe(main, { childList: true, subtree: true });
  new MutationObserver(update).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  update();
}

// ---------- ajakan install versi terbaru (diatur dari panel admin) ----------
async function checkUpdate() {
  try {
    const u = (await (await fetch("/api/update", { cache: "no-store" })).json()).data;
    let box = document.getElementById("upBox");
    if (!u?.version || store.get("rn_ver", "") === u.version || store.get("rn_later", "") === u.version) return box?.remove();
    // owner tetap bisa membuka panel admin walau update diwajibkan
    if (box || location.hash.startsWith("#/admin")) return;
    box = document.createElement("div"); box.id = "upBox";
    box.innerHTML = `<div role="dialog" aria-modal="true"><h3>Versi ${esc(u.version)} tersedia</h3><p>${esc(u.note || "Update ke versi terbaru untuk lanjut menikmati Renanime.")}</p><a class="btn" href="${esc(u.link)}" target="_blank" rel="noopener">Install sekarang</a>${u.force ? "" : '<button type="button" class="btn ghost">Nanti</button>'}</div>`;
    box.querySelector("a").onclick = () => { store.set("rn_ver", u.version); setTimeout(() => box.remove(), 100); };
    const later = box.querySelector("button");
    if (later) later.onclick = () => { store.set("rn_later", u.version); box.remove(); };
    document.body.append(box);
  } catch {}
}
checkUpdate();
setInterval(checkUpdate, 5 * 60e3);

// ---------- notifikasi anime baru ----------
{
  const can = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const current = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
  async function toggle() {
    const old = await current();
    if (old) { await apiPost("/api/push/sub", { endpoint: old.endpoint, on: false }); await old.unsubscribe(); return false; }
    if (await Notification.requestPermission() !== "granted") throw new Error("Izin notifikasi ditolak, aktifkan dari setelan browser");
    const key = (await (await fetch("/api/push/key")).json()).data;
    const bytes = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    const sub = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    await apiPost("/api/push/sub", { endpoint: sub.endpoint, on: true });
    return true;
  }
  const main = document.getElementById("view");
  const paint = async () => {
    const hero = main.querySelector(".ps-hero");
    if (!can || !hero || main.querySelector("#pushBtn")) return;
    const b = document.createElement("button");
    b.type = "button"; b.id = "pushBtn"; b.className = "btn ghost"; b.style.cssText = "width:100%;justify-content:center;margin:12px 0";
    const label = on => { b.textContent = on ? "🔔 Notifikasi anime: AKTIF" : "🔕 Aktifkan notifikasi anime"; };
    label(false); hero.after(b); label(!!await current());
    b.onclick = async () => {
      b.disabled = true;
      try { const on = await toggle(); label(on); toast(on ? "Notifikasi anime aktif" : "Notifikasi dimatikan"); } catch (e) { toast(e.message); }
      b.disabled = false;
    };
  };
  new MutationObserver(paint).observe(main, { childList: true, subtree: true });
  paint();
}
