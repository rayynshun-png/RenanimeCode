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
      "p.noBio": "Belum ada bio.", "p.rank": "Peringkat", "p.likes": "Suka diterima", "p.watching": "Sedang ditonton", "p.clearHist": "Hapus semua riwayat",
      "p.you": "Kamu", "p.onMovie": "di", "p.openComment": "Buka",
      "s.title": "Pengaturan", "s.lang": "Bahasa", "s.langDesc": "Bahasa tampilan menu, profil, dan pengaturan.",
      "s.account": "Akun", "s.login": "Masuk dengan Google", "s.logout": "Keluar", "s.admin": "Panel admin",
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
      "e.name": "Nama", "e.bio": "Bio", "e.save": "Simpan", "e.cancel": "Batal", "e.change": "Ganti foto", "e.del": "Hapus foto", "e.title": "Edit profil", "e.saved": "Profil disimpan",
      "e.bioPh": "Ceritakan sedikit tentang dirimu…",
      "s.bd": "Border avatar", "s.bdDesc": "Bingkai bertema Jepang yang tampil di chat, komentar, peringkat, dan profilmu. Naik level untuk membuka yang baru.", "s.bdAuto": "Otomatis", "s.bdNone": "Tanpa border", "s.bdSaved": "Border diganti",
      "bd.0": "Tanpa", "bd.1": "Sakura", "bd.2": "Torii", "bd.3": "Raijin", "bd.4": "Oni", "bd.5": "Kitsune", "bd.6": "Tsuki", "bd.7": "Celestial", "bd.8": "Ryu (Naga)",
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
      "p.noBio": "No bio yet.", "p.rank": "Rank", "p.likes": "Likes received", "p.watching": "Watching", "p.clearHist": "Clear all history",
      "p.you": "You", "p.onMovie": "on", "p.openComment": "Open",
      "s.title": "Settings", "s.lang": "Language", "s.langDesc": "Display language for menus, profile and settings.",
      "s.account": "Account", "s.login": "Sign in with Google", "s.logout": "Sign out", "s.admin": "Admin panel",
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
      "e.name": "Name", "e.bio": "Bio", "e.save": "Save", "e.cancel": "Cancel", "e.change": "Change photo", "e.del": "Remove photo", "e.title": "Edit profile", "e.saved": "Profile saved",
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
      "p.noBio": "自己紹介はまだありません。", "p.rank": "ランク", "p.likes": "もらったいいね", "p.watching": "視聴中", "p.clearHist": "履歴をすべて削除",
      "p.you": "あなた", "p.onMovie": "：", "p.openComment": "開く",
      "s.title": "設定", "s.lang": "言語", "s.langDesc": "メニュー、プロフィール、設定の表示言語。",
      "s.account": "アカウント", "s.login": "Googleでログイン", "s.logout": "ログアウト", "s.admin": "管理パネル",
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
      "e.name": "名前", "e.bio": "自己紹介", "e.save": "保存", "e.cancel": "キャンセル", "e.change": "写真を変更", "e.del": "写真を削除", "e.title": "プロフィール編集", "e.saved": "プロフィールを保存しました",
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
    return `<svg class="fx-tails" viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="tailG" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff6a1f"/><stop offset=".65" stop-color="#ffab4a"/><stop offset="1" stop-color="#fff6e0"/></linearGradient></defs>${ang.map((a, i) => `<g class="tl" style="--a:${a}deg;--d:${(i * 0.23).toFixed(2)}s;transform:rotate(${a}deg)"><path d="M100 112C86 86 88 44 100 8c12 36 14 78 0 104z" fill="url(#tailG)" opacity="${i === 4 ? 1 : .92}"/></g>`).join("")}</svg>`;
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
  const borderOf = u => (u && Number.isInteger(u.bd) && u.bd >= 0) ? Math.min(8, u.bd) : autoBorder(u?.lv || 1);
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
  ART[5] += bits("fire", 2);
  ART[8] = `<svg class="orn o8" viewBox="0 0 100 100" aria-hidden="true"><path d="M72 15A41 41 0 1 1 40 10" fill="none" stroke="#19b58a" stroke-width="8" stroke-linecap="round"/><path d="M72 15A41 41 0 1 1 40 10" fill="none" stroke="#ffd166" stroke-width="3" stroke-dasharray="1.5 5"/><g transform="translate(73 15) rotate(28)"><path d="M-6-7 8-8 19-2 17 3 8 2 14 8 0 9-7 5z" fill="#19b58a" stroke="#06503c"/><path d="M-3-6-12-17 2-9M4-8 2-19 9-8" fill="none" stroke="#ffd166" stroke-width="2.4" stroke-linecap="round"/><path d="M16 0q9 1 8 10M9 6q2 8-5 11" fill="none" stroke="#ffd166" stroke-width="1.3"/><circle cx="6" cy="-3" r="2" fill="#ff3d3d"/></g></svg>`;
  const borderArt = b => b ? `<i class="bo"></i>${ART[b] || ""}` : "";

  window.FX = { borderOf, borderArt, autoBorder, BORDER_MIN, t, setLang, applyStatic, LANGS, get lang() { return lang; }, badge, ownerChip, tierOf, fxTier, TIER_MIN, ICONS, lvPill, fxHero };
  document.addEventListener("DOMContentLoaded", applyStatic);
})();
