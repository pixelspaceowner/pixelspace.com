/* ---------- Старт ---------- */
updateNav();
show(currentPage());

/* Разовые отложенные запуски: тоже только после загрузки всех файлов. */
setTimeout(() => { try { checkMicPrompt(); } catch (e) {} }, 1500);
setTimeout(() => { try { if (session) { initFeedTools(); loadPins(); } } catch (e) {} }, 2500);
setTimeout(() => { try { refreshStreak(); } catch (e) {} }, 2500);
setTimeout(() => { try { checkGifts(); } catch (e) {} }, 4000);
setTimeout(() => { try { offlineUi(); initGlobalSearch(); } catch (e) {} }, 800);
setTimeout(() => { try { initDesktop(); } catch (e) {} }, 300);
setTimeout(() => { try { applyAccent(); initAccentSetting(); initListening(); } catch (e) {} }, 900);

/* Подписываемся здесь, когда все файлы уже загружены. */
if (sb) {
  sb.auth.onAuthStateChange((event, s) => {
    session = s;
    updateNav();
    // Внутри этого колбэка нельзя ждать запросы к Supabase, поэтому выносим работу в setTimeout
    setTimeout(async () => {
      if (event === "PASSWORD_RECOVERY") { go("reset"); return; }
      // Повторные события для уже загруженного пользователя (возврат на вкладку, обновление токена)
      // ничего не перезагружают, иначе у человека сбросилась бы недописанная форма профиля
      if (session && profile && profile.id === session.user.id && ["SIGNED_IN","TOKEN_REFRESHED","USER_UPDATED"].includes(event)) return;
      await loadProfile();
      await loadMySettings();
      if (session) { startChat(); startDmChannel(); startServerRt(); startPresence(); startFeedRt(); startCallChannel(); await loadOwners(); await loadStaffBadges(); updateNav(); mfaGate(); loadServers().then(loadServerUnread); loadMySanctions(); } else { stopChat(); stopDm(); stopServers(); stopPresence(); stopFeedRt(); stopCallChannel(); if (vr) { vrLeave(); vrCloseCh(); } mySanctions = []; renderSanctionBar(); }
      if (pendingPage) {
        const p = pendingPage; pendingPage = null;
        const allowed = p === "archive" ? staffRole === "owner" : STAFF_PAGES.includes(p) ? REPORT_ROLES.includes(staffRole) : !!session;
        if (allowed) { go(p); return; }
      }
      const cur = currentPage();
      if (event === "SIGNED_OUT") { const t = logoutTarget || "home"; logoutTarget = null; go(t); return; }
      if (session && ["login","register","forgot"].includes(cur)) { go("profile"); return; }
      if (cur === "profile") renderProfile();
      if (cur === "settings") loadSettingsPage();
    }, 0);
  });
}
/* ---------- Админ-панель ---------- */
const STAT_LABELS = [
  ["users",_t("Игроков всего")], ["users_24h",_t("Новых за сутки")], ["messages_24h",_t("Сообщений за сутки")],
  ["servers",_t("Серверов")], ["reports_open",_t("Открытых жалоб")], ["appeals_open",_t("Апелляций ждут")],
  ["sanctions_active",_t("Действующих мутов и банов")]
];
const STAFF_LABELS = { owner: _t("владелец"), admin: _t("админ"), moderator: _t("модератор") };
function statRow(label, value){
  const row = document.createElement("div");
  row.className = "person";
  const who = document.createElement("div");
  who.className = "who";
  const n = document.createElement("strong");
  n.textContent = label;
  const v = document.createElement("span");
  v.textContent = String(value);
  who.append(n, v);
  row.appendChild(who);
  return row;
}
async function loadAdmin(){
  if (!sb || !session || !ADMIN_ROLES.includes(staffRole)) return;
  const msg = $("adminMsg");
  const { data, error } = await sb.rpc("admin_stats");
  if (error) { say(msg, friendlyError(error)); return; }
  say(msg, "");
  const tabCount = (id, base, n) => { const t = document.querySelector('.tab[data-go="' + id + '"]'); if (t) t.textContent = base + (n > 0 ? " (" + n + ")" : ""); };
  tabCount("reports", _t("Жалобы"), data && data.reports_open);
  tabCount("appeals", _t("Апелляции"), data && data.appeals_open);
  $("adminStats").replaceChildren(...STAT_LABELS.map(([k, l]) => statRow(l, data && data[k] != null ? data[k] : 0)));
  if (staffRole === "owner") loadStaffList();
  loadAdminExtras();
}
async function loadStaffList(){
  const box = $("adminStaffList");
  const { data, error } = await sb.rpc("admin_staff_list");
  if (error) { say($("adminRoleMsg"), friendlyError(error)); return; }
  box.replaceChildren(...(data || []).map(s => statRow(s.username || "?", STAFF_LABELS[s.role] || s.role)));
}
$("adminFindForm").addEventListener("submit", e => {
  e.preventDefault();
  run(e.target, $("adminFindMsg"), async () => {
    const q = $("adminFindInput").value.trim();
    if (q.length < 2) return say($("adminFindMsg"), _t("Введи хотя бы 2 символа."));
    await searchPlayers(q);
  });
});
$("adminRoleForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("adminRoleMsg");
  run(e.target, msg, async () => {
    const name = $("adminRoleUser").value.trim();
    if (!USERNAME_RE.test(name)) return say(msg, _t("Введи username: 3–24 символа, латиница, цифры и _."));
    const { error } = await sb.rpc("set_staff_role", { p_username: name, p_role: $("adminRoleSel").value });
    if (error) throw error;
    say(msg, _t("Готово. Человеку нужно обновить страницу, чтобы увидеть новую роль."), "ok");
    $("adminRoleUser").value = "";
    loadStaffList();
  });
});
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => go(b.dataset.go)));

