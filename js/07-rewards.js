/* ---------- V29: награды — задания, мини-игры, рейтинг, рамки ---------- */
const QUEST_TXT = { d_daily: "Забери ежедневную награду", d_chat5: "Напиши 5 сообщений в общий чат", d_srv3: "Напиши 3 сообщения на серверах", d_like3: "Поставь 3 лайка в ленте",
  e_w_chat: "Напиши 50 сообщений в чатах", e_w_daily: "Забери 10 ежедневных наград", e_w_post: "Опубликуй 5 постов (все 3 задания — значок ❄️)",
  w_post: "Опубликуй пост в ленте", w_lfg: "Создай объявление в «Тиммейтах»", w_vote: "Проголосуй в 3 опросах", w_dm10: "Отправь 10 личных сообщений" };
const WHEEL = [10, 20, 40, 75, 150, 300];
let lbKind = "coins";
function rwMsg(t, ok){ say($("rwMsg"), t, ok ? "ok" : ""); }
async function loadRewards(){
  if (!sb || !session) return;
  const [q, g] = await Promise.all([sb.rpc("my_quests"), sb.from("game_plays").select("game,day,result").order("day", { ascending: false }).limit(6)]);
  renderQuests(q.data || []);
  loadPass(); loadReferrals();
  const today = new Date().toISOString().slice(0, 10);
  const played = new Set((g.data || []).filter(x => x.day === today).map(x => x.game));
  $("wheelBtn").disabled = played.has("wheel"); $("wheelBtn").textContent = played.has("wheel") ? _t("Приходи завтра") : _t("Крутить");
  document.querySelectorAll("#guessRow button").forEach(b => { b.disabled = played.has("guess"); });
  $("guessNote").textContent = played.has("guess") ? _t("Сегодня уже угадывал. Приходи завтра!") : _t("Угадай число от 1 до 5 и получи 100 🪙. Одна попытка в день.");
  loadLeaderboard();
}
function renderQuests(list){
  const box = $("questList"); box.replaceChildren();
  [["event", "❄️ " + _t("Зимний ивент (до 15 января)")], ["day", _t("Ежедневные")], ["week", _t("Еженедельные")]].filter(([per]) => list.some(q => q.period === per)).forEach(([per, title]) => {
    const h = document.createElement("h3"); h.className = "q-title"; h.textContent = title; box.appendChild(h);
    list.filter(q => q.period === per).forEach(q => {
      const row = document.createElement("div"); row.className = "quest" + (q.claimed ? " done" : "");
      const info = document.createElement("div"); info.className = "q-info";
      const t = document.createElement("strong"); t.textContent = _t(QUEST_TXT[q.quest_id] || q.quest_id);
      const bar = document.createElement("div"); bar.className = "q-bar"; const fill = document.createElement("i"); fill.style.width = Math.round(q.progress / q.goal * 100) + "%"; bar.appendChild(fill);
      const sm = document.createElement("small"); sm.textContent = q.progress + " / " + q.goal + " · +" + q.reward + " 🪙";
      info.append(t, bar, sm);
      const b = q.claimed ? mkBtn(_t("Получено ✓"), "", () => {}) : mkBtn(_t("Забрать"), q.progress >= q.goal ? "primary" : "", () => claimQuest(q.quest_id));
      if (!q.claimed && q.progress < q.goal) b.disabled = true;
      row.append(info, b); box.appendChild(row);
    });
  });
}
async function claimQuest(id){
  const { error } = await sb.rpc("claim_quest", { p_quest: id });
  if (error) return rwMsg(friendlyError(error));
  rwMsg(_t("Награда получена!"), true); refreshTopBal(); loadRewards();
}
async function spinWheel(){
  const btn = $("wheelBtn"); btn.disabled = true;
  const { data, error } = await sb.rpc("spin_wheel");
  if (error) { btn.disabled = false; return rwMsg(friendlyError(error)); }
  const r = Array.isArray(data) ? data[0] : data;
  const i = Math.max(0, WHEEL.indexOf(r.prize));
  const w = $("wheel"); const deg = 360 * 6 + (360 - (i * 60 + 30));
  w.style.transition = "none"; w.style.transform = "rotate(0deg)"; void w.offsetWidth;
  w.style.transition = "transform 3.2s cubic-bezier(.17,.67,.2,1)"; w.style.transform = "rotate(" + deg + "deg)";
  setTimeout(() => { rwMsg(_t("Колесо удачи: +") + r.prize + " 🪙", true); refreshTopBal(); loadRewards(); }, 3300);
}
async function guess(n){
  document.querySelectorAll("#guessRow button").forEach(b => { b.disabled = true; });
  const { data, error } = await sb.rpc("guess_number", { p_guess: n });
  if (error) { loadRewards(); return rwMsg(friendlyError(error)); }
  const r = Array.isArray(data) ? data[0] : data;
  rwMsg(r.prize ? _t("Угадал! +100 🪙") : _t("Не угадал. Было число ") + r.secret + ".", !!r.prize);
  refreshTopBal(); loadRewards();
}
async function loadLeaderboard(){
  const { data, error } = await sb.rpc("leaderboard", { p_kind: lbKind });
  const box = $("lbList"); box.replaceChildren();
  document.querySelectorAll("#lbTabs .tab").forEach(t => t.classList.toggle("on", t.dataset.k === lbKind));
  if (error) return;
  const rows = data || [];
  await fetchAuthors(rows.map(r => r.user_id));
  rows.forEach((r, i) => {
    const row = document.createElement("div"); row.className = "lb-row" + (r.user_id === myId() ? " me" : "");
    const n = document.createElement("span"); n.className = "lb-n"; n.textContent = i < 3 ? ["🥇", "🥈", "🥉"][i] : String(i + 1);
    const nm = document.createElement("span"); nm.className = "lb-name"; nm.textContent = (badgeOf(r.user_id) ? badgeOf(r.user_id) + " " : "") + (r.display_name || r.username);
    const v = document.createElement("strong"); v.textContent = r.value + (lbKind === "coins" ? " 🪙" : " 🔥");
    row.append(n, nm, v); box.appendChild(row);
  });
  if (!rows.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Пока пусто."); box.appendChild(p); }
}
function initRewards(){
  if ($("wheelBtn").dataset.on) return; $("wheelBtn").dataset.on = "1";
  $("wheelBtn").addEventListener("click", spinWheel);
  for (let n = 1; n <= 5; n++) { const b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.textContent = String(n); b.addEventListener("click", () => guess(n)); $("guessRow").appendChild(b); }
  document.querySelectorAll("#lbTabs .tab").forEach(t => t.addEventListener("click", () => { lbKind = t.dataset.k; loadLeaderboard(); }));
  const w = $("wheel"); WHEEL.forEach((p, i) => { const s = document.createElement("span"); s.className = "w-lbl"; s.style.transform = "rotate(" + (i * 60 + 30) + "deg) translateY(-78px)"; s.textContent = String(p); w.appendChild(s); });
}
/* рамки аватаров */
const FRAMES = ["neon", "gold", "fire", "ice", "rainbow"];
function frameClass(el, fr){ if (!el || !el.classList) return; FRAMES.forEach(f => el.classList.remove("fr-" + f)); if (fr && FRAMES.includes(fr)) el.classList.add("fr-" + fr); }
setInterval(() => { try { const fr = profile && profile.frame; frameClass($("upAv"), fr); frameClass(document.querySelector("#profile .avatar"), fr); } catch (e) {} }, 1500);


