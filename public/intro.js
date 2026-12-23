// animasi pembuka + pilihan masuk (Google / tamu), sekali per sesi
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
  const next = () => {
    clearTimeout(timer); el.onclick = null;
    let seen; try { seen = sessionStorage.getItem("rena_masuk"); } catch {}
    if (seen || readProf().google) return finish();
    el.classList.add("pick");
    mountGoogleBtn(el.querySelector("#introG"), finish);
    el.querySelector("#introGuest").onclick = finish;
  };
  timer = setTimeout(next, calm ? 600 : 3600);
  el.onclick = next; // ketuk untuk melewati
})();
