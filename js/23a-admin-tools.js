/* ---------- V48: инструменты админки ---------- */
const elx = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
const isBoss = () => staffRole === "owner" || staffRole === "admin";
const NOT_DELETABLE = ["user", "dm"];
let chartDays = 7;

/* Быстрые действия по жалобе (страница жалоб и очередь) */
function quickButtons(r, after){
  const open = r.status === "open" || r.status === "in_progress";
  const list = [];
  if (!open) return list;
  const fail = e => toast(friendlyError(e));
  if (!NOT_DELETABLE.includes(r.source)) list.push(mkBtn(_t("Удалить сообщение и закрыть"), "danger", async () => {
    if (!confirm(_t("Удалить это сообщение и закрыть жалобу?"))) return;
    const { data, error } = await sb.rpc("admin_remove_reported", { p_report: r.id });
    if (error) return fail(error);
    toast(data ? _t("Сообщение удалено, жалоба закрыта.") : _t("Сообщения уже нет, жалоба закрыта."));
    after();
  }));
  if (r.target_user) [[1, _t("Мут 1 час")], [24, _t("Мут 1 день")]].forEach(([hours, label]) => list.push(mkBtn(label, "", async () => {
    if (!confirm(label + " → @" + (r.target_username || "?") + "?")) return;
    const { error } = await sb.from("sanctions").insert({ user_id: r.target_user, kind: "mute", report_id: r.id, reason: (_t("Жалоба: ") + (REASON_LABELS[r.reason] || r.reason)).slice(0, 200), expires_at: new Date(Date.now() + hours * 3600000).toISOString() });
    if (error) return fail(error);
    const done = await sb.from("reports").update({ status: "resolved" }).eq("id", r.id);
    if (done.error) return fail(done.error);
    toast(_t("Мут выдан, жалоба закрыта."));
    after();
  })));
  return list;
}

/* Очередь «Требует внимания»: самые старые сверху */
async function loadQueue(){
  const box = $("adminQueue");
  const [rep, app] = await Promise.all([
    sb.from("reports").select("id,target_user,target_username,source,content_snapshot,reason,status,created_at").in("status", ["open", "in_progress"]).order("created_at", { ascending: true }).limit(10),
    sb.from("appeals").select("id,message,status,created_at").eq("status", "open").order("created_at", { ascending: true }).limit(10)
  ]);
  if (rep.error || app.error) { box.replaceChildren(elx("p", "hint", friendlyError(rep.error || app.error))); return; }
  const items = (rep.data || []).map(r => ({ r, at: r.created_at })).concat((app.data || []).map(a => ({ a, at: a.created_at }))).sort((x, y) => new Date(x.at) - new Date(y.at)).slice(0, 10);
  if (!items.length) { box.replaceChildren(elx("p", "hint", _t("Всё разобрано 🎉"))); return; }
  box.replaceChildren(...items.map(({ r, a, at }) => {
    const item = elx("article", "report");
    const title = r ? _t("Жалоба №") + r.id + " · " + (REASON_LABELS[r.reason] || r.reason) + " · @" + (r.target_username || "?") : _t("Апелляция №") + a.id;
    item.append(elx("strong", "", title), elx("div", "meta", fmtDT(at)));
    const text = r ? r.content_snapshot : a.message;
    if (text) item.appendChild(elx("p", "quote", text));
    const btns = elx("div", "btns");
    if (r) btns.append(...quickButtons(r, loadAdmin), mkBtn(_t("Открыть жалобы"), "", () => go("reports")));
    else btns.appendChild(mkBtn(_t("Открыть апелляции"), "", () => go("appeals")));
    item.appendChild(btns);
    return item;
  }));
}

async function loadAlerts(){
  const box = $("adminAlerts");
  const { data, error } = await sb.rpc("admin_alerts");
  if (error) { box.replaceChildren(elx("p", "hint", friendlyError(error))); return; }
  const rows = data || [];
  if (!rows.length) { box.replaceChildren(elx("p", "hint", _t("Подозрительного не видно."))); return; }
  box.replaceChildren(...rows.map(a => {
    const item = elx("div", "report alert-item");
    const text = a.kind === "signups" ? _t("Много регистраций за час: ") + a.total
      : a.kind === "repeat" ? "@" + a.username + _t(" повторяет одно сообщение, раз за час: ") + a.total
      : "@" + a.username + _t(" пригласил за сутки: ") + a.total;
    item.appendChild(elx("strong", "", "⚠️ " + text));
    if (a.sample) item.appendChild(elx("p", "quote", a.sample));
    if (a.user_id) item.appendChild(mkBtn(_t("Карточка игрока"), "", () => openPlayer(a.user_id)));
    return item;
  }));
}

/* Графики */
async function loadChart(){
  const box = $("adminChart");
  document.querySelectorAll("#chartTabs .tab").forEach(t => t.classList.toggle("on", Number(t.dataset.days) === chartDays));
  const { data, error } = await sb.rpc("admin_series", { p_days: chartDays });
  if (error) { box.replaceChildren(elx("p", "hint", friendlyError(error))); return; }
  const rows = data || [];
  box.replaceChildren(...[["users", _t("Новые игроки")], ["active", _t("Писали в чатах")], ["messages", _t("Сообщения")]].map(([key, label]) => {
    const wrap = elx("div", "chart");
    const max = Math.max(1, ...rows.map(r => Number(r[key]) || 0));
    const total = rows.reduce((s, r) => s + (Number(r[key]) || 0), 0);
    wrap.appendChild(elx("strong", "", label + (key === "active" ? " · " + _t("максимум за день: ") + (total ? max : 0) : " · " + total)));
    const bars = elx("div", "bars");
    rows.forEach(r => {
      const col = elx("div", "bar"); col.title = r.day + ": " + r[key];
      const fill = elx("i"); fill.style.height = Math.round((Number(r[key]) || 0) / max * 100) + "%";
      col.append(fill, elx("small", "", chartDays === 7 ? String(r.day).slice(8) : ""));
      bars.appendChild(col);
    });
    wrap.appendChild(bars);
    return wrap;
  }));
}

/* Объявления */
async function loadAnnounceAdmin(){
  const box = $("annList");
  const { data, error } = await sb.from("announcements").select("id,body,ends_at").gt("ends_at", new Date().toISOString()).order("ends_at");
  if (error) { say($("annMsg"), friendlyError(error)); return; }
  box.replaceChildren(...(data || []).map(a => {
    const item = elx("div", "report");
    item.append(elx("strong", "", a.body), elx("div", "meta", _t("Показывается до ") + fmtDT(a.ends_at)), mkBtn(_t("Убрать"), "danger", async () => {
      const res = await sb.from("announcements").update({ ends_at: new Date().toISOString() }).eq("id", a.id);
      if (res.error) return toast(friendlyError(res.error));
      loadAnnounceAdmin(); loadAnnounceBar();
    }));
    return item;
  }));
}
function annSeen(){ try { return JSON.parse(localStorage.getItem("ps_ann_seen") || "[]"); } catch (e) { return []; } }
async function loadAnnounceBar(){
  const bar = $("announceBar");
  if (!sb || !session) { bar.replaceChildren(); return; }
  const { data } = await sb.from("announcements").select("id,body,ends_at").gt("ends_at", new Date().toISOString()).order("ends_at");
  const seen = annSeen();
  bar.replaceChildren(...(data || []).filter(a => a.body && !seen.includes(a.id)).map(a => {
    const item = elx("div", "announce");
    const close = mkBtn("✕", "", () => { try { localStorage.setItem("ps_ann_seen", JSON.stringify(annSeen().concat(a.id).slice(-50))); } catch (e) {} item.remove(); });
    close.setAttribute("aria-label", _t("Скрыть объявление"));
    item.append(elx("span", "", "📣 " + a.body), close);
    return item;
  }));
}

/* Выключатели функций */
const FLAG_LABELS = { registration: _t("Регистрация новых игроков"), clips: _t("Раздел «Клипы»"), wheel: _t("Колесо удачи") };
async function applyFlags(){
  if (!sb || !session) return;
  const { data } = await sb.from("feature_flags").select("key,enabled");
  const off = new Set((data || []).filter(f => f.enabled === false).map(f => f.key));
  document.body.classList.toggle("no-clips", off.has("clips"));
  document.body.classList.toggle("no-wheel", off.has("wheel"));
  if (off.has("clips") && currentPage() === "clips") go("home");
}
async function loadFlagsAdmin(){
  const box = $("flagList");
  const { data, error } = await sb.from("feature_flags").select("key,enabled").order("key");
  if (error) { box.replaceChildren(elx("p", "hint", friendlyError(error))); return; }
  box.replaceChildren(...(data || []).filter(f => FLAG_LABELS[f.key]).map(f => {
    const row = elx("div", "person");
    const who = elx("div", "who");
    who.append(elx("strong", "", FLAG_LABELS[f.key]), elx("span", "", f.enabled ? _t("Включено") : _t("Выключено")));
    row.append(who, mkBtn(f.enabled ? _t("Выключить") : _t("Включить"), f.enabled ? "danger" : "primary", async () => {
      if (f.enabled && !confirm(_t("Выключить для всех: ") + FLAG_LABELS[f.key] + "?")) return;
      const res = await sb.rpc("set_feature", { p_key: f.key, p_enabled: !f.enabled });
      if (res.error) return toast(friendlyError(res.error));
      loadFlagsAdmin(); applyFlags();
    }));
    return row;
  }));
}

/* Поиск и карточка игрока */
async function searchPlayers(q){
  const box = $("adminUser"), msg = $("adminFindMsg");
  const { data, error } = await sb.rpc("admin_search", { p_query: q });
  if (error) throw error;
  const rows = data || [];
  say(msg, rows.length ? "" : _t("Игрок не найден."));
  if (rows.length === 1) return openPlayer(rows[0].id);
  box.replaceChildren(...rows.map(u => {
    const row = elx("div", "person"), who = elx("div", "who");
    who.append(elx("strong", "", "@" + u.username), elx("span", "", u.display_name || "—"));
    row.append(who, mkBtn(_t("Открыть"), "", () => openPlayer(u.id)));
    return row;
  }));
}
async function openPlayer(id){
  const box = $("adminUser");
  const { data: u, error } = await sb.rpc("admin_player", { p_user: id });
  if (error) return toast(friendlyError(error));
  if (!u) return say($("adminFindMsg"), _t("Игрок не найден."));
  box.replaceChildren();
  const rows = [["Username", u.username], [_t("Имя"), u.display_name || "—"], [_t("Регистрация"), fmtDT(u.created_at)],
    [_t("Роль"), u.role ? (STAFF_LABELS[u.role] || u.role) : _t("игрок")], [_t("Сообщений всего"), u.messages], [_t("Жалоб на него"), u.reports_total]];
  if (u.email) rows.splice(2, 0, [_t("Почта"), u.email]);
  if (u.balance !== undefined) rows.push([_t("Монеты"), u.balance === null ? 0 : u.balance]);
  box.append(...rows.map(([l, v]) => statRow(l, v)));
  const section = (title, items, render) => {
    box.appendChild(elx("h2", "section-title", title));
    if (!items.length) return box.appendChild(elx("p", "hint", _t("Пусто.")));
    items.forEach(x => box.appendChild(render(x)));
  };
  const entry = (head, meta) => { const d = elx("div", "report"); d.append(elx("strong", "", head), elx("div", "meta", meta)); return d; };
  section(_t("История наказаний"), u.sanctions || [], s => entry((SANCTION_LABELS[s.kind] || s.kind) + " · " + s.reason,
    fmtDT(s.created_at) + (s.revoked_at ? " · " + _t("снято") : s.expires_at ? _t(" до ") + fmtDT(s.expires_at) : "")));
  section(_t("Последние жалобы"), u.reports || [], r => entry("№" + r.id + " · " + (REASON_LABELS[r.reason] || r.reason), (STATUS_LABELS[r.status] || r.status) + " · " + fmtDT(r.created_at)));
  if (u.coins) section(_t("Последние операции с монетами"), u.coins, c => entry((c.amount > 0 ? "+" : "") + c.amount + " 🪙 · " + noteT(c.note || c.kind), fmtDT(c.created_at)));
  section(_t("Заметки персонала"), u.notes || [], n => entry(n.body, (n.author || "?") + " · " + fmtDT(n.created_at)));
  const form = elx("form", "note-form"), input = elx("textarea"), submit = elx("button", "btn", _t("Добавить заметку"));
  input.maxLength = 500; input.required = true; input.placeholder = _t("Видит только персонал"); input.setAttribute("aria-label", _t("Заметки персонала"));
  submit.type = "submit"; form.append(input, submit);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!input.value.trim()) return;
    submit.disabled = true;
    const res = await sb.from("mod_notes").insert({ user_id: u.id, body: input.value.trim() });
    submit.disabled = false;
    if (res.error) return toast(friendlyError(res.error));
    openPlayer(u.id);
  });
  box.appendChild(form);
  if (!u.role) box.appendChild(mkBtn(_t("Наказать…"), "danger", async () => { await fetchAuthors([u.id]); openSanction({ target_user: u.id, reason: "" }); }));
}

function loadAdminExtras(){
  loadQueue(); loadAlerts(); loadChart();
  $("annBox").classList.toggle("hidden", !isBoss());
  $("flagBox").classList.toggle("hidden", staffRole !== "owner");
  if (isBoss()) loadAnnounceAdmin();
  if (staffRole === "owner") loadFlagsAdmin();
}
$("chartTabs").addEventListener("click", e => { const b = e.target.closest("button[data-days]"); if (b) { chartDays = Number(b.dataset.days); loadChart(); } });
$("annForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("annMsg");
  run(e.target, msg, async () => {
    const body = $("annText").value.trim();
    if (body.length < 3) return say(msg, _t("Текст объявления: от 3 до 200 символов."));
    const { error } = await sb.from("announcements").insert({ body, ends_at: new Date(Date.now() + Number($("annDays").value) * 86400000).toISOString() });
    if (error) throw error;
    $("annText").value = "";
    say(msg, _t("Объявление опубликовано."), "ok");
    loadAnnounceAdmin(); loadAnnounceBar();
  });
});
let extrasFor = null;
function refreshSiteExtras(){ loadAnnounceBar(); applyFlags(); }
setInterval(() => {
  const who = session ? session.user.id : null;
  if (who !== extrasFor) { extrasFor = who; refreshSiteExtras(); }
}, 2000);
setInterval(refreshSiteExtras, 300000);
window.addEventListener("hashchange", applyFlags);
