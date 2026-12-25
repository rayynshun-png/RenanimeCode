// Kirim notifikasi ke APK lewat Firebase Cloud Messaging (topik "anime"), tanpa library tambahan.
// Kunci: file firebase-service-account.json di folder ini, atau isinya di env FIREBASE_SERVICE_ACCOUNT.
import fs from "node:fs";
import crypto from "node:crypto";

const b64 = v => Buffer.from(JSON.stringify(v)).toString("base64url");
function account() {
  try {
    return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || fs.readFileSync(new URL("./firebase-service-account.json", import.meta.url), "utf8"));
  } catch { return null; }
}

export async function sendFcm(items, send = fetch) {
  const sa = account();
  if (!sa || !items.length) return 0;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const jwt = `${unsigned}.${crypto.sign("RSA-SHA256", Buffer.from(unsigned), sa.private_key).toString("base64url")}`;
  const auth = await send("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }), signal: AbortSignal.timeout(10e3) });
  const { access_token } = await auth.json();
  if (!access_token) throw new Error("Service account Firebase ditolak");
  let ok = 0;
  for (const x of items.slice(0, 5)) {
    const data = { title: String(x.title), body: x.ep ? `Episode ${x.ep} sudah rilis` : "Episode baru sudah rilis", path: `/#/anime/${encodeURIComponent(x.slug)}` };
    const r = await send(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, { method: "POST", headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ message: { topic: "anime", data, android: { priority: "HIGH" } } }), signal: AbortSignal.timeout(10e3) });
    if (r.ok) ok++; else console.warn("FCM gagal:", r.status);
  }
  return ok;
}
