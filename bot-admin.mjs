// Taruh di folder bot WA. Isi 3 nilai ini lewat env atau langsung di sini.
const SITE = process.env.SITE_URL || "https://renanimestream.up.railway.app";
const KEY = process.env.BOT_KEY || "bbb4d8382ef98c93a27ab13cf989865ff173782fab960109";
const OWNER = process.env.OWNER_WA || "6288985153264"; // nomor kamu, format 62

// sender: nomor/JID pengirim. Mengembalikan teks balasan, atau null kalau bukan untuk admin.
export async function adminWA(text, sender) {
  if (!/^\.admin(\s|$)/i.test(text || "")) return null;
  if (String(sender).split("@")[0].split(":")[0] !== OWNER) return null;
  try {
    const r = await fetch(`${SITE}/api/bot`, { method: "POST", headers: { "Content-Type": "application/json", "x-bot-key": KEY }, body: JSON.stringify({ text }) });
    const j = await r.json();
    return j.data?.reply || j.message || "Gagal";
  } catch { return "Server RENANIME tidak bisa dihubungi"; }
}
