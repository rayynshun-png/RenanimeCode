// Gacha Natal: pencet kado di pohon, kadonya jatuh, lalu muncul hadiahnya.
const GC = [["all", "Semua"], ["trending", "Anime"], ["movie", "Film"], ["drakor", "Drakor"], ["komik", "Komik"], ["donghua", "Donghua"], ["toku", "Tokusatsu"]];
let gcKind = "all";
const gcRand = n => Math.floor(Math.random() * n);

async function gcPick(kind) {
  if (kind === "all") kind = GC[1 + gcRand(GC.length - 1)][0];
  const get = p => api(kind === "komik" ? `/api/komik/list?type=-&page=${p}` : `/api/list?kind=${kind}&value=-&page=${p}`).catch(() => []);
  let list = await get(1 + gcRand(3));
  if (!list?.length) list = await get(1);
  list = (list || []).filter(x => x.poster);
  if (!list.length) throw new Error("Kadonya kosong, coba kado lain");
  const s = list[gcRand(list.length)];
  const href = kind === "komik" ? `#/kdetail/${enc(s.slug)}` : s.mediaType === "movie" ? `#/movie/${enc(s.id || s.detailId)}` : s.mediaType === "drama" ? `#/drama/${enc(s.id)}` : `#/anime/${enc(s.slug)}`;
  return { ...s, href, kind: GC.find(x => x[0] === kind)[1] };
}

function gachaView() {
  document.title = "Gacha Natal — renanime";
  const spots = [[50, 27], [39, 44], [62, 47], [28, 66], [50, 70], [73, 65]];
  const colors = ["#d7263d", "#1f6feb", "#8b3fd1", "#e8871e", "#0f9d76", "#d6337a"];
  const snow = Array.from({ length: 45 }, () => { const z = 2 + gcRand(5); return `<i style="left:${gcRand(100)}%;width:${z}px;height:${z}px;opacity:${z / 8};animation-delay:-${gcRand(120) / 10}s;animation-duration:${13 - z}s"></i>`; }).join("");
  // Tiga lapis daun dengan tepi bergerigi, lalu hiasan bola dan lampu.
  const layer = (top, bottom, half) => `<path d="M170 ${top}L${170 + half} ${bottom}q-${half * .17} -12 -${half * .33} 4q-${half * .17} -14 -${half * .34} 3q-${half * .17} -13 -${half * .33} 2q-${half * .17} -15 -${half * .33} -2q-${half * .17} -13 -${half * .34} 0q-${half * .16} -16 -${half * .33} -7Z" fill="url(#gcG)"/>`;
  const balls = [[170, 75], [142, 135], [204, 150], [110, 200], [180, 205], [235, 225], [85, 290], [150, 285], [215, 295], [262, 305]];
  const tree = `<svg viewBox="0 0 340 390" aria-hidden="true"><defs><linearGradient id="gcG" x1="0" x2="1"><stop stop-color="#0b3d27"/><stop offset=".45" stop-color="#2e9a5b"/><stop offset="1" stop-color="#07301f"/></linearGradient><radialGradient id="gcB" cx=".35" cy=".3"><stop stop-color="#fff"/><stop offset=".3" stop-color="#ffc94d"/><stop offset="1" stop-color="#9a5b00"/></radialGradient></defs>
<ellipse cx="170" cy="368" rx="150" ry="18" fill="#dcecff"/><rect x="151" y="310" width="38" height="56" rx="5" fill="#5a3418"/>${layer(140, 335, 150)}${layer(85, 245, 118)}${layer(30, 160, 84)}
${balls.map(([x, y], n) => `<circle cx="${x}" cy="${y}" r="7" fill="url(#gcB)"/><circle class="gc-lamp" cx="${x + (n % 2 ? 22 : -20)}" cy="${y + 13}" r="3.5" fill="${["#ff5a6e", "#6fd3ff", "#ffe66d"][n % 3]}" style="animation-delay:-${n * .37}s"/>`).join("")}
<path class="gc-star" d="M170 5l9 20 22 2-17 15 5 22-19-12-19 12 5-22-17-15 22-2z" fill="#ffd84a"/></svg>`;
  view.innerHTML = page(`<style>
.gc{position:relative;overflow:hidden;isolation:isolate;border-radius:28px;padding:22px 12px;text-align:center;color:#fff;background:radial-gradient(circle at 80% 8%,#fff6c9 0 18px,#fff2 19px 34px,transparent 60px),linear-gradient(#050b22,#102a55 55%,#2b5c8f);box-shadow:0 20px 50px #0008}
.gc h2{margin:0;font-size:26px;color:#ffe59a;text-shadow:0 0 18px #ffb80088}.gc>i{position:absolute;top:-10px;border-radius:50%;background:#fff;filter:blur(.6px);pointer-events:none;animation:gcSnow linear infinite}@keyframes gcSnow{to{transform:translate(40px,720px)}}
.gc-cats{display:flex;gap:7px;flex-wrap:wrap;justify-content:center;margin:14px 0}.gc-cats button{border:1px solid #fff3;border-radius:99px;padding:7px 14px;background:#ffffff14;color:#fff;font-weight:700;transition:.25s}.gc-cats .on{background:linear-gradient(#ef4a5e,#b3152b);border-color:#ffd0d6;box-shadow:0 0 14px #ff4d6588}
.gc-tree{position:relative;max-width:340px;aspect-ratio:340/390;margin:auto}.gc-tree svg{width:100%;height:100%;filter:drop-shadow(0 14px 14px #0007)}
.gc-lamp{animation:gcBlink 1.6s ease-in-out infinite alternate}@keyframes gcBlink{to{opacity:.2}}.gc-star{animation:gcGlow 2s ease-in-out infinite alternate}@keyframes gcGlow{from{filter:drop-shadow(0 0 3px #ffd84a)}to{filter:drop-shadow(0 0 14px #ffd84a)}}
.gc-gift{position:absolute;width:40px;height:34px;margin:-17px 0 0 -20px;padding:0;border:0;border-radius:5px;cursor:pointer;background:linear-gradient(90deg,transparent 41%,#ffe08a 41% 59%,transparent 59%),linear-gradient(135deg,#fff5,transparent 45%,#0006),var(--c);box-shadow:0 8px 12px #0008;transform-origin:50% -12px;animation:gcSwing 2.4s ease-in-out infinite alternate}
.gc-gift::before{content:"";position:absolute;left:-3px;right:-3px;top:-5px;height:10px;border-radius:3px;background:linear-gradient(90deg,transparent 42%,#ffe08a 42% 58%,transparent 58%),linear-gradient(#fff4,#0003),var(--c)}
.gc-gift::after{content:"🎀";position:absolute;left:0;right:0;top:-19px;font-size:16px}@keyframes gcSwing{from{rotate:-5deg}to{rotate:5deg}}.gc-gift.used{animation:none}
.gc-out{position:relative;min-height:44px;color:#fff;font-weight:700}.gc-card{display:grid;justify-items:center;gap:9px;padding-top:8px;animation:gcPop .8s cubic-bezier(.2,1.3,.4,1)}@keyframes gcPop{from{transform:perspective(700px) rotateY(90deg) scale(.5);opacity:0}}
.gc-card img{width:170px;aspect-ratio:2/3;object-fit:cover;border-radius:18px;border:3px solid #ffe59a;box-shadow:0 0 40px #ffd84a99,0 16px 30px #000a}
@media (prefers-reduced-motion:reduce){.gc *{animation:none!important}}
</style><div class="gc">${snow}<h2>Gacha Natal</h2><small>Pencet salah satu kado di pohon</small>
<div class="gc-cats">${GC.map(([k, l]) => `<button type="button" data-k="${k}" class="${k === gcKind ? "on" : ""}">${l}</button>`).join("")}</div>
<div class="gc-tree">${tree}${spots.map(([x, y], n) => `<button type="button" class="gc-gift" style="left:${x}%;top:${y}%;--c:${colors[n]};animation-delay:-${n * .5}s" aria-label="Buka kado"></button>`).join("")}</div>
<div class="gc-out" aria-live="polite"></div></div>`);
  const root = view.querySelector(".gc"), out = root.querySelector(".gc-out"), gifts = [...root.querySelectorAll(".gc-gift")];
  let busy = false;
  root.querySelectorAll("[data-k]").forEach(b => b.onclick = () => {
    gcKind = b.dataset.k;
    root.querySelectorAll("[data-k]").forEach(x => x.classList.toggle("on", x === b));
  });
  gifts.forEach(g => g.onclick = async () => {
    if (busy) return;
    busy = true;
    out.innerHTML = "";
    gifts.forEach(x => { x.getAnimations().forEach(n => n.id === "gc" && n.cancel()); x.classList.remove("used"); });
    g.classList.add("used");
    // Jatuh makin cepat, mantul dua kali, lalu bergetar sebelum terbuka.
    const dy = g.parentElement.clientHeight * .93 - g.offsetTop - g.offsetHeight / 2;
    const at = (y, r, s, offset, easing = "ease-out") => ({ transform: `translateY(${y}px) rotate(${r}deg) scale(${s})`, offset, easing });
    const fall = g.animate([at(0, 0, 1, 0, "cubic-bezier(.5,0,1,.6)"), at(dy, 200, 1.3, .45), at(dy - 45, 290, 1.3, .6, "ease-in"), at(dy, 360, 1.3, .72), at(dy - 14, 360, 1.3, .8, "ease-in"), at(dy, 360, 1.3, .86), at(dy, 348, 1.45, .91), at(dy, 372, 1.55, .95), at(dy, 360, 1.7, 1)], { duration: 1500, fill: "forwards" });
    fall.id = "gc";
    const result = gcPick(gcKind).then(s => ({ s }), e => ({ e }));
    await fall.finished.catch(() => {});
    for (let n = 0; n < 18 && root.isConnected; n++) {
      const p = document.createElement("span"), ang = n / 18 * 6.28;
      p.textContent = ["✨", "⭐", "❄️"][n % 3];
      p.style.cssText = `position:absolute;left:${g.offsetLeft + 12}px;top:${g.parentElement.clientHeight * .88}px;pointer-events:none`;
      g.parentElement.append(p);
      p.animate([{ transform: "scale(.4)", opacity: 1 }, { transform: `translate(${Math.cos(ang) * (60 + gcRand(60))}px,${Math.sin(ang) * (60 + gcRand(60))}px) scale(1.2)`, opacity: 0 }], { duration: 900, easing: "cubic-bezier(.1,.7,.3,1)" }).onfinish = () => p.remove();
    }
    out.textContent = "Membuka kado…";
    const { s, e } = await result;
    busy = false;
    if (!root.isConnected) return;
    out.innerHTML = e ? esc(e.message) : `<div class="gc-card">✨ Kamu dapat ${esc(s.kind)}! ✨<img src="${esc(img(s.poster))}" alt=""><b>${esc(s.title)}</b><a class="btn" href="${s.href}">Buka sekarang</a></div>`;
    out.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}
