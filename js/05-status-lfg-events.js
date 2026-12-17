/* ---------- V26: статус, «Играет в …», игровой профиль ---------- */
let presenceMeta = new Map();
const ST_LABEL = () => ({ online: _t("В сети"), away: _t("Отошёл"), dnd: _t("Не беспокоить"), invisible: _t("Невидимка") });
const ST_DOT = { online: "🟢", away: "🌙", dnd: "⛔", invisible: "⚫" };
function presenceBody(){ const p = profile || {}; return { at: new Date().toISOString(), st: p.status || "online", pl: p.playing || null, ls: p.listening || null }; }
async function pushPresence(){
  if (!presenceCh) return;
  const hide = mySettings.show_online === false || (profile && profile.status === "invisible");
  try { if (hide) await presenceCh.untrack(); else await presenceCh.track(presenceBody()); } catch (e) {}
}
function statusLine(id){
  const m = presenceMeta.get(id) || {};
  const st = ST_LABEL()[m.st] || _t("В сети");
  return (ST_DOT[m.st] || "🟢") + " " + st + (m.pl ? " · 🎮 " + m.pl : "") + (m.ls ? " · 🎵 " + m.ls : "");
}
function myGames(){ return String((profile && profile.games) || "").split(",").map(x => x.trim()).filter(Boolean).slice(0, 8); }
function initGamesTab(){
  const tabs = document.querySelector("#settings .set-tabs"), body = document.querySelector("#settings .set-body");
  if (!tabs || !body || $("gamesSetPanel")) return;
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "st hidden"; btn.dataset.auth = "in"; btn.dataset.tab = "games"; btn.textContent = _t("Игры и статус");
  tabs.insertBefore(btn, tabs.children[3] || null);
  btn.addEventListener("click", () => showSetTab("games"));
  const panel = document.createElement("div"); panel.className = "set-panel"; panel.dataset.tab = "games"; panel.id = "gamesSetPanel";
  const h = document.createElement("h2"); h.className = "section-title"; h.textContent = _t("Статус");
  const cards = document.createElement("div"); cards.className = "st-cards"; cards.id = "stCards";
  ["online", "away", "dnd", "invisible"].forEach(k => {
    const c = document.createElement("button"); c.type = "button"; c.className = "st-card"; c.dataset.st = k;
    c.textContent = ST_DOT[k] + " " + ST_LABEL()[k];
    c.addEventListener("click", () => saveGamesProfile({ status: k }));
    cards.appendChild(c);
  });
  const h2 = document.createElement("h2"); h2.className = "section-title"; h2.textContent = _t("Играет в …");
  const pl = document.createElement("input"); pl.id = "playingInput"; pl.maxLength = 40; pl.placeholder = _t("Например: Minecraft"); pl.autocomplete = "off";
  const sv = document.createElement("button"); sv.type = "button"; sv.className = "btn primary"; sv.textContent = _t("Сохранить");
  const msg = document.createElement("div"); msg.id = "gamesMsg"; msg.className = "msg"; msg.setAttribute("aria-live", "polite");
  sv.addEventListener("click", () => saveGamesProfile({ playing: pl.value.trim() || null }));
  panel.append(h, cards, h2, pl, sv, msg);
  body.appendChild(panel);
  fillGamesTab();
}
function fillGamesTab(){
  if (!profile || !$("gamesSetPanel")) return;
  $("playingInput").value = profile.playing || "";
  document.querySelectorAll("#stCards .st-card").forEach(c => c.classList.toggle("on", c.dataset.st === (profile.status || "online")));
}
async function saveGamesProfile(patch){
  const msg = $("gamesMsg");
  if (!sb || !session || !profile) return;
  const { error } = await sb.from("profiles").update(patch).eq("id", myId());
  if (error) return say(msg, friendlyError(error));
  Object.assign(profile, patch);
  say(msg, _t("Сохранено ✓"), "ok");
  fillGamesTab(); pushPresence(); updateNav(); if (typeof renderOnlineList === "function") renderOnlineList();
  if ($("profile").classList.contains("active")) renderProfileExtras();
}
function renderGamesInProfile(){
  let box = $("pfGames");
  if (!box) { const tabs = $("pfTabs"); if (!tabs) return; box = document.createElement("div"); box.id = "pfGames"; box.className = "pf-games"; tabs.parentNode.insertBefore(box, tabs); }
  box.replaceChildren();
  if (profile && profile.playing) { const p = document.createElement("div"); p.className = "pf-playing"; p.textContent = "🎮 " + _t("Играет в") + " " + profile.playing; box.appendChild(p); }
  myGames().forEach(g => { const c = document.createElement("span"); c.className = "pf-game"; c.textContent = g; box.appendChild(c); });
}


/* ---------- V27: поиск тиммейтов (LFG) и события серверов ---------- */
function timeLeft(iso){
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return _t("истекло");
  const m = Math.round(ms / 60000); if (m < 60) return m + " " + _t("мин");
  return Math.round(m / 60) + " " + _t("ч");
}
let lfgGameFilter = "";
async function loadLfg(){
  const list = $("lfgList"); if (!list || !sb || !session) return;
  const { data, error } = await sb.from("lfg_posts").select("id,user_id,game,message,rank,slots,closed,created_at,expires_at").order("created_at", { ascending: false }).limit(60);
  if (error) return say($("lfgMsg"), friendlyError(error));
  const rows = (data || []).filter(r => !r.closed && new Date(r.expires_at) > new Date() || r.user_id === myId());
  await fetchAuthors(rows.map(r => r.user_id));
  const mineIds = rows.filter(r => r.user_id === myId()).map(r => r.id);
  let resp = [], myResp = new Set();
  if (rows.length) {
    const rs = await sb.from("lfg_responses").select("id,post_id,user_id").in("post_id", rows.map(r => r.id));
    resp = (rs.data || []);
    await fetchAuthors(resp.map(x => x.user_id));
    resp.filter(x => x.user_id === myId()).forEach(x => myResp.add(x.post_id));
  }
  const reps = await fetchRep([...new Set(rows.map(r => r.user_id).concat(resp.map(x => x.user_id)))].filter(id => id !== myId()));
  list.replaceChildren();
  const f = lfgGameFilter.trim().toLowerCase();
  const shown = rows.filter(r => !f || r.game.toLowerCase().includes(f));
  if (!shown.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Пока нет объявлений. Создай первое!"); list.appendChild(p); }
  shown.forEach(r => {
    const mine = r.user_id === myId(), dead = r.closed || new Date(r.expires_at) <= new Date();
    const card = document.createElement("div"); card.className = "lfg-card" + (dead ? " dead" : "");
    const top = document.createElement("div"); top.className = "lfg-top";
    const g = document.createElement("strong"); g.className = "lfg-game"; g.textContent = "🎮 " + r.game;
    const meta = document.createElement("span"); meta.className = "lfg-meta";
    meta.textContent = (r.rank ? r.rank + " · " : "") + resp.filter(x => x.post_id === r.id).length + "/" + r.slots + " " + _t("мест") + " · " + (dead ? _t("закрыто") : timeLeft(r.expires_at));
    top.append(g, meta);
    const msg = document.createElement("p"); msg.className = "lfg-msg"; msg.textContent = r.message;
    const rs = resp.filter(x => x.post_id === r.id), full = rs.length >= r.slots;
    const person = (id, extra) => {
      const row = document.createElement("div"); row.className = "lfg-member";
      const name = document.createElement("button"); name.type = "button"; name.className = "link-btn"; name.dataset.uidCard = id;
      name.textContent = (id === myId() ? _t("Ты") : (badgeOf(id) ? badgeOf(id) + " " : "") + authorName(id)) + (isOnline(id) ? " · 🟢" : "");
      row.appendChild(name);
      if (id !== myId()) row.appendChild(repLine(reps.get(id), loadLfg));
      if (extra) row.appendChild(extra);
      return row;
    };
    const who = document.createElement("div"); who.className = "lfg-who";
    who.appendChild(person(r.user_id));
    rs.forEach(x => who.appendChild(person(x.user_id, mine ? mkBtn(_t("Убрать"), "", () => lfgLeave(x.id)) : null)));
    if (full && !dead) { const done = document.createElement("p"); done.className = "msg ok"; done.textContent = _t("Лобби собрано"); who.appendChild(done); }
    const btns = document.createElement("div"); btns.className = "btns";
    if (mine) {
      if (!dead) btns.appendChild(mkBtn(_t("Закрыть"), "", () => lfgClose(r.id)));
      btns.appendChild(mkBtn(_t("Удалить"), "danger", () => lfgDelete(r.id)));
    } else if (!dead) {
      if (myResp.has(r.id)) btns.appendChild(mkBtn(_t("Выйти из лобби"), "", () => lfgLeave(rs.find(x => x.user_id === myId()).id)));
      else if (!full) btns.appendChild(mkBtn(_t("Вступить"), "primary", () => lfgRespond(r.id)));
      btns.appendChild(mkBtn(_t("В друзья"), "", () => sendRequest(r.user_id)));
    }
    card.append(top, msg, who, btns);
    list.appendChild(card);
  });
}
async function lfgRespond(id){
  const { error } = await sb.from("lfg_responses").insert({ post_id: id });
  if (error && error.code !== "23505") return say($("lfgMsg"), friendlyError(error));
  say($("lfgMsg"), _t("Ты в лобби."), "ok"); loadLfg();
}
async function lfgLeave(id){ const { error } = await sb.from("lfg_responses").delete().eq("id", id); if (error) return say($("lfgMsg"), friendlyError(error)); loadLfg(); }
async function lfgClose(id){ const { error } = await sb.from("lfg_posts").update({ closed: true }).eq("id", id); if (error) return say($("lfgMsg"), friendlyError(error)); loadLfg(); }
async function lfgDelete(id){ const { error } = await sb.from("lfg_posts").delete().eq("id", id); if (error) return say($("lfgMsg"), friendlyError(error)); loadLfg(); }
function initLfg(){
  const form = $("lfgForm"); if (!form || form.dataset.on) return; form.dataset.on = "1";
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const game = $("lfgGame").value.trim(), message = $("lfgText").value.trim(), rank = $("lfgRank").value.trim(), slots = Number($("lfgSlots").value) || 1;
    if (!game || !message) return say($("lfgMsg"), _t("Укажи игру и текст объявления."));
    const row = { game, message, slots: Math.min(9, Math.max(1, slots)) }; if (rank) row.rank = rank;
    const { error } = await sb.from("lfg_posts").insert(row);
    if (error) return say($("lfgMsg"), friendlyError(error));
    $("lfgText").value = ""; say($("lfgMsg"), _t("Объявление опубликовано на 8 часов."), "ok"); loadLfg();
  });
  $("lfgFilter").addEventListener("input", () => { lfgGameFilter = $("lfgFilter").value; loadLfg(); });
  const mg = myGames(); if (mg.length && !$("lfgGame").value) $("lfgGame").value = mg[0];
}

/* События серверов */
let srvEvents = [], srvRsvp = [];
function evCard(){
  let c = $("srvEventsCard"); if (c) return c;
  const anchor = $("voiceRoomCard") || $("srvActions"); if (!anchor) return null;
  c = document.createElement("div"); c.id = "srvEventsCard"; c.className = "vr-card hidden";
  const h = document.createElement("strong"); h.className = "vr-title"; h.textContent = "🏆 " + _t("События");
  const list = document.createElement("div"); list.id = "evList"; list.className = "ev-list";
  const form = document.createElement("form"); form.id = "evForm"; form.className = "ev-form hidden"; form.noValidate = true;
  const t = document.createElement("input"); t.id = "evTitle"; t.maxLength = 60; t.placeholder = _t("Название: турнир, катка, ивент"); t.autocomplete = "off";
  const d = document.createElement("input"); d.id = "evDesc"; d.maxLength = 200; d.placeholder = _t("Описание (необязательно)"); d.autocomplete = "off";
  const dt = document.createElement("input"); dt.id = "evWhen"; dt.type = "datetime-local";
  const b = document.createElement("button"); b.className = "btn primary"; b.type = "submit"; b.textContent = _t("Создать событие");
  form.append(t, d, dt, b);
  const msg = document.createElement("div"); msg.id = "evMsg"; msg.className = "msg"; msg.setAttribute("aria-live", "polite");
  c.append(h, list, form, msg);
  anchor.insertAdjacentElement("afterend", c);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const title = t.value.trim(), when = dt.value;
    if (title.length < 2 || !when) return say(msg, _t("Укажи название и время."));
    const { error } = await sb.from("server_events").insert({ server_id: curServer.id, title, description: d.value.trim() || null, starts_at: new Date(when).toISOString() });
    if (error) return say(msg, friendlyError(error));
    t.value = ""; d.value = ""; dt.value = ""; say(msg, _t("Событие создано ✓"), "ok"); loadEvents();
  });
  return c;
}
async function loadEvents(){
  const c = evCard(); if (!c || !curServer || !sb) return;
  const sid = curServer.id;
  const { data, error } = await sb.from("server_events").select("id,server_id,creator,title,description,starts_at").eq("server_id", sid).gt("starts_at", new Date(Date.now() - 3600e3).toISOString()).order("starts_at").limit(20);
  if (error || !curServer || curServer.id !== sid) return;
  srvEvents = data || [];
  const rs = srvEvents.length ? await sb.from("server_event_rsvp").select("event_id,user_id").in("event_id", srvEvents.map(e => e.id)) : { data: [] };
  srvRsvp = rs.data || [];
  renderEvents();
}
function renderEvents(){
  const c = evCard(); if (!c) return;
  c.classList.toggle("hidden", !(currentPage() === "server" && curServer));
  $("evForm").classList.toggle("hidden", !isSrvAdmin());
  const list = $("evList"); list.replaceChildren();
  if (!srvEvents.length) { const p = document.createElement("span"); p.className = "hint"; p.textContent = _t("Событий пока нет."); list.appendChild(p); }
  srvEvents.forEach(ev => {
    const row = document.createElement("div"); row.className = "ev-row";
    const info = document.createElement("div"); info.className = "ev-info";
    const t = document.createElement("strong"); t.textContent = ev.title;
    const when = document.createElement("small"); when.textContent = new Date(ev.starts_at).toLocaleString(LOCALE, { dateStyle: "medium", timeStyle: "short" });
    info.append(t, when);
    if (ev.description) { const p = document.createElement("small"); p.textContent = ev.description; info.appendChild(p); }
    const going = srvRsvp.filter(x => x.event_id === ev.id), me = going.some(x => x.user_id === myId());
    const btns = document.createElement("div"); btns.className = "btns";
    btns.appendChild(mkBtn(me ? _t("Не иду") : _t("Иду"), me ? "" : "primary", () => evRsvp(ev.id, me)));
    const cnt = document.createElement("small"); cnt.textContent = going.length + " " + _t("идут"); btns.appendChild(cnt);
    if (isSrvAdmin() || ev.creator === myId()) btns.appendChild(mkBtn(_t("Удалить"), "danger", () => evDelete(ev.id)));
    row.append(info, btns); list.appendChild(row);
  });
}
async function evRsvp(id, was){
  const r = was ? await sb.from("server_event_rsvp").delete().eq("event_id", id).eq("user_id", myId()) : await sb.from("server_event_rsvp").insert({ event_id: id });
  if (r.error) return say($("evMsg"), friendlyError(r.error));
  loadEvents();
}
async function evDelete(id){ const r = await sb.from("server_events").delete().eq("id", id); if (r.error) return say($("evMsg"), friendlyError(r.error)); loadEvents(); }
let evFor = null;
setInterval(() => { try { const on = currentPage() === "server" && curServer && session; if (on && evFor !== curServer.id) { evFor = curServer.id; loadEvents(); } else if (!on) { evFor = null; const c = $("srvEventsCard"); if (c) c.classList.add("hidden"); } } catch (e) {} }, 1300);


