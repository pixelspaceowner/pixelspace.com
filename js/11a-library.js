/* ---------- V52: библиотека игр в профиле ---------- */
const LIB_STATUS = () => ({ playing: _t("Играю"), done: _t("Прошёл"), want: _t("Хочу") });
function libChip(title, onOpen){
  const c = document.createElement("button"); c.type = "button"; c.className = "pf-game"; c.textContent = title;
  c.addEventListener("click", () => { if (onOpen) onOpen(); go("games"); setTimeout(() => openGame(title), 200); });
  return c;
}
async function fetchLib(uid){
  const { data, error } = await sb.from("user_games").select("id,title,status").eq("user_id", uid).order("created_at").limit(30);
  return { rows: data || [], error };
}
async function refreshMyGames(){
  const { data } = await sb.from("profiles").select("games").eq("id", myId()).maybeSingle();
  if (data && profile) { profile.games = data.games; renderProfileExtras(); }
}
async function loadMyLib(){
  const box = $("libList"); if (!box || !sb || !session) return;
  const { rows, error } = await fetchLib(myId());
  if (error) return say($("libMsg"), friendlyError(error));
  box.replaceChildren();
  if (!rows.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Здесь пока пусто. Добавь первую игру."); box.appendChild(p); return; }
  rows.forEach(g => {
    const row = document.createElement("div"); row.className = "lib-row";
    const sel = document.createElement("select"); sel.className = "set-sel"; sel.setAttribute("aria-label", g.title);
    Object.entries(LIB_STATUS()).forEach(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); });
    sel.value = g.status;
    sel.addEventListener("change", async () => {
      const res = await sb.from("user_games").update({ status: sel.value }).eq("id", g.id);
      if (res.error) return toast(friendlyError(res.error));
      refreshMyGames();
    });
    const del = mkBtn("✕", "", async () => {
      if (!confirm(_t("Убрать игру из библиотеки: ") + g.title + "?")) return;
      const res = await sb.from("user_games").delete().eq("id", g.id);
      if (res.error) return toast(friendlyError(res.error));
      loadMyLib(); refreshMyGames();
    });
    del.setAttribute("aria-label", _t("Убрать"));
    row.append(libChip(g.title), sel, del); box.appendChild(row);
  });
}
/* чужая карточка: игры по статусам */
async function fillCardLib(uid, box){
  const { rows } = await fetchLib(uid);
  if (!rows.length || !box.isConnected) return;
  box.replaceChildren();
  Object.entries(LIB_STATUS()).forEach(([st, label]) => {
    const list = rows.filter(r => r.status === st); if (!list.length) return;
    const h = document.createElement("small"); h.className = "lib-head"; h.textContent = label;
    box.appendChild(h);
    list.forEach(g => box.appendChild(libChip(g.title, () => box.closest(".pdlg-back").remove())));
  });
}
$("libForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("libMsg");
  run(e.target, msg, async () => {
    const title = $("libTitle").value.trim();
    if (title.length < 2 || title.includes(",")) return say(msg, _t("Название: от 2 до 40 символов, без запятых."));
    const { error } = await sb.from("user_games").insert({ title, status: $("libStatus").value });
    if (error) { if (error.code === "23505") return say(msg, _t("Эта игра уже есть в библиотеке.")); throw error; }
    $("libTitle").value = ""; say(msg, "");
    loadMyLib(); refreshMyGames();
  });
});
$("pfTabs").addEventListener("click", e => { if (e.target.closest('[data-p="lib"]')) loadMyLib(); });
