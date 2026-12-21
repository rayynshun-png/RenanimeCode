import axios from "axios";
import JSZip from "jszip";

const api = axios.create({
  baseURL: "https://api.sticker.ly/v4",
  timeout: 30000,
  headers: {
    "user-agent": "androidapp.stickerly/3.17.0 (Redmi Note 4; U; Android 29; in-ID; id;)",
    "content-type": "application/json",
    "accept-encoding": "gzip"
  }
});

// hanya link sticker.ly/s/<id> yang diterima (cegah SSRF)
export const isPackUrl = u => { try { const x = new URL(u); return x.protocol === "https:" && /^(www\.)?sticker\.ly$/i.test(x.hostname) && /^\/s\/[A-Za-z0-9]+\/?$/.test(x.pathname); } catch { return false; } };

/** Cari paket stiker berdasarkan keyword. */
export async function search(query) {
  const { data } = await api.post("/stickerPack/smartSearch", {
    keyword: query,
    enabledKeywordSearch: true,
    filter: { extendSearchResult: false, sortBy: "RECOMMENDED", languages: ["ALL"], minStickerCount: 5, searchBy: "ALL", stickerType: "ALL" }
  });
  return (data.result?.stickerPacks || []).map(pack => {
    const file = pack.resourceFiles?.[pack.trayIndex || 0] || pack.resourceFiles?.[0];
    return {
      id: pack.id, name: pack.name, author: pack.authorName,
      stickerCount: pack.resourceFiles?.length || 0,
      isPaid: pack.isPaid, isAnimated: pack.isAnimated, url: pack.shareUrl,
      thumb: file && pack.resourceUrlPrefix ? `${pack.resourceUrlPrefix}${file}` : ""
    };
  });
}

/** Ambil detail paket dari URL sticker.ly. */
export async function detail(url) {
  const id = url.match(/sticker\.ly\/s\/([A-Za-z0-9]+)/i)?.[1];
  if (!id) throw new Error("URL Sticker.ly tidak valid.");
  const { data } = await api.get(`/stickerPack/${id}`, { params: { needRelation: true } });
  const r = data.result;
  if (!r) throw new Error("Pack tidak ditemukan");
  return {
    id: r.id, name: r.name, author: r.user?.displayName || "Unknown", isAnimated: r.isAnimated,
    resourceUrlPrefix: r.resourceUrlPrefix,
    stickers: (r.stickers || []).map(s => `${r.resourceUrlPrefix}${s.fileName}`)
  };
}

// sharp bersifat opsional (tidak tersedia di Termux/Android). Tanpa sharp, file asli dipakai apa adanya.
let sharpMod;
const loadSharp = async () => {
  if (sharpMod === undefined) { try { sharpMod = (await import("sharp")).default; } catch { sharpMod = null; console.warn("sharp tidak tersedia, stiker tidak dikonversi (memakai file asli)."); } }
  return sharpMod;
};

/** Konversi URL gambar stiker menjadi buffer WebP 512x512 (atau file asli bila sharp tidak ada). */
export async function toSticker(url) {
  const { data } = await axios.get(url, { responseType: "arraybuffer", timeout: 30000 });
  const sharp = await loadSharp();
  if (!sharp) return Buffer.from(data);
  return sharp(Buffer.from(data), { animated: true })
    .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 70 })
    .toBuffer();
}

/** Download semua (atau sebagian) stiker dari sebuah paket sebagai buffer WebP. */
export async function download(url, { limit = 10 } = {}) {
  const pack = await detail(url);
  const stickers = [];
  for (const u of pack.stickers.slice(0, limit)) {
    try { stickers.push(await toSticker(u)); } catch (e) { console.error("Sticker error:", e.message); }
  }
  return { name: pack.name, author: pack.author, total: pack.stickers.length, stickers };
}

// ---------- adaptor untuk server ----------
export const searchStickerPack = async q => (await search(q)).map(p => ({ title: p.name, author: p.author || "", count: p.stickerCount, animated: !!p.isAnimated, paid: !!p.isPaid, url: p.url, thumb: p.thumb }));
export const getPack = async url => { const p = await detail(url); return { title: p.name, author: p.author, animated: !!p.isAnimated, url, images: p.stickers }; };

/** ZIP berisi stiker WebP 512x512 siap pakai (maks 60 stiker). */
export async function buildZipBuffer(url) {
  const pack = await detail(url);
  if (!pack.stickers.length) throw new Error("Tidak ada stiker pada pack ini");
  const zip = new JSZip(); let ok = 0;
  const list = pack.stickers.slice(0, 60);
  for (let i = 0; i < list.length; i += 4) {
    await Promise.all(list.slice(i, i + 4).map(async (u, k) => {
      try {
        let buf; try { buf = await toSticker(u); } catch { buf = Buffer.from((await axios.get(u, { responseType: "arraybuffer", timeout: 30000 })).data); }
        zip.file(`sticker_${String(i + k + 1).padStart(2, "0")}.webp`, buf); ok++;
      } catch {}
    }));
  }
  if (!ok) throw new Error("Semua stiker gagal diunduh");
  return { buffer: await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }), success: ok, total: list.length };
}
