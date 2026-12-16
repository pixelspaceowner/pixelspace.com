/* ---------- V32: модерация серверов ---------- */
let srvMutes = new Map();
async function loadSrvMutes(){
  srvMutes = new Map();
  if (!sb || !curServer || !isSrvAdmin()) return;
  const { data } = await sb.from("server_mutes").select("user_id,until").eq("server_id", curServer.id).gt("until", new Date().toISOString());
  (data || []).forEach(r => srvMutes.set(r.user_id, r.until));
}
function muteButtons(m, btns){
  const canMute = isSrvAdmin() && m.role === "member" && m.user_id !== myId();
  if (!canMute) return;
  if (srvMutes.has(m.user_id)) {
    btns.push(mkBtn(_t("Снять мут"), "", async () => {
      const { error } = await sb.from("server_mutes").delete().eq("server_id", curServer.id).eq("user_id", m.user_id);
      if (error) return say($("srvMsg"), friendlyError(error));
      srvMutes.delete(m.user_id); renderMembers();
    }));
  } else {
    const b = mkBtn(_t("Мут"), "", () => openPop(b, [{ label: _t("10 минут"), value: 10 }, { label: _t("1 час"), value: 60 }, { label: _t("1 день"), value: 1440 }, { label: _t("7 дней"), value: 10080 }], async mins => {
      const until = new Date(Date.now() + mins * 60000).toISOString();
      await sb.from("server_mutes").delete().eq("server_id", curServer.id).eq("user_id", m.user_id);
      const { error } = await sb.from("server_mutes").insert({ server_id: curServer.id, user_id: m.user_id, until });
      if (error) return say($("srvMsg"), friendlyError(error));
      srvMutes.set(m.user_id, until); say($("srvMsg"), _t("Участник замьючен."), "ok"); renderMembers();
    }));
    btns.push(b);
  }
}
const SLOW = [0, 5, 10, 30, 60, 120, 300];
function slowLabel(s){ return s ? _t("Медленный режим: ") + s + " " + _t("с") : _t("Медленный режим: выкл"); }
function channelModTools(bar){
  if (!isSrvAdmin() || !curChannel) return;
  const b = mkBtn(slowLabel(curChannel.slowmode_sec || 0), "", () => openPop(b, SLOW.map(x => ({ label: x ? x + " " + _t("с") : _t("Выключить"), value: x })), async sec => {
    const { error } = await sb.rpc("set_channel_slowmode", { p_channel: curChannel.id, p_sec: sec });
    if (error) return say($("srvMsg"), friendlyError(error));
    curChannel.slowmode_sec = sec; const c = serverChannels.find(x => x.id === curChannel.id); if (c) c.slowmode_sec = sec;
    b.textContent = slowLabel(sec);
  }));
  bar.appendChild(b);
  bar.appendChild(mkBtn(_t("Журнал модерации"), "", openModLog));
  if (curServer.role === "owner") {
    const f = mkBtn((curServer.filter_profanity === false ? "☐ " : "☑ ") + _t("Фильтр мата"), "", () => saveSrvModeration(!(curServer.filter_profanity !== false), !!curServer.block_links));
    const l = mkBtn((curServer.block_links ? "☑ " : "☐ ") + _t("Запрет ссылок"), "", () => saveSrvModeration(curServer.filter_profanity !== false, !curServer.block_links));
    bar.append(f, l);
  }
}
async function saveSrvModeration(filter, links){
  const { error } = await sb.rpc("set_server_moderation", { p_server: curServer.id, p_filter: filter, p_links: links });
  if (error) return say($("srvMsg"), friendlyError(error));
  curServer.filter_profanity = filter; curServer.block_links = links;
  const f = myServers.find(x => x.id === curServer.id); if (f) { f.filter_profanity = filter; f.block_links = links; }
  renderChannels();
}
const MODLOG_TXT = { mute: "замьютил(а)", unmute: "снял(а) мут с", ban: "забанил(а)", unban: "разбанил(а)", kick: "выгнал(а)", role: "сменил(а) роль", delete_msg: "удалил(а) сообщение", slowmode: "медленный режим", settings: "настройки модерации" };
async function openModLog(){
  const { data, error } = await sb.from("server_mod_log").select("actor,action,target,details,created_at").eq("server_id", curServer.id).order("created_at", { ascending: false }).limit(60);
  if (error) return say($("srvMsg"), friendlyError(error));
  await fetchAuthors((data || []).flatMap(r => [r.actor, r.target]).filter(Boolean));
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("div"); d.className = "pdlg modlog";
  const h = document.createElement("strong"); h.textContent = "🛡 " + _t("Журнал модерации");
  const list = document.createElement("div"); list.className = "modlog-list";
  if (!(data || []).length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Записей пока нет."); list.appendChild(p); }
  (data || []).forEach(r => {
    const row = document.createElement("div"); row.className = "modlog-row";
    const t = document.createElement("small"); t.textContent = new Date(r.created_at).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" });
    const x = document.createElement("span");
    x.textContent = (r.actor ? authorName(r.actor) : _t("Система")) + " " + _t(MODLOG_TXT[r.action] || r.action) + (r.target ? " " + authorName(r.target) : "") + (r.details ? " · " + r.details : "");
    row.append(t, x); list.appendChild(row);
  });
  const c = document.createElement("button"); c.type = "button"; c.className = "btn"; c.textContent = _t("Закрыть"); c.addEventListener("click", () => back.remove());
  d.append(h, list, c); back.appendChild(d); document.body.appendChild(back);
  back.addEventListener("click", e => { if (e.target === back) back.remove(); });
}
let mutesFor = null;
setInterval(() => { try { if (session && currentPage() === "server" && curServer && mutesFor !== curServer.id && isSrvAdmin()) { mutesFor = curServer.id; loadSrvMutes().then(() => { if (curServer && $("memberList")) renderMembers(); }); } else if (currentPage() !== "server") mutesFor = null; } catch (e) {} }, 1500);


/* ---------- V33: роли сервера, закрытые каналы, ветки, эмодзи сервера ---------- */
let srvRoles = [], srvMemberRoles = new Map(), srvEmojis = [], rolesFor = null;
async function loadSrvExtras(){
  if (!sb || !curServer) return;
  const sid = curServer.id;
  const [r, mr, em] = await Promise.all([
    sb.from("server_roles").select("id,name,color,position").eq("server_id", sid).order("position").order("id"),
    sb.from("server_member_roles").select("role_id,user_id").eq("server_id", sid),
    sb.from("server_emojis").select("id,name,path").eq("server_id", sid).order("name")
  ]);
  if (!curServer || curServer.id !== sid) return;
  srvRoles = r.data || []; srvEmojis = em.data || [];
  srvMemberRoles = new Map();
  (mr.data || []).forEach(x => { if (!srvMemberRoles.has(x.user_id)) srvMemberRoles.set(x.user_id, []); srvMemberRoles.get(x.user_id).push(x.role_id); });
}
function rolesOf(uid){ const ids = srvMemberRoles.get(uid) || []; return srvRoles.filter(r => ids.includes(r.id)); }
function roleColor(uid){ const r = rolesOf(uid); return r.length ? r[0].color : null; }
function emojiUrl(path){ try { return sb.storage.from("server-emojis").getPublicUrl(path).data.publicUrl; } catch (e) { return ""; } }
function emojify(p){
  if (!srvEmojis.length || !p || !/:[a-z0-9_]{2,20}:/.test(p.textContent)) return;
  const map = new Map(srvEmojis.map(e => [e.name, e]));
  const parts = p.textContent.split(/(:[a-z0-9_]{2,20}:)/);
  if (!parts.some(x => map.has(x.slice(1, -1)))) return;
  p.replaceChildren();
  parts.forEach(x => {
    const e = /^:[a-z0-9_]{2,20}:$/.test(x) && map.get(x.slice(1, -1));
    if (e) { const i = document.createElement("img"); i.className = "srv-emoji"; i.alt = x; i.title = x; i.src = emojiUrl(e.path); p.appendChild(i); }
    else if (x) p.appendChild(document.createTextNode(x));
  });
}
function decorateSrvMessage(item, m){
  const hd = Array.from(item.children).find(c => String(c.className) === "row");
  const st = hd && Array.from(hd.children).find(c => c.tagName === "STRONG");
  if (st && m.user_id && !st.style.color) { const c = roleColor(m.user_id); if (c) st.style.color = c; }
  emojify(Array.from(item.children).find(c => c.tagName === "P"));
}
/* ветки (треды) */
function threadButton(area, item, m){
  const arr = area.id === "chatMessages" ? chatMessages : area.id === "srvMessages" ? srvMessages : area.id === "dmMessages" ? dmMessages : null;
  if (!arr || !m || !m.id) return;
  const replies = arr.filter(x => x.reply_to === m.id);
  if (!replies.length) return;
  const b = document.createElement("button"); b.type = "button"; b.className = "thread-btn";
  b.textContent = "💬 " + replies.length + " " + _t("ответов в ветке");
  b.addEventListener("click", e => { e.stopPropagation(); openThread(area.id === "chatMessages" ? "chat" : area.id === "srvMessages" ? "srv" : "dm", m, arr); });
  item.appendChild(b);
}
function openThread(feed, root, arr){
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("div"); d.className = "pdlg thread-dlg";
  const h = document.createElement("strong"); h.textContent = "💬 " + _t("Ветка");
  const list = document.createElement("div"); list.className = "modlog-list";
  [root].concat(arr.filter(x => x.reply_to === root.id)).forEach((m, i) => {
    const row = document.createElement("div"); row.className = "modlog-row" + (i === 0 ? " thread-root" : "");
    const t = document.createElement("small"); t.textContent = authorName(msgUser(m)) + " · " + new Date(m.created_at).toLocaleTimeString(LOCALE, { timeStyle: "short" });
    const x = document.createElement("span"); x.textContent = plainContent(m.content);
    row.append(t, x); list.appendChild(row);
  });
  const btns = document.createElement("div"); btns.className = "btns";
  const r = document.createElement("button"); r.type = "button"; r.className = "btn primary"; r.textContent = _t("Ответить в ветке");
  r.addEventListener("click", () => { back.remove(); setReply(feed, root); const inp = $(feed === "chat" ? "chatInput" : feed === "srv" ? "srvInput" : "dmInput"); if (inp) inp.focus(); });
  const c = document.createElement("button"); c.type = "button"; c.className = "btn"; c.textContent = _t("Закрыть"); c.addEventListener("click", () => back.remove());
  btns.append(r, c); d.append(h, list, btns); back.appendChild(d); document.body.appendChild(back);
  back.addEventListener("click", e => { if (e.target === back) back.remove(); });
}
/* управление ролями */
function memberRoleButton(m, btns){
  if (!isSrvAdmin() || !srvRoles.length) return;
  const b = mkBtn(_t("Роли"), "", () => {
    const mine = (srvMemberRoles.get(m.user_id) || []);
    openPop(b, srvRoles.map(r => ({ label: (mine.includes(r.id) ? "✓ " : "　") + r.name, value: r.id })), async rid => {
      const has = mine.includes(rid);
      const res = has ? await sb.from("server_member_roles").delete().eq("role_id", rid).eq("user_id", m.user_id)
                      : await sb.from("server_member_roles").insert({ role_id: rid, server_id: curServer.id, user_id: m.user_id });
      if (res.error) return say($("srvMsg"), friendlyError(res.error));
      await loadSrvExtras(); renderMembers();
    });
  });
  btns.push(b);
}
function openRolesDialog(){
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("form"); d.className = "pdlg"; d.noValidate = true;
  const h = document.createElement("strong"); h.textContent = "🎭 " + _t("Роли сервера");
  const list = document.createElement("div"); list.className = "modlog-list";
  const draw = () => {
    list.replaceChildren();
    if (!srvRoles.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Ролей пока нет."); list.appendChild(p); }
    srvRoles.forEach(r => {
      const row = document.createElement("div"); row.className = "role-row";
      const dot = document.createElement("span"); dot.className = "role-dot"; dot.style.background = r.color;
      const n = document.createElement("strong"); n.textContent = r.name; n.style.color = r.color;
      const cnt = document.createElement("small"); cnt.textContent = Array.from(srvMemberRoles.values()).filter(a => a.includes(r.id)).length + " " + _t("участников");
      const del = mkBtn(_t("Удалить"), "danger", async () => { const res = await sb.from("server_roles").delete().eq("id", r.id); if (res.error) return say(msg, friendlyError(res.error)); await loadSrvExtras(); draw(); renderMembers(); });
      row.append(dot, n, cnt, del); list.appendChild(row);
    });
  };
  const nm = document.createElement("input"); nm.maxLength = 20; nm.placeholder = _t("Название роли (например, VIP)"); nm.autocomplete = "off";
  const col = document.createElement("input"); col.type = "color"; col.value = "#a78bfa"; col.className = "role-color";
  const add = document.createElement("button"); add.type = "submit"; add.className = "btn primary"; add.textContent = _t("Создать роль");
  const msg = document.createElement("div"); msg.className = "msg";
  const c = document.createElement("button"); c.type = "button"; c.className = "btn"; c.textContent = _t("Закрыть"); c.addEventListener("click", () => back.remove());
  const row2 = document.createElement("div"); row2.className = "role-new"; row2.append(nm, col, add);
  d.append(h, list, row2, msg, c); back.appendChild(d); document.body.appendChild(back);
  back.addEventListener("click", e => { if (e.target === back) back.remove(); });
  d.addEventListener("submit", async e => {
    e.preventDefault();
    const name = nm.value.trim(); if (!name) return say(msg, _t("Введи название роли."));
    const res = await sb.from("server_roles").insert({ server_id: curServer.id, name, color: col.value, position: srvRoles.length });
    if (res.error) return say(msg, friendlyError(res.error));
    nm.value = ""; await loadSrvExtras(); draw(); renderMembers();
  });
  draw();
}
function channelAccessButton(bar){
  if (!isSrvAdmin() || !curChannel) return;
  const cur = curChannel.allowed_roles || [];
  const label = cur.length ? "🔒 " + _t("Доступ: ") + srvRoles.filter(r => cur.includes(r.id)).map(r => r.name).join(", ") : "🔓 " + _t("Доступ: все");
  const b = mkBtn(label, "", () => {
    if (!srvRoles.length) return say($("srvMsg"), _t("Сначала создай роли в «Роли сервера»."));
    openPop(b, [{ label: _t("Все участники"), value: 0 }].concat(srvRoles.map(r => ({ label: (cur.includes(r.id) ? "✓ " : "　") + r.name, value: r.id }))), async rid => {
      const next = rid === 0 ? [] : (cur.includes(rid) ? cur.filter(x => x !== rid) : cur.concat(rid));
      const { error } = await sb.rpc("set_channel_roles", { p_channel: curChannel.id, p_roles: next });
      if (error) return say($("srvMsg"), friendlyError(error));
      curChannel.allowed_roles = next.length ? next : null; const ch = serverChannels.find(x => x.id === curChannel.id); if (ch) ch.allowed_roles = curChannel.allowed_roles;
      renderChannels();
    });
  });
  bar.appendChild(b);
  bar.appendChild(mkBtn(_t("Роли сервера"), "", openRolesDialog));
  bar.appendChild(mkBtn(_t("Эмодзи сервера"), "", openEmojiDialog));
}
/* эмодзи сервера */
function openEmojiDialog(){
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("form"); d.className = "pdlg"; d.noValidate = true;
  const h = document.createElement("strong"); h.textContent = "😎 " + _t("Эмодзи сервера");
  const hint = document.createElement("p"); hint.className = "hint"; hint.textContent = _t("PNG, WebP или GIF до 256 КБ. В чате пиши :название: — появится картинка. До 30 штук.");
  const list = document.createElement("div"); list.className = "emoji-grid";
  const draw = () => {
    list.replaceChildren();
    srvEmojis.forEach(e => {
      const c = document.createElement("div"); c.className = "emoji-cell";
      const i = document.createElement("img"); i.src = emojiUrl(e.path); i.alt = e.name;
      const n = document.createElement("small"); n.textContent = ":" + e.name + ":";
      const x = mkBtn("✕", "danger", async () => { const r = await sb.from("server_emojis").delete().eq("id", e.id); if (r.error) return say(msg, friendlyError(r.error)); try { await sb.storage.from("server-emojis").remove([e.path]); } catch (er) {} await loadSrvExtras(); draw(); });
      c.append(i, n, x); list.appendChild(c);
    });
  };
  const nm = document.createElement("input"); nm.maxLength = 20; nm.placeholder = _t("название (латиница, цифры, _)"); nm.autocomplete = "off";
  const f = document.createElement("input"); f.type = "file"; f.accept = "image/png,image/webp,image/gif";
  const add = document.createElement("button"); add.type = "submit"; add.className = "btn primary"; add.textContent = _t("Добавить");
  const msg = document.createElement("div"); msg.className = "msg";
  const c = document.createElement("button"); c.type = "button"; c.className = "btn"; c.textContent = _t("Закрыть"); c.addEventListener("click", () => back.remove());
  d.append(h, hint, list, nm, f, add, msg, c); back.appendChild(d); document.body.appendChild(back);
  back.addEventListener("click", e => { if (e.target === back) back.remove(); });
  d.addEventListener("submit", async e => {
    e.preventDefault();
    const name = nm.value.trim().toLowerCase(), file = f.files && f.files[0];
    if (!/^[a-z0-9_]{2,20}$/.test(name)) return say(msg, _t("Название: 2–20 символов, латиница, цифры и _."));
    if (!file || !/^image\/(png|webp|gif)$/.test(file.type)) return say(msg, _t("Выбери PNG, WebP или GIF."));
    if (file.size > 262144) return say(msg, _t("Файл больше 256 КБ."));
    const ext = file.type === "image/gif" ? "gif" : file.type === "image/webp" ? "webp" : "png";
    const path = curServer.id + "/" + newCallId() + "." + ext;
    const up = await sb.storage.from("server-emojis").upload(path, file, { contentType: file.type });
    if (up.error) return say(msg, _t("Не удалось загрузить файл."));
    const r = await sb.from("server_emojis").insert({ server_id: curServer.id, name, path });
    if (r.error) { try { await sb.storage.from("server-emojis").remove([path]); } catch (er) {} return say(msg, friendlyError(r.error)); }
    nm.value = ""; f.value = ""; await loadSrvExtras(); draw();
  });
  draw();
}
setInterval(() => { try { if (session && currentPage() === "server" && curServer && rolesFor !== curServer.id) { rolesFor = curServer.id; loadSrvExtras().then(() => { if (!curServer) return; renderMembers(); renderChannels(); renderSrvMessages(false); }); } else if (currentPage() !== "server") rolesFor = null; } catch (e) {} }, 1400);


