/* ---------- Серверы и каналы ---------- */
const SRV_LIMIT = 100;
const ROLE_LABELS = { owner: _t("владелец"), admin: _t("админ"), member: _t("участник") };
let myServers = [];       // мои серверы вместе с моей ролью
let curServer = null;     // открытый сервер
let curChannel = null;    // открытый канал
let serverChannels = [];
let serverMembers = [];
let srvMessages = [];
let srvRt = null;         // Realtime-канал сообщений серверов
let srvSeen = {};         // когда я последний раз заходил на сервер (хранится только в этом браузере)
const srvUnread = new Set();

function seenKey(){ return "ps_srv_seen_" + myId(); }
function loadSeen(){
  try { srvSeen = JSON.parse(localStorage.getItem(seenKey()) || "{}") || {}; } catch (e) { srvSeen = {}; }
}
function saveSeen(){ try { localStorage.setItem(seenKey(), JSON.stringify(srvSeen)); } catch (e) { /* хранилище недоступно: просто не запоминаем */ } }
function markServerRead(id){
  srvSeen[id] = new Date().toISOString();
  saveSeen();
  srvUnread.delete(id);
  renderRail();
}
function renderRail(){
  const rail = $("rail");
  if (!rail) return;
  rail.classList.toggle("hidden", !session);
  rail.replaceChildren();
  if (!session) return;
  const onServer = currentPage() === "server";
  myServers.forEach(s => {
    const active = onServer && curServer && curServer.id === s.id;
    const b = mkBtn(s.name.charAt(0).toUpperCase(), "", () => openServer(s.id));
    b.className = "rail-btn" + (active ? " active" : "") + (srvUnread.has(s.id) ? " unread" : "");
    b.title = s.name + (srvUnread.has(s.id) ? _t(" — есть новые сообщения") : "");
    rail.appendChild(b);
  });
  const add = mkBtn("+", "", () => go("servers"));
  add.className = "rail-btn add";
  add.title = _t("Создать сервер или вступить");
  rail.appendChild(add);
}
async function loadServerUnread(){
  if (!sb || !session) return;
  loadSeen();
  let changed = false;
  myServers.forEach(s => { if (!srvSeen[s.id]) { srvSeen[s.id] = new Date().toISOString(); changed = true; } });
  if (changed) saveSeen();
  const { data, error } = await sb.from("server_messages")
    .select("server_id,user_id,created_at").order("created_at", { ascending: false }).limit(300);
  if (error || !session) return;
  srvUnread.clear();
  const me = myId();
  (data || []).forEach(m => {
    if (m.user_id !== me && srvSeen[m.server_id] && m.created_at > srvSeen[m.server_id]) srvUnread.add(m.server_id);
  });
  if (curServer && currentPage() === "server") srvUnread.delete(curServer.id);
  renderRail();
}
function noteServerMessage(m){
  if (!m || m.user_id === myId()) return;
  const viewing = curServer && curServer.id === m.server_id && $("server").classList.contains("active");
  if (viewing) { markServerRead(m.server_id); return; }
  srvUnread.add(m.server_id);
  renderRail();
}

function isSrvAdmin(){ return !!curServer && (curServer.role === "owner" || curServer.role === "admin"); }
function randomCode(){
  const cs = "abcdefghijklmnopqrstuvwxyz0123456789";
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return Array.from(a, x => cs[x % 36]).join("");
}

async function loadServers(){
  if (!sb || !session) return;
  const { data, error } = await sb.from("server_members")
    .select("role,servers(id,name,description,owner_id,invite_code,is_public,filter_profanity,block_links,welcome,rules,require_rules)").eq("user_id", myId());
  if (error) { say($("serversMsg"), friendlyError(error)); return; }
  myServers = (data || []).filter(r => r.servers).map(r => Object.assign({}, r.servers, { role: r.role }))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (curServer) { const f = myServers.find(s => s.id === curServer.id); if (f) curServer = f; }
  renderServers();
  renderRail();
  loadServerStats();
}
let serverMemberMap = new Map(), serversAll = false;
async function loadServerStats(){
  if (!sb || !session || !myServers.length) { serverMemberMap = new Map(); return; }
  try {
    const r = await sb.from("server_members").select("server_id,user_id").in("server_id", myServers.map(s => s.id));
    const m = new Map();
    ((r && r.data) || []).forEach(x => { if (!m.has(x.server_id)) m.set(x.server_id, []); m.get(x.server_id).push(x.user_id); });
    serverMemberMap = m;
  } catch (e) { /* счётчики не критичны */ }
  renderServers(); renderPopular();
}
function srvCounts(s){
  const ids = serverMemberMap.get(s.id) || [];
  return { total: ids.length, online: ids.filter(u => onlineIds.has(u)).length };
}
function renderServers(){
  const list = $("serversList");
  list.replaceChildren();
  if (!myServers.length) {
    const p = document.createElement("p");
    p.className = "hint"; p.textContent = _t("Ты пока не состоишь ни в одном сервере. Создай свой или вступи по коду.");
    list.appendChild(p);
    return;
  }
  const shown = serversAll ? myServers : myServers.slice(0, 6);
  shown.forEach(s => {
    const row = document.createElement("div");
    row.className = "person srv-row"; row.dataset.i = s.name.charAt(0).toUpperCase();
    const who = document.createElement("div");
    who.className = "who";
    const name = document.createElement("strong");
    name.textContent = s.name;
    const sub = document.createElement("span");
    sub.textContent = ROLE_LABELS[s.role] + (s.description ? " · " + s.description : "");
    const c = srvCounts(s);
    const line = document.createElement("small");
    line.className = "srv-line"; line.textContent = "● " + c.online + " " + _t("онлайн");
    who.append(name, sub, line);
    const btns = document.createElement("div");
    btns.className = "btns";
    btns.appendChild(mkBtn(_t("Открыть"), "primary", () => openServer(s.id)));
    const dots = mkBtn("···", "", () => {
      const done = () => { dots.textContent = "✓"; setTimeout(() => { dots.textContent = "···"; }, 1200); };
      try { navigator.clipboard.writeText(s.invite_code).then(done, () => {}); } catch (e) { /* без буфера */ }
    });
    dots.title = _t("Скопировать код приглашения"); dots.setAttribute("aria-label", _t("Скопировать код приглашения"));
    btns.appendChild(dots);
    row.append(who, btns);
    list.appendChild(row);
  });
  const more = $("srvMore");
  if (more) { more.classList.toggle("hidden", myServers.length <= 6); more.textContent = serversAll ? _t("Свернуть") : _t("Показать ещё ›"); }
}
function openServer(id){
  const s = myServers.find(x => x.id === id);
  if (!s) return;
  if (!curServer || curServer.id !== id) { curChannel = null; srvMessages = []; serverChannels = []; serverMembers = []; }
  curServer = s;
  markServerRead(s.id);
  go("server");
}

$("createServerForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("createServerMsg");
  run(e.target, msg, async () => {
    const name = $("serverName").value.trim(), description = $("serverDesc").value.trim();
    if (name.length < 3 || name.length > 32) return say(msg, _t("Название сервера — от 3 до 32 символов."));
    if (description.length > 120) return say(msg, _t("Описание — не длиннее 120 символов."));
    const { data, error } = await sb.from("servers").insert({ name, description }).select("id").single();
    if (error) throw error;
    $("serverName").value = ""; $("serverDesc").value = "";
    await loadServers();
    openServer(data.id);
  });
});
$("joinForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("joinMsg");
  run(e.target, msg, async () => {
    const code = $("joinCode").value.trim();
    if (!/^[A-Za-z0-9]{8}$/.test(code)) return say(msg, _t("Код приглашения — 8 символов: латиница и цифры."));
    const { data, error } = await sb.rpc("join_server", { p_code: code });
    if (error) throw error;
    $("joinCode").value = "";
    await loadServers();
    openServer(Number(data));
  });
});

async function loadServerData(){
  if (!sb || !session || !curServer) return;
  const sid = curServer.id;
  renderServerHead();
  const [ch, mm] = await Promise.all([
    sb.from("channels").select("id,name,topic,slowmode_sec,allowed_roles").eq("server_id", sid).order("name"),
    sb.from("server_members").select("user_id,role,joined_at").eq("server_id", sid).order("joined_at")
  ]);
  if (!curServer || curServer.id !== sid) return;
  if (ch.error || mm.error) { say($("srvMsg"), friendlyError(ch.error || mm.error)); return; }
  serverChannels = ch.data || [];
  serverMembers = mm.data || [];
  await fetchAuthors(serverMembers.map(m => m.user_id));
  if (!curServer || curServer.id !== sid) return;
  const me = serverMembers.find(m => m.user_id === myId());
  if (!me) { // выгнали или сервер удалили
    curServer = null; curChannel = null;
    say($("serversMsg"), _t("Ты больше не на этом сервере."));
    go("servers");
    return;
  }
  curServer.role = me.role;
  const keep = curChannel && serverChannels.find(c => c.id === curChannel.id);
  curChannel = keep || serverChannels.find(c => c.name === "general") || serverChannels[0] || null;
  say($("srvMsg"), "");
  renderServerHead();
  renderChannels();
  renderMembers();
  loadServerExtras();
  await loadChannelMessages();
}

function renderServerHead(){
  if (!curServer) return;
  $("srvTitle").textContent = curServer.name;
  $("srvDesc").textContent = curServer.description || "";
  $("srvInvite").textContent = curServer.invite_code;
  const tools = $("srvInviteTools");
  tools.replaceChildren();
  tools.appendChild(mkBtn("🔗 " + _t("Ссылка-приглашение"), "", () => copyText(siteBase() + "#join=" + curServer.invite_code)));
  if (isSrvAdmin()) tools.appendChild(mkBtn(_t("Новый код"), "", regenInvite));
  const act = $("srvActions");
  act.replaceChildren();
  act.appendChild(curServer.role === "owner" ? mkBtn(_t("Удалить сервер"), "danger", deleteServer) : mkBtn(_t("Покинуть сервер"), "danger", leaveServer));
  $("channelForm").classList.toggle("hidden", !isSrvAdmin());
}
async function regenInvite(){
  if (!curServer || !isSrvAdmin()) return;
  if (!confirm(_t("Старый код перестанет работать. Создать новый?"))) return;
  const code = randomCode();
  const { data, error } = await sb.from("servers").update({ invite_code: code }).eq("id", curServer.id).select("id");
  if (error) { say($("srvMsg"), friendlyError(error)); return; }
  if (!data || !data.length) { say($("srvMsg"), _t("Не удалось: нет прав.")); return; }
  curServer.invite_code = code;
  renderServerHead();
}
async function leaveServer(){
  if (!curServer || curServer.role === "owner") return;
  if (!confirm(_t("Выйти с сервера «") + curServer.name + "»?")) return;
  const { data, error } = await sb.from("server_members").delete().eq("server_id", curServer.id).eq("user_id", myId()).select("user_id");
  if (error) { say($("srvMsg"), friendlyError(error)); return; }
  if (!data || !data.length) { say($("srvMsg"), _t("Не удалось выйти.")); return; }
  curServer = null; curChannel = null;
  go("servers");
}
async function deleteServer(){
  if (!curServer || curServer.role !== "owner") return;
  if (!confirm(_t("Удалить сервер «") + curServer.name + _t("» со всеми каналами и сообщениями? Это нельзя отменить."))) return;
  const { data, error } = await sb.from("servers").delete().eq("id", curServer.id).select("id");
  if (error) { say($("srvMsg"), friendlyError(error)); return; }
  if (!data || !data.length) { say($("srvMsg"), _t("Не удалось удалить сервер.")); return; }
  curServer = null; curChannel = null;
  go("servers");
}

/* Каналы */
function renderChannels(){
  const list = $("channelList");
  list.replaceChildren();
  serverChannels.forEach(c => {
    list.appendChild(mkBtn((c.allowed_roles && c.allowed_roles.length ? "🔒 " : "# ") + c.name, curChannel && curChannel.id === c.id ? "primary" : "", () => selectChannel(c)));
  });
  const bar = $("channelAdminBar");
  bar.replaceChildren();
  if (isSrvAdmin() && curChannel) bar.appendChild(mkBtn(_t("Удалить этот канал"), "danger", deleteChannel));
  channelModTools(bar);
  channelAccessButton(bar);
  serverToolsButtons(bar);
}
function selectChannel(c){
  curChannel = c;
  renderChannels();
  loadChannelMessages();
}
$("channelForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("channelMsg");
  run(e.target, msg, async () => {
    if (!curServer || !isSrvAdmin()) return;
    const name = $("channelName").value.trim().toLowerCase(), topic = $("channelTopic").value.trim();
    if (!/^[a-z0-9-]{2,24}$/.test(name)) return say(msg, _t("Название канала: 2–24 символа, латиница, цифры и дефис."));
    if (topic.length > 100) return say(msg, _t("Тема — не длиннее 100 символов."));
    const { data, error } = await sb.from("channels").insert({ server_id: curServer.id, name, topic }).select("id,name,topic").single();
    if (error) throw error;
    $("channelName").value = ""; $("channelTopic").value = "";
    curChannel = data;
    await loadServerData();
  });
});
async function deleteChannel(){
  if (!curServer || !curChannel || !isSrvAdmin()) return;
  if (!confirm(_t("Удалить канал #") + curChannel.name + _t(" со всеми сообщениями?"))) return;
  const { data, error } = await sb.from("channels").delete().eq("id", curChannel.id).select("id");
  if (error) { say($("srvMsg"), friendlyError(error)); return; }
  if (!data || !data.length) { say($("srvMsg"), _t("Не удалось удалить канал.")); return; }
  curChannel = null;
  await loadServerData();
}

/* Сообщения канала */
async function loadChannelMessages(){
  const ch = curChannel;
  srvMessages = []; srvReactions = new Map(); pickerFor = null; editing = null; clearReply("srv");
  if (!typingSrv || !curServer || typingSrv.sid !== curServer.id) { openSrvTyping(); if (typingSrv) typingSrv.sid = curServer.id; } else typingSrv.clear();
  $("channelTitle").textContent = ch ? "# " + ch.name + (ch.topic ? " — " + ch.topic : "") : "";
  $("channelIdVal").textContent = ch ? String(ch.id) : "";
  $("channelIdRow").classList.toggle("hidden", !ch);
  if (!ch) { renderSrvMessages(true); return; }
  say($("srvChatStatus"), _t("Загружаю…"), "ok");
  const { data, error } = await sb.from("server_messages")
    .select("id,channel_id,user_id,content,created_at,reply_to,edited_at,bot_id").eq("channel_id", ch.id)
    .order("created_at", { ascending: false }).limit(SRV_LIMIT);
  if (!curChannel || curChannel.id !== ch.id) return;
  if (error) { say($("srvChatStatus"), _t("Не удалось загрузить сообщения.")); return; }
  srvMessages = (data || []).reverse();
  await fetchAuthors(srvMessages.map(m => m.user_id));
  await fetchBots(srvMessages.map(m => m.bot_id).filter(Boolean));
  await loadReactions("srv");
  if (!curChannel || curChannel.id !== ch.id) return;
  say($("srvChatStatus"), "");
  renderSrvMessages(true);
}
function renderSrvMessages(forceScroll){
  const area = $("srvMessages");
  const nearBottom = area.scrollHeight - area.scrollTop - area.clientHeight < 80;
  area.replaceChildren();
  if (!srvMessages.length) {
    const p = document.createElement("p");
    p.className = "chat-empty"; p.textContent = curChannel ? _t("Пока сообщений нет. Начни разговор!") : _t("Выбери канал.");
    area.appendChild(p);
    return;
  }
  const me = myId();
  srvMessages.forEach(m => {
    const mine = m.user_id === me && !m.bot_id;
    const item = document.createElement("article");
    item.className = "chat-message" + (mine ? " mine" : "");
    const head = document.createElement("div");
    head.className = "row";
    const author = document.createElement("strong");
    author.textContent = m.bot_id ? botName(m.bot_id) : authorName(m.user_id);
    item.dataset.i = author.textContent.charAt(0).toUpperCase();
    if (m.bot_id) {
      const tag = document.createElement("span");
      tag.className = "bot-tag"; tag.textContent = _t("БОТ");
      author.appendChild(tag);
    } else { if (badgeOf(m.user_id)) author.textContent = badgeOf(m.user_id) + " " + author.textContent; colorName(author, m.user_id); }
    const tools = document.createElement("span");
    tools.className = "msg-tools";
    tools.appendChild(replyButton("srv", m));
    if (mine) tools.appendChild(editButton("srv", m));
    if (!mine && !m.bot_id) tools.appendChild(reportLink(() => openReport({ source: "server", source_id: m.id, target_user: m.user_id, quote: m.content })));
    if (mine || isSrvAdmin()) {
      const del = document.createElement("button");
      del.type = "button"; del.className = "del"; del.textContent = _t("Удалить");
      del.addEventListener("click", () => deleteSrvMessage(m.id));
      tools.appendChild(del);
    }
    head.append(author, tools);
    const body = document.createElement("p");
    body.textContent = m.content;
    const time = document.createElement("time");
    time.textContent = new Date(m.created_at).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" }) + editedMark(m);
    const ref = replyRef(srvMessages, m);
    if (ref) item.append(head, ref, bodyOrEdit("srv", m, body), reactionBar("srv", m), time);
    else item.append(head, bodyOrEdit("srv", m, body), reactionBar("srv", m), time);
    finishMessage(area, item, m, m.bot_id ? "b" + m.bot_id : "u" + m.user_id);
  });
  if (forceScroll || nearBottom) area.scrollTop = area.scrollHeight;
}
async function sendSrvMessage(){
  const input = $("srvInput"), msg = $("srvChatMsg"), btn = $("srvSendBtn");
  if (btn.disabled) return;
  const text = input.value.trim();
  if (!sb || !session || !curChannel) return say(msg, _t("Выбери канал."));
  const mutedNow = activeMute();
  if (mutedNow) return say(msg, muteText(mutedNow));
  if (!text) return say(msg, _t("Напиши сообщение перед отправкой."));
  if (text.length > 500) return say(msg, _t("Сообщение — не длиннее 500 символов."));
  btn.disabled = true; say(msg, "");
  const ch = curChannel;
  try {
    const row = { channel_id: ch.id, content: text };
    if (srvReply) row.reply_to = srvReply.id;
    const { data, error } = await sb.from("server_messages").insert(row)
      .select("id,channel_id,user_id,content,created_at,reply_to,edited_at").single();
    if (error) throw error;
    input.value = "";
    clearReply("srv");
    if (curChannel && curChannel.id === ch.id && !srvMessages.some(x => x.id === data.id)) {
      srvMessages.push(data);
      srvMessages = srvMessages.slice(-SRV_LIMIT);
      renderSrvMessages(true);
    }
  } catch (err) { say(msg, friendlyError(err)); }
  finally { btn.disabled = false; }
}
async function deleteSrvMessage(id){
  if (!sb || !session) return;
  const { data, error } = await sb.from("server_messages").delete().eq("id", id).select("id");
  if (error) { say($("srvChatMsg"), friendlyError(error)); return; }
  if (!data || !data.length) { say($("srvChatMsg"), _t("Не удалось удалить сообщение.")); return; }
  srvMessages = dropMessage(srvMessages, id);
  srvReactions.delete(id);
  if (srvReply && srvReply.id === id) clearReply("srv");
  renderSrvMessages(false);
}
$("srvReplyCancel").addEventListener("click", () => clearReply("srv"));
$("srvForm").addEventListener("submit", e => { e.preventDefault(); sendSrvMessage(); });
$("srvInput").addEventListener("keydown", e => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendSrvMessage(); }
});

/* Участники */
function renderMembers(){
  const list = $("memberList");
  list.replaceChildren();
  const me = myId();
  serverMembers.forEach(m => {
    const btns = [];
    if (m.user_id !== me) {
      if (curServer.role === "owner" && m.role === "member") btns.push(mkBtn(_t("Сделать админом"), "", () => setMemberRole(m.user_id, "admin")));
      if (curServer.role === "owner" && m.role === "admin") btns.push(mkBtn(_t("Снять админа"), "", () => setMemberRole(m.user_id, "member")));
      const canKick = (curServer.role === "owner" && m.role !== "owner") || (curServer.role === "admin" && m.role === "member");
      memberRoleButton(m, btns);
      muteButtons(m, btns);
      if (canKick) btns.push(mkBtn(_t("Выгнать"), "danger", () => kickMember(m.user_id)));
      if (canKick) btns.push(mkBtn(_t("Забанить"), "danger", () => banMember(m.user_id)));
      if (curServer.role === "owner" && m.role !== "owner") btns.push(mkBtn(_t("Передать сервер"), "", () => transferServer(m.user_id)));
      btns.push(mkBtn(_t("Пожаловаться"), "", () => openReport({ source: "user", target_user: m.user_id })));
    }
    const rn = rolesOf(m.user_id).map(r => r.name).join(", ");
    const pr = personRow(m.user_id, btns, ROLE_LABELS[m.role] + (rn ? " · " + rn : "") + (m.user_id === me ? _t(" · это ты") : ""));
    const rc = roleColor(m.user_id); const pn = pr.querySelector && pr.querySelector(".who strong"); if (rc && pn && !pn.style.color) pn.style.color = rc;
    list.appendChild(pr);
  });
}
async function setMemberRole(userId, role){
  if (!curServer) return;
  const { data, error } = await sb.from("server_members").update({ role }).eq("server_id", curServer.id).eq("user_id", userId).select("user_id");
  if (error) { say($("srvMsg"), friendlyError(error)); return; }
  if (!data || !data.length) { say($("srvMsg"), _t("Не удалось изменить роль.")); return; }
  loadServerData();
}
async function kickMember(userId){
  if (!curServer) return;
  if (!confirm(_t("Выгнать ") + authorName(userId) + _t(" с сервера?"))) return;
  const { data, error } = await sb.from("server_members").delete().eq("server_id", curServer.id).eq("user_id", userId).select("user_id");
  if (error) { say($("srvMsg"), friendlyError(error)); return; }
  if (!data || !data.length) { say($("srvMsg"), _t("Не удалось выгнать участника.")); return; }
  loadServerData();
}

async function banMember(userId){
  if (!curServer) return;
  if (!confirm(_t("Забанить ") + authorName(userId) + _t(" на этом сервере? Он не сможет вернуться по коду."))) return;
  const { error } = await sb.rpc("ban_member", { p_server: curServer.id, p_user: userId });
  if (error) { say($("srvMsg"), friendlyError(error)); return; }
  loadServerData();
}
async function transferServer(userId){
  if (!curServer || curServer.role !== "owner") return;
  if (!confirm(_t("Передать сервер «") + curServer.name + _t("» игроку ") + authorName(userId) + _t("? Ты станешь админом."))) return;
  const { error } = await sb.rpc("transfer_server", { p_server: curServer.id, p_user: userId });
  if (error) { say($("srvMsg"), friendlyError(error)); return; }
  await loadServers();
  const fresh = myServers.find(x => x.id === curServer.id);
  if (fresh) curServer = fresh;
  loadServerData();
}

/* Боты и баны сервера */
const botCache = new Map();   // id бота -> { id, name, description, owner_id }
async function fetchBots(ids){
  const missing = [...new Set(ids)].filter(id => id != null && !botCache.has(id));
  if (!missing.length || !sb) return;
  const { data } = await sb.from("bots").select("id,owner_id,name,description").in("id", missing);
  (data || []).forEach(b => botCache.set(b.id, b));
}
const botName = id => { const b = botCache.get(id); return b ? b.name : _t("бот"); };
async function loadServerExtras(){
  if (!sb || !curServer) return;
  const sid = curServer.id, admin = isSrvAdmin();
  $("srvBotForm").classList.toggle("hidden", !admin);
  $("srvBansBox").classList.toggle("hidden", !admin);
  const [bs, bn] = await Promise.all([
    sb.from("bot_servers").select("bot_id").eq("server_id", sid),
    admin ? sb.from("server_bans").select("user_id,created_at").eq("server_id", sid) : Promise.resolve({ data: [] })
  ]);
  if (!curServer || curServer.id !== sid) return;
  const botRows = (bs && bs.data) || [], banRows = (bn && bn.data) || [];
  await Promise.all([fetchBots(botRows.map(r => r.bot_id)), fetchAuthors(banRows.map(r => r.user_id))]);
  if (!curServer || curServer.id !== sid) return;
  const bl = $("srvBotList");
  bl.replaceChildren();
  if (!botRows.length) {
    const p = document.createElement("p");
    p.className = "hint"; p.textContent = _t("Ботов нет.");
    bl.appendChild(p);
  }
  botRows.forEach(r => {
    const b = botCache.get(r.bot_id);
    const row = document.createElement("div");
    row.className = "person";
    const who = document.createElement("div");
    who.className = "who";
    const nm = document.createElement("strong");
    nm.textContent = "🤖 " + (b ? b.name : _t("бот"));
    const sub = document.createElement("span");
    sub.textContent = b && b.description ? b.description : "";
    who.append(nm, sub);
    const btns = document.createElement("div");
    btns.className = "btns";
    if (admin || (b && b.owner_id === myId())) btns.appendChild(mkBtn(_t("Убрать"), "danger", () => removeBotFromServer(r.bot_id)));
    row.append(who, btns);
    bl.appendChild(row);
  });
  const bw = $("srvBanList");
  bw.replaceChildren();
  banRows.forEach(r => bw.appendChild(personRow(r.user_id, [mkBtn(_t("Разбанить"), "", () => unbanMember(r.user_id))], _t("забанен"))));
}
async function removeBotFromServer(botId){
  if (!curServer) return;
  const { error } = await sb.rpc("remove_bot_from_server", { p_server: curServer.id, p_bot: botId });
  if (error) { say($("srvMsg"), friendlyError(error)); return; }
  loadServerExtras();
}
async function unbanMember(userId){
  if (!curServer) return;
  const { error } = await sb.rpc("unban_member", { p_server: curServer.id, p_user: userId });
  if (error) { say($("srvMsg"), friendlyError(error)); return; }
  loadServerExtras();
}
$("srvBotForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("srvBotMsg");
  run(e.target, msg, async () => {
    if (!curServer || !isSrvAdmin()) return;
    const name = $("srvBotName").value.trim();
    if (!USERNAME_RE.test(name)) return say(msg, _t("Имя бота: 3–24 символа, латиница, цифры и _."));
    const { error } = await sb.rpc("add_bot_to_server", { p_server: curServer.id, p_bot_name: name });
    if (error) throw error;
    $("srvBotName").value = "";
    say(msg, _t("Бот добавлен."), "ok");
    loadServerExtras();
  });
});

/* Realtime для сообщений серверов (видны только те, к которым есть доступ) */
function startServerRt(){
  if (!sb || !session || srvRt) return;
  srvRt = sb.channel("server-messages")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "server_messages" }, async payload => {
      const m = payload.new;
      noteServerMessage(m);
      if (!m || !curChannel || m.channel_id !== curChannel.id || srvMessages.some(x => x.id === m.id)) return;
      await fetchAuthors([m.user_id]);
      if (m.bot_id) await fetchBots([m.bot_id]);
      if (!curChannel || m.channel_id !== curChannel.id || srvMessages.some(x => x.id === m.id)) return;
      srvMessages.push(m);
      srvMessages = srvMessages.slice(-SRV_LIMIT);
      renderSrvMessages(false);
    })
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "server_messages" }, payload => {
      const id = payload.old && payload.old.id;
      if (id == null) return;
      srvMessages = dropMessage(srvMessages, id);
      srvReactions.delete(id);
      if (srvReply && srvReply.id === id) clearReply("srv");
      renderSrvMessages(false);
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "server_messages" }, payload => {
      const m = payload.new;
      if (!m || !srvMessages.some(x => x.id === m.id)) return;
      applyEdit("srv", m);
      if (!isEditing("srv", m.id)) renderSrvMessages(false);
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "server_message_reactions" }, payload => {
      const r = payload.new;
      if (!r || !srvMessages.some(x => x.id === r.message_id)) return;
      addReaction(srvReactions, r);
      renderSrvMessages(false);
    })
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "server_message_reactions" }, payload => {
      const r = payload.old;
      if (!r || r.message_id == null || !r.user_id || !r.emoji) return;
      removeReaction(srvReactions, r);
      renderSrvMessages(false);
    })
    .subscribe();
}
function stopServers(){
  if (srvRt && sb) sb.removeChannel(srvRt);
  srvRt = null; myServers = []; curServer = null; curChannel = null; serverChannels = []; serverMembers = []; srvMessages = [];
  srvUnread.clear(); srvSeen = {}; srvReactions = new Map(); clearReply("srv"); if (typingSrv) { typingSrv.close(); typingSrv = null; } renderRail();
}

/* Архив удалённых сообщений серверов (только владелец платформы) */
async function loadServerArchive(){
  const msg = $("archiveServerMsg"), list = $("archiveServerList");
  if (!sb || !session || staffRole !== "owner") return;
  const { data, error } = await sb.from("deleted_server_messages")
    .select("id,server_id,channel_id,user_id,content,created_at,deleted_at,deleted_by")
    .order("deleted_at", { ascending: false }).limit(200);
  if (error) { say(msg, friendlyError(error)); return; }
  const rows = data || [];
  await fetchAuthors(rows.flatMap(m => [m.user_id, m.deleted_by]));
  say(msg, "");
  list.replaceChildren();
  if (!rows.length) {
    const p = document.createElement("p");
    p.className = "chat-empty"; p.textContent = _t("Архив серверов пуст.");
    list.appendChild(p);
    return;
  }
  rows.forEach(m => {
    const item = document.createElement("article");
    item.className = "chat-message";
    const author = document.createElement("strong");
    author.textContent = authorName(m.user_id);
    item.dataset.i = author.textContent.charAt(0).toUpperCase();
    const body = document.createElement("p");
    body.textContent = m.content;
    const time = document.createElement("time");
    let info = _t("Сервер №") + m.server_id + _t(" · написано: ") + fmtDT(m.created_at) + _t(" · удалено: ") + fmtDT(m.deleted_at);
    if (m.deleted_by && m.deleted_by !== m.user_id) info += _t(" · удалил: ") + authorName(m.deleted_by);
    time.textContent = info;
    item.append(author, body, time);
    list.appendChild(item);
  });
}
$("archiveRefresh").addEventListener("click", loadServerArchive);

