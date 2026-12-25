// animasi pembuka lalu langsung ke beranda
(() => {
  const el = document.getElementById("intro");
  if (!el || el.hidden) return;
  const behind = [...document.querySelectorAll("body > header, body > main, body > footer, body > .dock")];
  behind.forEach(x => x.inert = true);
  document.body.classList.add("noscroll");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let done = false, timer;

  const finish = () => {
    if (done) return; done = true;
    try { sessionStorage.setItem("rena_masuk", "1"); } catch {}
    behind.forEach(x => x.inert = false);
    document.body.classList.remove("noscroll");
    el.classList.add("bye");
    setTimeout(() => el.remove(), 400);
  };
  // habis animasi langsung ke beranda; tunggu data sebentar kalau belum siap
  const next = () => {
    clearTimeout(timer); el.onclick = null;
    Promise.race([window.homeReady, new Promise(r => setTimeout(r, 8000))]).then(finish);
  };
  timer = setTimeout(next, calm ? 600 : 3600);
  el.onclick = next; // ketuk untuk melewati
})();
