/* ---------- V35: клипы/скрины, игры, привязки, баннер, карточка игрока ---------- */
const BANNERS = ["violet", "sunset", "ocean", "forest", "fire", "night", "candy", "gold", "anim_aurora", "anim_neon", "anim_galaxy"];
const LINKS = [["steam", "Steam"], ["discord", "Discord"], ["xbox", "Xbox"], ["psn", "PlayStation"], ["epic", "Epic Games"], ["riot", "Riot ID"], ["twitch", "Twitch"], ["youtube", "YouTube"]];
const LINK_IC = { steam: "🎮", discord: "💬", xbox: "🟩", psn: "🟦", epic: "⬛", riot: "🟥", twitch: "🟪", youtube: "▶️" };
function bannerClass(el, b){ if (!el) return; BANNERS.forEach(x => el.classList.remove("bn-" + x)); if (b && BANNERS.includes(b)) el.classList.add("bn-" + b); }
/* медиа в ленте */
let postMedia = null;
function initPostMedia(){
  const form = $("postForm"); if (!form || $("postMediaBtn")) return;
  const row = document.createElement("div"); row.className = "post-media-row";
  const b = document.createElement("button"); b.type = "button"; b.id = "postMediaBtn"; b.className = "btn"; b.textContent = "📎 " + _t("Клип или скрин");
  const info = document.createElement("small"); info.id = "postMediaInfo"; info.className = "hint";
  const f = document.createElement("input"); f.type = "file"; f.accept = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"; f.style.display = "none";
  b.addEventListener("click", () => { f.value = ""; f.click(); });
  f.addEventListener("change", async () => {
    const file = f.files && f.files[0]; postMedia = null; info.textContent = "";
    if (!file) return;
    try {
      if (file.type.startsWith("video/")) {
        if (!/^video\/(mp4|webm)$/.test(file.type)) throw new Error(_t("Видео — только MP4 или WebM."));
        if (file.size > 15 * 1048576) throw new Error(_t("Клип больше 15 МБ."));
        const meta = await new Promise((res, rej) => { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => { res({ d: v.duration, w: v.videoWidth, h: v.videoHeight }); URL.revokeObjectURL(v.src); }; v.onerror = () => rej(new Error(_t("Не удалось прочитать видео."))); v.src = URL.createObjectURL(file); });
        if (meta.d > 31) throw new Error(_t("Клип длиннее 30 секунд."));
        postMedia = { blob: file, kind: "video", ext: file.type === "video/webm" ? "webm" : "mp4", ct: file.type, w: meta.w || 1280, h: meta.h || 720 };
      } else {
        const r = await processImage(file);
        postMedia = { blob: r.blob, kind: "image", ext: r.ext, ct: r.ct, w: r.w, h: r.h };
      }
      info.textContent = "✓ " + file.name;
    } catch (e) { info.textContent = e.message && e.message.length > 6 ? e.message : _t("Не подходит файл."); }
  });
  row.append(b, f, info);
  const submit = form.querySelector('button[type="submit"]'); form.insertBefore(row, submit);
}
async function uploadPostMedia(){
  if (!postMedia) return null;
  const path = myId() + "/" + newCallId() + "." + postMedia.ext;
  const up = await sb.storage.from("feed-media").upload(path, postMedia.blob, { contentType: postMedia.ct });
  if (up.error) throw new Error(_t("Не удалось загрузить файл."));
  const r = { media_path: path, media_kind: postMedia.kind, media_w: postMedia.w, media_h: postMedia.h };
  postMedia = null; const i = $("postMediaInfo"); if (i) i.textContent = "";
  return r;
}
function postMediaEl(post){
  if (!post.media_path) return null;
  const box = document.createElement("div"); box.className = "post-media"; if (post.media_w && post.media_h) box.style.aspectRatio = post.media_w + " / " + post.media_h;
  signedUrl("feed-media", post.media_path).then(u => {
    if (!u) { box.classList.add("broken"); return; }
    if (post.media_kind === "video") { const v = document.createElement("video"); v.src = u; v.controls = true; v.playsInline = true; v.preload = "metadata"; box.appendChild(v); }
    else { const i = document.createElement("img"); i.src = u; i.alt = ""; i.loading = "lazy"; box.appendChild(i); box.addEventListener("click", () => openLightbox(u)); }
  });
  return box;
}
/* вкладка «Клипы» в профиле */
async function loadMyClips(){
  const g = $("pfClips"); if (!g || !sb || !session) return;
  const { data } = await sb.from("posts").select("id,user_id,content,created_at,media_path,media_kind,media_w,media_h").eq("user_id", myId()).not("media_path", "is", null).order("created_at", { ascending: false }).limit(30);
  g.replaceChildren();
  if (!(data || []).length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Пока нет клипов и скринов. Добавь их в «Ленте» кнопкой 📎."); g.appendChild(p); return; }
  data.forEach(p => { const el = postMediaEl(p); if (el) g.appendChild(el); });
}
function initProfileClips(){
  const tabs = $("pfTabs"); if (!tabs || tabs.querySelector('[data-p="clips"]')) return;
  const b = document.createElement("button"); b.type = "button"; b.dataset.p = "clips"; b.textContent = _t("Клипы");
  b.addEventListener("click", loadMyClips);
  tabs.appendChild(b);
  const last = document.querySelector('#profileIn .pf-panel[data-p="stats"]');
  const panel = document.createElement("div"); panel.className = "pf-panel"; panel.dataset.p = "clips";
  const g = document.createElement("div"); g.id = "pfClips"; g.className = "clips-grid"; panel.appendChild(g);
  if (last) last.insertAdjacentElement("afterend", panel);
}
/* привязки и баннер в настройках */
function initLinksSetting(){
  const panel = $("gamesSetPanel"); if (!panel || $("linksBox")) return;
  const box = document.createElement("div"); box.id = "linksBox"; box.className = "links-box";
  const h = document.createElement("h2"); h.className = "section-title"; h.textContent = _t("Игровые аккаунты");
  const grid = document.createElement("div"); grid.className = "links-grid";
  LINKS.forEach(([k, n]) => { const l = document.createElement("label"); l.className = "link-field"; const s = document.createElement("span"); s.textContent = LINK_IC[k] + " " + n; const i = document.createElement("input"); i.maxLength = 40; i.dataset.k = k; i.autocomplete = "off"; i.placeholder = _t("ник или ID"); l.append(s, i); grid.appendChild(l); });
  const sv = document.createElement("button"); sv.type = "button"; sv.className = "btn primary"; sv.textContent = _t("Сохранить аккаунты");
  const msg = document.createElement("div"); msg.className = "msg"; msg.id = "linksMsg";
  sv.addEventListener("click", async () => {
    const links = {}; grid.querySelectorAll("input").forEach(i => { const v = i.value.trim(); if (v) links[i.dataset.k] = v; });
    const { error } = await sb.from("profiles").update({ links: Object.keys(links).length ? links : null }).eq("id", myId());
    if (error) return say(msg, friendlyError(error));
    profile.links = Object.keys(links).length ? links : null; say(msg, _t("Сохранено ✓"), "ok");
  });
  const h2 = document.createElement("h2"); h2.className = "section-title"; h2.textContent = _t("Баннер профиля");
  const bg = document.createElement("div"); bg.className = "banner-grid"; bg.id = "bannerGrid";
  BANNERS.forEach(b => {
    const c = document.createElement("button"); c.type = "button"; c.className = "banner-pick bn-" + b; c.dataset.b = b; c.title = b.startsWith("anim_") ? _t("Анимированный (Premium)") : "";
    if (b.startsWith("anim_")) c.textContent = "★";
    c.addEventListener("click", async () => {
      const { error } = await sb.from("profiles").update({ banner: b }).eq("id", myId());
      if (error) return say(msg, friendlyError(error));
      profile.banner = b; fillLinksSetting(); bannerClass(document.querySelector("#profile .pf-banner"), b); say(msg, _t("Сохранено ✓"), "ok");
    });
    bg.appendChild(c);
  });
  box.append(h, grid, sv, h2, bg, msg); panel.appendChild(box);
  fillLinksSetting();
}
function fillLinksSetting(){
  if (!profile || !$("linksBox")) return;
  const l = profile.links || {};
  document.querySelectorAll("#linksBox .links-grid input").forEach(i => { i.value = l[i.dataset.k] || ""; });
  document.querySelectorAll("#bannerGrid .banner-pick").forEach(c => c.classList.toggle("on", c.dataset.b === profile.banner));
}
/* страница «Игры» */
let gameSel = null;
async function loadGames(){
  const box = $("gamesTop"); if (!box || !sb || !session) return;
  const { data } = await sb.rpc("top_games");
  box.replaceChildren();
  (data || []).forEach(g => { const b = document.createElement("button"); b.type = "button"; b.className = "game-chip" + (gameSel && gameSel.toLowerCase() === g.game.toLowerCase() ? " on" : ""); b.textContent = "🎮 " + g.game + " · " + g.players; b.addEventListener("click", () => openGame(g.game)); box.appendChild(b); });
  if (!(data || []).length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Пока никто не указал игры. Добавь свои в «Настройки → Игры и статус»."); box.appendChild(p); }
}
function safeQ(q){ return String(q || "").replace(/[%,()*\\:."']/g, " ").trim().slice(0, 40); }
async function openGame(name){
  gameSel = name; const q = safeQ(name); if (!q) return;
  const card = $("gameCard"); card.classList.remove("hidden"); $("gameTitle").textContent = "🎮 " + name;
  loadGames();
  const [pl, lf, sv] = await Promise.all([
    sb.from("profiles").select("id,username,display_name,playing,games").or("games.ilike.%" + q + "%,playing.ilike.%" + q + "%").limit(30),
    sb.from("lfg_posts").select("id,user_id,game,message,slots,expires_at").ilike("game", "%" + q + "%").order("created_at", { ascending: false }).limit(10),
    sb.rpc("public_servers", { p_q: q })
  ]);
  const ppl = $("gamePlayers"); ppl.replaceChildren();
  (pl.data || []).forEach(p => {
    authorCache.set(p.id, Object.assign(authorCache.get(p.id) || {}, p));
    const row = document.createElement("button"); row.type = "button"; row.className = "game-player";
    row.textContent = (p.display_name || p.username) + (p.playing && p.playing.toLowerCase().includes(q.toLowerCase()) ? " · 🎮 " + _t("играет сейчас") : "") + (isOnline(p.id) ? " · 🟢" : "");
    row.addEventListener("click", () => openUserCard(p.id)); ppl.appendChild(row);
  });
  if (!(pl.data || []).length) { const e = document.createElement("p"); e.className = "hint"; e.textContent = _t("Пока никого."); ppl.appendChild(e); }
  const lb = $("gameLfg"); lb.replaceChildren();
  (lf.data || []).filter(x => new Date(x.expires_at) > new Date()).forEach(x => { const d = document.createElement("div"); d.className = "modlog-row"; const t = document.createElement("small"); t.textContent = x.slots + " " + _t("мест"); const s = document.createElement("span"); s.textContent = x.message; d.append(t, s); lb.appendChild(d); });
  if (!lb.children.length) { const e = document.createElement("p"); e.className = "hint"; e.textContent = _t("Объявлений нет."); lb.appendChild(e); }
  const sb2 = $("gameServers"); sb2.replaceChildren();
  ((sv && sv.data) || []).forEach(s => { const r = document.createElement("div"); r.className = "srv-row cat-row"; const n = document.createElement("strong"); n.textContent = s.name + " · " + s.members; r.appendChild(n); r.appendChild(mkBtn(s.is_member ? _t("Открыть") : _t("Вступить"), "primary", async () => { if (!s.is_member) { const j = await sb.rpc("join_server", { p_code: s.invite_code }); if (j.error) return; await loadServers(); } openServer(Number(s.id)); })); sb2.appendChild(r); });
  if (!sb2.children.length) { const e = document.createElement("p"); e.className = "hint"; e.textContent = _t("Серверов нет."); sb2.appendChild(e); }
}
function initGamesPage(){
  const i = $("gameSearch"); if (!i || i.dataset.on) return; i.dataset.on = "1";
  i.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (i.value.trim()) openGame(i.value.trim()); } });
  $("gameLfgBtn").addEventListener("click", () => { go("lfg"); setTimeout(() => { const g = $("lfgGame"); if (g && gameSel) g.value = gameSel; }, 200); });
}
/* карточка игрока */
async function openUserCard(uid){
  if (!uid || !sb) return;
  const { data: p } = await sb.from("profiles").select("id,username,display_name,bio,avatar_url,badge,premium_until,name_color,frame,status,playing,games,links,banner,listening").eq("id", uid).maybeSingle();
  if (!p) return;
  authorCache.set(p.id, Object.assign(authorCache.get(p.id) || {}, p));
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("div"); d.className = "pdlg ucard";
  const bn = document.createElement("div"); bn.className = "uc-banner"; bannerClass(bn, p.banner || "violet");
  const av = document.createElement("div"); av.className = "uc-av online-av"; av.textContent = (p.display_name || p.username || "?").charAt(0).toUpperCase(); setAvatarBg(av, p.avatar_url); frameClass(av, p.frame);
  const nm = document.createElement("strong"); nm.className = "uc-name"; nm.textContent = (badgeOf(p.id) ? badgeOf(p.id) + " " : "") + (p.display_name || p.username); colorName(nm, p.id);
  const hd = document.createElement("small"); hd.textContent = "@" + p.username + (isOnline(p.id) ? " · " + statusLine(p.id) : "");
  const lv = levelChip(null); getLevel(p.id).then(v => { if (v) lv.textContent = _t("Ур.") + " " + v.level; });
  d.append(bn, av, nm, lv, hd);
  if (p.playing) { const x = document.createElement("div"); x.className = "pf-playing"; x.textContent = "🎮 " + _t("Играет в") + " " + p.playing; d.appendChild(x); }
  if (p.listening) { const x = document.createElement("div"); x.className = "pf-playing"; x.textContent = "🎵 " + _t("Слушает") + ": " + p.listening; d.appendChild(x); }
  if (p.bio) { const x = document.createElement("p"); x.className = "uc-bio"; x.textContent = p.bio; d.appendChild(x); }
  const gm = String(p.games || "").split(",").map(x => x.trim()).filter(Boolean);
  if (gm.length) { const g = document.createElement("div"); g.className = "pf-games"; gm.forEach(x => { const c = document.createElement("button"); c.type = "button"; c.className = "pf-game"; c.textContent = x; c.addEventListener("click", () => { back.remove(); go("games"); setTimeout(() => openGame(x), 200); }); g.appendChild(c); }); d.appendChild(g); }
  const ln = p.links || {};
  const lk = LINKS.filter(([k]) => ln[k]);
  if (lk.length) { const g = document.createElement("div"); g.className = "uc-links"; lk.forEach(([k, n]) => { const c = document.createElement("span"); c.className = "pf-game"; c.textContent = LINK_IC[k] + " " + n + ": " + ln[k]; g.appendChild(c); }); d.appendChild(g); }
  const btns = document.createElement("div"); btns.className = "btns";
  if (p.id !== myId()) {
    const fr = (friendRows || []).find(r => r.requester === p.id || r.addressee === p.id);
    if (fr && fr.status === "accepted") { btns.appendChild(mkBtn(_t("Написать"), "primary", () => { back.remove(); openDm(p.id); })); btns.appendChild(mkBtn("🎁 " + _t("Подарок"), "", () => { back.remove(); openGiftDialog(p.id); })); }
    else if (!fr) btns.appendChild(mkBtn(_t("В друзья"), "primary", () => { sendRequest(p.id); back.remove(); }));
    btns.appendChild(mkBtn(_t("Пожаловаться"), "", () => { back.remove(); openReport({ source: "user", target_user: p.id }); }));
  }
  btns.appendChild(mkBtn(_t("Закрыть"), "", () => back.remove()));
  d.appendChild(btns); back.appendChild(d); document.body.appendChild(back);
  back.addEventListener("click", e => { if (e.target === back) back.remove(); });
}
document.addEventListener("click", e => {
  const t = e.target && e.target.closest && e.target.closest("[data-uid-card]");
  if (t) { e.stopPropagation(); openUserCard(t.dataset.uidCard); }
});
setInterval(() => { try { if (profile) bannerClass(document.querySelector("#profile .pf-banner"), profile.banner || null); } catch (e) {} }, 1500);


/* ---------- V35: огонь ударного режима (как в Duolingo, фиолетово-синий) ---------- */
let flameN = 0;
function flameTier(n){ return n >= 365 ? 3 : n >= 165 ? 2 : n >= 30 ? 1 : 0; }
function flameSVG(n, big){
  const NS = "http://www.w3.org/2000/svg", id = "fl" + (++flameN), tier = flameTier(n);
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 64 80"); svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "flame flame-t" + tier + (big ? " flame-big" : "") + (n <= 0 ? " flame-off" : ""));
  const defs = document.createElementNS(NS, "defs");
  const g1 = document.createElementNS(NS, "linearGradient"); g1.setAttribute("id", id + "a"); g1.setAttribute("x1", "0"); g1.setAttribute("y1", "1"); g1.setAttribute("x2", "0"); g1.setAttribute("y2", "0");
  [["0", "#3b82f6"], ["0.55", "#8b5cf6"], ["1", "#d946ef"]].forEach(([o, c]) => { const s = document.createElementNS(NS, "stop"); s.setAttribute("offset", o); s.setAttribute("stop-color", c); g1.appendChild(s); });
  const g2 = document.createElementNS(NS, "linearGradient"); g2.setAttribute("id", id + "b"); g2.setAttribute("x1", "0"); g2.setAttribute("y1", "1"); g2.setAttribute("x2", "0"); g2.setAttribute("y2", "0");
  [["0", "#a5f3fc"], ["1", "#c4b5fd"]].forEach(([o, c]) => { const s = document.createElementNS(NS, "stop"); s.setAttribute("offset", o); s.setAttribute("stop-color", c); g2.appendChild(s); });
  defs.append(g1, g2); svg.appendChild(defs);
  const outer = document.createElementNS(NS, "path"); outer.setAttribute("class", "fl-outer");
  outer.setAttribute("d", "M32 2C36 16 52 24 52 46c0 17-9 30-20 30S12 63 12 46c0-10 5-17 10-22 0 8 3 13 8 15-3-13 0-26 2-37z"); outer.setAttribute("fill", "url(#" + id + "a)");
  const inner = document.createElementNS(NS, "path"); inner.setAttribute("class", "fl-inner");
  inner.setAttribute("d", "M32 34c3 7 11 11 11 22 0 9-5 15-11 15s-11-6-11-15c0-5 2-9 5-11 0 4 2 6 4 7-1-7 0-12 2-18z"); inner.setAttribute("fill", "url(#" + id + "b)");
  svg.append(outer, inner);
  if (tier >= 3) for (let i = 0; i < 4; i++) { const c = document.createElementNS(NS, "circle"); c.setAttribute("class", "fl-spark fl-spark" + i); c.setAttribute("cx", String(18 + i * 9)); c.setAttribute("cy", "20"); c.setAttribute("r", "2"); c.setAttribute("fill", "#c4b5fd"); svg.appendChild(c); }
  return svg;
}
function streakChip(){
  let c = $("topStreak");
  if (!c) {
    const coins = $("topCoins"); if (!coins) return null;
    c = document.createElement("div"); c.id = "topStreak"; c.className = "streak-chip"; c.setAttribute("role", "button"); c.tabIndex = 0; c.title = _t("Ударный режим");
    c.addEventListener("click", () => go("wallet"));
    coins.parentNode.insertBefore(c, coins);
  }
  return c;
}
function renderStreakUi(){
  const n = streakData ? Number(streakData.streak) || 0 : 0;
  const c = streakChip();
  if (c) { c.replaceChildren(flameSVG(n), Object.assign(document.createElement("strong"), { textContent: String(n) })); c.classList.toggle("hidden", !session); }
  const big = $("streakFlame");
  const num = $("streakNum");
  if (num && !big) { const holder = num.parentNode; const f = document.createElement("div"); f.id = "streakFlame"; f.className = "streak-big"; holder.insertBefore(f, holder.firstChild); }
  const bf = $("streakFlame");
  if (bf) {
    const tier = flameTier(n);
    const next = n < 30 ? 30 : n < 165 ? 165 : n < 365 ? 365 : null;
    const cap = document.createElement("small"); cap.textContent = next ? _t("До нового огня: ") + (next - n) + " " + _t("дн.") : _t("Максимальный огонь! 🔥");
    bf.replaceChildren(flameSVG(n, true), cap);
    bf.dataset.tier = String(tier);
  }
}
async function refreshStreak(){
  if (!sb || !session) return;
  try { const r = await sb.rpc("my_streak"); if (r && !r.error) { streakData = Array.isArray(r.data) ? r.data[0] : r.data; renderStreakUi(); } } catch (e) {}
}
function celebrateStreak(n){
  if (document.body.classList.contains("pref-calm")) return;
  const d = document.createElement("div"); d.className = "streak-party";
  const f = flameSVG(n, true);
  const t = document.createElement("strong"); t.textContent = String(n);
  const s = document.createElement("span"); s.textContent = [30, 165, 365].includes(n) ? _t("Новый огонь! Серия ") + n + " " + _t("дн.") : _t("Серия продолжается!");
  d.append(f, t, s); document.body.appendChild(d);
  d.addEventListener("click", () => d.remove());
  setTimeout(() => d.classList.add("out"), 2200); setTimeout(() => d.remove(), 2700);
}
setInterval(() => { try { if (session && !$("topStreak")) refreshStreak(); else if (!session && $("topStreak")) $("topStreak").classList.add("hidden"); } catch (e) {} }, 5000);


