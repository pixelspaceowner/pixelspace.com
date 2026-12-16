/* ---------- Друзья ---------- */
let friendRows = [];            // все мои записи дружбы (заявки и друзья)
let blockedRows = [];           // кого я заблокировал
let lastSearch = [];            // результаты последнего поиска
const unreadFrom = new Set();   // от кого есть новые личные сообщения

function myId(){ return session.user.id; }
function otherId(f){ return f.requester === myId() ? f.addressee : f.requester; }
function handleOf(id){ const a = authorCache.get(id); return a ? "@" + a.username : ""; }
let pendingIn = 0;
function updateUnread(){
  const n = pendingIn + unreadFrom.size;
  const fb = $("friendsBadge"), bb = $("bellBadge");
  fb.textContent = String(n); fb.classList.toggle("hidden", !n);
  bb.textContent = String(n); bb.classList.toggle("hidden", !n);
}
async function refreshPending(){
  if (!sb || !session) { pendingIn = 0; updateUnread(); return; }
  try {
    const r = await sb.from("friendships").select("id", { count: "exact", head: true }).eq("addressee", myId()).eq("status", "pending");
    if (r && typeof r.count === "number") pendingIn = r.count;
  } catch (e) { /* значок не критичен */ }
  updateUnread();
}

function mkBtn(text, cls, onClick){
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn small " + (cls || ""); b.textContent = text;
  b.addEventListener("click", onClick);
  return b;
}
function personRow(id, buttons, note){
  const row = document.createElement("div");
  row.className = "person";
  const who = document.createElement("div");
  who.className = "who";
  const name = document.createElement("strong");
  name.textContent = (badgeOf(id) ? badgeOf(id) + " " : "") + authorName(id) + (unreadFrom.has(id) ? " ●" : "");
  colorName(name, id);
  const sub = document.createElement("span");
  sub.textContent = [handleOf(id), note].filter(Boolean).join(" · ");
  who.append(name, sub);
  const btns = document.createElement("div");
  btns.className = "btns";
  buttons.forEach(b => btns.appendChild(b));
  row.append(who, btns);
  return row;
}
function fillList(el, rows, emptyText){
  el.replaceChildren();
  if (!rows.length) {
    const p = document.createElement("p");
    p.className = "hint"; p.textContent = emptyText;
    el.appendChild(p);
    return;
  }
  rows.forEach(r => el.appendChild(r));
}

async function loadFriends(){
  if (!sb || !session) { renderFriends(); return; }
  const [f, b] = await Promise.all([
    sb.from("friendships").select("id,requester,addressee,status,created_at").order("created_at", { ascending: false }),
    sb.from("blocks").select("blocked,created_at").order("created_at", { ascending: false })
  ]);
  if (f.error || b.error) { say($("friendsMsg"), friendlyError(f.error || b.error)); return; }
  friendRows = f.data || [];
  blockedRows = b.data || [];
  pendingIn = friendRows.filter(x => x.status === "pending" && x.addressee === myId()).length;
  await fetchAuthors([...friendRows.map(otherId), ...blockedRows.map(x => x.blocked)]);
  renderFriends();
  renderSearch();
}
function renderFriends(){
  const loggedIn = !!session;
  $("friendsOut").classList.toggle("hidden", loggedIn);
  $("friendsIn").classList.toggle("hidden", !loggedIn);
  if (!loggedIn) return;
  const me = myId();
  fillList($("incomingList"),
    friendRows.filter(f => f.status === "pending" && f.addressee === me).map(f =>
      personRow(f.requester, [mkBtn(_t("Принять"), "primary", () => acceptFriend(f.id)), mkBtn(_t("Отклонить"), "danger", () => removeFriendship(f.id))])),
    _t("Входящих заявок нет."));
  fillList($("friendsList"),
    friendRows.filter(f => f.status === "accepted").map(f => {
      const id = otherId(f);
      return personRow(id, [mkBtn(_t("Написать"), "primary", () => openDm(id)), mkBtn(_t("Удалить"), "", () => unfriend(f.id, id)), mkBtn(_t("Пожаловаться"), "", () => openReport({ source: "user", target_user: id })), mkBtn(_t("Заблокировать"), "danger", () => blockUser(id))], onlineNote(id));
    }),
    _t("Пока нет друзей. Найди людей по username."));
  fillList($("outgoingList"),
    friendRows.filter(f => f.status === "pending" && f.requester === me).map(f =>
      personRow(f.addressee, [mkBtn(_t("Отменить"), "", () => removeFriendship(f.id))], _t("ждёт ответа"))),
    _t("Отправленных заявок нет."));
  fillList($("blockedList"),
    blockedRows.map(b => personRow(b.blocked, [mkBtn(_t("Разблокировать"), "", () => unblockUser(b.blocked))])),
    _t("Ты никого не блокировал."));
  updateUnread();
}

/* Поиск людей по username */
async function searchUsers(){
  const q = $("searchInput").value.trim(), msg = $("friendsMsg");
  say(msg, "");
  lastSearch = []; renderSearch();
  if (!sb || !session) return;
  if (!/^[A-Za-z0-9_]{1,24}$/.test(q)) return say(msg, _t("Введи username: латиница, цифры и _."));
  const pattern = q.replace(/_/g, "\\_") + "%"; // _ в LIKE — это «любой символ», поэтому экранируем
  const { data, error } = await sb.from("profiles").select("id,username,display_name")
    .ilike("username", pattern).neq("id", myId()).limit(10);
  if (error) return say(msg, friendlyError(error));
  lastSearch = data || [];
  if (!lastSearch.length) say(msg, _t("Никого не нашли."));
  renderSearch();
}
function renderSearch(){
  const list = $("searchResults");
  list.replaceChildren();
  if (!session) return;
  const me = myId();
  lastSearch.forEach(p => {
    authorCache.set(p.id, p);
    const f = friendRows.find(x => otherId(x) === p.id);
    const blocked = blockedRows.some(b => b.blocked === p.id);
    let btns = [], note = "";
    if (blocked) note = _t("заблокирован");
    else if (f && f.status === "accepted") note = _t("уже друг");
    else if (f && f.requester === me) note = _t("заявка отправлена");
    else if (f) note = _t("ждёт твоего ответа");
    else btns = [mkBtn(_t("Добавить в друзья"), "primary", () => sendRequest(p.id))];
    list.appendChild(personRow(p.id, btns, note));
  });
}
$("searchForm").addEventListener("submit", e => { e.preventDefault(); searchUsers(); });

/* Действия с друзьями: ошибки показываем понятным текстом, после действия обновляем списки */
async function friendAction(fn, okText){
  const msg = $("friendsMsg");
  say(msg, "");
  try {
    const r = await fn();
    if (r && r.error) throw r.error;
    if (okText) say(msg, okText, "ok");
    await loadFriends();
  } catch (err) { say(msg, friendlyError(err)); }
}
const sendRequest = userId => friendAction(() => sb.from("friendships").insert({ addressee: userId }), _t("Заявка отправлена."));
const acceptFriend = id => friendAction(() => sb.from("friendships").update({ status: "accepted" }).eq("id", id), _t("Теперь вы друзья."));
const removeFriendship = id => friendAction(() => sb.from("friendships").delete().eq("id", id));
function unfriend(fid, userId){
  if (!confirm(_t("Удалить ") + authorName(userId) + _t(" из друзей?"))) return;
  return friendAction(() => sb.from("friendships").delete().eq("id", fid), _t("Удалён из друзей."));
}
function blockUser(userId){
  if (!confirm(_t("Заблокировать ") + authorName(userId) + _t("? Дружба закончится, и вы не сможете писать друг другу."))) return;
  return friendAction(() => sb.from("blocks").insert({ blocked: userId }), _t("Пользователь заблокирован."));
}
const unblockUser = userId => friendAction(() => sb.from("blocks").delete().eq("blocked", userId), _t("Пользователь разблокирован."));

/* ---------- Личные сообщения ---------- */
const DM_LIMIT = 100;
let dmPeer = null;       // с кем открыт чат
let dmMessages = [];
let dmChannel = null;

function openDm(peerId){
  dmPeer = peerId;
  unreadFrom.delete(peerId);
  updateUnread();
  go("dm");
}
function renderDmArea(forceScroll){
  const area = $("dmMessages");
  const nearBottom = area.scrollHeight - area.scrollTop - area.clientHeight < 80;
  area.replaceChildren();
  if (!dmMessages.length) {
    const p = document.createElement("p");
    p.className = "chat-empty"; p.textContent = _t("Сообщений пока нет. Напиши первым!");
    area.appendChild(p);
    return;
  }
  dmMessages.forEach(m => {
    const mine = m.sender === myId();
    const item = document.createElement("article");
    item.className = "chat-message" + (mine ? " mine" : "");
    const head = document.createElement("div");
    head.className = "row";
    const author = document.createElement("strong");
    author.textContent = mine ? _t("Ты") : authorName(m.sender);
    item.dataset.i = author.textContent.charAt(0).toUpperCase();
    if (mine) author.textContent = ownDecor(author, author.textContent); else { if (badgeOf(m.sender)) author.textContent = badgeOf(m.sender) + " " + author.textContent; colorName(author, m.sender); }
    head.append(author, replyButton("dm", m));
    if (mine) head.appendChild(editButton("dm", m));
    else head.appendChild(reportLink(() => openReport({ source: "dm", source_id: m.id, target_user: m.sender, quote: m.content })));
    const body = document.createElement("p");
    body.textContent = m.content;
    const time = document.createElement("time");
    time.textContent = new Date(m.created_at).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" }) + editedMark(m);
    const ref = replyRef(dmMessages, m);
    if (ref) item.append(head, ref, bodyOrEdit("dm", m, body), reactionBar("dm", m), time);
    else item.append(head, bodyOrEdit("dm", m, body), reactionBar("dm", m), time);
    finishMessage(area, item, m, "u" + m.sender, true);
  });
  if (forceScroll || nearBottom) area.scrollTop = area.scrollHeight;
}
async function renderDm(){
  const peer = dmPeer;
  if (!sb || !session || !peer || !/^[0-9a-f-]{36}$/i.test(peer)) return;
  await fetchAuthors([peer]);
  $("dmTitle").textContent = _t("Чат с ") + (badgeOf(peer) ? badgeOf(peer) + " " : "") + authorName(peer);
  dmMessages = []; dmReactions = new Map(); editing = null; clearReply("dm");
  renderDmArea(true);
  openDmTyping(peer);
  say($("dmStatus"), _t("Загружаю…"), "ok");
  const me = myId();
  const { data, error } = await sb.from("direct_messages")
    .select("id,sender,recipient,content,created_at,reply_to,edited_at")
    .or("and(sender.eq." + me + ",recipient.eq." + peer + "),and(sender.eq." + peer + ",recipient.eq." + me + ")")
    .order("created_at", { ascending: false }).limit(DM_LIMIT);
  if (peer !== dmPeer) return; // пока грузили, открыли другой чат
  if (error) { say($("dmStatus"), _t("Не удалось загрузить сообщения.")); return; }
  say($("dmStatus"), "");
  dmMessages = (data || []).reverse();
  await loadReactions("dm");
  if (peer !== dmPeer) return;
  renderDmArea(true);
}
function startDmChannel(){
  if (!sb || !session || dmChannel) return;
  dmChannel = sb.channel("direct-messages")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "direct_messages" }, async payload => {
      const m = payload.new;
      if (!m || !session) return;
      const me = myId();
      const peer = m.sender === me ? m.recipient : m.sender;
      if (peer === dmPeer && $("dm").classList.contains("active")) {
        if (dmMessages.some(x => x.id === m.id)) return;
        if (m.sender !== me && typingDm) typingDm.stop(m.sender);
        dmMessages.push(m);
        dmMessages = dmMessages.slice(-DM_LIMIT);
        renderDmArea(false);
      } else if (m.sender !== me) {
        await fetchAuthors([m.sender]);
        unreadFrom.add(m.sender);
        updateUnread();
        notifySound();
        pushNote(_t("Новое сообщение"), authorName(m.sender) + ": " + plainContent(m.content));
        if ($("friends").classList.contains("active")) renderFriends();
      }
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "direct_messages" }, payload => {
      const m = payload.new;
      if (!m || !dmMessages.some(x => x.id === m.id)) return;
      applyEdit("dm", m);
      if (!isEditing("dm", m.id)) renderDmArea(false);
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "dm_reactions" }, payload => {
      const r = payload.new;
      if (!r || !dmMessages.some(x => x.id === r.message_id)) return;
      addReaction(dmReactions, r);
      renderDmArea(false);
    })
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "dm_reactions" }, payload => {
      const r = payload.old;
      if (!r || r.message_id == null || !r.user_id || !r.emoji) return;
      removeReaction(dmReactions, r);
      renderDmArea(false);
    })
    .subscribe();
}
function stopDm(){
  if (dmChannel && sb) sb.removeChannel(dmChannel);
  dmChannel = null; dmPeer = null; dmMessages = []; dmReactions = new Map(); dmReply = null; editing = null;
  if (typingDm) { typingDm.close(); typingDm = null; }
  friendRows = []; blockedRows = []; lastSearch = [];
  unreadFrom.clear();
  updateUnread();
}
async function sendDm(){
  const input = $("dmInput"), msg = $("dmMsg"), btn = $("dmSendBtn");
  if (btn.disabled) return;
  const text = input.value.trim();
  if (!sb || !session || !dmPeer) return say(msg, _t("Выбери друга на странице «Друзья»."));
  const mutedNow = activeMute();
  if (mutedNow) return say(msg, muteText(mutedNow));
  if (!text) return say(msg, _t("Напиши сообщение перед отправкой."));
  if (text.length > 500) return say(msg, _t("Сообщение — не длиннее 500 символов."));
  btn.disabled = true; say(msg, "");
  try {
    // Отправителя подставляет база, а писать можно только друзьям, которых ты не блокировал
    const row = { recipient: dmPeer, content: text };
    if (dmReply) row.reply_to = dmReply.id;
    const { data, error } = await sb.from("direct_messages").insert(row)
      .select("id,sender,recipient,content,created_at,reply_to,edited_at").single();
    if (error) throw error;
    input.value = "";
    clearReply("dm");
    if (!dmMessages.some(x => x.id === data.id)) {
      dmMessages.push(data);
      dmMessages = dmMessages.slice(-DM_LIMIT);
    }
    renderDmArea(true);
    firePush({ kind: "dm", peer: data.recipient });
  } catch (err) { say(msg, friendlyError(err)); }
  finally { btn.disabled = false; }
}
$("dmReplyCancel").addEventListener("click", () => clearReply("dm"));
$("dmForm").addEventListener("submit", e => { e.preventDefault(); sendDm(); });
$("dmInput").addEventListener("keydown", e => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendDm(); }
});


/* ---------- Онлайн-статус и «печатает…» (закрытые каналы Realtime, только для вошедших) ---------- */
let onlineIds = new Set();
let presenceCh = null, typingChat = null, typingSrv = null, typingDm = null;
const myName = () => (profile && (profile.display_name || profile.username)) || _t("Игрок");
const isOnline = id => onlineIds.has(id);
function onlineNote(id){ return isOnline(id) ? statusLine(id) : ""; }

function makeTyping(topic, elId, accept){
  const names = new Map();   // user_id -> { name, until, extra }
  let ch = null, last = 0, ready = false;
  const el = () => $(elId);
  function render(){
    const now = Date.now();
    [...names.entries()].forEach(([k, v]) => { if (v.until < now) names.delete(k); });
    const list = [...names.values()].filter(v => !accept || accept(v.extra)).map(v => v.name);
    el().textContent = list.length === 0 ? "" : list.length === 1 ? list[0] + _t(" печатает…") : list.length === 2 ? list[0] + _t(" и ") + list[1] + _t(" печатают…") : list[0] + _t(" и ещё ") + (list.length - 1) + _t(" печатают…");
  }
  if (sb) {
    ch = sb.channel(topic, { config: { private: true } })
      .on("broadcast", { event: "typing" }, msg => {
        const p = msg && msg.payload;
        if (!p || typeof p.uid !== "string" || p.uid === myId()) return;
        names.set(p.uid, { name: String(p.name || _t("Игрок")).slice(0, 32), until: Date.now() + 4000, extra: p });
        render();
        setTimeout(render, 4100);
      })
      .subscribe(status => { ready = status === "SUBSCRIBED"; });
  }
  return {
    ping(extra){
      const n = Date.now();
      if (!ch || !ready || n - last < 2500) return;
      last = n;
      ch.send({ type: "broadcast", event: "typing", payload: Object.assign({ uid: myId(), name: myName() }, extra || {}) });
    },
    stop(uid){ names.delete(uid); render(); },
    clear(){ names.clear(); render(); },
    close(){ names.clear(); try { el().textContent = ""; } catch (e) { /* страницы уже нет */ } if (ch && sb) sb.removeChannel(ch); ch = null; }
  };
}
function dmTopic(peer){ const ids = [myId(), peer].sort(); return "typing:dm:" + ids[0] + "_" + ids[1]; }
function openDmTyping(peer){
  if (typingDm) typingDm.close();
  typingDm = makeTyping(dmTopic(peer), "dmTyping");
  refreshOnlineUi();
}
function openSrvTyping(){
  if (typingSrv) { typingSrv.close(); typingSrv = null; }
  if (!curServer) return;
  typingSrv = makeTyping("typing:srv:" + curServer.id, "srvTyping", p => !!curChannel && p.ch === curChannel.id);
}
function startPresence(){
  if (!sb || !session || presenceCh) return;
  const hideMe = mySettings.show_online === false;
  if (sb.realtime && typeof sb.realtime.setAuth === "function") { try { sb.realtime.setAuth(); } catch (e) { /* токен подставится сам */ } }
  presenceCh = sb.channel("presence:global", { config: { private: true, presence: { key: myId() } } })
    .on("presence", { event: "sync" }, () => {
      const pst = presenceCh.presenceState(); onlineIds = new Set(Object.keys(pst)); presenceMeta = new Map(Object.keys(pst).map(k => [k, (pst[k] && pst[k][0]) || {}]));
      refreshOnlineUi();
    })
    .subscribe(async status => {
      if (status === "SUBSCRIBED" && presenceCh && !hideMe && !(profile && profile.status === "invisible")) await presenceCh.track(presenceBody());
    });
  typingChat = makeTyping("typing:chat", "chatTyping");
}
function stopPresence(){
  if (presenceCh && sb) sb.removeChannel(presenceCh);
  presenceCh = null; onlineIds = new Set();
  if (typingChat) { typingChat.close(); typingChat = null; }
  if (typingSrv) { typingSrv.close(); typingSrv = null; }
}
/* ---------- V20: верхняя панель, онлайн-список ---------- */
function setBal(v){
  const n = String(Number(v));
  $("topBal").textContent = n;
  document.querySelectorAll(".js-bal").forEach(x => { x.textContent = Number(v).toLocaleString("ru-RU"); });
}
async function refreshTopBal(){
  if (!sb || !session) return;
  try {
    const r = await sb.rpc("my_wallet");
    const w = r && (Array.isArray(r.data) ? r.data[0] : r.data);
    if (w && w.balance !== undefined) setBal(w.balance);
  } catch (e) { /* баланс не критичен */ }
}
let onlineAll = false;
function renderOnlineList(){
  const list = $("onlineList");
  if (!list) return;
  const ids = Array.from(onlineIds);
  $("onlineTitle").textContent = _t("Онлайн") + " (" + ids.length + ")";
  list.replaceChildren();
  const unknown = ids.filter(id => !authorCache.has(id));
  if (unknown.length) fetchAuthors(unknown).then(() => { if (onlineIds.size) renderOnlineList(); });
  if (!ids.length) { const e = document.createElement("p"); e.className = "hint"; e.textContent = _t("Пока никого нет онлайн."); list.appendChild(e); }
  const limit = onlineAll ? 40 : 8;
  ids.slice(0, limit).forEach(id => {
    const row = document.createElement("div");
    row.className = "online-row"; row.dataset.uidCard = id;
    const av = document.createElement("span");
    av.className = "online-av"; av.textContent = authorName(id).charAt(0).toUpperCase();
    const a = authorCache.get(id); if (a) { setAvatarBg(av, a.avatar_url); frameClass(av, a.frame); }
    const box = document.createElement("div"); box.className = "online-box";
    const nm = document.createElement("span");
    nm.className = "online-name"; nm.textContent = authorName(id);
    if (badgeOf(id)) nm.textContent = badgeOf(id) + " " + nm.textContent;
    colorName(nm, id);
    const st = document.createElement("small"); st.className = "online-st"; st.textContent = statusLine(id).replace(/^\S+\s/, "");
    box.append(nm, st);
    row.append(av, box);
    list.appendChild(row);
  });
  const more = $("onlineMore");
  more.classList.toggle("hidden", ids.length <= 8);
  more.textContent = onlineAll ? _t("Свернуть") : _t("Показать всех →");
}
$("topSearch").addEventListener("submit", e => {
  e.preventDefault();
  const v = $("topSearchInput").value.trim();
  if (gsBox && !gsBox.classList.contains("hidden")) { const first = gsBox.querySelector(".gs-item"); if (first) { first.click(); return; } }
  go("friends");
  if (v) { $("searchInput").value = v; searchUsers(); }
});
$("topCoins").addEventListener("click", () => go("wallet"));
$("topCoins").addEventListener("keydown", e => { if (e.key === "Enter") go("wallet"); });
$("topPlus").addEventListener("click", e => { e.stopPropagation(); go("shop"); });
$("topNewChat").addEventListener("click", () => { go("friends"); });
$("onlineMore").addEventListener("click", () => { onlineAll = !onlineAll; renderOnlineList(); });
function renderBell(){
  const m = $("bellMenu");
  m.replaceChildren();
  const rows = [];
  if (pendingIn) rows.push(_t("Заявки в друзья") + ": " + pendingIn);
  if (unreadFrom.size) rows.push(_t("Новые сообщения") + ": " + unreadFrom.size);
  if (!rows.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Новых уведомлений нет."); m.appendChild(p); return; }
  rows.forEach(t => { const b = document.createElement("button"); b.type = "button"; b.className = "bell-item"; b.textContent = t; b.addEventListener("click", () => { m.classList.add("hidden"); go("friends"); }); m.appendChild(b); });
}
$("topBell").addEventListener("click", e => { e.stopPropagation(); renderBell(); $("bellMenu").classList.toggle("hidden"); });
document.addEventListener("click", e => { const m = $("bellMenu"); if (m && !m.classList.contains("hidden") && !(e.target.closest && e.target.closest(".bell-wrap"))) m.classList.add("hidden"); });
function refreshOnlineUi(){
  if ($("friends").classList.contains("active")) renderFriends();
  renderOnlineList();
  if (dmPeer) $("dmTitle").textContent = _t("Чат с ") + authorName(dmPeer) + (isOnline(dmPeer) ? " · " + statusLine(dmPeer) : "");
}
$("chatInput").addEventListener("input", () => { if (typingChat) typingChat.ping(); });
$("srvInput").addEventListener("input", () => { if (typingSrv && curChannel) typingSrv.ping({ ch: curChannel.id }); });
$("dmInput").addEventListener("input", () => { if (typingDm) typingDm.ping(); });

