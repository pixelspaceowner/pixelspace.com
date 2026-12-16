/* ---------- Общий чат (Supabase Realtime) ---------- */
const CHAT_LIMIT = 100;
let chatMessages = [];          // последние сообщения
let chatChannel = null;         // Realtime-канал
let chatStarting = false;       // защита от двойного запуска
const authorCache = new Map();  // user_id -> { username, display_name }

function authorName(userId){
  const a = authorCache.get(userId);
  return a ? (a.display_name || a.username) : _t("Игрок");
}
const premiumActive = a => !!a && !!a.premium_until && new Date(a.premium_until) > new Date();
let ownerIds = new Set();
async function loadOwners(){ if (!sb || !session) return; const { data } = await sb.rpc("get_owner_ids"); if (Array.isArray(data)) { ownerIds = new Set(data.map(x => (typeof x === "string" ? x : Object.values(x)[0]))); } }
function badgeOf(userId){ const a = authorCache.get(userId); const c = staffTok(userId); if (!a) return c; return c + (premiumActive(a) ? "✨" : "") + (a.badge || ""); }
function ownDecor(el, prefix){ if (!profile) return prefix; const on = premiumActive(profile); if (on && profile.name_color && /^#[0-9a-f]{6}$/.test(profile.name_color)) el.style.color = profile.name_color; else el.style.color = ""; const rest = (on ? "✨" : "") + (profile.badge || ""); const b = staffTok(profile.id) + rest; return b ? b + " " + prefix : prefix; }
function colorName(el, userId){ const a = authorCache.get(userId); if (premiumActive(a) && a.name_color && /^#[0-9a-f]{6}$/.test(a.name_color)) el.style.color = a.name_color; }
async function fetchAuthors(ids){
  const missing = [...new Set(ids)].filter(id => id && !authorCache.has(id));
  if (!missing.length || !sb) return;
  const { data } = await sb.from("profiles").select("id,username,display_name,badge,premium_until,name_color,avatar_url,frame").in("id", missing);
  (data || []).forEach(p => authorCache.set(p.id, p));
}

/* ---------- Ответы и реакции (общий чат и серверы) ---------- */
const REACTIONS = ["👍","💜","😂","😮","😢","🔥"];
let chatReactions = new Map(), srvReactions = new Map();   // id сообщения -> [{message_id, user_id, emoji}]
let chatReply = null, srvReply = null;                      // сообщение, на которое отвечаю
let pickerFor = null;                                       // "chat:12" — открыт выбор реакции

let dmReactions = new Map(), dmReply = null;
const msgUser = m => m.user_id || m.sender;
function feedParts(feed){
  if (feed === "chat") return { map: () => chatReactions, table: "message_reactions", msgTable: "messages", msgEl: "chatMsg", input: "chatInput", pre: "chat", list: () => chatMessages, setList: v => { chatMessages = v; }, render: () => renderChatArea(false) };
  if (feed === "dm") return { map: () => dmReactions, table: "dm_reactions", msgTable: "direct_messages", msgEl: "dmMsg", input: "dmInput", pre: "dm", list: () => dmMessages, setList: v => { dmMessages = v; }, render: () => renderDmArea(false) };
  return { map: () => srvReactions, table: "server_message_reactions", msgTable: "server_messages", msgEl: "srvChatMsg", input: "srvInput", pre: "srv", list: () => srvMessages, setList: v => { srvMessages = v; }, render: () => renderSrvMessages(false) };
}
function addReaction(map, r){
  const list = map.get(r.message_id) || [];
  if (!list.some(x => x.user_id === r.user_id && x.emoji === r.emoji)) list.push({ message_id: r.message_id, user_id: r.user_id, emoji: r.emoji });
  map.set(r.message_id, list);
}
function removeReaction(map, r){
  const list = (map.get(r.message_id) || []).filter(x => !(x.user_id === r.user_id && x.emoji === r.emoji));
  if (list.length) map.set(r.message_id, list); else map.delete(r.message_id);
}
async function loadReactions(feed){
  const p = feedParts(feed);
  const arr = p.list();
  const map = new Map();
  if (feed === "chat") chatReactions = map; else if (feed === "dm") dmReactions = map; else srvReactions = map;
  if (!sb || !arr.length) return;
  const { data, error } = await sb.from(p.table).select("message_id,user_id,emoji").in("message_id", arr.map(m => m.id));
  if (error) return;
  if (p.list() !== arr) return; // пока грузили, список сменился
  (data || []).forEach(r => addReaction(map, r));
}
async function toggleReaction(feed, id, emoji){
  if (!sb || !session) return;
  const p = feedParts(feed), me = myId();
  const has = (p.map().get(id) || []).some(r => r.emoji === emoji && r.user_id === me);
  if (!has) { const mutedNow = activeMute(); if (mutedNow) return say($(p.msgEl), muteText(mutedNow)); }
  let error;
  if (has) ({ error } = await sb.from(p.table).delete().eq("message_id", id).eq("user_id", me).eq("emoji", emoji));
  else ({ error } = await sb.from(p.table).insert({ message_id: id, emoji }));
  if (error) { say($(p.msgEl), friendlyError(error)); return; }
  if (has) removeReaction(p.map(), { message_id: id, user_id: me, emoji }); else addReaction(p.map(), { message_id: id, user_id: me, emoji });
  p.render();
}
function reactionBar(feed, m){
  const p = feedParts(feed), me = myId(), list = p.map().get(m.id) || [];
  const bar = document.createElement("div");
  bar.className = "reactions";
  REACTIONS.forEach(e => {
    const n = list.filter(r => r.emoji === e).length;
    if (!n) return;
    const b = mkBtn(e + " " + n, "", () => toggleReaction(feed, m.id, e));
    b.className = "chip" + (list.some(r => r.emoji === e && r.user_id === me) ? " mine" : "");
    b.title = _t("Реакция ") + e;
    bar.appendChild(b);
  });
  const key = feed + ":" + m.id, open = pickerFor === key;
  if (open) REACTIONS.forEach(e => {
    const b = mkBtn(e, "", () => { pickerFor = null; toggleReaction(feed, m.id, e); });
    b.className = "chip pick"; b.title = e;
    bar.appendChild(b);
  });
  const add = mkBtn(open ? "✕" : "☺+", "", () => { pickerFor = open ? null : key; p.render(); });
  add.className = "chip add" + (open ? " open" : ""); add.title = _t("Добавить реакцию");
  bar.appendChild(add);
  return bar;
}
function finishMessage(area, item, m, key, bubble){
  voiceify(item, m); imageify(item, m); pollify(item, m); gameify(item, m);
  if (area.id === "srvMessages") decorateSrvMessage(item, m);
  threadButton(area, item, m);
  messageExtras(area, item, m);
  if (key && key.charAt(0) === "u") { const hd2 = Array.from(item.children).find(c => String(c.className) === "row"); const st2 = hd2 && Array.from(hd2.children).find(c => c.tagName === "STRONG"); if (st2) { st2.dataset.uidCard = key.slice(1); st2.classList.add("clickable"); } }
  if (key && key.charAt(0) === "u") { const fa = authorCache.get(key.slice(1)); if (fa && fa.frame) frameClass(item, fa.frame); }
  if (m && m.id && canPin(area.id)) { const hd = Array.from(item.children).find(c => String(c.className) === "row"); if (hd) { const pb = document.createElement("button"); pb.type = "button"; pb.className = "rep"; pb.textContent = "📌"; pb.title = _t("Закрепить"); pb.addEventListener("click", () => pinMessage(area.id, m)); hd.appendChild(pb); } }
  const t = new Date(m.created_at).getTime();
  const dayKey = new Date(t).toDateString();
  const prev = area.lastElementChild;
  if (!prev || prev.dataset.d !== dayKey) {
    const sep = document.createElement("div");
    sep.className = "day-sep"; sep.dataset.d = dayKey;
    const sp = document.createElement("span");
    sp.textContent = new Date(t).toLocaleDateString(LOCALE, { dateStyle: "long" });
    sep.appendChild(sp);
    area.appendChild(sep);
  }
  item.dataset.d = dayKey; item.dataset.k = key; item.dataset.t = String(t);
  if (key.charAt(0) === "u") {
    const au = authorCache.get(key.slice(1)), url = au && safeAvatarUrl(au.avatar_url);
    if (url && item.style && item.style.setProperty) { item.style.setProperty("--av", 'url("' + url.replace(/"/g, "%22") + '")'); item.classList.add("has-av"); }
  }
  const kids = Array.from(item.children || []);
  const time = kids.find(c => c.tagName === "TIME" || String(c.tagName).toLowerCase() === "time");
  const head = kids.find(c => String(c.className) === "row");
  if (time) {
    const full = new Date(t).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" });
    if (String(time.textContent).startsWith(full)) {
      const now = new Date(), d0 = new Date(t);
      const today = now.toDateString() === d0.toDateString();
      const yest = new Date(now.getTime() - 864e5).toDateString() === d0.toDateString();
      const label = today ? _t("Сегодня") : yest ? _t("Вчера") : d0.toLocaleDateString(LOCALE, { dateStyle: "short" });
      time.textContent = label + ", " + d0.toLocaleTimeString(LOCALE, { timeStyle: "short" }) + String(time.textContent).slice(full.length);
    }
  }
  if (time && head && !bubble) {
    time.className = "ts";
    if (head.children && head.children[1] && head.insertBefore) head.insertBefore(time, head.children[1]);
    else head.appendChild(time);
  }
  if (item.addEventListener) item.addEventListener("click", ev => {
    if (ev.target && ev.target.closest && ev.target.closest("button,a,textarea,input")) return;
    const was = item.classList.contains("sel");
    area.querySelectorAll(".chat-message.sel").forEach(x => x.classList.remove("sel"));
    if (!was) item.classList.add("sel");
  });
  const before = area.lastElementChild;
  const hasRef = kids.some(c => String(c.className) === "reply-ref");
  if (!bubble && !hasRef && before && before.classList.contains("chat-message") && before.dataset.k === key && before.dataset.d === dayKey && t - Number(before.dataset.t) < 300000) item.classList.add("cont");
  area.appendChild(item);
}
function replyRef(arr, m){
  if (!m.reply_to) return null;
  const src = arr.find(x => x.id === m.reply_to);
  const d = document.createElement("div");
  d.className = "reply-ref";
  d.textContent = src ? "↪ " + authorName(msgUser(src)) + ": " + plainContent(src.content).slice(0, 80) : _t("↪ ответ на более раннее сообщение");
  return d;
}
function replyButton(feed, m){
  const b = document.createElement("button");
  b.type = "button"; b.className = "rep"; b.textContent = _t("Ответить");
  b.addEventListener("click", () => setReply(feed, m));
  return b;
}
function setReply(feed, m){
  if (feed === "chat") chatReply = m; else if (feed === "dm") dmReply = m; else srvReply = m;
  const p = feedParts(feed);
  $(p.pre + "ReplyText").textContent = _t("Ответ для ") + (msgUser(m) === myId() ? _t("своего сообщения") : authorName(msgUser(m))) + ": " + m.content.slice(0, 60);
  $(p.pre + "ReplyBar").classList.remove("hidden");
  $(p.input).focus();
}
function clearReply(feed){
  if (feed === "chat") chatReply = null; else if (feed === "dm") dmReply = null; else srvReply = null;
  const pre = feedParts(feed).pre;
  $(pre + "ReplyBar").classList.add("hidden");
  $(pre + "ReplyText").textContent = "";
}

/* ---------- Правка своих сообщений ---------- */
let editing = null;   // { feed, id, text }
function isEditing(feed, id){ return !!editing && editing.feed === feed && editing.id === id; }
function editButton(feed, m){
  const b = document.createElement("button");
  b.type = "button"; b.className = "rep"; b.textContent = _t("Изменить");
  b.addEventListener("click", () => { editing = { feed, id: m.id, text: m.content }; feedParts(feed).render(); });
  return b;
}
function bodyOrEdit(feed, m, body){
  if (!isEditing(feed, m.id)) return body;
  const box = document.createElement("div");
  box.className = "edit-box";
  const ta = document.createElement("textarea");
  ta.maxLength = 500; ta.value = editing.text;
  ta.addEventListener("input", () => { editing.text = ta.value; });
  ta.addEventListener("keydown", e => {
    if (e.key === "Escape") { editing = null; feedParts(feed).render(); }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEdit(feed, m.id); }
  });
  const msg = document.createElement("div");
  msg.className = "msg"; msg.id = "editMsg";
  const btns = document.createElement("div");
  btns.className = "btns";
  const save = mkBtn(_t("Сохранить"), "primary small", () => saveEdit(feed, m.id));
  const cancel = mkBtn(_t("Отмена"), "small", () => { editing = null; feedParts(feed).render(); });
  btns.append(save, cancel);
  box.append(ta, msg, btns);
  setTimeout(() => { try { ta.focus(); } catch (e) { /* нет фокуса: не страшно */ } }, 0);
  return box;
}
async function saveEdit(feed, id){
  if (!sb || !session || !isEditing(feed, id)) return;
  const p = feedParts(feed), text = editing.text.trim();
  const msgEl = document.getElementById("editMsg") || $(p.msgEl);
  const mutedNow = activeMute();
  if (mutedNow) return say(msgEl, muteText(mutedNow));
  if (!text) return say(msgEl, _t("Сообщение не может быть пустым."));
  if (text.length > 500) return say(msgEl, _t("Сообщение — не длиннее 500 символов."));
  const old = p.list().find(x => x.id === id);
  if (old && old.content === text) { editing = null; p.render(); return; }
  const { data, error } = await sb.from(p.msgTable).update({ content: text }).eq("id", id).select("id,content,edited_at");
  if (error) return say(msgEl, friendlyError(error));
  if (!data || !data.length) return say(msgEl, _t("Не удалось изменить сообщение."));
  applyEdit(feed, data[0]);
  editing = null;
  p.render();
}
function applyEdit(feed, row){
  if (!row) return;
  const p = feedParts(feed);
  p.setList(p.list().map(x => x.id === row.id ? Object.assign({}, x, { content: typeof row.content === "string" ? row.content : x.content, edited_at: row.edited_at || x.edited_at || new Date().toISOString() }) : x));
}
const editedMark = m => m.edited_at ? _t(" · изменено") : "";
function dropMessage(arr, id){
  return arr.filter(x => x.id !== id).map(x => x.reply_to === id ? Object.assign({}, x, { reply_to: null }) : x);
}

function renderChatArea(forceScroll){
  const loggedIn = !!session;
  $("chatOut").classList.toggle("hidden", loggedIn);
  $("chatIn").classList.toggle("hidden", !loggedIn);
  if (!loggedIn) return;
  if (profile) authorCache.set(profile.id, profile); // свежие данные о себе
  const area = $("chatMessages");
  const nearBottom = area.scrollHeight - area.scrollTop - area.clientHeight < 80;
  area.replaceChildren();
  if (chatMessages.length === 0) {
    const empty = document.createElement("p");
    empty.className = "chat-empty";
    empty.textContent = _t("Пока сообщений нет. Начни разговор!");
    area.appendChild(empty);
    return;
  }
  chatMessages.forEach(m => {
    const mine = m.user_id === session.user.id;
    const item = document.createElement("article");
    item.className = "chat-message" + (mine ? " mine" : "");
    const head = document.createElement("div");
    head.className = "row";
    const author = document.createElement("strong");
    author.textContent = authorName(m.user_id);
    item.dataset.i = author.textContent.charAt(0).toUpperCase();
    if (badgeOf(m.user_id)) author.textContent = badgeOf(m.user_id) + " " + author.textContent;
    colorName(author, m.user_id);
    head.appendChild(author);
    head.appendChild(replyButton("chat", m));
    if (mine) head.appendChild(editButton("chat", m));
    if (mine) {
      const del = document.createElement("button");
      del.type = "button"; del.className = "del"; del.textContent = _t("Удалить");
      del.addEventListener("click", () => deleteMessage(m.id));
      head.appendChild(del);
    } else {
      head.appendChild(reportLink(() => openReport({ source: "chat", source_id: m.id, target_user: m.user_id, quote: m.content })));
    }
    const body = document.createElement("p");
    body.textContent = m.content;
    const time = document.createElement("time");
    time.textContent = new Date(m.created_at).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" }) + editedMark(m);
    const ref = replyRef(chatMessages, m);
    if (ref) item.append(head, ref, bodyOrEdit("chat", m, body), reactionBar("chat", m), time);
    else item.append(head, bodyOrEdit("chat", m, body), reactionBar("chat", m), time);
    finishMessage(area, item, m, "u" + m.user_id);
  });
  if (forceScroll || nearBottom) area.scrollTop = area.scrollHeight;
}

async function startChat(){
  if (!sb || !session || chatChannel || chatStarting) return;
  chatStarting = true;
  try {
    say($("chatStatus"), _t("Загружаю чат…"), "ok");
    const { data, error } = await sb.from("messages")
      .select("id,user_id,content,created_at,reply_to,edited_at")
      .order("created_at", { ascending: false }).limit(CHAT_LIMIT);
    if (error) { say($("chatStatus"), _t("Не удалось загрузить чат. Обнови страницу.")); return; }
    chatMessages = (data || []).reverse();
    await fetchAuthors(chatMessages.map(m => m.user_id));
    await loadReactions("chat");
    if (!session) return; // пока грузили, пользователь вышел
    say($("chatStatus"), "");
    renderChatArea(true);
    chatChannel = sb.channel("public-chat")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, async payload => {
        const m = payload.new;
        if (!m || chatMessages.some(x => x.id === m.id)) return;
        await fetchAuthors([m.user_id]);
        if (chatMessages.some(x => x.id === m.id)) return;
        chatMessages.push(m);
        chatMessages = chatMessages.slice(-CHAT_LIMIT);
        renderChatArea(false);
        if (session && m.user_id !== myId() && mentionsMe(m.content)) { notifySound(); pushNote(_t("Тебя упомянули"), authorName(m.user_id) + ": " + plainContent(m.content)); }
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, payload => {
        const id = payload.old && payload.old.id;
        if (id == null) return;
        chatMessages = dropMessage(chatMessages, id);
        chatReactions.delete(id);
        if (chatReply && chatReply.id === id) clearReply("chat");
        renderChatArea(false);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, payload => {
        const m = payload.new;
        if (!m || !chatMessages.some(x => x.id === m.id)) return;
        applyEdit("chat", m);
        if (!isEditing("chat", m.id)) renderChatArea(false);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_reactions" }, payload => {
        const r = payload.new;
        if (!r || !chatMessages.some(x => x.id === r.message_id)) return;
        addReaction(chatReactions, r);
        renderChatArea(false);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "message_reactions" }, payload => {
        const r = payload.old;
        if (!r || r.message_id == null || !r.user_id || !r.emoji) return;
        removeReaction(chatReactions, r);
        renderChatArea(false);
      })
      .subscribe(status => {
        if (status === "SUBSCRIBED") say($("chatStatus"), "");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") say($("chatStatus"), _t("Связь с чатом потеряна. Обнови страницу."));
      });
  } finally { chatStarting = false; }
}
function stopChat(){
  if (chatChannel && sb) sb.removeChannel(chatChannel);
  chatChannel = null; chatMessages = []; authorCache.clear(); chatReactions = new Map(); clearReply("chat"); pickerFor = null;
}

async function sendMessage(){
  const input = $("chatInput"), msg = $("chatMsg"), btn = $("chatSendBtn");
  if (btn.disabled) return;
  const text = input.value.trim();
  if (!sb || !session) return say(msg, _t("Войди в аккаунт, чтобы писать в чат."));
  const mutedNow = activeMute();
  if (mutedNow) return say(msg, muteText(mutedNow));
  if (!text) return say(msg, _t("Напиши сообщение перед отправкой."));
  if (text.length > 500) return say(msg, _t("Сообщение — не длиннее 500 символов."));
  btn.disabled = true; say(msg, "");
  try {
    // Автора подставляет база данных (user_id = auth.uid()), с сайта его подделать нельзя
    const row = { content: text };
    if (chatReply) row.reply_to = chatReply.id;
    const { data, error } = await sb.from("messages").insert(row)
      .select("id,user_id,content,created_at,reply_to,edited_at").single();
    if (error) throw error;
    input.value = "";
    clearReply("chat");
    if (/@[A-Za-z0-9_]{3,24}/.test(text)) firePush({ kind: "mention" });
    if (!chatMessages.some(x => x.id === data.id)) {
      chatMessages.push(data);
      chatMessages = chatMessages.slice(-CHAT_LIMIT);
    }
    renderChatArea(true);
  } catch (err) { say(msg, friendlyError(err)); }
  finally { btn.disabled = false; }
}
async function deleteMessage(id){
  if (!sb || !session) return;
  const { error } = await sb.from("messages").delete().eq("id", id);
  if (error) { say($("chatMsg"), friendlyError(error)); return; }
  chatMessages = dropMessage(chatMessages, id);
  chatReactions.delete(id);
  if (chatReply && chatReply.id === id) clearReply("chat");
  renderChatArea(false);
}
$("chatReplyCancel").addEventListener("click", () => clearReply("chat"));
$("chatForm").addEventListener("submit", e => { e.preventDefault(); sendMessage(); });
$("chatInput").addEventListener("keydown", e => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendMessage(); }
});

