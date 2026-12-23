// =====================================================================
//  fx.js: bahasa (i18n), badge verified/owner, dan efek level animasi
//  Dimuat sebelum app.js. Tidak bergantung pada kode lain.
// =====================================================================
(() => {
  const LANGS = { id: "Bahasa Indonesia", en: "English", ja: "日本語" };
  const D = {
    id: {
      "nav.home": "Beranda", "nav.ongoing": "Ongoing", "nav.format": "Format", "nav.schedule": "Jadwal", "nav.fav": "Favorit", "nav.history": "Riwayat",
      "p.setting": "Pengaturan", "p.back": "Kembali", "p.exp": "exp", "p.comments": "komentar", "p.months": "bulan", "p.fav": "favorit",
      "p.edit": "Edit profil", "p.all": "Semua", "p.tabComments": "Komentar", "p.tabHistory": "Riwayat", "p.tabFav": "Favorit",
      "p.noHist": "Belum ada riwayat tonton.", "p.noFav": "Belum ada favorit.", "p.noComments": "Belum ada komentar.", "p.noAll": "Belum ada aktivitas.",
      "p.noBio": "Belum ada bio.", "p.rank": "Peringkat", "p.likes": "Suka diterima", "p.watching": "Sedang ditonton", "p.clearHist": "Hapus semua riwayat", "p.histPub": "Riwayat terlihat orang lain", "p.histPubDesc": "Nonaktif = hanya kamu yang bisa melihat riwayatmu. Menghapus riwayat juga menghapusnya dari server, bukan hanya di perangkat ini.", "p.histPubOn": "Riwayat sekarang publik", "p.histPubOff": "Riwayat sekarang privat", "p.histHidden": "Riwayat ini privat.",
      "p.you": "Kamu", "p.onMovie": "di", "p.openComment": "Buka",
      "s.title": "Pengaturan", "s.lang": "Bahasa", "s.langDesc": "Bahasa tampilan menu, profil, dan pengaturan.",
      "s.hist": "Riwayat", "s.histDesc": "Daftar anime, film, dan komik yang terakhir kamu tonton atau baca, lengkap dengan episode atau chapter terakhirnya.", "s.histOpen": "Buka riwayat", "s.account": "Akun", "s.login": "Masuk dengan Google", "s.logout": "Keluar", "s.admin": "Panel admin",
      "s.fx": "Efek profil", "s.fxDesc": "Efek animasi di foto profilmu. Naik level untuk membuka efek baru.",
      "s.fxAuto": "Otomatis (efek tertinggi)", "s.fxOff": "Matikan efek", "s.fxLock": "Terbuka di Lv. {n}", "s.fxOn": "Dipakai", "s.fxSaved": "Efek diganti", "s.fxFail": "Gagal menyimpan efek",
      "s.fxNeedLogin": "Masuk dengan Google dulu untuk memakai efek level.",
      "s.preview": "Pratinjau", "s.myLevel": "Levelmu saat ini", "s.langSaved": "Bahasa diganti",
      "s.about": "Tentang", "s.version": "RENANIME", "s.data": "Data disimpan di perangkat dan server (jika masuk Google).",
      "tier.0": "Dasar", "tier.1": "Sakura", "tier.2": "Petir", "tier.3": "Kitsune", "tier.4": "Celestial",
      "title.0": "Penonton Baru", "title.1": "Penonton Setia", "title.2": "Otaku Sejati", "title.3": "Series Master", "title.4": "Legenda Nonton",
      "b.verified": "Terverifikasi", "b.owner": "Owner",
      "a.roles": "Centang verified & owner", "a.rolesDesc": "Ketuk pengguna untuk memberi atau mencabut centang verified dan status owner.",
      "a.verified": "Centang verified", "a.owner": "Owner (akses admin penuh)", "a.on": "Aktif", "a.off": "Mati", "a.saved": "Tersimpan", "a.locked": "Owner utama, tidak bisa dicabut",
      "a.ownerWarn": "Owner punya akses admin penuh. Pastikan orangnya tepercaya.",
      "e.name": "Nama pengguna", "e.user": "Username", "e.userHint": "Dipakai teman untuk menemukanmu. 3-20 karakter: huruf kecil, angka, titik, atau garis bawah.", "e.userBad": "Username 3-20 karakter: huruf kecil, angka, titik, atau garis bawah", "e.bio": "Bio", "e.save": "Simpan", "e.cancel": "Batal", "e.change": "Ganti foto", "e.del": "Hapus foto", "e.title": "Edit profil", "e.saved": "Profil disimpan",
      "e.bioPh": "Ceritakan sedikit tentang dirimu…",
      "s.bd": "Border avatar", "s.bdDesc": "Bingkai bertema Jepang yang tampil di chat, komentar, peringkat, dan profilmu. Naik level untuk membuka yang baru.", "s.bdAuto": "Otomatis", "s.bdNone": "Tanpa border", "s.bdSaved": "Border diganti",
      "bd.0": "Tanpa", "bd.1": "Sakura", "bd.2": "Torii", "bd.3": "Raijin", "bd.4": "Oni", "bd.5": "Kitsune", "bd.6": "Tsuki", "bd.7": "Celestial", "bd.8": "Ryu (Naga)", "bd.16": "Natal Santa", "bd.17": "Natal Rusa",
      "b.banned": "Diblokir",
      "a.tools": "Alat owner", "a.ban": "Blokir pengguna", "a.unban": "Buka blokir", "a.banReason": "Alasan (opsional)", "a.banned": "Diblokir", "a.banDone": "Pengguna diblokir", "a.unbanDone": "Blokir dibuka",
      "a.banAsk": "Blokir {n}? Dia langsung keluar dan tidak bisa login, komentar, atau chat.", "a.ownerOff": "Cabut owner", "a.ownerOn": "Jadikan owner", "a.ownerSelf": "Tidak bisa mencabut dirimu sendiri",
      "a.resetXp": "Reset XP", "a.resetLv": "Reset level", "a.resetAsk": "Reset {what} milik {n} ke awal (Lv. 1, 0 XP)? Tidak bisa dibatalkan.", "a.resetDone": "Sudah direset ke Lv. 1", "a.xp": "XP", "a.level": "level", "a.confirm": "Ya, lanjut",
      "l.title": "Wall of Fame", "l.rest": "Peringkat {a} – {b}", "l.full": "Papan peringkat lengkap", "l.empty": "Belum ada peringkat.",
      "a.bannedList": "Pengguna diblokir", "a.bannedEmpty": "Tidak ada pengguna yang diblokir.", "a.bannedAt": "sejak",
      "joined": "Bergabung"
    },
    en: {
      "nav.home": "Home", "nav.ongoing": "Ongoing", "nav.format": "Format", "nav.schedule": "Schedule", "nav.fav": "Favorites", "nav.history": "History",
      "p.setting": "Settings", "p.back": "Back", "p.exp": "exp", "p.comments": "comments", "p.months": "months", "p.fav": "favorites",
      "p.edit": "Edit profile", "p.all": "All", "p.tabComments": "Comments", "p.tabHistory": "History", "p.tabFav": "Favorites",
      "p.noHist": "No watch history yet.", "p.noFav": "No favorites yet.", "p.noComments": "No comments yet.", "p.noAll": "No activity yet.",
      "p.noBio": "No bio yet.", "p.rank": "Rank", "p.likes": "Likes received", "p.watching": "Watching", "p.clearHist": "Clear all history", "p.histPub": "History visible to others", "p.histPubDesc": "Off = only you can see your history. Clearing history also removes it from the server, not just this device.", "p.histPubOn": "History is now public", "p.histPubOff": "History is now private", "p.histHidden": "This history is private.",
      "p.you": "You", "p.onMovie": "on", "p.openComment": "Open",
      "s.title": "Settings", "s.lang": "Language", "s.langDesc": "Display language for menus, profile and settings.",
      "s.hist": "History", "s.histDesc": "Anime, films, and comics you last watched or read, with the latest episode or chapter.", "s.histOpen": "Open history", "s.account": "Account", "s.login": "Sign in with Google", "s.logout": "Sign out", "s.admin": "Admin panel",
      "s.fx": "Profile effect", "s.fxDesc": "Animated effect on your avatar. Level up to unlock new effects.",
      "s.fxAuto": "Auto (highest unlocked)", "s.fxOff": "Turn effects off", "s.fxLock": "Unlocks at Lv. {n}", "s.fxOn": "In use", "s.fxSaved": "Effect changed", "s.fxFail": "Could not save effect",
      "s.fxNeedLogin": "Sign in with Google to use level effects.",
      "s.preview": "Preview", "s.myLevel": "Your current level", "s.langSaved": "Language changed",
      "s.about": "About", "s.version": "RENANIME", "s.data": "Data is stored on this device and on the server (when signed in with Google).",
      "tier.0": "Basic", "tier.1": "Sakura", "tier.2": "Thunder", "tier.3": "Kitsune", "tier.4": "Celestial",
      "title.0": "Newcomer", "title.1": "Loyal Viewer", "title.2": "True Otaku", "title.3": "Series Master", "title.4": "Watch Legend",
      "b.verified": "Verified", "b.owner": "Owner",
      "a.roles": "Verified & owner badges", "a.rolesDesc": "Tap a user to grant or revoke the verified badge and owner status.",
      "a.verified": "Verified badge", "a.owner": "Owner (full admin access)", "a.on": "On", "a.off": "Off", "a.saved": "Saved", "a.locked": "Primary owner, cannot be revoked",
      "a.ownerWarn": "Owners get full admin access. Make sure you trust them.",
      "e.name": "Display name", "e.user": "Username", "e.userHint": "Friends use it to find you. 3-20 characters: lowercase letters, numbers, dots or underscores.", "e.userBad": "Username must be 3-20 characters: lowercase letters, numbers, dots or underscores", "e.bio": "Bio", "e.save": "Save", "e.cancel": "Cancel", "e.change": "Change photo", "e.del": "Remove photo", "e.title": "Edit profile", "e.saved": "Profile saved",
      "e.bioPh": "Tell us a bit about yourself…",
      "s.bd": "Avatar border", "s.bdDesc": "Japanese-themed frames shown in chat, comments, the leaderboard and your profile. Level up to unlock more.", "s.bdAuto": "Auto", "s.bdNone": "No border", "s.bdSaved": "Border changed",
      "bd.0": "None", "bd.1": "Sakura", "bd.2": "Torii", "bd.3": "Raijin", "bd.4": "Oni", "bd.5": "Kitsune", "bd.6": "Tsuki", "bd.7": "Celestial", "bd.8": "Ryu (Naga)",
      "b.banned": "Banned",
      "a.tools": "Owner tools", "a.ban": "Ban user", "a.unban": "Unban", "a.banReason": "Reason (optional)", "a.banned": "Banned", "a.banDone": "User banned", "a.unbanDone": "User unbanned",
      "a.banAsk": "Ban {n}? They are signed out immediately and cannot log in, comment or chat.", "a.ownerOff": "Remove owner", "a.ownerOn": "Make owner", "a.ownerSelf": "You cannot remove yourself",
      "a.resetXp": "Reset XP", "a.resetLv": "Reset level", "a.resetAsk": "Reset {what} of {n} back to the start (Lv. 1, 0 XP)? This cannot be undone.", "a.resetDone": "Reset to Lv. 1", "a.xp": "XP", "a.level": "level", "a.confirm": "Yes, continue",
      "l.title": "Wall of Fame", "l.rest": "Ranks {a} – {b}", "l.full": "Full leaderboard", "l.empty": "No rankings yet.",
      "a.bannedList": "Banned users", "a.bannedEmpty": "No banned users.", "a.bannedAt": "since",
      "joined": "Joined"
    },
    ja: {
      "nav.home": "ホーム", "nav.ongoing": "放送中", "nav.format": "形式", "nav.schedule": "予定", "nav.fav": "お気に入り", "nav.history": "履歴",
      "p.setting": "設定", "p.back": "戻る", "p.exp": "経験値", "p.comments": "コメント", "p.months": "か月", "p.fav": "お気に入り",
      "p.edit": "プロフィール編集", "p.all": "すべて", "p.tabComments": "コメント", "p.tabHistory": "履歴", "p.tabFav": "お気に入り",
      "p.noHist": "視聴履歴はまだありません。", "p.noFav": "お気に入りはまだありません。", "p.noComments": "コメントはまだありません。", "p.noAll": "アクティビティはまだありません。",
      "p.noBio": "自己紹介はまだありません。", "p.rank": "ランク", "p.likes": "もらったいいね", "p.watching": "視聴中", "p.clearHist": "履歴をすべて削除", "p.histPub": "履歴を他の人に公開", "p.histPubDesc": "オフ = 自分だけが履歴を見られます。履歴を削除すると、この端末だけでなくサーバーからも削除されます。", "p.histPubOn": "履歴を公開しました", "p.histPubOff": "履歴を非公開にしました", "p.histHidden": "この履歴は非公開です。",
      "p.you": "あなた", "p.onMovie": "：", "p.openComment": "開く",
      "s.title": "設定", "s.lang": "言語", "s.langDesc": "メニュー、プロフィール、設定の表示言語。",
      "s.hist": "履歴", "s.histDesc": "最近視聴・閲覧したアニメ、映画、コミックと、最後のエピソードやチャプターを表示します。", "s.histOpen": "履歴を開く", "s.account": "アカウント", "s.login": "Googleでログイン", "s.logout": "ログアウト", "s.admin": "管理パネル",
      "s.fx": "プロフィールエフェクト", "s.fxDesc": "アイコンのアニメーション効果。レベルを上げると解放されます。",
      "s.fxAuto": "自動（最高のエフェクト）", "s.fxOff": "エフェクトをオフ", "s.fxLock": "Lv. {n} で解放", "s.fxOn": "使用中", "s.fxSaved": "エフェクトを変更しました", "s.fxFail": "保存できませんでした",
      "s.fxNeedLogin": "レベルエフェクトを使うにはGoogleでログインしてください。",
      "s.preview": "プレビュー", "s.myLevel": "現在のレベル", "s.langSaved": "言語を変更しました",
      "s.about": "このアプリについて", "s.version": "RENANIME", "s.data": "データはこの端末とサーバー（Googleログイン時）に保存されます。",
      "tier.0": "ベーシック", "tier.1": "桜", "tier.2": "雷", "tier.3": "九尾の狐", "tier.4": "天上",
      "title.0": "新入り", "title.1": "常連", "title.2": "真のオタク", "title.3": "シリーズマスター", "title.4": "伝説の視聴者",
      "b.verified": "認証済み", "b.owner": "オーナー",
      "a.roles": "認証バッジとオーナー", "a.rolesDesc": "ユーザーをタップして認証バッジやオーナー権限を付与・解除します。",
      "a.verified": "認証バッジ", "a.owner": "オーナー（管理者権限）", "a.on": "オン", "a.off": "オフ", "a.saved": "保存しました", "a.locked": "メインオーナーは解除できません",
      "a.ownerWarn": "オーナーは管理者権限を持ちます。信頼できる人にのみ付与してください。",
      "e.name": "表示名", "e.user": "ユーザー名", "e.userHint": "友達があなたを見つけるために使います。3〜20文字：小文字、数字、ドット、アンダースコア。", "e.userBad": "ユーザー名は3〜20文字（小文字・数字・ドット・アンダースコア）", "e.bio": "自己紹介", "e.save": "保存", "e.cancel": "キャンセル", "e.change": "写真を変更", "e.del": "写真を削除", "e.title": "プロフィール編集", "e.saved": "プロフィールを保存しました",
      "e.bioPh": "自己紹介を書いてみましょう…",
      "s.bd": "アイコンの枠", "s.bdDesc": "チャット、コメント、ランキング、プロフィールに表示される和風フレーム。レベルを上げると解放されます。", "s.bdAuto": "自動", "s.bdNone": "枠なし", "s.bdSaved": "枠を変更しました",
      "bd.0": "なし", "bd.1": "桜", "bd.2": "鳥居", "bd.3": "雷神", "bd.4": "鬼", "bd.5": "狐", "bd.6": "月", "bd.7": "天上", "bd.8": "龍",
      "b.banned": "BAN中",
      "a.tools": "オーナーツール", "a.ban": "ユーザーをBAN", "a.unban": "BAN解除", "a.banReason": "理由（任意）", "a.banned": "BAN中", "a.banDone": "BANしました", "a.unbanDone": "BANを解除しました",
      "a.banAsk": "{n} をBANしますか？ 即ログアウトされ、ログイン・コメント・チャットができなくなります。", "a.ownerOff": "オーナー解除", "a.ownerOn": "オーナーにする", "a.ownerSelf": "自分自身は解除できません",
      "a.resetXp": "XPをリセット", "a.resetLv": "レベルをリセット", "a.resetAsk": "{n} の{what}を最初（Lv. 1、0 XP）に戻しますか？ 元に戻せません。", "a.resetDone": "Lv. 1 にリセットしました", "a.xp": "XP", "a.level": "レベル", "a.confirm": "実行する",
      "l.title": "殿堂入り", "l.rest": "{a}位 – {b}位", "l.full": "ランキングをすべて見る", "l.empty": "ランキングはまだありません。",
      "a.bannedList": "BANされたユーザー", "a.bannedEmpty": "BANされたユーザーはいません。", "a.bannedAt": "から",
      "joined": "登録"
    }
  };

  let lang = "id";
  try { const l = JSON.parse(localStorage.getItem("rena_lang")); if (D[l]) lang = l; } catch {}
  if (lang === "id") { try { if (localStorage.getItem("rena_lang") == null) { const n = (navigator.language || "id").slice(0, 2); if (D[n] && n !== "id") lang = n; } } catch {} }
  document.documentElement.lang = lang;

  const t = (k, v) => {
    let s = (D[lang] && D[lang][k]) ?? D.id[k] ?? k;
    if (v) for (const x in v) s = s.replace("{" + x + "}", v[x]);
    return s;
  };
  const applyStatic = () => {
    document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-aria]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
  };
  const setLang = l => {
    if (!D[l]) return;
    lang = l; try { localStorage.setItem("rena_lang", JSON.stringify(l)); } catch {}
    document.documentElement.lang = l; applyStatic();
  };

  // ---------- badge verified / owner ----------
  const SEAL = '<path d="M12 1.6l2.5 1.8 3.1-.3 1.2 2.9 2.8 1.5-.5 3.1L22 12l-1.9 2.4.5 3.1-2.8 1.5-1.2 2.9-3.1-.3L12 22.4l-2.5-1.8-3.1.3-1.2-2.9-2.8-1.5.5-3.1L2 12l1.9-2.4-.5-3.1 2.8-1.5 1.2-2.9 3.1.3z"/>';
  const badge = u => {
    if (!u) return "";
    if (u.owner) return `<span class="vb own" title="${t("b.owner")}" aria-label="${t("b.owner")}"><svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="ownG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe27a"/><stop offset=".55" stop-color="#ffb02e"/><stop offset="1" stop-color="#ff7a18"/></linearGradient></defs><g fill="url(#ownG)">${SEAL}</g><path d="M7.5 14.2 6.8 9.6l2.6 2.2L12 8.4l2.6 3.4 2.6-2.2-.7 4.6z" fill="#3b2300"/><rect x="7.6" y="15" width="8.8" height="1.5" rx=".7" fill="#3b2300"/></svg></span>`;
    if (u.verified) return `<span class="vb" title="${t("b.verified")}" aria-label="${t("b.verified")}"><svg viewBox="0 0 24 24" aria-hidden="true"><g fill="#2f9bff">${SEAL}</g><path d="M7.6 12.4l3 3 5.8-6" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
    return "";
  };
  const ownerChip = u => u && u.owner ? `<span class="own-chip">${t("b.owner")}</span>` : "";

  // ---------- tingkat efek ----------
  const tierOf = lv => lv >= 40 ? 4 : lv >= 25 ? 3 : lv >= 12 ? 2 : lv >= 5 ? 1 : 0;
  const TIER_MIN = [1, 5, 12, 25, 40];
  const fxTier = u => {
    const base = tierOf(u?.lv || 1);
    return u && Number.isInteger(u.fx) && u.fx >= 0 ? Math.min(4, u.fx) : base;
  };

  // ikon level (kecil, beranimasi lewat CSS)
  const FOX = `<svg viewBox="0 0 32 32" class="fxi fox" aria-hidden="true"><defs><linearGradient id="foxG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb347"/><stop offset="1" stop-color="#ff5e1a"/></linearGradient></defs><path class="ear l" d="M4 4.5l8 4.2-3.6 8.3z" fill="url(#foxG)"/><path class="ear r" d="M28 4.5l-8 4.2 3.6 8.3z" fill="url(#foxG)"/><path d="M6.5 12.5C9 9.5 12.5 9 16 9s7 .5 9.5 3.5c1 3.4-.8 7.7-4.3 10.7L16 28l-5.2-4.8C7.3 20.2 5.5 15.9 6.5 12.5z" fill="url(#foxG)"/><path d="M16 28l-5.2-4.8C9.7 22.2 12.5 18 16 19.5c3.5-1.5 6.3 2.7 5.2 3.7z" fill="#fff4e6"/><path d="M10 14.5l3 1.6M22 14.5l-3 1.6" stroke="#2b1200" stroke-width="1.7" stroke-linecap="round"/><circle cx="16" cy="26.3" r="1.2" fill="#2b1200"/></svg>`;
  const ICONS = [
    `<svg viewBox="0 0 24 24" class="fxi" aria-hidden="true"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.4 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" fill="currentColor"/></svg>`,
    `<svg viewBox="0 0 24 24" class="fxi sak" aria-hidden="true"><g fill="#ff8fb8" transform="translate(12 12)">${[0, 72, 144, 216, 288].map(a => `<path transform="rotate(${a})" d="M0 0C-4-3-4-8 0-10.5 4-8 4-3 0 0z"/>`).join("")}</g><circle cx="12" cy="12" r="1.6" fill="#ffe3ee"/></svg>`,
    `<svg viewBox="0 0 24 24" class="fxi bolt" aria-hidden="true"><path d="M13.5 2 5 13.4h5.6L9.6 22 19 9.8h-5.7z" fill="#7fd4ff" stroke="#fff" stroke-width=".9" stroke-linejoin="round"/></svg>`,
    FOX,
    `<svg viewBox="0 0 24 24" class="fxi cel" aria-hidden="true"><defs><linearGradient id="celG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7ad9"/><stop offset=".5" stop-color="#ffe46b"/><stop offset="1" stop-color="#5df2ff"/></linearGradient></defs><path d="M12 1.5l2.3 6.2 6.2 2.3-6.2 2.3L12 18.5 9.7 12.3 3.5 10l6.2-2.3z" fill="url(#celG)"/><path d="M19 15l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="#fff"/></svg>`
  ];
  const lvPill = (lv, tier, extra = "") => `<span class="lvpill t${tier} ${extra}">${ICONS[tier]}<b>Lvl. ${lv}</b></span>`;

  // ---------- efek besar di foto profil ----------
  // 9 ekor kitsune: bentuk daun melengkung, diputar mengipas di belakang avatar
  const tails = () => {
    const ang = [-84, -63, -42, -21, 0, 21, 42, 63, 84];
    return `<svg class="fx-tails" viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="tailG" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff6a1f"/><stop offset=".65" stop-color="#ffab4a"/><stop offset="1" stop-color="#fff6e0"/></linearGradient></defs>${ang.map((a, i) => `<g class="tl" style="--a:${a}deg;--d:${(i * 0.23).toFixed(2)}s;transform:rotate(${a}deg)"><g transform="translate(100 112) scale(1 1.49) translate(-100 -70)" opacity="${i === 4 ? 1 : .94}"><path d="M100 70C84 68 74 52 78 36Q73 30 79 25Q76 18 83 15Q82 8 90 6Q94 1 100 0Q106 1 110 6Q118 8 117 15Q124 18 121 25Q127 30 122 36C126 52 116 68 100 70z" fill="url(#tailG)"/><path d="M100 0Q94 1 90 6Q82 8 83 15Q86 19 91 18L94 25L98 18L100 27L102 18L106 25L109 18Q114 19 117 15Q118 8 110 6Q106 1 100 0z" fill="#fff6e0"/></g></g>`).join("")}</svg>`;
  };
  const parts = (n, cls) => Array.from({ length: n }, (_, i) => `<i class="${cls}" style="--i:${i};--r:${((i * 37) % 100) / 100};--s:${((i * 53) % 100) / 100}"></i>`).join("");
  const bolts = () => [0, 1, 2, 3].map(i => `<svg class="bolt b${i}" viewBox="0 0 24 40" aria-hidden="true"><path d="M14 0 3 22h7L7 40 21 14h-7z" fill="#bfeaff"/></svg>`).join("");
  const stars = n => Array.from({ length: n }, (_, i) => `<svg class="star" style="--i:${i}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l2.2 8.8L23 12l-8.8 2.2L12 23l-2.2-8.8L1 12l8.8-2.2z" fill="currentColor"/></svg>`).join("");

  // avatarInner = HTML <span class="av ..."> yang sudah jadi
  const fxHero = (avatarInner, tier) => {
    let back = "", front = "";
    if (tier === 1) { back = `<span class="fx-ring"></span>`; front = parts(12, "petal"); }
    else if (tier === 2) { back = `<span class="fx-ring"></span><span class="fx-ring r2"></span>`; front = bolts() + parts(8, "spark"); }
    else if (tier === 3) { back = `<span class="fx-glow"></span>${tails()}<span class="fx-ring"></span>`; front = parts(9, "wisp"); }
    else if (tier === 4) { back = `<span class="fx-rays"></span><span class="fx-ring"></span><span class="fx-ring r2"></span>`; front = stars(8) + parts(10, "spark gold"); }
    return `<div class="fxw t${tier}">${back}<div class="fx-av">${avatarInner}</div>${front ? `<div class="fx-front">${front}</div>` : ""}</div>`;
  };

  // ---------- border avatar bertema Jepang ----------
  const BORDER_MIN = [1, 5, 8, 12, 18, 25, 32, 40, 45];
  const autoBorder = lv => { let b = 0; for (let i = 1; i < BORDER_MIN.length; i++) if (lv >= BORDER_MIN[i]) b = i; return b; };
  const borderOf = u => (u && Number.isInteger(u.bd) && u.bd >= 0) ? Math.min(39, u.bd) : autoBorder(u?.lv || 1);
  const ART = {
    1: `<svg class="orn o1" viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(12 12)">${[0, 72, 144, 216, 288].map(a => `<path transform="rotate(${a})" d="M0 0C-5-3-5-10 0-12.5 5-10 5-3 0 0z" fill="#ff8fb8" stroke="#fff" stroke-width=".7"/>`).join("")}</g><circle cx="12" cy="12" r="2" fill="#ffe3ee"/></svg>`,
    2: `<svg class="orn o2" viewBox="0 0 40 26" aria-hidden="true"><path d="M1 6Q20 0 39 6L37 10Q20 5 3 10z" fill="#e23d3d" stroke="#7a1313" stroke-width=".8"/><rect x="7" y="11.5" width="26" height="2.6" rx="1" fill="#e23d3d" stroke="#7a1313" stroke-width=".6"/><rect x="10" y="9" width="3.2" height="17" fill="#c92e2e" stroke="#7a1313" stroke-width=".6"/><rect x="26.8" y="9" width="3.2" height="17" fill="#c92e2e" stroke="#7a1313" stroke-width=".6"/><rect x="17.5" y="6.5" width="5" height="5" fill="#ffd166"/></svg>`,
    3: `<svg class="orn o3 l" viewBox="0 0 24 40" aria-hidden="true"><path d="M14 0 3 22h7L7 40 21 14h-7z" fill="#bfeaff"/></svg><svg class="orn o3 r" viewBox="0 0 24 40" aria-hidden="true"><path d="M14 0 3 22h7L7 40 21 14h-7z" fill="#bfeaff"/></svg>`,
    4: `<svg class="orn o4" viewBox="0 0 44 18" aria-hidden="true"><path d="M5 17Q2 7 11 1Q10 9 16 15z" fill="#ffe9c4" stroke="#8f1d17" stroke-width="1"/><path d="M39 17Q42 7 33 1Q34 9 28 15z" fill="#ffe9c4" stroke="#8f1d17" stroke-width="1"/></svg>`,
    5: `<svg class="orn o5" viewBox="0 0 44 20" aria-hidden="true"><path d="M3 19 7 1 21 14z" fill="#ff8a1f" stroke="#7a2e00" stroke-width=".9"/><path d="M7.5 15 9 6.5 15 12z" fill="#fff1db"/><path d="M41 19 37 1 23 14z" fill="#ff8a1f" stroke="#7a2e00" stroke-width=".9"/><path d="M36.5 15 35 6.5 29 12z" fill="#fff1db"/></svg><svg class="orn o5t" viewBox="0 0 30 30" aria-hidden="true"><path d="M3 27C2 14 10 3 24 2c-4 5-3 10-6 14-3 4-8 8-15 11z" fill="#ff8a1f" stroke="#7a2e00" stroke-width=".9"/><path d="M24 2c-4 5-3 10-6 14 4-1 8-6 9-12z" fill="#fff"/></svg>`,
    6: `<svg class="orn o6" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2a10 10 0 1 0 8 15 8 8 0 0 1-8-15z" fill="#f4f1c8" stroke="#fff" stroke-width=".6"/></svg><svg class="orn o6s" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l2 9 9 2-9 2-2 9-2-9-9-2 9-2z" fill="#fff"/></svg>`,
    7: `<svg class="orn o7" viewBox="0 0 44 14" aria-hidden="true"><ellipse cx="22" cy="7" rx="17" ry="4.2" fill="none" stroke="#ffe46b" stroke-width="2.2"/></svg><svg class="orn o7s a" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l2.2 8.8L23 12l-8.8 2.2L12 23l-2.2-8.8L1 12l8.8-2.2z" fill="#fff6b8"/></svg><svg class="orn o7s b" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l2.2 8.8L23 12l-8.8 2.2L12 23l-2.2-8.8L1 12l8.8-2.2z" fill="#9ff6ff"/></svg>`
  };
  // efek tambahan: kelopak sakura jatuh, api rubah, dan naga melingkar
  const bits = (cls, n) => Array.from({ length: n }, (_, i) => `<i class="orn ${cls}" style="--i:${i}"></i>`).join("");
  ART[1] += bits("petl", 4);
  ART[8] = `<svg class="orn o8" viewBox="0 0 100 100" aria-hidden="true"><path d="M72 15A41 41 0 1 1 40 10" fill="none" stroke="#19b58a" stroke-width="8" stroke-linecap="round"/><path d="M72 15A41 41 0 1 1 40 10" fill="none" stroke="#ffd166" stroke-width="3" stroke-dasharray="1.5 5"/><g transform="translate(73 15) rotate(28)"><path d="M-6-7 8-8 19-2 17 3 8 2 14 8 0 9-7 5z" fill="#19b58a" stroke="#06503c"/><path d="M-3-6-12-17 2-9M4-8 2-19 9-8" fill="none" stroke="#ffd166" stroke-width="2.4" stroke-linecap="round"/><path d="M16 0q9 1 8 10M9 6q2 8-5 11" fill="none" stroke="#ffd166" stroke-width="1.3"/><circle cx="6" cy="-3" r="2" fill="#ff3d3d"/></g></svg>`;

  // ---- border premium (dibeli dengan koin): sayap & efek besar ----
  const wing = (c1, c2, flip) => `<g transform="translate(${flip ? 134 : 66} 64)${flip ? " scale(-1 1)" : ""}">${[0, 1, 2, 3, 4, 5].map(i => { const a = 62 + i * 17, L = 58 - i * 5; return `<path transform="rotate(${-a})" d="M0 0Q-9 -${L * .4} 0 -${L}Q9 -${L * .4} 0 0z" fill="${i % 2 ? c2 : c1}" stroke="#fff" stroke-opacity=".55" stroke-width=".8"/>`; }).join("")}</g>`;
  const wings = (c1, c2, cls) => `<svg class="orn wg ${cls}" viewBox="0 0 200 100" aria-hidden="true">${wing(c1, c2, false)}${wing(c1, c2, true)}</svg>`;
  // ---- KITSUNE asli: telinga rubah runcing berujung gelap, ekor tebal berbulu berujung putih,
  //      topeng Inari, dan api rubah (hitodama) yang melayang ----
  const KT_BODY = "M100 70C84 68 74 52 78 36Q73 30 79 25Q76 18 83 15Q82 8 90 6Q94 1 100 0Q106 1 110 6Q118 8 117 15Q124 18 121 25Q127 30 122 36C126 52 116 68 100 70z";
  const KT_TIP = "M100 0Q94 1 90 6Q82 8 83 15Q86 19 91 18L94 25L98 18L100 27L102 18L106 25L109 18Q114 19 117 15Q118 8 110 6Q106 1 100 0z";
  const KT_VEIN = "M100 66C94 52 94 38 100 24C106 38 106 52 100 66z";
  const ktail = (a, i, tip, gid) => `<g class="kt" style="--d:${(i * .21).toFixed(2)}s" transform="rotate(${a} 100 100)"><g class="kw" transform="translate(40 12) scale(.6 .84)"><path d="${KT_BODY}" fill="url(#${gid})"/><path d="${KT_VEIN}" fill="#000" opacity=".13"/><path d="${KT_TIP}" fill="${tip}"/></g></g>`;
  const ktails = (id, c1, c2, c3, angles) => `<svg class="orn kts" viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="kg${id}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${c1}"/><stop offset=".7" stop-color="${c2}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>${angles.map((a, i) => ktail(a, i, c3, "kg" + id)).join("")}</svg>`;
  const kear = (c1, dark, inner) => {
    const ear = `<path d="M8 42C4 28 7 12 15 1C25 8 36 20 42 38C30 36 18 38 8 42z" fill="${c1}"/><path d="M15 1C10 8 7 15 6 22C11 17 17 13 23 11C20 7 18 4 15 1z" fill="${dark}"/><path d="M15 37C13 28 15 18 18 11C24 17 29 25 32 35C26 34 20 35 15 37z" fill="${inner}"/><path d="M19 34l1-8M24 34l1-9" stroke="${c1}" stroke-width="1.2" stroke-linecap="round" opacity=".7"/>`;
    return `<svg class="orn kear" viewBox="0 0 100 44" aria-hidden="true"><g>${ear}</g><g transform="translate(100 0) scale(-1 1)">${ear}</g></svg>`;
  };
  // topeng rubah putih ala Inari dengan garis merah
  const kmask = red => `<svg class="orn kmask" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 45C9 40 4 29 5 16L6 2 16 10Q20 9.2 24 10L34 2 35 16C36 29 31 40 20 45z" fill="#fffaf0" stroke="${red}" stroke-width="1.1" stroke-linejoin="round"/><path d="M9 21Q13 17.5 17 22M31 21Q27 17.5 23 22" fill="none" stroke="${red}" stroke-width="1.8" stroke-linecap="round"/><path d="M20 12l-2.6 6h5.2z" fill="${red}"/><path d="M7 28Q12 31 15 29M33 28Q28 31 25 29M9 33Q13 35.5 16 33.5M31 33Q27 35.5 24 33.5" fill="none" stroke="${red}" stroke-width="1.3" stroke-linecap="round"/><ellipse cx="20" cy="38" rx="2.6" ry="1.9" fill="#2b1200"/></svg>`;
  // api rubah (hitodama): lidah api dua lapis yang melayang
  const hflame = (x, y, w, c1, c2, d) => `<svg class="orn hf" style="left:${x}%;top:${y}%;width:${w}%;animation-delay:${d}s" viewBox="0 0 20 28" aria-hidden="true"><path d="M10 27C3 27 1 20 5 14C7 11 8 8 8 3C13 7 19 13 19 19C19 24 15 27 10 27z" fill="${c1}"/><path d="M10 26C6 26 5 22 8 18C9 16 10 15 10 12C13 15 15 18 15 21C15 24 13 26 10 26z" fill="${c2}"/></svg>`;
  const FLAMES = (c1, c2) => hflame(-20, 38, 17, c1, c2, 0) + hflame(104, 16, 14, c1, c2, -.8) + hflame(88, 84, 12, c1, c2, -1.5);
  // kitsune premium: 9 ekor mengipas + telinga + topeng + api rubah
  const kitsune = (id, c1, c2, c3, dark, fl1, fl2, extra = "") => ktails(id, c1, c2, c3, [105, 130, 155]) + kear(c1, dark, c3);
  // kitsune rank (Lv 25): telinga, tiga ekor tebal di kanan bawah, dan dua api rubah
  ART[5] = ktails("5", "#e8590c", "#ff9a3c", "#fff6e6", [100, 128, 156]) + kear("#ff8a1f", "#2b1200", "#fff1db");
  ART[9] = kitsune(9, "#2f8fff", "#7a5cff", "#e9fbff", "#14246b", "#a35cff", "#e9fbff");
  ART[10] = kitsune(10, "#e08a00", "#ffc93c", "#fffbe8", "#5a3200", "#ffd166", "#fffbe8", `<svg class="orn halo" viewBox="0 0 44 14" aria-hidden="true"><ellipse cx="22" cy="7" rx="16" ry="4" fill="none" stroke="#ffe27a" stroke-width="2.4"/></svg>`);
  ART[11] = kitsune(11, "#c4121c", "#ff5a1f", "#ffe9c0", "#3a0508", "#ff7a1f", "#ffe27a");
  ART[12] = kitsune(12, "#4a86e8", "#a9ccff", "#ffffff", "#1c3a7a", "#8fe3ff", "#ffffff");
  // ---- border sakura (premium) ----
  const blos = (x, y, s, rot, c1, c2) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">${[0, 72, 144, 216, 288].map(a => `<path transform="rotate(${a})" d="M0 0C-4-3-4-8 0-10.5 4-8 4-3 0 0z" fill="${c1}" stroke="#fff" stroke-opacity=".6" stroke-width=".4"/>`).join("")}<circle r="1.3" fill="${c2}"/></g>`;
  const pol = (r, a) => [50 + r * Math.cos(a * Math.PI / 180), 50 + r * Math.sin(a * Math.PI / 180)];
  const ringOf = (n, r, cols, s0, s1) => Array.from({ length: n }, (_, i) => { const [x, y] = pol(r, i * 360 / n); return blos(x.toFixed(1), y.toFixed(1), i % 2 ? s1 : s0, i * 47, cols[i % cols.length], "#ffd1e3"); }).join("");
  const sk = (cls, inner) => `<svg class="orn skr ${cls}" viewBox="0 0 100 100" aria-hidden="true">${inner}</svg>`;
  const petalPath = (r, a, c) => { const [x, y] = pol(r, a); return `<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a + 90}) scale(1.2)" d="M0 0C-4-3-4-8 0-10.5 4-8 4-3 0 0z" fill="${c}"/>`; };
  ART[13] = sk("k13", `<g class="spin">${ringOf(14, 41, ["#ff9fc4", "#ffc2d9", "#ff7fb0"], 1, .72)}</g>`) + bits("petl", 6);
  ART[14] = sk("k14", `<g class="spin">${Array.from({ length: 16 }, (_, i) => petalPath(47 - (i % 3) * 3, i * 22.5, ["#ff9fc4", "#ffd1e3", "#ff7fb0"][i % 3])).join("")}</g><g class="spin r">${Array.from({ length: 8 }, (_, i) => petalPath(36, i * 45 + 10, "#fff0f6")).join("")}</g>`) + bits("petl", 8);
  ART[15] = sk("k15", `<path d="M14 66A40 40 0 0 1 10 40 40 40 0 0 1 36 12" fill="none" stroke="#6b3a2a" stroke-width="2.6" stroke-linecap="round"/><path d="M86 34A40 40 0 0 1 90 60 40 40 0 0 1 64 88" fill="none" stroke="#6b3a2a" stroke-width="2.6" stroke-linecap="round"/>${[[12, 58, 1.1], [9, 44, .9], [16, 28, 1.2], [28, 16, .9], [88, 42, 1.1], [91, 56, .9], [84, 72, 1.2], [72, 84, .9], [20, 70, .8], [80, 30, .8]].map(([x, y, s], i) => blos(x, y, s, i * 33, i % 2 ? "#ff9fc4" : "#ffc2d9", "#ffd1e3")).join("")}`) + `<span class="orn skglow"></span>` + bits("petl", 7);
  // ---- border EVENT NATAL (gratis selama event) ----
  const bulbs = (n, cols) => Array.from({ length: n }, (_, i) => `<i class="orn xb" style="--i:${i};--c:${cols[i % cols.length]};transform:rotate(${i * 360 / n}deg)"></i>`).join("");
  const snow = n => Array.from({ length: n }, (_, i) => `<i class="orn snw" style="--i:${i}"></i>`).join("");
  const santaHat = `<svg class="orn shat" viewBox="0 0 100 62" aria-hidden="true"><path d="M14 46C14 24 34 8 60 8C74 8 86 16 90 28C92 36 91 42 90 46C82 36 66 33 54 38C42 43 28 44 14 46z" fill="#e8333a"/><path d="M60 8C74 8 86 16 90 28C86 22 78 20 70 22C62 14 52 10 44 12C48 9 54 8 60 8z" fill="#b71c24" opacity=".55"/><rect x="6" y="40" width="88" height="17" rx="8.5" fill="#fff" stroke="#d6dbe8" stroke-width="1"/><circle cx="14" cy="48" r="4" fill="#fff"/><circle cx="86" cy="48" r="4" fill="#fff"/><g class="pom"><circle cx="91" cy="30" r="8.5" fill="#fff" stroke="#d6dbe8" stroke-width="1"/><circle cx="88" cy="27.5" r="2.4" fill="#eef2fb"/></g></svg>`;
  const holly = `<svg class="orn holly" viewBox="0 0 40 30" aria-hidden="true"><path d="M20 20C12 22 4 18 2 10C10 8 17 12 20 20z" fill="#1f9d4f" stroke="#0e5a2c" stroke-width=".8"/><path d="M20 20C28 22 36 18 38 10C30 8 23 12 20 20z" fill="#2fbf64" stroke="#0e5a2c" stroke-width=".8"/><circle cx="17" cy="21" r="4.2" fill="#e8333a"/><circle cx="24" cy="21.5" r="4.2" fill="#c92028"/><circle cx="15.8" cy="19.6" r="1.2" fill="#fff" opacity=".8"/><circle cx="22.8" cy="20.2" r="1.2" fill="#fff" opacity=".8"/></svg>`;
  const antler = `<path d="M30 44C28 32 22 24 16 9M25 29C19 28 13 27 7 21M27 21C23 15 23 9 23 3" fill="none" stroke="#5e3a1a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 44C28 32 22 24 16 9M25 29C19 28 13 27 7 21M27 21C23 15 23 9 23 3" fill="none" stroke="#c58b4e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16" cy="9" r="3.6" fill="#e8333a"/><circle cx="14.8" cy="7.8" r="1.1" fill="#fff" opacity=".85"/><circle cx="7" cy="21" r="3.2" fill="#ffd166"/><circle cx="6" cy="20" r="1" fill="#fff" opacity=".85"/>`;
  const reindeer = `<svg class="orn rant" viewBox="0 0 100 46" aria-hidden="true"><g>${antler}</g><g transform="translate(100 0) scale(-1 1)">${antler}</g></svg>`;
  const flake = cls => `<svg class="orn sflk ${cls}" viewBox="0 0 40 40" aria-hidden="true"><g stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none">${[0, 60, 120].map(a => `<g transform="rotate(${a} 20 20)"><path d="M20 3V37"/><path d="M20 9l-5-4M20 9l5-4M20 31l-5 4M20 31l5 4"/></g>`).join("")}</g></svg>`;
  ART[16] = santaHat + holly + bulbs(14, ["#ff4d4d", "#ffd84d", "#4dff88", "#5cc8ff"]) + snow(5);
  ART[17] = reindeer + flake("a") + flake("b") + bulbs(10, ["#bfe9ff", "#ffffff", "#9fd8ff"]) + snow(7);
  // ---- tema baru 18-25: sakura, china, laut, luar angkasa ----
  const around = (angles, r, fn) => angles.map((a, i) => { const [x, y] = pol(r, a); return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${fn(i, a)}</g>`; }).join("");
  const spin = (inner, cls = "") => `<g class="spin ${cls}">${inner}</g>`;
  const every = n => Array.from({ length: n }, (_, i) => i * 360 / n);
  const floats = (cls, n) => bits(`fl ${cls}`, n);
  const star = (s, c) => `<path transform="scale(${s})" d="M0-6L1.5-1.5 6 0 1.5 1.5 0 6-1.5 1.5-6 0-1.5-1.5z" fill="${c}"/>`;
  ART[18] = sk("k18", `<path d="M62 3a15 15 0 1 0 22 18 12 12 0 0 1-22-18z" fill="#fff3c4"/>` + around([150, 172, 196, 216, 25, 48], 43, i => blos(0, 0, i % 2 ? .8 : 1.2, i * 40, i % 2 ? "#e4b5ff" : "#ff9fd0", "#fff3c4")) + spin(around(every(6), 46, () => star(.45, "#fff")))) + floats("petal", 5);
  ART[19] = sk("k19", spin(around(every(10), 41, () => `<path d="M-7 2Q0-5 7 2Q0 0-7 2z" fill="#6fbf73"/>`)) + around([222, 246, 270, 294, 318], 42, i => blos(0, 0, [.9, 1.2, 1.7, 1.2, .9][i], i * 25, i % 2 ? "#ffc2d9" : "#ff6fa5", "#ffe46b")) + around([70, 90, 110], 42, i => blos(0, 0, i === 1 ? 1.2 : .8, i * 50, "#ff9fc4", "#ffe46b"))) + floats("petal", 6);
  const lantern = `<path d="M0-12v4" stroke="#ffd166" stroke-width="1"/><ellipse rx="7.5" ry="8" fill="#e01f26" stroke="#ffd166" stroke-width=".8"/><ellipse rx="3" ry="8" fill="none" stroke="#ffd166" stroke-width=".6"/><path d="M-4-8h8M-4 8h8" stroke="#ffd166" stroke-width="2"/><path d="M-2 9v6M0 9v7M2 9v6" stroke="#ffb02e" stroke-width=".8"/>`;
  const cloud = `<path d="M-10 3Q-13-3-6-3Q-5-9 1-7Q8-9 8-2Q14-1 10 3z" fill="#fff1c9" stroke="#d99a1e" stroke-width=".8"/>`;
  const coinCn = `<circle r="3.6" fill="#ffc93c" stroke="#8a5a00" stroke-width=".7"/><rect x="-1.1" y="-1.1" width="2.2" height="2.2" fill="#8a1010"/>`;
  ART[20] = sk("k20", spin(around(every(12), 40, () => coinCn)) + around([180, 0], 45, () => `<g class="sway">${lantern}</g>`) + around([90], 43, () => cloud) + around([270], 43, () => cloud));
  const dragon = (c, rot) => `<g transform="rotate(${rot} 50 50)"><path d="M50 9A41 41 0 0 1 89 62" fill="none" stroke="${c}" stroke-width="6" stroke-linecap="round"/><path d="M50 9A41 41 0 0 1 89 62" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.5" stroke-dasharray="1 4"/><g transform="translate(50 9)"><path d="M6-5L-5-6-11 0-4 1-9 6 3 6 8 2z" fill="${c}"/><path d="M2-5L8-12M-2-6L0-13" stroke="#ffd166" stroke-width="1.8" stroke-linecap="round"/><circle cx="-3" cy="-2" r="1.3" fill="#e01f26"/></g></g>`;
  ART[21] = sk("k21", spin(dragon("#14b88a", 0) + dragon("#f2b01e", 180)) + around([270], 47, () => `<circle r="3.8" fill="#fff" stroke="#ff7a55" stroke-width="1.4"/>`));
  const wave = `<path d="M-10 4C-7-6 3-8 6-2C7 2 2 3 1 0C1 5 9 6 11 1C10 8-3 10-10 4z" fill="#1e90e0" stroke="#e8fbff" stroke-width="1"/>`;
  ART[22] = sk("k22", spin(around(every(9), 41, (i, a) => `<g transform="rotate(${a + 90})">${wave}</g>`))) + floats("bubble", 6);
  const coral = c => `<path d="M0 8V-8M0 1L-6-5V-10M0-2L6-7V-12M0 5L8 1" fill="none" stroke="${c}" stroke-width="2.8" stroke-linecap="round"/>`;
  const fish = c => `<path d="M-6 0Q0-6 6 0Q0 6-6 0z M5 0l5-4v8z" fill="${c}"/><circle cx="-3" cy="-1" r="1" fill="#062a40"/>`;
  ART[23] = sk("k23", spin(around([0, 180], 45, (i, a) => `<g transform="rotate(${a + 90})">${fish(i ? "#ffd23f" : "#ff8a3d")}</g>`)) + around([125, 155], 42, i => coral(i ? "#ff5d8f" : "#ff8a5c")) + around([48], 42, () => coral("#b47bff")) + around([95], 43, () => star(1.3, "#ffb02e"))) + floats("bubble", 5);
  ART[24] = sk("k24", spin(`<circle cx="50" cy="50" r="41" fill="none" stroke="#8b5cf6" stroke-width="7" stroke-dasharray="60 26" opacity=".55"/>`) + spin(`<circle cx="50" cy="50" r="44" fill="none" stroke="#22d3ee" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="34 18 2 18"/>`, "r") + around(every(7), 45, i => `<g class="tw" style="animation-delay:${-i * .37}s">${star(i % 2 ? .5 : .9, i % 3 ? "#fff" : "#ff9ff3")}</g>`));
  ART[25] = sk("k25", `<ellipse cx="50" cy="50" rx="49" ry="14" transform="rotate(-22 50 50)" fill="none" stroke="#ffc46b" stroke-width="2" stroke-dasharray="120 46" stroke-dashoffset="-6"/>` + spin(around([0], 45, () => `<circle r="6" fill="#ff7a59"/><ellipse rx="10" ry="2.6" fill="none" stroke="#ffe0a3" stroke-width="1.3" transform="rotate(-20)"/>`) + around([150], 45, () => `<circle r="3.6" fill="#6ee7ff"/>`)) + spin(around([250], 46, () => `<g transform="rotate(-20)"><path d="M8 0Q3-5-5-3.5V3.5Q3 5 8 0z" fill="#fff"/><circle cx="1" r="1.6" fill="#2f8fff"/><path d="M-5-3l-3-3v12l3-3z" fill="#ff4d6d"/><path d="M-6-1.5l-7 1.5 7 1.5z" fill="#ffd166"/></g>`), "r"));
  // ---- kitsune: cincin berputar ala sakura + topeng kitsune ----
  [[5, "#ff8a1f", "#fff1db", "#c4281f"], [9, "#47c8ff", "#c79bff", "#5b2fd0"], [10, "#ffb02e", "#fff1b8", "#b8321f"], [11, "#ff4a1f", "#ffd166", "#a3101a"], [12, "#8fd0ff", "#ffffff", "#2f5fb8"]].forEach(([id, c1, c2, red]) => {
    const flame = `<path d="M0 5C-4 5-5 1-2-2C-1-4 0-5 0-8C3-5 5-2 5 1C5 4 3 5 0 5z" fill="${c1}"/><circle cy="2" r="1.8" fill="${c2}"/>`;
    ART[id] = sk("kk", spin(around(every(12), 42, (i, a) => i % 2 ? blos(0, 0, .7, a, c2, c1) : `<g transform="rotate(${a})">${flame}</g>`))) + kmask(red) + bits("petl", 5);
  });
  // ---- tema permen (26-29) dan langit cerah (30-33) ----
  const ringArt = (id, inner, n, r, fn) => { ART[id] = sk("k2", inner + spin(around(every(n), r, fn))); };
  const puff = c => `<g fill="${c}"><circle cx="-4" cy="1" r="4"/><circle cx="1" cy="-2" r="5"/><circle cx="6" cy="1.5" r="3.5"/></g>`;
  const circ = (r, c, w, dash = "") => `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${dash}"/>`;
  ringArt(26, "", 6, 43, i => { const c = ["#ff5d7a", "#ffb02e", "#4fc3f7"][i % 3]; return `<path d="M0 4v9" stroke="#fff" stroke-width="1.6"/><circle r="6" fill="${c}"/><path d="M0 0a1.5 1.5 0 0 1 3 0a3 3 0 0 1-6 0a4.5 4.5 0 0 1 9 0" fill="none" stroke="#fff" stroke-width="1.2"/>`; });
  ART[27] = sk("k2", circ(40, "#d99a55", 10) + spin(circ(40, "#ff8fc0", 7) + circ(40, "#fff", 1.8, "2 9") + circ(42, "#63d2ff", 1.8, "1 17")));
  ringArt(28, "", 10, 42, i => i % 2 ? blos(0, 0, .7, i * 30, "#fff", "#ffd84d") : `<path d="M0 7C-5 3-7-4 0-4S5 3 0 7z" fill="#ef3e56"/><path d="M-4-4L0-7 4-4 0-3z" fill="#3fae5a"/><path d="M-2 0h.1M2 0h.1M0 3h.1" stroke="#ffe27a" stroke-width="1.3" stroke-linecap="round"/>`);
  ringArt(29, "", 9, 41, i => puff(["#ffb6d9", "#b9e4ff", "#e3c8ff"][i % 3]));
  const balloon = c => `<ellipse cy="-4" rx="6" ry="7" fill="${c}"/><ellipse cy="-4" rx="2.4" ry="7" fill="#fff" opacity=".6"/><path d="M-4 1L-2 6M4 1L2 6" stroke="#fff" stroke-width=".7"/><rect x="-2.5" y="6" width="5" height="3.5" fill="#b9793a"/>`;
  ART[30] = sk("k2", around([150, 270, 30], 43, i => `<g class="sway">${balloon(["#ff6b6b", "#ffb02e", "#38b6ff"][i])}</g>`) + spin(around([90, 210, 330], 43, () => puff("#fff"))));
  ART[31] = sk("k2", ["#ff5d5d", "#ffa53b", "#ffe14d", "#55d68b", "#4fb6ff", "#9b7bff"].map((c, i) => `<path d="M${5 + i * 2.2} 50a${45 - i * 2.2} ${45 - i * 2.2} 0 0 1 ${90 - i * 4.4} 0" fill="none" stroke="${c}" stroke-width="2.2"/>`).join("") + around([180, 0], 40, () => puff("#fff")));
  ringArt(32, circ(43, "#fff", 1, "1 6"), 3, 43, (i, a) => `<g transform="rotate(${a + 90})"><path d="M9 0L-7-6-3 0-7 6z" fill="#fff"/><path d="M9 0L-3 0-5 3z" fill="#9ec9f5"/></g>`);
  ringArt(33, circ(39, "#ffd23f", 3), 12, 45, (i, a) => `<path transform="rotate(${a})" d="M-2-3L8 0-2 3z" fill="${i % 2 ? "#ffa53b" : "#ffd23f"}"/>`);
  // ---- tambahan china (34-35), laut (36-37), luar angkasa (38-39) ----
  ringArt(34, circ(39, "#ffd166", 1.5), 7, 43, (i, a) => `<g transform="rotate(${a})"><path d="M0 6L-9-4Q0-12 9-4z" fill="#d81f2a" stroke="#ffd166" stroke-width=".9"/><path d="M0 6L-4-7M0 6V-8M0 6L4-7" stroke="#ffd166" stroke-width=".6"/></g>`);
  ringArt(35, circ(40, "#a3101a", 1.5), 10, 43, (i, a) => i % 2 ? star(.8, "#ffd166") : `<g transform="rotate(${a})"><rect x="-2.6" y="-6" width="5.2" height="12" rx="1" fill="#e01f26"/><path d="M-2.6-4h5.2M-2.6 4h5.2" stroke="#ffd166" stroke-width="1.4"/><path d="M0-6q3-2 1-5" fill="none" stroke="#fff1c9" stroke-width=".8"/></g>`);
  ringArt(36, "", 6, 43, i => `<g class="tw" style="animation-delay:${-i * .4}s"><path d="M-7 0C-7-10 7-10 7 0z" fill="${i % 2 ? "#c9a6ff" : "#8fe9ff"}"/><path d="M-4 0q-2 4 0 8M0 0q2 4 0 9M4 0q-2 4 0 8" fill="none" stroke="#e8fbff" stroke-width="1"/></g>`);
  ringArt(37, circ(41, "#4fd1c5", 1.2, "1 5"), 8, 43, (i, a) => i % 2 ? `<circle r="3.4" fill="#fff5fa" stroke="#d9a8c0" stroke-width=".7"/><circle cx="-1" cy="-1" r="1" fill="#fff"/>` : `<g transform="rotate(${a + 90})"><path d="M0 5L-8-2Q-6-8 0-7Q6-8 8-2z" fill="#ffb4a2" stroke="#d9705a" stroke-width=".7"/><path d="M0 5L-4-6M0 5V-7M0 5L4-6" stroke="#d9705a" stroke-width=".6"/></g>`);
  ringArt(38, circ(43, "#8ab4ff", .9, "2 6"), 3, 43, i => i === 0 ? `<circle r="8" fill="#eef2ff"/><ellipse cx="1" rx="5.2" ry="4.4" fill="#1b2450"/><path d="M-1-2q3-1 4 1" fill="none" stroke="#8ff0ff" stroke-width="1"/>` : star(.9, i === 1 ? "#ffe46b" : "#fff"));
  ringArt(39, "", 3, 43, (i, a) => `<g transform="rotate(${a + 90})"><path d="M2-3.5Q-14-2-24 6Q-12 3 2 3.5z" fill="#ff9a3c" opacity=".75"/><circle cx="3" r="4.2" fill="#ffe9a8"/></g>`);
  const borderArt = b => b ? `<i class="bo"></i>${ART[b] || ""}` : "";

  window.FX = { PREMIUM_NAMES: { 9: "Kitsune Neon", 10: "Kitsune Emas", 11: "Kitsune Api", 12: "Kitsune Bulan", 13: "Sakura Hanami", 14: "Sakura Fubuki", 15: "Sakura Ranting", 16: "Natal Santa", 17: "Natal Rusa", 18: "Sakura Yozakura", 19: "Sakura Mankai", 20: "Lampion Imlek", 21: "Naga Giok", 22: "Ombak Samudra", 23: "Terumbu Karang", 24: "Galaksi Nebula", 25: "Orbit Planet", 26: "Lolipop", 27: "Donat", 28: "Stroberi Susu", 29: "Permen Kapas", 30: "Balon Udara", 31: "Pelangi", 32: "Pesawat Kertas", 33: "Matahari Pagi", 34: "Kipas Merah", 35: "Petasan Imlek", 36: "Ubur-ubur", 37: "Mutiara Laut", 38: "Astronot", 39: "Komet" }, borderOf, borderArt, autoBorder, BORDER_MIN, t, setLang, applyStatic, LANGS, get lang() { return lang; }, badge, ownerChip, tierOf, fxTier, TIER_MIN, ICONS, lvPill, fxHero };
  document.addEventListener("DOMContentLoaded", applyStatic);
})();
