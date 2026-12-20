// Jaringan keluar bersama untuk semua scraper.
// Tanpa proxy: memakai fetch bawaan Node.
// Dengan proxy: memakai undici ProxyAgent, dirotasi round-robin, dan pindah ke proxy berikutnya bila gagal.
//
// Sumber proxy (pilih salah satu):
//   - env PROXY_LIST="host:port:user:pass,host:port:user:pass"  (atau URL http://user:pass@host:port)
//   - file proxies.txt di root proyek, satu proxy per baris (baris diawali # diabaikan)
// Kredensial jangan ditulis langsung di kode.

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { ProxyAgent, fetch as undiciFetch } from "undici";

const PROXY_FILE = fileURLToPath(new URL("../proxies.txt", import.meta.url));

function parseProxy(line) {
  const value = String(line || "").trim();
  if (!value || value.startsWith("#")) return null;
  if (value.includes("://")) return value;
  const parts = value.split(":");
  if (parts.length === 4) {
    const [host, port, user, pass] = parts;
    return `http://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${port}`;
  }
  if (parts.length === 2) return `http://${parts[0]}:${parts[1]}`;
  return null;
}

function loadProxies() {
  let raw = process.env.PROXY_LIST || "";
  if (!raw && fs.existsSync(PROXY_FILE)) raw = fs.readFileSync(PROXY_FILE, "utf8");
  return raw.split(/[\n,]/).map(parseProxy).filter(Boolean);
}

const proxyUrls = loadProxies();
const agents = proxyUrls.map(url => new ProxyAgent(url));
let cursor = 0;

export const proxyCount = agents.length;

// Mengembalikan Response. Melempar error bila semua percobaan gagal.
// Status 403/407/429/5xx dari proxy atau situs dianggap gagal dan dicoba proxy berikutnya.
export async function netFetch(url, options = {}) {
  if (!agents.length) return fetch(url, options);

  const attempts = Math.min(agents.length, 8);
  let lastError = null;
  for (let i = 0; i < attempts; i++) {
    const agent = agents[cursor % agents.length];
    cursor++;
    try {
      const res = await undiciFetch(url, { ...options, dispatcher: agent });
      if ([403, 407, 429, 500, 502, 503, 504].includes(res.status) && i < attempts - 1) {
        lastError = new Error(`HTTP ${res.status} via proxy`);
        continue;
      }
      return res;
    } catch (error) {
      if (options.signal?.aborted) throw error;
      lastError = error;
    }
  }
  throw lastError || new Error("Semua proxy gagal");
}
