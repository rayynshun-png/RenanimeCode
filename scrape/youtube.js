// pencarian lagu YouTube untuk note musik (berdasarkan scraper pemilik situs)
import axios from "axios";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
  Cookie: "CONSENT=YES+1; SOCS=CAI"
};

export async function searchYoutubeList(query, limit = 10) {
  const { data } = await axios.get("https://www.youtube.com/results", { params: { search_query: query, sp: "EgIQAQ==" }, headers: HEADERS, timeout: 20000 });
  const match = String(data).match(/var ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s);
  if (!match) throw new Error("Hasil YouTube tidak terbaca");
  const sections = JSON.parse(match[1])?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  return sections.flatMap(s => s?.itemSectionRenderer?.contents || []).map(i => i.videoRenderer).filter(v => v?.videoId).slice(0, limit)
    .map(v => ({ id: v.videoId, title: v.title?.runs?.[0]?.text || "Tanpa judul", artist: v.ownerText?.runs?.[0]?.text || "", duration: v.lengthText?.simpleText || "" }));
}
