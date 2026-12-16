/* ---------- V34: групповые чаты, пересылка, избранное ---------- */
let myGroups = [], curGroup = null, grpMessages = [], grpMembers = [], grpChannel = null;
async function loadGroups(){
  if (!sb || !session) return;
  const { data } = await sb.from("group_chats").select("id,name,owner,created_at").order("created_at", { ascending: false });
  myGroups = data || [];
  renderGroups();
}
function renderGroups(){
  const box = $("grpList"); if (!box) return;
  box.replaceChildren();
  if (!myGroups.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Групп пока нет. Собери пати из друзей!"); box.appendChild(p); }
  myGroups.forEach(g => {
    const row = document.createElement("div"); row.className = "srv-row cat-row" + (curGroup && curGroup.id === g.id ? " on" : "");
    const ic = document.createElement("span"); ic.className = "cat-ic"; ic.textContent = "👥";
    const who = document.createElement("div"); who.className = "who"; const n = document.createElement("strong"); n.textContent = g.name; who.appendChild(n);
    const btns = document.createElement("div"); btns.className = "btns"; btns.appendChild(mkBtn(_t("Открыть"), "primary", () => openGroup(g)));
    row.append(ic, who, btns); box.appendChild(row);
  });
}
function renderGroupFriendPicker(){
  const box = $("grpPick"); if (!box) return; box.replaceChildren();
  const fr = (typeof friendRows !== "undefined" ? friendRows : []).filter(r => r.status === "accepted").map(r => r.requester === myId() ? r.addressee : r.requester);
  if (!fr.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Сначала добавь друзей."); box.appendChild(p); return; }
  fr.forEach(id => {
    const l = document.createElement("label"); l.className = "grp-pick";
    const c = document.createElement("input"); c.type = "checkbox"; c.value = id;
    const s = document.createElement("span"); s.textContent = authorName(id);
    l.append(c, s); box.appendChild(l);
  });
}
async function openGroup(g){
  curGroup = g; grpMessages = [];
  $("grpChat").classList.remove("hidden");
  $("grpTitle").textContent = "👥 " + g.name;
  renderGroups();
  const [m, mem] = await Promise.all([
    sb.from("group_messages").select("id,chat_id,user_id,content,reply_to,created_at").eq("chat_id", g.id).order("created_at", { ascending: false }).limit(80),
    sb.from("group_members").select("user_id").eq("chat_id", g.id)
  ]);
  if (!curGroup || curGroup.id !== g.id) return;
  grpMessages = (m.data || []).reverse(); grpMembers = (mem.data || []).map(x => x.user_id);
  await fetchAuthors(grpMembers.concat(grpMessages.map(x => x.user_id)));
  $("grpMembersLine").textContent = _t("Участники: ") + grpMembers.map(authorName).join(", ");
  $("grpLeave").textContent = g.owner === myId() ? _t("Удалить группу") : _t("Выйти из группы");
  renderGrpArea(true);
  if (grpChannel) { try { sb.removeChannel(grpChannel); } catch (e) {} }
  grpChannel = sb.channel("grp:" + g.id).on("postgres_changes", { event: "INSERT", schema: "public", table: "group_messages", filter: "chat_id=eq." + g.id }, async p => {
    const x = p.new; if (!x || !curGroup || x.chat_id !== curGroup.id || grpMessages.some(y => y.id === x.id)) return;
    await fetchAuthors([x.user_id]); grpMessages.push(x); grpMessages = grpMessages.slice(-120); renderGrpArea(false);
    if (x.user_id !== myId()) { notifySound(); pushNote(curGroup.name, authorName(x.user_id) + ": " + plainContent(x.content)); }
  }).subscribe();
}
function renderGrpArea(force){
  const area = $("grpMessages"); if (!area) return;
  const near = area.scrollHeight - area.scrollTop - area.clientHeight < 80;
  area.replaceChildren();
  if (!grpMessages.length) { const p = document.createElement("p"); p.className = "chat-empty"; p.textContent = _t("Сообщений пока нет. Напиши первым!"); area.appendChild(p); return; }
  grpMessages.forEach(m => {
    const item = document.createElement("article"); item.className = "chat-message" + (m.user_id === myId() ? " mine" : "");
    const head = document.createElement("div"); head.className = "row";
    const a = document.createElement("strong"); a.textContent = m.user_id === myId() ? _t("Ты") : authorName(m.user_id);
    item.dataset.i = authorName(m.user_id).charAt(0).toUpperCase();
    if (badgeOf(m.user_id)) a.textContent = badgeOf(m.user_id) + " " + a.textContent; colorName(a, m.user_id);
    head.appendChild(a);
    if (m.user_id === myId()) { const d = document.createElement("button"); d.type = "button"; d.className = "del"; d.textContent = _t("Удалить"); d.addEventListener("click", async () => { const r = await sb.from("group_messages").delete().eq("id", m.id); if (!r.error) { grpMessages = grpMessages.filter(x => x.id !== m.id); renderGrpArea(false); } }); head.appendChild(d); }
    const body = document.createElement("p"); body.textContent = m.content;
    const time = document.createElement("time"); time.textContent = new Date(m.created_at).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" });
    item.append(head, body, time);
    finishMessage(area, item, m, "u" + m.user_id);
  });
  if (force || near) area.scrollTop = area.scrollHeight;
}
async function sendGrp(){
  const input = $("grpInput"), msg = $("grpMsg"), text = input.value.trim();
  if (!curGroup || !text) return;
  if (text.length > 500) return say(msg, _t("Сообщение — не длиннее 500 символов."));
  const { data, error } = await sb.from("group_messages").insert({ chat_id: curGroup.id, content: text }).select("id,chat_id,user_id,content,reply_to,created_at").single();
  if (error) return say(msg, friendlyError(error));
  input.value = ""; say(msg, "");
  if (!grpMessages.some(x => x.id === data.id)) grpMessages.push(data);
  renderGrpArea(true);
}
function initGroups(){
  const f = $("grpForm"); if (!f || f.dataset.on) return; f.dataset.on = "1";
  f.addEventListener("submit", e => { e.preventDefault(); sendGrp(); });
  $("grpInput").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey) { e.preventDefault(); sendGrp(); } });
  $("grpCreate").addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("grpName").value.trim(), ids = Array.from(document.querySelectorAll("#grpPick input:checked")).map(c => c.value);
    if (!name) return say($("grpCreateMsg"), _t("Назови группу."));
    if (ids.length < 2 || ids.length > 9) return say($("grpCreateMsg"), _t("Выбери от 2 до 9 друзей."));
    const { data, error } = await sb.rpc("create_group", { p_name: name, p_members: ids });
    if (error) return say($("grpCreateMsg"), friendlyError(error));
    $("grpName").value = ""; document.querySelectorAll("#grpPick input").forEach(c => { c.checked = false; });
    await loadGroups(); const g = myGroups.find(x => x.id === Number(data)); if (g) openGroup(g);
  });
  $("grpLeave").addEventListener("click", async () => {
    if (!curGroup) return;
    const r = curGroup.owner === myId() ? await sb.from("group_chats").delete().eq("id", curGroup.id) : await sb.from("group_members").delete().eq("chat_id", curGroup.id).eq("user_id", myId());
    if (r.error) return say($("grpMsg"), friendlyError(r.error));
    curGroup = null; $("grpChat").classList.add("hidden"); loadGroups();
  });
  $("grpAdd").addEventListener("click", () => {
    if (!curGroup || curGroup.owner !== myId()) return say($("grpMsg"), _t("Добавлять может только создатель группы."));
    const fr = (typeof friendRows !== "undefined" ? friendRows : []).filter(r => r.status === "accepted").map(r => r.requester === myId() ? r.addressee : r.requester).filter(id => !grpMembers.includes(id));
    if (!fr.length) return say($("grpMsg"), _t("Все друзья уже в группе."));
    openPop($("grpAdd"), fr.map(id => ({ label: authorName(id), value: id })), async id => {
      const { error } = await sb.rpc("add_group_member", { p_chat: curGroup.id, p_user: id });
      if (error) return say($("grpMsg"), friendlyError(error));
      openGroup(curGroup);
    });
  });
  decorateComposer("grpForm", "grpInput");
}
/* избранное */
async function loadSaved(){
  const box = $("savedList"); if (!box || !sb || !session) return;
  const { data } = await sb.from("saved_messages").select("id,source,author,content,created_at").order("created_at", { ascending: false }).limit(100);
  await fetchAuthors((data || []).map(x => x.author).filter(Boolean));
  box.replaceChildren();
  if (!(data || []).length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Нажми ⭐ на любом сообщении, чтобы сохранить его сюда."); box.appendChild(p); }
  (data || []).forEach(s => {
    const row = document.createElement("div"); row.className = "modlog-row";
    const t = document.createElement("small"); t.textContent = (s.author ? authorName(s.author) + " · " : "") + new Date(s.created_at).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" });
    const x = document.createElement("span"); x.textContent = plainContent(s.content);
    const del = mkBtn(_t("Убрать"), "", async () => { await sb.from("saved_messages").delete().eq("id", s.id); loadSaved(); });
    row.append(t, x, del); box.appendChild(row);
  });
}
async function saveMessage(source, m){
  const { error } = await sb.from("saved_messages").insert({ source, author: msgUser(m) || null, content: String(m.content || "").slice(0, 500) });
  toast(error ? friendlyError(error) : _t("Сохранено в «Избранное» ⭐"));
}
function toast(t){ const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2200); }
/* пересылка */
function forwardMessage(anchor, m){
  const fr = (typeof friendRows !== "undefined" ? friendRows : []).filter(r => r.status === "accepted").map(r => r.requester === myId() ? r.addressee : r.requester);
  const items = myGroups.map(g => ({ label: "👥 " + g.name, value: "g:" + g.id })).concat(fr.map(id => ({ label: "💬 " + authorName(id), value: "u:" + id })));
  if (!items.length) return toast(_t("Некуда переслать: добавь друзей или создай группу."));
  openPop(anchor, items, async v => {
    const raw = String(m.content || "");
    const token = /^(🎤voice:|🖼img:|📊poll:)/.test(raw);
    const content = token ? raw : ("↪ " + authorName(msgUser(m)) + ": " + raw).slice(0, 500);
    const r = v.startsWith("g:") ? await sb.from("group_messages").insert({ chat_id: Number(v.slice(2)), content }) : await sb.from("direct_messages").insert({ recipient: v.slice(2), content });
    toast(r.error ? friendlyError(r.error) : _t("Переслано ✓"));
  });
}
function messageExtras(area, item, m){
  if (!m || !m.id || !m.content) return;
  const src = area.id === "chatMessages" ? "chat" : area.id === "dmMessages" ? "dm" : area.id === "srvMessages" ? "srv" : area.id === "grpMessages" ? "group" : null;
  if (!src) return;
  const box = document.createElement("div"); box.className = "msg-extra";
  const s = document.createElement("button"); s.type = "button"; s.textContent = "⭐"; s.title = _t("В избранное"); s.addEventListener("click", e => { e.stopPropagation(); saveMessage(src, m); });
  const f = document.createElement("button"); f.type = "button"; f.textContent = "↪"; f.title = _t("Переслать"); f.addEventListener("click", e => { e.stopPropagation(); forwardMessage(f, m); });
  box.append(s, f); item.appendChild(box);
}


