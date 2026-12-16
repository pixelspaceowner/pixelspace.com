/* ---------- Апелляции (для всех) ---------- */
const APPEAL_STATUS = { open: _t("на рассмотрении"), accepted: _t("принята, наказание снято"), rejected: _t("отклонена") };
$("appealForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("appealMsg");
  run(e.target, msg, async () => {
    const username = $("appealUsername").value.trim();
    const text = $("appealText").value.trim();
    if (!USERNAME_RE.test(username)) return say(msg, _t("Введи свой username: 3–24 символа, латиница, цифры и _."));
    if (text.length < 20 || text.length > 1000) return say(msg, _t("Опиши ситуацию: от 20 до 1000 символов."));
    const { data, error } = await sb.rpc("submit_appeal", { p_username: username, p_message: text });
    if (error) throw error;
    $("appealText").value = "";
    $("appealCode").textContent = data;
    $("appealResult").classList.remove("hidden");
    $("checkUsername").value = username;
    $("checkCode").value = data;
    say(msg, _t("Апелляция отправлена."), "ok");
  });
});
$("checkForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("checkMsg"), box = $("checkReply");
  box.classList.add("hidden");
  run(e.target, msg, async () => {
    const username = $("checkUsername").value.trim();
    const code = $("checkCode").value.trim();
    if (!USERNAME_RE.test(username) || !code) return say(msg, _t("Введи username и код апелляции."));
    const { data, error } = await sb.rpc("appeal_status", { p_username: username, p_code: code });
    if (error) throw error;
    if (!data) return say(msg, _t("Апелляция не найдена. Проверь username и код."));
    say(msg, _t("Статус: ") + (APPEAL_STATUS[data.status] || data.status), "ok");
    if (data.staff_reply) { box.textContent = _t("Ответ модерации: ") + data.staff_reply; box.classList.remove("hidden"); }
  });
});

/* ---------- Апелляции (персонал) ---------- */
let appealCtx = null;
let appealOpener = null;
let appealBusy = false;

async function loadAppeals(){
  const msg = $("appealsMsg"), list = $("appealsList");
  if (!sb || !session || !REPORT_ROLES.includes(staffRole)) return;
  say(msg, _t("Загружаю…"), "ok");
  let q = sb.from("appeals")
    .select("id,user_id,sanction_id,message,status,staff_reply,created_at,handled_by,handled_at,sanctions(kind,reason,expires_at)")
    .order("created_at", { ascending: false }).limit(100);
  const f = $("appealFilter").value;
  if (f === "open") q = q.eq("status", "open");
  else if (f === "closed") q = q.in("status", ["accepted", "rejected"]);
  const { data, error } = await q;
  if (error) { say(msg, friendlyError(error)); return; }
  const rows = data || [];
  await fetchAuthors(rows.flatMap(a => [a.user_id, a.handled_by]));
  say(msg, "");
  list.replaceChildren();
  const premList = $("appealsPremList");
  premList.replaceChildren();
  const premRows = rows.filter(a => a.status === "open" && premiumActive(authorCache.get(a.user_id)));
  const premIds = new Set(premRows.map(a => a.id));
  $("appealsPrem").classList.toggle("hidden", !premRows.length);
  if (!rows.length) {
    const p = document.createElement("p");
    p.className = "chat-empty"; p.textContent = _t("Апелляций нет.");
    list.appendChild(p);
    return;
  }
  const fill = (list, arr) => arr.forEach(a => {
    const s = a.sanctions;
    const item = document.createElement("article");
    item.className = "report";
    const head = document.createElement("strong");
    head.textContent = _t("Апелляция №") + a.id + " · " + authorName(a.user_id);
    const badge = document.createElement("span");
    badge.className = "badge"; badge.textContent = APPEAL_STATUS[a.status] || a.status;
    head.appendChild(badge);
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = (s
      ? _t("Наказание: ") + SANCTION_LABELS[s.kind] + (s.expires_at ? _t(" до ") + fmtDT(s.expires_at) : _t(" навсегда")) + _t(" · причина: ") + s.reason
      : _t("Наказание уже снято или удалено")) + _t(" · подана ") + fmtDT(a.created_at);
    const quote = document.createElement("p");
    quote.className = "quote"; quote.textContent = a.message;
    item.append(head, meta, quote);
    if (a.staff_reply) {
      const r = document.createElement("div");
      r.className = "meta";
      r.textContent = _t("Ответ: ") + a.staff_reply + " · " + (a.handled_by ? authorName(a.handled_by) : _t("удалённый аккаунт")) + (a.handled_at ? " · " + fmtDT(a.handled_at) : "");
      item.appendChild(r);
    }
    if (a.status === "open") {
      const btns = document.createElement("div");
      btns.className = "btns";
      if (s && s.kind === "ban" && staffRole === "moderator") {
        const n = document.createElement("span");
        n.className = "hint"; n.textContent = _t("Апелляцию на бан решают владелец и админы.");
        btns.appendChild(n);
      } else btns.appendChild(mkBtn(_t("Рассмотреть…"), "primary", () => openAppeal(a)));
      item.appendChild(btns);
    }
    list.appendChild(item);
  });
  fill(premList, premRows);
  fill(list, rows.filter(a => !premIds.has(a.id)));
}
function openAppeal(a){
  appealCtx = a;
  appealOpener = document.activeElement;
  $("appealTitle").textContent = _t("Апелляция: ") + authorName(a.user_id);
  $("appealQuote").textContent = a.message;
  $("appealReply").value = "";
  say($("appealDecisionMsg"), "");
  $("appealModal").classList.remove("hidden");
  $("appealReply").focus();
}
function closeAppeal(){
  $("appealModal").classList.add("hidden");
  appealCtx = null;
  if (appealOpener && appealOpener.focus && document.contains(appealOpener)) appealOpener.focus();
  appealOpener = null;
}
async function decideAppeal(status){
  if (appealBusy || !appealCtx || !sb || !session) return;
  const msg = $("appealDecisionMsg");
  const reply = $("appealReply").value.trim();
  if (reply.length < 3 || reply.length > 500) return say(msg, _t("Ответ игроку — от 3 до 500 символов."));
  appealBusy = true; say(msg, "");
  try {
    const { data, error } = await sb.from("appeals").update({ status, staff_reply: reply }).eq("id", appealCtx.id).select("id");
    if (error) throw error;
    if (!data || !data.length) return say(msg, _t("Не удалось: нет прав или апелляция уже решена."));
    closeAppeal();
    loadAppeals();
  } catch (err) { say(msg, friendlyError(err)); }
  finally { appealBusy = false; }
}
$("appealAccept").addEventListener("click", () => decideAppeal("accepted"));
$("appealReject").addEventListener("click", () => decideAppeal("rejected"));
$("appealClose").addEventListener("click", closeAppeal);
$("appealModal").addEventListener("click", e => { if (e.target === $("appealModal")) closeAppeal(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && appealCtx) closeAppeal(); });
$("appealFilter").addEventListener("change", loadAppeals);
$("appealsRefresh").addEventListener("click", loadAppeals);

/* ---------- Удаление аккаунта ---------- */
$("deleteForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("deleteMsg");
  run(e.target, msg, async () => {
    if (!session || !profile) return;
    const typed = $("deleteConfirm").value.trim();
    if (typed.toLowerCase() !== profile.username.toLowerCase()) return say(msg, _t("Введи свой username точно так, как он написан в профиле."));
    if (!confirm(_t("Удалить аккаунт навсегда? Это нельзя отменить."))) return;
    // Аватар удаляем, пока ещё есть права; если не получилось — не страшно
    try { await sb.storage.from("avatars").remove([session.user.id + "/avatar.jpg"]); } catch (_) {}
    const { error } = await sb.rpc("delete_my_account");
    if (error) throw error;
    $("deleteConfirm").value = "";
    // Пользователя на сервере уже нет, поэтому выходим только на этом устройстве
    await sb.auth.signOut({ scope: "local" });
  });
});

