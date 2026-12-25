// Notifikasi episode anime baru (Web Push tanpa library). Push dikirim kosong, isinya diambil sw.js.
import crypto from "node:crypto";
import { sendFcm } from "./fcm.js";

const HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const okEndpoint = u => { try { const x = new URL(u); return x.protocol === "https:" && HOSTS.test(x.hostname) && u.length < 600; } catch { return false; } };
const b64 = v => Buffer.from(v).toString("base64url");

export function setupPush(app, { getDb, saveDb, fetchLatest, send = fetch }) {
  const keys = () => getDb().vapid ||= (saveDb(), crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" }));
  const pub = () => { const k = keys(); return b64(Buffer.concat([Buffer.from([4]), Buffer.from(k.x, "base64url"), Buffer.from(k.y, "base64url")])); };
  const ping = async endpoint => {
    const head = b64(JSON.stringify({ typ: "JWT", alg: "ES256" }));
    const body = b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: process.env.PUSH_CONTACT || "mailto:admin@example.com" }));
    const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), { key: crypto.createPrivateKey({ key: keys(), format: "jwk" }), dsaEncoding: "ieee-p1363" });
    const r = await send(endpoint, { method: "POST", headers: { Authorization: `vapid t=${head}.${body}.${b64(sig)}, k=${pub()}`, TTL: "86400", "Content-Length": "0" }, signal: AbortSignal.timeout(10e3) });
    return r.status;
  };

  async function check() {
    try {
      const items = await fetchLatest();
      if (!items.length) return;
      const db = getDb(), first = !db.animeSeen, seen = db.animeSeen ||= {}, at = Date.now(), fresh = [];
      for (const x of items) {
        if (seen[x.id] === x.ep) continue;
        seen[x.id] = x.ep;
        if (!first) fresh.push({ ...x, at });
      }
      const ids = Object.keys(seen);
      for (const id of ids.slice(0, Math.max(0, ids.length - 2000))) delete seen[id];
      if (fresh.length) db.animeNews = [...fresh, ...(db.animeNews || [])].slice(0, 20);
      saveDb();
      if (!fresh.length) return;
      await sendFcm(fresh).catch(e => console.warn(e.message));
      const subs = db.subs || [];
      for (let i = 0; i < subs.length; i += 20) {
        await Promise.all(subs.slice(i, i + 20).map(async e => {
          const status = await ping(e).catch(() => 0);
          if (status === 404 || status === 410) db.subs = db.subs.filter(s => s !== e);
        }));
      }
      saveDb();
    } catch (e) { console.warn("Cek anime baru gagal:", e.message); }
  }

  app.get("/api/push/key", (req, res) => res.json({ status: true, data: pub() }));
  app.get("/api/push/news", (req, res) => res.json({ status: true, data: getDb().animeNews || [] }));
  app.post("/api/push/sub", (req, res) => {
    const { endpoint, on } = req.body || {};
    if (!okEndpoint(endpoint)) return res.status(400).json({ status: false, message: "Langganan tidak valid" });
    const db = getDb(), rest = (db.subs || []).filter(s => s !== endpoint);
    db.subs = on ? [...rest, endpoint].slice(-5000) : rest; saveDb();
    res.json({ status: true, data: !!on });
  });
  return { check };
}
