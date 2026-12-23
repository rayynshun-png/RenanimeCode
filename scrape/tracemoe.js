// Cari anime dari gambar/cuplikan lewat API publik trace.moe.
const API = "https://api.trace.moe/search?anilistInfo";

export async function findAnime({ image, type, url }) {
  if (!image?.length && !/^https?:\/\/[^\s]+\.[^\s]+/i.test(url || "")) throw new Error("Kirim gambar atau link gambar yang valid");
  const r = await fetch(image?.length ? API : `${API}&url=${encodeURIComponent(url)}`, {
    ...(image?.length ? { method: "POST", body: image, headers: { "Content-Type": type } } : {}),
    signal: AbortSignal.timeout(25000),
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 429 || r.status === 402) throw new Error("Batas pencarian trace.moe tercapai, coba lagi nanti");
  if (!r.ok || data.error) throw new Error(data.error || `trace.moe HTTP ${r.status}`);
  return (data.result || []).filter(x => !x.anilist?.isAdult).slice(0, 8).map(x => ({
    title: x.anilist?.title?.romaji || x.anilist?.title?.english || x.filename,
    english: x.anilist?.title?.english || "",
    episode: x.episode ?? null,
    from: x.from,
    similarity: Math.round(x.similarity * 1000) / 10,
    image: x.image,
    video: x.video,
  }));
}
