/*
Novel (sumber Sakuranovel) lewat endpoint publik tanpa login dari anjay.js.
Bentuk respons asli belum diverifikasi, jadi nama field dicoba beberapa kandidat.
Cek respons mentah: /api/novel/raw?p=latest  |  detail?slug=...  |  chapter?id=...
*/
const API = (process.env.NOVEL_API || "https://api.konkon.id/api/novel/sakuranovel").replace(/\/+$/, "");

export async function raw(path = "latest") {
  if (/\.\.|:/.test(path)) throw new Error("Path tidak valid");
  const r = await fetch(`${API}/${path.replace(/^\/+/, "")}`, { headers: { Accept: "application/json", "User-Agent": "Dart/3.0 (dart:io)" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Novel HTTP ${r.status}`);
  return r.json();
}
const data = async p => { const j = await raw(p); return j.data ?? j; };
const pick = (o, ...k) => k.map(x => o?.[x]).find(v => v != null && v !== "") ?? "";
// cari array pertama berisi objek, di kedalaman mana pun (bentuk respons belum pasti)
const arr = (d, n = 0) => Array.isArray(d) ? (d.some(x => x && typeof x === "object" && !Array.isArray(x)) ? d : []) : d && typeof d === "object" && n < 4 ? Object.values(d).map(v => arr(v, n + 1)).find(a => a.length) || [] : [];
const item = x => ({
  slug: String(pick(x, "slug", "novel_slug", "id") || String(pick(x, "url", "link")).replace(/\/+$/, "").split("/").pop()),
  title: String(pick(x, "title", "name", "novel_title", "judul")),
  poster: String(pick(x, "cover", "poster", "thumbnail", "image", "cover_url"))
});
const list = d => arr(d).map(item).filter(x => x.slug && x.title);

// latest kosong/gagal -> coba popular, lalu pencarian
export async function latest() {
  const errors = [];
  for (const p of ["latest", "popular", "search?q=magic"]) {
    try { const l = list(await data(p)); if (l.length) return l; errors.push(`${p}: kosong`); }
    catch (e) { errors.push(`${p}: ${e.message}`); }
  }
  throw new Error(errors.join("; "));
}
export const search = async q => list(await data(`search?q=${encodeURIComponent(q)}`));

export async function detail(slug) {
  const d = await data(`detail?slug=${encodeURIComponent(slug)}`);
  return {
    ...item(d), slug,
    synopsis: String(pick(d, "synopsis", "description", "sinopsis")),
    chapters: (d.chapters || []).map((c, i) => ({ id: String(pick(c, "id", "slug")), title: String(pick(c, "title", "chapter_title", "name") || `Bab ${i + 1}`) })).filter(c => c.id)
  };
}

// isi dikirim sebagai paragraf teks polos supaya HTML dari luar tidak dijalankan di situs
const plain = s => String(s).replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/(p|div|h\d)>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
  .split(/\n+/).map(x => x.trim()).filter(Boolean);

// nama field isi belum pasti: ambil teks (atau daftar paragraf) terpanjang di mana pun dalam respons
const textOf = (v, n = 0) => {
  if (typeof v === "string") return /^https?:\/\/\S+$/.test(v) ? "" : v;
  if (!v || typeof v !== "object" || n > 5) return "";
  if (Array.isArray(v) && v.every(x => typeof x === "string")) return v.map(x => textOf(x)).join("\n");
  return Object.values(v).map(x => textOf(x, n + 1)).reduce((a, b) => b.length > a.length ? b : a, "");
};
// ringkasan nama field untuk pesan error
const shape = (v, n = 0) => Array.isArray(v) ? `[${v.length ? shape(v[0], n + 1) : ""}]` : v && typeof v === "object" ? (n > 2 ? "{}" : `{${Object.entries(v).map(([k, x]) => `${k}:${shape(x, n + 1)}`).join(",")}}`) : typeof v === "string" ? `teks(${v.length})` : typeof v;

export async function chapter(id) {
  const d = await data(`chapter?id=${encodeURIComponent(id)}`);
  const body = textOf(d);
  if (body.length < 200) throw new Error(`Isi bab tidak ada di respons: ${shape(d).slice(0, 400)}`);
  return { title: String(pick(d, "chapter_title", "title")), paragraphs: plain(body) };
}
