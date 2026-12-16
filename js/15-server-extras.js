/* ---------- V43: статистика сервера, приветствие и правила, каталог ботов, слэш-команды ---------- */
const rulesOk = new Set();
async function srvRulesCheck(){
  if (!curServer || !sb) return;
  renderSrvWelcome();
  if (!curServer.require_rules || !curServer.rules || curServer.role !== "member" || rulesOk.has(curServer.id)) return;
  const { data } = await sb.from("server_rules_accept").select("server_id").eq("server_id", curServer.id).maybeSingle();
  if (data) { rulesOk.add(curServer.id); return; }
  if ($("rulesGate")) return;
  const s = curServer;
  const back = document.createElement("div"); back.className = "pdlg-back"; back.id = "rulesGate";
  const d = document.createElement("div"); d.className = "pdlg";
  const h = document.createElement("strong"); h.textContent = "📜 " + _t("Правила сервера «") + s.name + "»";
  const r = document.createElement("div"); r.className = "rules-text"; r.textContent = s.rules;
  const ok = mkBtn(_t("Принимаю правила"), "primary", async () => { const { error } = await sb.rpc("accept_server_rules", { p_server: s.id }); if (error) return toast(friendlyError(error)); rulesOk.add(s.id); back.remove(); });
  const no = mkBtn(_t("Позже"), "", () => back.remove());
  const hint = document.createElement("small"); hint.className = "hint"; hint.textContent = _t("Писать на сервере можно после принятия правил.");
  d.append(h, r, hint, ok, no); back.appendChild(d); document.body.appendChild(back);
}
function renderSrvWelcome(){
  const area = $("srvMessages"); if (!area || !curServer) return;
  let w = $("srvWelcome");
  if (!w) { w = document.createElement("div"); w.id = "srvWelcome"; w.className = "srv-welcome"; area.parentNode.insertBefore(w, area); }
  w.replaceChildren();
  w.classList.toggle("hidden", !curServer.welcome && !curServer.rules);
  if (curServer.welcome) { const t = document.createElement("span"); t.textContent = "👋 " + curServer.welcome; w.appendChild(t); }
  if (curServer.rules) { const b = mkBtn("📜 " + _t("Правила"), "small", () => { const back = document.createElement("div"); back.className = "pdlg-back"; const d = document.createElement("div"); d.className = "pdlg"; const r = document.createElement("div"); r.className = "rules-text"; r.textContent = curServer.rules; d.append(Object.assign(document.createElement("strong"), { textContent: "📜 " + _t("Правила") }), r, mkBtn(_t("Закрыть"), "", () => back.remove())); back.appendChild(d); document.body.appendChild(back); back.addEventListener("click", e => { if (e.target === back) back.remove(); }); }); w.appendChild(b); }
}
let rulesFor = null;
setInterval(() => { try { if (session && currentPage() === "server" && curServer && rulesFor !== curServer.id) { rulesFor = curServer.id; srvRulesCheck(); } else if (currentPage() !== "server") rulesFor = null; } catch (e) {} }, 1300);
function srvInfoDialog(){
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("form"); d.className = "pdlg"; d.noValidate = true;
  const h = document.createElement("strong"); h.textContent = "👋 " + _t("Приветствие и правила");
  const w = document.createElement("textarea"); w.maxLength = 300; w.placeholder = _t("Приветствие для новичков"); w.value = curServer.welcome || "";
  const r = document.createElement("textarea"); r.maxLength = 1500; r.placeholder = _t("Правила сервера (по пунктам)"); r.value = curServer.rules || ""; r.rows = 6;
  const l = document.createElement("label"); l.className = "vr-opt"; const c = document.createElement("input"); c.type = "checkbox"; c.checked = !!curServer.require_rules; const sp = document.createElement("span"); sp.textContent = _t("Новички должны принять правила, прежде чем писать"); l.append(c, sp);
  const msg = document.createElement("div"); msg.className = "msg";
  const row = document.createElement("div"); row.className = "btns";
  const ok = document.createElement("button"); ok.type = "submit"; ok.className = "btn primary"; ok.textContent = _t("Сохранить");
  row.append(ok, mkBtn(_t("Отмена"), "", () => back.remove()));
  d.append(h, w, r, l, msg, row); back.appendChild(d); document.body.appendChild(back);
  d.addEventListener("submit", async e => {
    e.preventDefault();
    const { error } = await sb.rpc("set_server_info", { p_server: curServer.id, p_welcome: w.value, p_rules: r.value, p_require: c.checked });
    if (error) return say(msg, friendlyError(error));
    curServer.welcome = w.value.trim() || null; curServer.rules = r.value.trim() || null; curServer.require_rules = c.checked && !!curServer.rules;
    const f = myServers.find(x => x.id === curServer.id); if (f) Object.assign(f, { welcome: curServer.welcome, rules: curServer.rules, require_rules: curServer.require_rules });
    back.remove(); renderSrvWelcome();
  });
}
async function srvStatsDialog(){
  const { data, error } = await sb.rpc("server_stats", { p_server: curServer.id });
  if (error) return say($("srvMsg"), friendlyError(error));
  const st = data || {};
  await fetchAuthors((st.top || []).map(x => x.u));
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("div"); d.className = "pdlg stats-dlg";
  const h = document.createElement("strong"); h.textContent = "📊 " + _t("Статистика сервера");
  const kpi = document.createElement("div"); kpi.className = "kpis";
  [[_t("Участников"), st.members], [_t("Новых за 14 дней"), st.joined14], [_t("Сообщений за 7 дней"), st.msgs7]].forEach(([k, v]) => { const c = document.createElement("div"); c.className = "kpi"; c.append(Object.assign(document.createElement("strong"), { textContent: String(v || 0) }), Object.assign(document.createElement("small"), { textContent: k })); kpi.appendChild(c); });
  const mx = Math.max(1, ...(st.days || []).map(x => x.n));
  const bars = document.createElement("div"); bars.className = "bars";
  (st.days || []).forEach(x => { const b = document.createElement("div"); b.className = "bar"; b.title = x.d + ": " + x.n; const i = document.createElement("i"); i.style.height = Math.round(x.n / mx * 100) + "%"; const l = document.createElement("small"); l.textContent = String(x.d).slice(8, 10); b.append(i, l); bars.appendChild(b); });
  const hmx = Math.max(1, ...(st.hours || []).map(x => x.n)); const hm = new Map((st.hours || []).map(x => [x.h, x.n]));
  const heat = document.createElement("div"); heat.className = "heat";
  for (let i = 0; i < 24; i++) { const c = document.createElement("span"); const n = hm.get(i) || 0; c.style.opacity = String(0.15 + 0.85 * n / hmx); c.title = i + ":00 — " + n; c.textContent = String(i); heat.appendChild(c); }
  const top = document.createElement("div"); top.className = "lb-list";
  (st.top || []).forEach((x, i) => { const r = document.createElement("div"); r.className = "lb-row"; r.append(Object.assign(document.createElement("span"), { className: "lb-n", textContent: String(i + 1) }), Object.assign(document.createElement("span"), { className: "lb-name", textContent: authorName(x.u) }), Object.assign(document.createElement("strong"), { textContent: String(x.n) })); top.appendChild(r); });
  const sec = t => Object.assign(document.createElement("small"), { className: "q-title", textContent: t });
  d.append(h, kpi, sec(_t("Сообщения по дням (UTC)")), bars, sec(_t("Активность по часам (UTC, 7 дней)")), heat, sec(_t("Самые активные за неделю")), top, mkBtn(_t("Закрыть"), "", () => back.remove()));
  back.appendChild(d); document.body.appendChild(back); back.addEventListener("click", e => { if (e.target === back) back.remove(); });
}
function serverToolsButtons(bar){
  if (!isSrvAdmin() || !curServer) return;
  bar.appendChild(mkBtn("📊 " + _t("Статистика"), "", srvStatsDialog));
  bar.appendChild(mkBtn("👋 " + _t("Приветствие и правила"), "", srvInfoDialog));
}
/* каталог ботов */
async function loadBotCatalog(){
  const box = $("botCatalog"); if (!box || !sb || !session) return;
  const [b, c] = await Promise.all([sb.from("bots").select("id,owner_id,name,description,is_public").eq("is_public", true).order("created_at").limit(40), sb.from("bot_commands").select("bot_id,name").limit(500)]);
  await fetchAuthors((b.data || []).map(x => x.owner_id));
  box.replaceChildren();
  const adminSrv = myServers.filter(s => s.role === "owner" || s.role === "admin");
  (b.data || []).forEach(bot => {
    const row = document.createElement("div"); row.className = "srv-row cat-row";
    const ic = document.createElement("span"); ic.className = "cat-ic"; ic.textContent = "🤖";
    const who = document.createElement("div"); who.className = "who";
    const n = document.createElement("strong"); n.textContent = bot.name;
    const cmds = (c.data || []).filter(x => x.bot_id === bot.id).map(x => "/" + x.name).slice(0, 8).join(" ");
    const d = document.createElement("span"); d.textContent = (bot.description ? bot.description + " · " : "") + _t("автор: ") + authorName(bot.owner_id) + (cmds ? " · " + cmds : "");
    who.append(n, d);
    const add = mkBtn(_t("Добавить на сервер"), "primary", () => {
      if (!adminSrv.length) return toast(_t("Нужен сервер, где ты владелец или админ."));
      openPop(add, adminSrv.map(s => ({ label: s.name, value: s.id })), async sid => { const { error } = await sb.rpc("add_bot_to_server", { p_server: sid, p_bot_name: bot.name }); toast(error ? friendlyError(error) : _t("Бот добавлен ✓")); });
    });
    row.append(ic, who, add); box.appendChild(row);
  });
  if (!(b.data || []).length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("В каталоге пока нет ботов. Открой своего бота кнопкой ниже!"); box.appendChild(p); }
  const mine = $("botCatalogMine"); mine.replaceChildren();
  myBots.forEach(bot => {
    const pub = !!(b.data || []).find(x => x.id === bot.id);
    const btn = mkBtn((pub ? "☑ " : "☐ ") + bot.name + " — " + _t("в каталоге"), "", async () => { const { error } = await sb.from("bots").update({ is_public: !pub }).eq("id", bot.id); if (error) return toast(friendlyError(error)); loadBotCatalog(); });
    mine.appendChild(btn);
  });
}
function initBotCatalog(){
  const list = $("botList"); if (!list || $("botCatalog")) return;
  const h = document.createElement("h2"); h.className = "section-title"; h.textContent = _t("Каталог ботов");
  const box = document.createElement("div"); box.id = "botCatalog"; box.className = "people";
  const mine = document.createElement("div"); mine.id = "botCatalogMine"; mine.className = "btns";
  list.parentNode.append(h, box, mine);
}
/* слэш-команды */
const cmdCache = new Map();
async function srvCommands(){
  if (!curServer) return [];
  const c = cmdCache.get(curServer.id); if (c && Date.now() - c.t < 60000) return c.v;
  const bs = await sb.from("bot_servers").select("bot_id").eq("server_id", curServer.id);
  const ids = (bs.data || []).map(x => x.bot_id);
  const cm = ids.length ? await sb.from("bot_commands").select("bot_id,name,response").in("bot_id", ids).order("name") : { data: [] };
  const v = cm.data || []; cmdCache.set(curServer.id, { t: Date.now(), v }); return v;
}
let slashT = null;
function initSlash(){
  const i = $("srvInput"); if (!i || i.dataset.slash) return; i.dataset.slash = "1";
  i.addEventListener("input", () => {
    clearTimeout(slashT);
    const v = i.value; if (!/^\/[a-z0-9_]*$/i.test(v)) return;
    slashT = setTimeout(async () => {
      const list = (await srvCommands()).filter(c => ("/" + c.name).startsWith(v.toLowerCase())).slice(0, 10);
      if (!list.length || i.value !== v) return;
      openPop(i, list.map(c => ({ label: "/" + c.name + " — " + String(c.response || "").slice(0, 40), value: "/" + c.name + " " })), x => { i.value = x; i.focus(); });
    }, 150);
  });
}


/* ---------- V44: приглашения, рефералы, ссылки на серверы ---------- */
function siteBase(){ return location.href.split("#")[0]; }
async function copyText(t){ try { await navigator.clipboard.writeText(t); toast(_t("Скопировано ✓")); } catch (e) { prompt(_t("Скопируй ссылку:"), t); } }
(function parseInviteHash(){
  const h = location.hash.slice(1);
  try {
    let m = /^ref=([A-Za-z0-9_]{3,24})$/.exec(h);
    if (m) { localStorage.setItem("ps_ref", m[1]); history.replaceState(null, "", "#register"); }
    m = /^join=([A-Za-z0-9]{8})$/.exec(h);
    if (m) { sessionStorage.setItem("ps_join", m[1].toLowerCase()); history.replaceState(null, "", "#servers"); }
  } catch (e) {}
})();
let inviteBusy = false, refTried = null;
async function processInvites(){
  if (!sb || !session || !profile || inviteBusy) return;
  inviteBusy = true;
  try {
    let ref = null; try { ref = localStorage.getItem("ps_ref"); } catch (e) {}
    const u = session.user, meta = u && u.user_metadata;
    if (!ref && meta && meta.ref && refTried !== u.id && Date.now() - new Date(u.created_at).getTime() < 3 * 86400000) ref = meta.ref;
    if (ref) refTried = u.id;
    if (ref) { try { localStorage.removeItem("ps_ref"); } catch (e) {} const { data } = await sb.rpc("set_referrer", { p_username: ref }); if (data === true) toast("🤝 " + _t("Ты пришёл по приглашению ") + ref + _t(". Набери 3 уровень — вы оба получите монеты!")); }
    let code = null; try { code = sessionStorage.getItem("ps_join"); } catch (e) {}
    if (code) {
      try { sessionStorage.removeItem("ps_join"); } catch (e) {}
      const { data } = await sb.rpc("server_preview", { p_code: code });
      const s = Array.isArray(data) ? data[0] : data;
      if (!s) return toast(_t("Приглашение не найдено или устарело."));
      if (s.is_member) return openServer(Number(s.id));
      const back = document.createElement("div"); back.className = "pdlg-back";
      const d = document.createElement("div"); d.className = "pdlg invite-dlg";
      const ic = document.createElement("div"); ic.className = "cat-ic big"; ic.textContent = s.name.charAt(0).toUpperCase();
      const n = document.createElement("strong"); n.textContent = _t("Приглашение на сервер «") + s.name + "»";
      const ds = document.createElement("small"); ds.textContent = (s.description ? s.description + " · " : "") + s.members + " " + _t("участников");
      const row = document.createElement("div"); row.className = "btns";
      row.append(mkBtn(_t("Вступить"), "primary", async () => { const j = await sb.rpc("join_server", { p_code: code }); if (j.error) return toast(friendlyError(j.error)); back.remove(); await loadServers(); openServer(Number(j.data)); }), mkBtn(_t("Не сейчас"), "", () => back.remove()));
      d.append(ic, n, ds, row); back.appendChild(d); document.body.appendChild(back);
    }
  } finally { inviteBusy = false; }
}
setInterval(() => { try { processInvites(); } catch (e) {} }, 2000);
/* «Пригласи друга» на странице наград */
async function loadReferrals(){
  const box = $("refBox"); if (!box || !profile) return;
  const link = siteBase() + "#ref=" + profile.username;
  box.replaceChildren();
  const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Друг регистрируется по твоей ссылке и набирает 3 уровень — ты получаешь 200 🪙, он 100 🪙.");
  const row = document.createElement("div"); row.className = "ref-row";
  const i = document.createElement("input"); i.readOnly = true; i.value = link;
  row.append(i, mkBtn("🔗 " + _t("Копировать"), "primary", () => copyText(link)));
  box.append(p, row);
  const { data } = await sb.rpc("my_referrals");
  const list = document.createElement("div"); list.className = "lb-list";
  (data || []).forEach(r => { const x = document.createElement("div"); x.className = "lb-row"; x.append(Object.assign(document.createElement("span"), { className: "lb-name", textContent: (r.display_name || r.username) }), Object.assign(document.createElement("small"), { textContent: _t("Ур.") + " " + r.level + (r.rewarded ? " · ✓" : r.ready ? " · 🎁" : "") })); list.appendChild(x); });
  if (!(data || []).length) { const e = document.createElement("small"); e.className = "hint"; e.textContent = _t("Пока никого не пригласил."); list.appendChild(e); }
  box.appendChild(list);
  if ((data || []).some(r => r.ready && !r.rewarded)) box.appendChild(mkBtn("🎁 " + _t("Забрать награды"), "primary", async () => { const { data: n, error } = await sb.rpc("claim_referrals"); if (error) return toast(friendlyError(error)); if (n) rewardPop(n * 200); refreshTopBal(); loadReferrals(); }));
}


/* ---------- V45: история, поиск по всей истории, свой цвет, «Слушает» ---------- */
function feedQuery(feed){
  const me = myId();
  if (feed === "chat") return sb.from("messages").select("id,user_id,content,created_at,reply_to,edited_at");
  if (feed === "dm") return sb.from("direct_messages").select("id,sender,recipient,content,created_at,reply_to,edited_at").or("and(sender.eq." + me + ",recipient.eq." + dmPeer + "),and(sender.eq." + dmPeer + ",recipient.eq." + me + ")");
  if (feed === "srv") return sb.from("server_messages").select("id,channel_id,user_id,content,created_at,reply_to,edited_at,bot_id").eq("channel_id", curChannel.id);
  return null;
}
async function loadOlder(feed){
  const arr = feed === "chat" ? chatMessages : feed === "dm" ? dmMessages : srvMessages;
  if (!arr.length || (feed === "dm" && !dmPeer) || (feed === "srv" && !curChannel)) return;
  const q = feedQuery(feed); if (!q) return;
  const { data, error } = await q.lt("created_at", arr[0].created_at).order("created_at", { ascending: false }).limit(50);
  if (error) return toast(friendlyError(error));
  const older = (data || []).reverse();
  if (!older.length) return toast(_t("Это самое начало переписки."));
  await fetchAuthors(older.map(m => m.user_id || m.sender).filter(Boolean));
  const area = $(feed === "chat" ? "chatMessages" : feed === "dm" ? "dmMessages" : "srvMessages"), h0 = area.scrollHeight;
  if (feed === "chat") { chatMessages = older.concat(chatMessages); renderChatArea(false); }
  else if (feed === "dm") { dmMessages = older.concat(dmMessages); renderDmArea(false); }
  else { srvMessages = older.concat(srvMessages); renderSrvMessages(false); }
  area.scrollTop = area.scrollHeight - h0;
}
async function searchHistory(feed, q){
  q = String(q || "").replace(/[%_\\]/g, " ").trim();
  if (q.length < 2) return toast(_t("Введи хотя бы 2 символа."));
  const base = feedQuery(feed); if (!base) return;
  const { data, error } = await base.ilike("content", "%" + q + "%").order("created_at", { ascending: false }).limit(40);
  if (error) return toast(friendlyError(error));
  await fetchAuthors((data || []).map(m => m.user_id || m.sender).filter(Boolean));
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("div"); d.className = "pdlg thread-dlg";
  const h = document.createElement("strong"); h.textContent = "🔍 «" + q + "» — " + (data || []).length + " " + _t("найдено");
  const list = document.createElement("div"); list.className = "modlog-list";
  (data || []).forEach(m => { const r = document.createElement("div"); r.className = "modlog-row"; r.append(Object.assign(document.createElement("small"), { textContent: authorName(m.user_id || m.sender) + " · " + new Date(m.created_at).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" }) }), Object.assign(document.createElement("span"), { textContent: plainContent(m.content) })); list.appendChild(r); });
  if (!(data || []).length) list.appendChild(Object.assign(document.createElement("p"), { className: "hint", textContent: _t("Ничего не найдено.") }));
  d.append(h, list, mkBtn(_t("Закрыть"), "", () => back.remove())); back.appendChild(d); document.body.appendChild(back);
  back.addEventListener("click", e => { if (e.target === back) back.remove(); });
}
function initHistoryTools(){
  [["chatSearch", "chat"], ["dmSearch", "dm"], ["srvSearch", "srv"]].forEach(([id, feed]) => {
    const bar = $(id); if (!bar || bar.dataset.v45) return; bar.dataset.v45 = "1";
    const inp = bar.querySelector("input");
    const all = document.createElement("button"); all.type = "button"; all.className = "feed-tool-btn hidden"; all.textContent = _t("Во всей истории");
    all.addEventListener("click", () => searchHistory(feed, inp.value));
    inp.addEventListener("input", () => all.classList.toggle("hidden", inp.value.trim().length < 2));
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); searchHistory(feed, inp.value); } });
    const older = document.createElement("button"); older.type = "button"; older.className = "feed-tool-btn"; older.textContent = "⬆ " + _t("Раньше"); older.title = _t("Загрузить более старые сообщения");
    older.addEventListener("click", () => loadOlder(feed));
    bar.append(all, older);
  });
}
setInterval(() => { try { if (session) initHistoryTools(); } catch (e) {} }, 3000);
/* свой цвет акцента */
function hexMix(hex, t){ const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; const f = c => Math.round(t >= 0 ? c + (255 - c) * t : c * (1 + t)); return "#" + [f(r), f(g), f(b)].map(x => Math.max(0, Math.min(255, x)).toString(16).padStart(2, "0")).join(""); }
function applyAccent(){
  const st = document.documentElement.style, a = prefs.accent;
  const keys = ["--accent", "--accent-hi", "--btn-grad", "--act-grad", "--glow1", "--tabon", "--nick", "--linkc"];
  if (!a || !/^#[0-9a-f]{6}$/i.test(a)) { keys.forEach(k => st.removeProperty(k)); return; }
  st.setProperty("--accent", a); st.setProperty("--accent-hi", hexMix(a, 0.3)); st.setProperty("--nick", hexMix(a, 0.35)); st.setProperty("--linkc", hexMix(a, 0.35));
  st.setProperty("--btn-grad", "linear-gradient(135deg," + hexMix(a, 0.15) + "," + hexMix(a, -0.3) + ")");
  st.setProperty("--act-grad", "linear-gradient(90deg," + hexMix(a, -0.2) + "cc," + hexMix(a, -0.55) + "99)");
  st.setProperty("--glow1", a + "66"); st.setProperty("--tabon", hexMix(a, -0.6));
}
function initAccentSetting(){
  const panel = document.querySelector('#settings .set-panel[data-tab="look"]'); if (!panel || $("accentRow")) return;
  const row = document.createElement("div"); row.id = "accentRow"; row.className = "set-row";
  const l = document.createElement("div"); l.append(Object.assign(document.createElement("strong"), { textContent: _t("Цвет акцента") }), Object.assign(document.createElement("small"), { textContent: _t("Кнопки, подсветка и ссылки в твоём цвете.") }));
  const box = document.createElement("div"); box.className = "accent-pick";
  ["#7c3aed", "#2563eb", "#0891b2", "#16a34a", "#ea580c", "#dc2626", "#db2777", "#ca8a04"].forEach(c => { const b = document.createElement("button"); b.type = "button"; b.className = "acc-dot"; b.style.background = c; b.title = c; b.addEventListener("click", () => { prefs.accent = c === "#7c3aed" ? null : c; savePrefs(); applyAccent(); }); box.appendChild(b); });
  const ci = document.createElement("input"); ci.type = "color"; ci.value = prefs.accent || "#7c3aed"; ci.className = "role-color"; ci.addEventListener("input", () => { prefs.accent = ci.value; savePrefs(); applyAccent(); });
  box.appendChild(ci); row.append(l, box); panel.appendChild(row);
}
/* «Слушает музыку» */
function initListening(){
  const panel = $("gamesSetPanel"); if (!panel || $("listenInput")) return;
  const h = document.createElement("h2"); h.className = "section-title"; h.textContent = "🎵 " + _t("Слушает");
  const i = document.createElement("input"); i.id = "listenInput"; i.maxLength = 60; i.placeholder = _t("Например: Imagine Dragons — Believer"); i.autocomplete = "off"; i.value = (profile && profile.listening) || "";
  const b = mkBtn(_t("Сохранить"), "primary", () => saveGamesProfile({ listening: i.value.trim() || null }));
  const anchor = $("gamesInput"); if (anchor && anchor.nextSibling) panel.insertBefore(h, anchor.nextSibling.nextSibling || null);
  else panel.appendChild(h);
  h.insertAdjacentElement("afterend", i); i.insertAdjacentElement("afterend", b);
}

/* совместный просмотр: клипы из ленты, YouTube, видео по ссылке, свой файл */
let wp = null; // текущий плеер {key, kind, el, yt}
function ytId(u){ const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/.exec(String(u || "")); return m ? m[1] : (/^[A-Za-z0-9_-]{11}$/.test(String(u || "").trim()) ? String(u).trim() : null); }
let ytReady = null;
function loadYT(){
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (ytReady) return ytReady;
  ytReady = new Promise((res, rej) => {
    window.onYouTubeIframeAPIReady = () => res();
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; s.onerror = () => { ytReady = null; rej(new Error("yt")); }; document.head.appendChild(s);
  });
  return ytReady;
}
function wpTime(){ try { return !wp ? 0 : wp.yt ? wp.yt.getCurrentTime() : wp.el.currentTime; } catch (e) { return 0; } }
function wpPlay(){ try { if (wp.yt) wp.yt.playVideo(); else wp.el.play().catch(() => {}); } catch (e) {} }
function wpPause(){ try { if (wp.yt) wp.yt.pauseVideo(); else wp.el.pause(); } catch (e) {} }
function wpSeek(t){ try { if (wp.yt) wp.yt.seekTo(t, true); else wp.el.currentTime = t; } catch (e) {} }
async function vrPickWatch(){
  const items = [{ label: "▶️ " + _t("YouTube по ссылке"), value: "yt" }, { label: "🎞 " + _t("Видео/фильм по прямой ссылке (mp4, webm)"), value: "url" }, { label: "📁 " + _t("Свой файл (у каждого — свой файл)"), value: "file" }, { label: "🎬 " + _t("Клип из ленты"), value: "feed" }];
  openPop($("vrExtra"), items, async v => {
    if (v === "yt") { const u = prompt(_t("Вставь ссылку на YouTube-видео")); const id = ytId(u); if (!id) return u && say($("vrMsg"), _t("Не похоже на ссылку YouTube.")); return vrWatchStart("yt:" + id); }
    if (v === "url") { const u = (prompt(_t("Прямая ссылка на видео (https://…mp4)")) || "").trim(); if (!/^https:\/\/\S+$/i.test(u)) return u && say($("vrMsg"), _t("Нужна ссылка, начинающаяся с https://")); return vrWatchStart("url:" + u); }
    if (v === "file") { const f = await pickLocalVideo(); if (f) { vrWatchStart("file:" + f.name, f); } return; }
    const { data } = await sb.from("posts").select("content,media_path").eq("media_kind", "video").order("created_at", { ascending: false }).limit(15);
    if (!(data || []).length) return say($("vrMsg"), _t("В ленте пока нет видео-клипов."));
    setTimeout(() => openPop($("vrExtra"), data.map(p => ({ label: "🎬 " + plainContent(p.content).slice(0, 40), value: p.media_path })), path => vrWatchStart("feed:" + path)), 0);
  });
}
function pickLocalVideo(){
  return new Promise(res => { const f = document.createElement("input"); f.type = "file"; f.accept = "video/*"; f.onchange = () => res(f.files && f.files[0] || null); f.click(); });
}
function vrWatchStart(key, file){ vrWatchSend({ act: "open", path: key, t: 0 }); vrWatchOpen(key, 0, true, file); }
function vrWatchSend(x){ if (vr && vr.ch) vr.ch.send({ type: "broadcast", event: "watch", payload: Object.assign({ by: myId() }, x) }); }
function vrWatchClose(){ try { if (wp && wp.timer) clearInterval(wp.timer); if (wp && wp.yt) wp.yt.destroy(); } catch (e) {} if (wp && wp.blobUrl) URL.revokeObjectURL(wp.blobUrl); wp = null; const b = $("vrWatch"); if (b) { b.classList.add("hidden"); b.replaceChildren(); } }
async function vrWatchOpen(key, t, playing, file){
  const box = $("vrWatch"); if (!box) return;
  vrWatchClose(); box.classList.remove("hidden");
  const kind = key.split(":")[0], val = key.slice(kind.length + 1);
  const head = document.createElement("div"); head.className = "grp-head";
  const title = document.createElement("small"); title.textContent = "🍿 " + (kind === "yt" ? "YouTube" : kind === "file" ? _t("Файл: ") + val : kind === "url" ? _t("Видео по ссылке") : _t("Клип из ленты"));
  head.append(title, mkBtn(_t("Закрыть просмотр"), "", () => { vrWatchSend({ act: "close" }); vrWatchClose(); }));
  box.appendChild(head);
  const emit = act => { if (Date.now() < vrWatchSuppress) return; vrWatchSend({ act, path: key, t: wpTime() }); };
  if (kind === "yt") {
    const holder = document.createElement("div"); holder.className = "yt-holder"; const inner = document.createElement("div"); holder.appendChild(inner); box.appendChild(holder);
    try { await loadYT(); } catch (e) { return box.appendChild(Object.assign(document.createElement("p"), { className: "hint", textContent: _t("YouTube не загрузился. Проверь интернет или открой сайт по https.") })); }
    wp = { key, kind };
    let lastT = 0;
    wp.yt = new YT.Player(inner, { videoId: val, playerVars: { start: Math.floor(t || 0), playsinline: 1, rel: 0 },
      events: {
        onReady: () => { wpSeek(t || 0); if (playing) wpPlay(); },
        onStateChange: e => { if (e.data === 1) emit("play"); else if (e.data === 2) emit("pause"); }
      } });
    wp.timer = setInterval(() => { const now = wpTime(); if (Math.abs(now - lastT) > 2.5 && wp && wp.yt && wp.yt.getPlayerState && wp.yt.getPlayerState() === 1) emit("seek"); lastT = now; }, 1000);
    return;
  }
  const v = document.createElement("video"); v.controls = true; v.playsInline = true; v.id = "vrWatchVideo";
  wp = { key, kind, el: v };
  if (kind === "feed") { const u = await signedUrl("feed-media", val); if (!u) return; v.src = u; }
  else if (kind === "url") v.src = val;
  else if (kind === "file") {
    if (!file) {
      const b = mkBtn("📁 " + _t("Выбрать у себя файл «") + val + "»", "primary", async () => { const f = await pickLocalVideo(); if (f) { b.remove(); wp.blobUrl = URL.createObjectURL(f); v.src = wp.blobUrl; } });
      box.appendChild(Object.assign(document.createElement("small"), { className: "hint", textContent: _t("Друг включил свой файл. Открой такой же у себя — просмотр синхронизируется.") }));
      box.appendChild(b);
    } else { wp.blobUrl = URL.createObjectURL(file); v.src = wp.blobUrl; }
  }
  box.appendChild(v);
  v.addEventListener("loadedmetadata", () => { v.currentTime = t || 0; if (playing) v.play().catch(() => {}); }, { once: true });
  v.addEventListener("play", () => emit("play")); v.addEventListener("pause", () => emit("pause")); v.addEventListener("seeked", () => emit("seek"));
  v.addEventListener("error", () => { if (kind === "url") say($("vrMsg"), _t("Это видео не открывается по ссылке. Нужна прямая ссылка на файл mp4/webm.")); });
}
function vrOnWatch(p){
  if (!vr || !vr.joined || !p || p.by === myId()) return;
  if (p.act === "open") { vrWatchOpen(p.path, p.t || 0, false); toast("🍿 " + authorName(p.by) + " " + _t("включил(а) совместный просмотр")); return; }
  if (p.act === "close") { vrWatchClose(); return; }
  if (!wp || wp.key !== p.path) { if (p.path) vrWatchOpen(p.path, p.t, p.act === "play"); return; }
  vrWatchSuppress = Date.now() + 900;
  if (Math.abs(wpTime() - (p.t || 0)) > 1) wpSeek(p.t || 0);
  if (p.act === "play") wpPlay(); else if (p.act === "pause") wpPause();
}

loadPrefs(); applyPrefs(); setupSettings(); initV21(); initMicSetting(); initSlash(); initGamesTab(); initLinksSetting(); initPostMedia(); initProfileClips(); initNotifySetting(); initPwa(); initMfaSetting(); initCalls();
