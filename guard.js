// Perlindungan dasar: verifikasi browser, batas request per IP, blokir alat scraping.
// Matikan dengan env GUARD=0. Serangan DDoS besar tetap butuh Cloudflare di depan server.
import crypto from "node:crypto";

const SECRET = process.env.GUARD_SECRET || crypto.randomBytes(32).toString("hex");
const BITS = 16, DAY = 864e5, WINDOW = 10e3, BLOCK = 60e3;
const LIMIT = { all: 600, api: 150 }; // per IP per 10 detik
const BOTS = /curl|wget|python|scrapy|httpclient|go-http|okhttp|^java\/|libwww|node-fetch|axios|undici|headless|phantomjs|httrack/i;
const FREE_API = /^\/api\/(bot(\/|$)|push\/news$)/; // dipakai bot, bukan browser

const sign = v => crypto.createHmac("sha256", SECRET).update(v).digest("hex").slice(0, 32);
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 16), 2246822507); return (h ^ (h >>> 13)) >>> 0; };
const local = ip => /^(::1|127\.|::ffff:127\.)/.test(ip);
// header proxy hanya dipercaya kalau koneksinya dari proxy/tunnel di mesin yang sama
const ipOf = req => {
  const ip = req.socket.remoteAddress || "?";
  return local(ip) ? req.headers["cf-connecting-ip"] || String(req.headers["x-forwarded-for"] || "").split(",").pop().trim() || ip : ip;
};

const hits = new Map();
function limited(ip, isApi) {
  const now = Date.now();
  let h = hits.get(ip);
  if (!h || (now > h.reset && now > h.until)) {
    if (hits.size > 20000) hits.delete(hits.keys().next().value);
    hits.set(ip, h = { all: 0, api: 0, reset: now + WINDOW, until: 0 });
  }
  if (now < h.until) return true;
  h.all++; if (isApi) h.api++;
  if (h.all > LIMIT.all || h.api > LIMIT.api) { h.until = now + BLOCK; return true; }
  return false;
}
setInterval(() => { const n = Date.now(); for (const [k, h] of hits) if (n > h.reset && n > h.until) hits.delete(k); }, 60e3).unref();

const ua = req => String(req.headers["user-agent"] || "");
const token = (req, exp) => `${exp}.${sign(`ok|${exp}|${ua(req)}`)}`;
const verified = req => {
  const c = /(?:^|;\s*)rn_ok=(\d+)\.([a-f0-9]+)/.exec(req.headers.cookie || "");
  return !!c && +c[1] > Date.now() && token(req, c[1]) === `${c[1]}.${c[2]}`;
};

const page = t => `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Memeriksa browser…</title>
<style>body{margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:16px;background:#0d0e12;color:#fff;font:15px system-ui,sans-serif;text-align:center}i{width:42px;height:42px;border-radius:50%;border:4px solid #ffffff22;border-top-color:#ff4d6d;animation:s .8s linear infinite}@keyframes s{to{transform:rotate(1turn)}}</style>
<i></i><b id="m">Memeriksa browser kamu…</b><noscript>Aktifkan JavaScript untuk masuk.</noscript>
<script>
const t="${t}",hash=${hash.toString()};
let n=0;while(hash(t+n)>>>${32 - BITS})n++;
fetch("/__verify?t="+t+"&n="+n).then(r=>{if(!r.ok||!document.cookie&&!navigator.cookieEnabled)throw 0;location.reload()}).catch(()=>{document.getElementById("m").textContent="Gagal. Aktifkan cookie lalu muat ulang."});
</script></html>`;

export function guard(req, res, next) {
  if (process.env.GUARD === "0") return next();
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  const url = new URL(req.url, "http://x"), p = url.pathname.toLowerCase();
  const deny = (code, message) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ status: false, message })); };
  const isApi = p.startsWith("/api/");
  if (limited(ipOf(req), isApi)) { res.setHeader("Retry-After", "60"); return deny(429, "Terlalu banyak request. Tunggu 1 menit."); }
  if (p.endsWith(".bak")) return deny(404, "Tidak ada");
  if (p === "/robots.txt") { res.setHeader("Content-Type", "text/plain"); return res.end("User-agent: *\nDisallow: /api/\n"); }
  if (FREE_API.test(p)) return next();
  if (!ua(req) || BOTS.test(ua(req))) return deny(403, "Akses ditolak");
  if (p === "/__verify") {
    const t = url.searchParams.get("t") || "", [ts, sig] = t.split(".");
    const n = url.searchParams.get("n") || "";
    if (sig !== sign(`ch|${ts}`) || Date.now() - ts > 120e3 || !/^\d{1,9}$/.test(n) || hash(t + n) >>> (32 - BITS)) return deny(403, "Verifikasi gagal");
    res.setHeader("Set-Cookie", `rn_ok=${token(req, Date.now() + 7 * DAY)}; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax`);
    res.statusCode = 204; return res.end();
  }
  if (isApi && !verified(req)) return deny(403, "Sesi habis, muat ulang halaman.");
  if ((p === "/" || p === "/index.html") && !verified(req)) {
    const ts = Date.now();
    res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store");
    return res.end(page(`${ts}.${sign(`ch|${ts}`)}`));
  }
  next();
}
