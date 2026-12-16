/* ---------- V21: панель, композер, магазин, настройки, профиль ---------- */
const NEWS = [
  { ic: "📣", t: "V21: новый интерфейс", d: "Новый дизайн, боты и языки!", date: "2026-12-06" },
  { ic: "🔥", t: "Ударный режим", d: "Забирай награду каждый день и копи заморозки.", date: "2026-12-05" },
  { ic: "🪙", t: "Магазин PixelCoins", d: "Покупай значки, цвета ников и Premium!", date: "2026-11-30" }
];
let dashServersAsked = false;
function renderNews(){
  const l = $("newsList");
  l.replaceChildren();
  NEWS.forEach(n => {
    const row = document.createElement("div"); row.className = "news-row"; row.dataset.icon = n.ic;
    const box = document.createElement("div"); box.className = "news-box";
    const t = document.createElement("strong"); t.textContent = _t(n.t);
    const d = document.createElement("span"); d.textContent = _t(n.d);
    box.append(t, d);
    const dt = document.createElement("time"); dt.textContent = new Date(n.date).toLocaleDateString(LOCALE, { dateStyle: "short" });
    row.append(box, dt);
    l.appendChild(row);
  });
}
function renderPopular(){
  const l = $("popServers");
  if (!l) return;
  const draw = (list, pub) => {
    l.replaceChildren();
    if (!list.length) {
      const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Ты пока не состоишь ни в одном сервере.");
      const b = mkBtn(_t("Создать сервер"), "primary", () => { go("servers"); const cb = $("createBox"); if (cb) cb.classList.remove("hidden"); });
      l.append(p, b); return;
    }
    list.slice(0, 3).forEach(s => {
      const row = document.createElement("div"); row.className = "pop-row"; row.dataset.i = s.name.charAt(0).toUpperCase();
      const box = document.createElement("div"); box.className = "pop-box";
      const n = document.createElement("strong"); n.textContent = s.name;
      const m = document.createElement("small"); m.textContent = "● " + (pub ? s.members : srvCounts(s).total) + " " + _t("участников");
      box.append(n, m);
      const mine = pub ? s.is_member : true;
      row.append(box, mkBtn(mine ? _t("Открыть") : _t("Вступить"), "primary", async () => {
        if (mine) return openServer(Number(s.id));
        const r = await sb.rpc("join_server", { p_code: s.invite_code }); if (r.error) return;
        await loadServers(); openServer(Number(r.data));
      }));
      l.appendChild(row);
    });
  };
  draw(myServers.slice().sort((a, b) => srvCounts(b).total - srvCounts(a).total), false);
  if (sb && session) sb.rpc("public_servers", { p_q: null }).then(r => { if (r && !r.error && r.data && r.data.length) draw(r.data, true); }).catch(() => {});
}
function loadDashboard(){
  renderNews(); renderPopular();
  if (session && sb && !myServers.length && !dashServersAsked) { dashServersAsked = true; loadServers(); }
}
let pfExtra = { posts: 0, friends: 0, at: 0 };
const ACH = [
  { ic: "👋", t: "Добро пожаловать", ok: () => true },
  { ic: "📝", t: "Первый пост", ok: () => pfExtra.posts > 0 },
  { ic: "🤝", t: "Первый друг", ok: () => pfExtra.friends > 0 },
  { ic: "🏰", t: "Житель сервера", ok: () => myServers.length > 0 },
  { ic: "🔥", t: "Серия 7 дней", ok: () => !!(streakData && streakData.best_streak >= 7) },
  { ic: "👑", t: "Premium", ok: () => premiumActive(profile) },
  { ic: "💰", t: "Богач: 1000+ монет", ok: () => !!(walletData && Number(walletData.balance) >= 1000) }
];
async function loadProfileExtras(){
  if (!sb || !session || Date.now() - pfExtra.at < 20000) return;
  pfExtra.at = Date.now();
  try {
    const [p, f] = await Promise.all([
      sb.from("posts").select("id", { count: "exact", head: true }).eq("user_id", myId()),
      sb.from("friendships").select("id", { count: "exact", head: true }).eq("status", "accepted")
    ]);
    pfExtra.posts = (p && p.count) || 0; pfExtra.friends = (f && f.count) || 0;
  } catch (e) { /* статистика не критична */ }
  if (!walletData) { try { await loadWallet(); } catch (e) { /* нет кошелька */ } }
  renderProfileExtras();
}
function renderProfileExtras(){
  if (!profile) return;
  $("pfPosts").textContent = String(pfExtra.posts); $("pfFriends").textContent = String(pfExtra.friends); $("pfServers").textContent = String(myServers.length);
  $("pfPremium").classList.toggle("hidden", !premiumActive(profile));
  renderGamesInProfile();
  renderMyLevel(); renderCollection();
  const g = $("pfAch"); g.replaceChildren();
  ACH.forEach(a => {
    const on = !!a.ok();
    const el = document.createElement("div"); el.className = "ach" + (on ? " on" : ""); el.dataset.icon = a.ic;
    const n = document.createElement("strong"); n.textContent = _t(a.t);
    const s2 = document.createElement("small"); s2.textContent = on ? _t("Получено") : _t("Не получено");
    el.append(n, s2); g.appendChild(el);
  });
  const rows = [
    [_t("Монеты"), walletData ? String(Number(walletData.balance)) : $("topBal").textContent],
    [_t("Ударный режим"), streakData ? String(streakData.streak) : "—"],
    [_t("Лучшая серия"), streakData ? String(streakData.best_streak) : "—"],
    [_t("Постов"), String(pfExtra.posts)], [_t("Друзей"), String(pfExtra.friends)], [_t("Серверов"), String(myServers.length)]
  ];
  const st = $("pfStats"); st.replaceChildren();
  rows.forEach(([k, v]) => {
    const row = document.createElement("div"); row.className = "person";
    const who = document.createElement("div"); who.className = "who";
    const nm = document.createElement("strong"); nm.textContent = k; who.appendChild(nm);
    const val = document.createElement("div"); val.className = "btns"; val.textContent = v;
    row.append(who, val); st.appendChild(row);
  });
}
function markSettingsCards(){
  document.querySelectorAll("#settings .lang-card").forEach(b => b.classList.toggle("on", b.dataset.lang === LANG));
  document.querySelectorAll("#settings .theme-card").forEach(b => b.classList.toggle("on", b.dataset.themePick === prefs.theme));
}
function showSetTab(tab){
  if (tab === "games" && typeof fillGamesTab === "function") { fillGamesTab(); fillLinksSetting(); }
  if (tab === "account" && typeof mfaRefresh === "function") mfaRefresh();
  document.querySelectorAll("#settings .set-panel").forEach(p => p.classList.toggle("on", p.dataset.tab === tab));
  document.querySelectorAll("#settings .st").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
}
const EMOJIS = ["😀","😂","😍","😎","🤔","😢","😡","👍","👎","🙏","🔥","💜","🎮","🕹️","👾","🏆","⭐","🎉","👀","💯","✨","🚀","🍕","🎧","😴","🤝","👋","💀","🤯","🥳"];
function insertAtCursor(input, txt){
  const a = typeof input.selectionStart === "number" ? input.selectionStart : input.value.length;
  const b = typeof input.selectionEnd === "number" ? input.selectionEnd : a;
  input.value = input.value.slice(0, a) + txt + input.value.slice(b);
  const pos = a + txt.length;
  if (input.setSelectionRange) input.setSelectionRange(pos, pos);
  input.focus();
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
let popEl = null;
function closePop(){ if (popEl) popEl.classList.add("hidden"); }
function openPop(anchor, items, onPick, cls){
  if (!popEl) { popEl = document.createElement("div"); popEl.className = "pop hidden"; document.body.appendChild(popEl); }
  popEl.replaceChildren();
  popEl.className = "pop" + (cls ? " " + cls : "");
  items.forEach(it => {
    const b = document.createElement("button"); b.type = "button"; b.className = "pop-item"; b.textContent = it.label;
    b.addEventListener("click", () => { closePop(); onPick(it.value); });
    popEl.appendChild(b);
  });
  const r = anchor.getBoundingClientRect();
  popEl.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 280)) + "px";
  popEl.style.bottom = (window.innerHeight - r.top + 8) + "px";
}
function decorateComposer(formId, inputId){
  const form = $(formId), input = $(inputId);
  if (!form || !input || form.dataset.deco) return;
  form.dataset.deco = "1";
  const mk = (cls, title, html, fn) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "cmp-btn " + cls; b.title = title; b.setAttribute("aria-label", title);
    if (html.charAt(0) === "<") b.innerHTML = html; else b.textContent = html;
    b.addEventListener("click", e => { e.stopPropagation(); fn(b); }); form.appendChild(b); return b;
  };
  mk("cmp-plus", _t("Ещё"), "+", b => {
    const items = [{ label: "🖼 " + _t("Картинка / GIF"), value: "img" }];
    if (formId !== "dmForm" && formId !== "grpForm") items.push({ label: "📊 " + _t("Опрос"), value: "poll" });
    if (formId === "dmForm" || formId === "grpForm") { items.push({ label: "❌⭕ " + _t("Крестики-нолики"), value: "ttt" }); items.push({ label: "✊ " + _t("Камень, ножницы, бумага"), value: "rps" }); }
    if (formId === "srvForm" && isSrvAdmin()) items.push({ label: "🧠 " + _t("Викторина"), value: "quiz" });
    if (formId === "srvForm") items.push({ label: "🏆 " + _t("Топ викторины"), value: "quiztop" });
    items.push({ label: "@ " + _t("Упомянуть игрока"), value: "mention" });
    openPop(b, items, v => {
      if (v === "img") return pickImage(formId, inputId);
      if (v === "ttt" || v === "rps") return startGame(v, formId, inputId);
      if (v === "quiz") return startQuiz();
      if (v === "quiztop") return showQuizTop();
      if (v === "poll") return openPollDialog(formId, inputId, formId === "srvForm" && curServer ? curServer.id : null);
      setTimeout(() => {
        const ids = Array.from(onlineIds).filter(id => authorCache.get(id) && authorCache.get(id).username);
        if (!ids.length) { openPop(b, [{ label: _t("Никого нет онлайн."), value: "" }], () => {}); return; }
        openPop(b, ids.slice(0, 12).map(id => ({ label: authorName(id), value: "@" + authorCache.get(id).username + " " })), x => insertAtCursor(input, x));
      }, 0);
    });
  });
  mk("cmp-emoji", _t("Эмодзи"), '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9.5h.01M15 9.5h.01"/></svg>', b => {
    const se = formId === "srvForm" ? srvEmojis.map(e => ({ label: ":" + e.name + ":", value: ":" + e.name + ": " })) : [];
    openPop(b, se.concat(EMOJIS.map(e => ({ label: e, value: e }))), v => insertAtCursor(input, v), se.length ? "" : "emoji");
  });
  mk("cmp-mic", _t("Записать голосовое"), "🎤", b => toggleRecord(b, formId, inputId));
  mk("cmp-gift", _t("Подарить монеты"), '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M7.5 8a2.5 2.5 0 1 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 1 1 0 5"/></svg>', () => go("wallet"));
}
document.addEventListener("click", closePop);
document.addEventListener("keydown", e => { if (e.key === "Escape") closePop(); });
function initV21(){
  const body = document.body;
  try { if (localStorage.getItem("ps_nav") === "1" && body && body.classList) body.classList.add("nav-collapsed"); } catch (e) {}
  $("navCollapse").addEventListener("click", () => {
    if (!body || !body.classList) return;
    const on = body.classList.toggle("nav-collapsed");
    try { localStorage.setItem("ps_nav", on ? "1" : "0"); } catch (e) {}
  });
  $("userPanel").addEventListener("click", () => go("profile"));
  const goPrem = () => { shopFilter = "premium"; go("shop"); applyShopFilter(); };
  $("navPromoBtn").addEventListener("click", goPrem);
  $("promoBtn").addEventListener("click", goPrem);
  $("bannerMore").addEventListener("click", () => go("dev"));
  $("popAll").addEventListener("click", () => go("servers"));
  $("chatMembersBtn").addEventListener("click", () => { if (body && body.classList) body.classList.toggle("hide-online"); });
  $("chatSettingsBtn").addEventListener("click", () => go("settings"));
  $("shopTabs").addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("button[data-f]");
    if (b) { shopFilter = b.dataset.f; applyShopFilter(); }
  });
  $("shopTopup").addEventListener("click", () => go("wallet"));
  $("srvCreateBtn").addEventListener("click", () => $("createBox").classList.toggle("hidden"));
  $("srvMore").addEventListener("click", () => { serversAll = !serversAll; renderServers(); });
  $("botCreateBtn").addEventListener("click", () => $("botForm").classList.toggle("hidden"));
  $("pfEditBtn").addEventListener("click", () => $("pfEdit").classList.toggle("hidden"));
  $("pfTabs").addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("button[data-p]");
    if (!b) return;
    document.querySelectorAll("#pfTabs button").forEach(x => x.classList.toggle("on", x === b));
    document.querySelectorAll("#profileIn .pf-panel").forEach(p => p.classList.toggle("on", p.dataset.p === b.dataset.p));
  });
  $("settings").addEventListener("click", e => {
    const t = e.target; if (!t.closest) return;
    const st = t.closest(".st");
    if (st) { if (st.dataset.go) go(st.dataset.go); else showSetTab(st.dataset.tab); return; }
    const lc = t.closest(".lang-card");
    if (lc) { setLang(lc.dataset.lang); return; }
    const th = t.closest(".theme-card");
    if (th) { prefs.theme = th.dataset.themePick; savePrefs(); applyPrefs(); markSettingsCards(); }
  });
  decorateComposer("chatForm", "chatInput"); decorateComposer("dmForm", "dmInput"); decorateComposer("srvForm", "srvInput");
  renderNews();
}

