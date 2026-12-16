/* ---------- Журнал действий администрации ---------- */
const AUDIT_LABELS = {
  sanction_warning: _t("выдал предупреждение"), sanction_mute: _t("выдал мут"), sanction_ban: _t("выдал бан"), sanction_revoked: _t("снял наказание"),
  report_open: _t("вернул жалобу в очередь"), report_in_progress: _t("взял жалобу в работу"), report_resolved: _t("рассмотрел жалобу"), report_dismissed: _t("отклонил жалобу"),
  appeal_accepted: _t("принял апелляцию"), appeal_rejected: _t("отклонил апелляцию"), role_set: _t("назначил роль"), role_removed: _t("снял роль"), content_removed: _t("удалил сообщение"), announce_add: _t("опубликовал объявление"), announce_end: _t("убрал объявление"), feature_on: _t("включил функцию"), feature_off: _t("выключил функцию"), coins_grant: _t("выдал монеты"), post_deleted: _t("удалил пост")
};
async function loadAudit(){
  const msg = $("auditMsg"), list = $("auditList");
  if (!sb || !session || !["owner","admin"].includes(staffRole)) return;
  say(msg, _t("Загружаю…"), "ok");
  const { data, error } = await sb.from("admin_audit")
    .select("id,actor_name,action,target_name,details,created_at").order("created_at", { ascending: false }).limit(100);
  if (error) { say(msg, friendlyError(error)); return; }
  say(msg, "");
  list.replaceChildren();
  if (!data || !data.length) {
    const p = document.createElement("p");
    p.className = "hint"; p.textContent = _t("Записей пока нет.");
    list.appendChild(p);
    return;
  }
  data.forEach(r => {
    const item = document.createElement("div");
    item.className = "audit-item";
    const title = document.createElement("strong");
    title.textContent = (r.actor_name || _t("система")) + " " + (AUDIT_LABELS[r.action] || r.action) + (r.target_name ? " → " + r.target_name : "");
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = fmtDT(r.created_at) + (r.details ? " · " + detailsT(r.details) : "");
    item.append(title, meta);
    list.appendChild(item);
  });
}
$("auditRefresh").addEventListener("click", loadAudit);

async function loadEditArchive(){
  const msg = $("archiveEditMsg"), list = $("archiveEditList");
  if (!sb || !session || staffRole !== "owner") return;
  const { data, error } = await sb.from("edited_messages_archive")
    .select("id,source,message_id,user_id,old_content,edited_at").order("edited_at", { ascending: false }).limit(200);
  if (error) { say(msg, friendlyError(error)); return; }
  say(msg, "");
  const rows = data || [];
  await fetchAuthors(rows.map(r => r.user_id).filter(Boolean));
  list.replaceChildren();
  if (!rows.length) {
    const p = document.createElement("p");
    p.className = "chat-empty"; p.textContent = _t("Изменённых сообщений нет.");
    list.appendChild(p);
    return;
  }
  const where = { chat: _t("общий чат"), server: _t("сервер"), dm: _t("личные сообщения"), post: _t("лента") };
  rows.forEach(r => {
    const item = document.createElement("article");
    item.className = "chat-message";
    const author = document.createElement("strong");
    author.textContent = authorName(r.user_id);
    item.dataset.i = author.textContent.charAt(0).toUpperCase();
    const body = document.createElement("p");
    body.textContent = r.old_content;
    const time = document.createElement("time");
    time.textContent = _t("Изменено: ") + fmtDT(r.edited_at) + " · " + (where[r.source] || r.source);
    item.append(author, body, time);
    list.appendChild(item);
  });
}


/* ---------- Жалобы ---------- */
const REASON_LABELS = { spam: _t("Спам"), abuse: _t("Оскорбления или травля"), inappropriate: _t("Неприемлемое содержимое"), scam: _t("Обман или мошенничество"), other: _t("Другое") };
const SOURCE_LABELS = { chat: _t("сообщение в общем чате"), dm: _t("личное сообщение"), server: _t("сообщение на сервере"), user: _t("пользователь"), post: _t("пост в ленте"), comment: _t("комментарий в ленте") };
const STATUS_LABELS = { open: _t("новая"), in_progress: _t("в работе"), resolved: _t("решена"), dismissed: _t("отклонена") };
let reportCtx = null;
let reportOpener = null;

function reportLink(onClick){
  const b = document.createElement("button");
  b.type = "button"; b.className = "rep"; b.textContent = _t("Пожаловаться");
  b.addEventListener("click", onClick);
  return b;
}
function openReport(ctx){
  if (!sb || !session) return;
  reportCtx = ctx;
  reportOpener = document.activeElement;
  $("reportTitle").textContent = _t("Пожаловаться: ") + authorName(ctx.target_user);
  const q = $("reportQuote");
  q.classList.toggle("hidden", !ctx.quote);
  q.textContent = ctx.quote ? "«" + ctx.quote + "»" : "";
  $("reportReason").value = "spam";
  $("reportDetails").value = "";
  say($("reportMsg"), "");
  $("reportSubmit").classList.remove("hidden");
  $("reportSubmit").disabled = false;
  $("reportModal").classList.remove("hidden");
  $("reportReason").focus();
}
function closeReport(){
  $("reportModal").classList.add("hidden");
  reportCtx = null;
  if (reportOpener && reportOpener.focus && document.contains(reportOpener)) reportOpener.focus();
  reportOpener = null;
}
$("reportCancel").addEventListener("click", closeReport);
$("reportModal").addEventListener("click", e => { if (e.target === $("reportModal")) closeReport(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && reportCtx) closeReport(); });
$("reportForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("reportMsg");
  run(e.target, msg, async () => {
    const ctx = reportCtx;
    if (!ctx || !session) return;
    const details = $("reportDetails").value.trim();
    if (details.length > 300) return say(msg, _t("Описание — не длиннее 300 символов."));
    const row = { source: ctx.source, reason: $("reportReason").value, details: details || null };
    if (ctx.source === "user") row.target_user = ctx.target_user; else row.source_id = ctx.source_id;
    const { error } = await sb.from("reports").insert(row);
    if (error) throw error;
    say(msg, _t("Жалоба отправлена. Спасибо!"), "ok");
    $("reportSubmit").classList.add("hidden");
  });
});

/* Страница жалоб для персонала */
async function loadReports(){
  const msg = $("reportsMsg"), list = $("reportsList");
  if (!sb || !session || !REPORT_ROLES.includes(staffRole)) return;
  say(msg, _t("Загружаю…"), "ok");
  loadSanctionsList();
  let q = sb.from("reports")
    .select("id,reporter,target_user,target_username,source,content_snapshot,reason,details,status,created_at,handled_by,handled_at,context")
    .order("created_at", { ascending: false }).limit(100);
  const f = $("reportFilter").value;
  if (f === "open" || f === "in_progress") q = q.eq("status", f);
  else if (f === "closed") q = q.in("status", ["resolved", "dismissed"]);
  const { data, error } = await q;
  if (error) { say(msg, friendlyError(error)); return; }
  const rows = data || [];
  await fetchAuthors(rows.flatMap(r => [r.reporter, r.handled_by]));
  say(msg, "");
  list.replaceChildren();
  const premList = $("reportsPremiumList");
  premList.replaceChildren();
  const premRows = rows.filter(r => r.reporter && premiumActive(authorCache.get(r.reporter)) && r.status !== "resolved" && r.status !== "dismissed");
  const premIds = new Set(premRows.map(r => r.id));
  $("reportsPremium").classList.toggle("hidden", !premRows.length);
  if (!rows.length) {
    const p = document.createElement("p");
    p.className = "chat-empty"; p.textContent = _t("Жалоб нет.");
    list.appendChild(p);
    return;
  }
  const fmt = d => new Date(d).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" });
  const fill = (list, arr) => arr.forEach(r => {
    const item = document.createElement("article");
    item.className = "report";
    const head = document.createElement("strong");
    head.textContent = _t("Жалоба №") + r.id + " · " + (REASON_LABELS[r.reason] || r.reason);
    const badge = document.createElement("span");
    badge.className = "badge"; badge.textContent = STATUS_LABELS[r.status] || r.status;
    head.appendChild(badge);
    const who = document.createElement("div");
    who.className = "meta";
    who.textContent = _t("На: @") + (r.target_username || "?") + (r.target_user ? "" : _t(" (аккаунт удалён)")) +
      _t(" · Тип: ") + (SOURCE_LABELS[r.source] || r.source) + (r.context ? " (" + contextT(r.context) + ")" : "") +
      _t(" · От: ") + (r.reporter ? authorName(r.reporter) : _t("удалённый аккаунт")) +
      " · " + fmt(r.created_at);
    item.append(head, who);
    if (r.content_snapshot) {
      const quote = document.createElement("p");
      quote.className = "quote"; quote.textContent = r.content_snapshot;
      item.appendChild(quote);
    }
    if (r.details) {
      const d = document.createElement("p");
      d.style.margin = "0"; d.textContent = _t("Комментарий: ") + r.details;
      item.appendChild(d);
    }
    if (r.handled_at) {
      const h = document.createElement("div");
      h.className = "meta";
      h.textContent = _t("Обработал: ") + (r.handled_by ? authorName(r.handled_by) : _t("удалённый аккаунт")) + " · " + fmt(r.handled_at);
      item.appendChild(h);
    }
    const btns = document.createElement("div");
    btns.className = "btns";
    if (r.status === "open") btns.appendChild(mkBtn(_t("В работу"), "", () => setReportStatus(r.id, "in_progress")));
    if (r.status === "open" || r.status === "in_progress") {
      btns.appendChild(mkBtn(_t("Решено"), "primary", () => setReportStatus(r.id, "resolved")));
      btns.appendChild(mkBtn(_t("Отклонить"), "danger", () => setReportStatus(r.id, "dismissed")));
    } else btns.appendChild(mkBtn(_t("Открыть снова"), "", () => setReportStatus(r.id, "open")));
    if (r.target_user) btns.appendChild(mkBtn(_t("Наказать…"), "danger", () => openSanction({ target_user: r.target_user, report_id: r.id, reason: REASON_LABELS[r.reason] || "" })));
    btns.append(...quickButtons(r, loadReports));
    item.appendChild(btns);
    list.appendChild(item);
  });
  fill(premList, premRows);
  fill(list, rows.filter(r => !premIds.has(r.id)));
}
async function setReportStatus(id, status){
  const msg = $("reportsMsg");
  say(msg, "");
  const { data, error } = await sb.from("reports").update({ status }).eq("id", id).select("id");
  if (error) { say(msg, friendlyError(error)); return; }
  if (!data || !data.length) { say(msg, _t("Не удалось изменить статус: нет прав.")); return; }
  loadReports();
}
$("reportFilter").addEventListener("change", loadReports);
$("reportsRefresh").addEventListener("click", loadReports);

/* ---------- Санкции ---------- */
const SANCTION_LABELS = { warning: _t("Предупреждение"), mute: _t("Мут"), ban: _t("Бан") };
const DURATIONS = [[_t("1 час"), 1], [_t("1 день"), 24], [_t("7 дней"), 168], [_t("30 дней"), 720], [_t("Навсегда"), 0]];
const fmtDT = d => new Date(d).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" });
const isActive = s => !s.revoked_at && (!s.expires_at || new Date(s.expires_at) > new Date());
let mySanctions = [];
let sanctionCtx = null;
let sanctionOpener = null;

/* Что видит сам игрок: действующий мут и ещё не прочитанные предупреждения */
function activeMute(){
  const list = mySanctions.filter(s => s.kind === "mute" && isActive(s));
  list.sort((a, b) => new Date(b.expires_at) - new Date(a.expires_at));
  return list[0] || null;
}
function muteText(s){ return _t("Модерация заглушила тебя до ") + fmtDT(s.expires_at) + _t(". Причина: ") + s.reason; }
async function loadMySanctions(){
  if (!sb || !session) return;
  const { data, error } = await sb.from("sanctions")
    .select("id,kind,reason,expires_at,created_at,seen_at,revoked_at")
    .eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(50);
  if (error || !session) return;
  mySanctions = data || [];
  if (mySanctions.some(s => s.kind === "ban" && isActive(s))) await loadBanAppeals();
  if (!session) return;
  renderSanctionBar();
}
function renderSanctionBar(){
  const bar = $("sanctionBar");
  bar.replaceChildren();
  const items = [];
  const mute = activeMute();
  if (mute) {
    const el = document.createElement("div");
    el.className = "sanction-item mute";
    const t = document.createElement("span");
    t.textContent = "🔇 " + muteText(mute);
    el.append(t, mkBtn(_t("Обжаловать"), "", () => go("appeal")));
    items.push(el);
  }
  mySanctions.filter(s => s.kind === "warning" && !s.revoked_at && !s.seen_at).forEach(s => {
    const el = document.createElement("div");
    el.className = "sanction-item";
    const t = document.createElement("span");
    t.textContent = _t("⚠️ Предупреждение от модерации: ") + s.reason;
    el.append(t, mkBtn(_t("Понятно"), "", () => ackWarning(s.id)));
    items.push(el);
  });
  items.forEach(i => bar.appendChild(i));
  bar.classList.toggle("hidden", items.length === 0);
  renderBanScreen();
}
/* ---------- Экран блокировки ---------- */
let banAppeals = [];       // мои последние апелляции
let banTimer = null, banPoll = null;
let logoutTarget = null;   // куда вести после выхода

function activeBan(){
  const key = s => s.expires_at ? new Date(s.expires_at).getTime() : Infinity;
  const list = mySanctions.filter(s => s.kind === "ban" && isActive(s));
  list.sort((a, b) => key(b) > key(a) ? 1 : key(b) < key(a) ? -1 : 0);
  return list[0] || null;
}
async function loadBanAppeals(){
  if (!sb || !session) return;
  const { data } = await sb.from("appeals").select("id,status,staff_reply,created_at,handled_at,sanction_id")
    .eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(5);
  banAppeals = data || [];
}
async function refreshBan(){
  await loadMySanctions();
}
function renderBanScreen(){
  const ban = session ? activeBan() : null;
  $("banScreen").classList.toggle("hidden", !ban);
  if (document.body && document.body.classList) document.body.classList.toggle("banned", !!ban);
  clearTimeout(banTimer); banTimer = null;
  if (!ban) {
    clearInterval(banPoll); banPoll = null;
    $("banAppealForm").classList.add("hidden");
    return;
  }
  $("banInfo").replaceChildren(
    statRow(_t("Причина"), ban.reason),
    statRow(_t("Дата начала"), fmtDT(ban.created_at)),
    statRow(_t("Срок"), ban.expires_at ? _t("до ") + fmtDT(ban.expires_at) : _t("Бессрочно"))
  );
  const mine = banAppeals.find(a => a.sanction_id === ban.id);
  const note = $("banAppealStatus");
  note.classList.toggle("hidden", !mine);
  if (mine) {
    if (mine.status === "open") note.textContent = _t("Апелляция отправлена ") + fmtDT(mine.created_at) + _t(" и ждёт рассмотрения. Ответ появится здесь.");
    else if (mine.status === "accepted") note.textContent = _t("Апелляция одобрена. Нажми «Проверить снова».");
    else note.textContent = _t("Апелляция отклонена") + (mine.staff_reply ? ": " + mine.staff_reply.replace(/[.!?\s]+$/, "") + "." : ".") + _t(" Новую можно подать через сутки.");
  }
  const pending = !!mine && mine.status === "open";
  $("banAppealBtn").classList.toggle("hidden", pending);
  if (pending) $("banAppealForm").classList.add("hidden");
  if (ban.expires_at) {
    const ms = new Date(ban.expires_at).getTime() - Date.now() + 500;
    banTimer = setTimeout(() => { renderBanScreen(); renderSanctionBar(); }, Math.max(1000, Math.min(ms, 2147000000)));
  }
  if (!banPoll) banPoll = setInterval(refreshBan, 30000);
}
$("banAppealBtn").addEventListener("click", () => {
  const f = $("banAppealForm");
  f.classList.toggle("hidden");
  if (!f.classList.contains("hidden")) $("banAppealText").focus();
});
$("banRecheckBtn").addEventListener("click", refreshBan);
$("banLogoutBtn").addEventListener("click", async () => {
  if (!sb) return;
  logoutTarget = "login";
  await sb.auth.signOut();
});
$("banAppealForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("banAppealMsg");
  run(e.target, msg, async () => {
    const text = $("banAppealText").value.trim();
    if (text.length < 20 || text.length > 1000) return say(msg, _t("Апелляция — от 20 до 1000 символов."));
    const { error } = await sb.rpc("submit_appeal", { p_username: null, p_message: text });
    if (error) throw error;
    $("banAppealText").value = "";
    say(msg, "");
    $("banAppealForm").classList.add("hidden");
    await loadBanAppeals();
    renderBanScreen();
  });
});

async function ackWarning(id){
  if (!sb || !session) return;
  const { data, error } = await sb.from("sanctions").update({ seen_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data || !data.length) return;
  const s = mySanctions.find(x => x.id === id);
  if (s) s.seen_at = new Date().toISOString();
  renderSanctionBar();
}

/* Окно «Наказать» (персонал) */
function syncSanctionDuration(){
  const kind = $("sanctionKind").value, sel = $("sanctionDuration"), mod = staffRole === "moderator";
  let opts;
  if (kind === "warning") opts = [];
  else if (kind === "mute") opts = DURATIONS.filter(d => d[1] > 0 && (!mod || d[1] <= 168));
  else opts = DURATIONS.filter(d => d[1] === 0 || d[1] >= 24);
  sel.replaceChildren(...opts.map(([t, h]) => {
    const o = document.createElement("option");
    o.value = String(h); o.textContent = t;
    return o;
  }));
  sel.disabled = kind === "warning";
  $("sanctionDurationLabel").classList.toggle("hidden", kind === "warning");
}
function openSanction(ctx){
  if (!sb || !session || !REPORT_ROLES.includes(staffRole)) return;
  sanctionCtx = ctx;
  sanctionOpener = document.activeElement;
  $("sanctionTitle").textContent = _t("Наказать: ") + authorName(ctx.target_user);
  const kinds = staffRole === "moderator" ? ["warning", "mute"] : ["warning", "mute", "ban"];
  $("sanctionKind").replaceChildren(...kinds.map(k => {
    const o = document.createElement("option");
    o.value = k; o.textContent = SANCTION_LABELS[k];
    return o;
  }));
  $("sanctionKind").value = "warning";
  syncSanctionDuration();
  $("sanctionReason").value = ctx.reason ? (_t("Жалоба: ") + ctx.reason).slice(0, 200) : "";
  $("sanctionResolve").checked = !!ctx.report_id;
  $("sanctionResolveLabel").classList.toggle("hidden", !ctx.report_id);
  say($("sanctionMsg"), "");
  $("sanctionModal").classList.remove("hidden");
  $("sanctionKind").focus();
}
function closeSanction(){
  $("sanctionModal").classList.add("hidden");
  sanctionCtx = null;
  if (sanctionOpener && sanctionOpener.focus && document.contains(sanctionOpener)) sanctionOpener.focus();
  sanctionOpener = null;
}
$("sanctionKind").addEventListener("change", syncSanctionDuration);
$("sanctionCancel").addEventListener("click", closeSanction);
$("sanctionModal").addEventListener("click", e => { if (e.target === $("sanctionModal")) closeSanction(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && sanctionCtx) closeSanction(); });
$("sanctionForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("sanctionMsg");
  run(e.target, msg, async () => {
    const ctx = sanctionCtx;
    if (!ctx || !session) return;
    const kind = $("sanctionKind").value;
    const reason = $("sanctionReason").value.trim();
    if (reason.length < 3 || reason.length > 200) return say(msg, _t("Причина — от 3 до 200 символов."));
    const row = { user_id: ctx.target_user, kind, reason };
    if (ctx.report_id) row.report_id = ctx.report_id;
    if (kind !== "warning") {
      const h = Number($("sanctionDuration").value);
      if (h > 0) row.expires_at = new Date(Date.now() + h * 3600 * 1000).toISOString();
    }
    const { error } = await sb.from("sanctions").insert(row);
    if (error) throw error;
    if (ctx.report_id && $("sanctionResolve").checked) {
      await sb.from("reports").update({ status: "resolved" }).eq("id", ctx.report_id);
    }
    closeSanction();
    loadReports();
  });
});

/* Список действующих санкций (персонал) */
async function loadSanctionsList(){
  const list = $("sanctionsList"), msg = $("sanctionsMsg");
  if (!sb || !session || !REPORT_ROLES.includes(staffRole)) return;
  const { data, error } = await sb.from("sanctions")
    .select("id,user_id,kind,reason,expires_at,created_at,issued_by,revoked_at")
    .is("revoked_at", null).order("created_at", { ascending: false }).limit(100);
  if (error) { say(msg, friendlyError(error)); return; }
  const rows = (data || []).filter(isActive);
  await fetchAuthors(rows.flatMap(s => [s.user_id, s.issued_by]));
  say(msg, "");
  list.replaceChildren();
  if (!rows.length) {
    const p = document.createElement("p");
    p.className = "hint"; p.textContent = _t("Действующих санкций нет.");
    list.appendChild(p);
    return;
  }
  rows.forEach(s => {
    const note = SANCTION_LABELS[s.kind] + (s.kind === "warning" ? "" : (s.expires_at ? _t(" до ") + fmtDT(s.expires_at) : _t(" навсегда"))) +
      " · " + s.reason + _t(" · выдал: ") + (s.issued_by ? authorName(s.issued_by) : _t("удалённый аккаунт"));
    const btns = (s.kind === "ban" && staffRole === "moderator") ? [] : [mkBtn(_t("Снять"), "", () => revokeSanction(s.id))];
    list.appendChild(personRow(s.user_id, btns, note));
  });
}
async function revokeSanction(id){
  const msg = $("sanctionsMsg");
  say(msg, "");
  const { data, error } = await sb.from("sanctions").update({ revoked_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error) { say(msg, friendlyError(error)); return; }
  if (!data || !data.length) { say(msg, _t("Не удалось снять: нет прав.")); return; }
  loadSanctionsList();
}

