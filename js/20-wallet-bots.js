/* ---------- V15: кошелёк PixelCoins ---------- */
let shopItems = [], myItemIds = new Set(), walletData = null;
const TX_LABELS = { bonus: _t("Стартовый бонус"), daily: _t("Ежедневная награда"), transfer_in: _t("Перевод от"), transfer_out: _t("Перевод для"), purchase: _t("Покупка"), grant: _t("Выдача от владельца"), market_buy: _t("Покупка ника"), market_sale: _t("Продажа ника") };
let streakData = null, freezeCount = 0;
async function loadWallet(){
  if (!sb || !session) return;
  const msg = $("walMsg");
  $("grantBox").classList.toggle("hidden", staffRole !== "owner");
  const w = await sb.rpc("my_wallet");
  const stq = await sb.rpc("my_streak");
  const fz = await sb.rpc("my_freezes");
  freezeCount = fz && !fz.error ? Number(fz.data) || 0 : 0;
  streakData = stq && !stq.error ? (Array.isArray(stq.data) ? stq.data[0] : stq.data) : null;
  try { renderStreakUi(); } catch (e) {}
  if (w.error) { say(msg, friendlyError(w.error)); return; }
  walletData = Array.isArray(w.data) ? w.data[0] : w.data;
  if (walletData && walletData.balance !== undefined) $("topBal").textContent = String(Number(walletData.balance));
  const [shop, items, tx] = await Promise.all([
    sb.from("shop_items").select("id,name,description,price,badge,kind,value").eq("hidden", false).order("sort"),
    sb.from("user_items").select("item_id"),
    sb.from("coin_transactions").select("id,kind,amount,counterparty,note,created_at").order("created_at", { ascending: false }).limit(30)
  ]);
  shopItems = (shop && shop.data) || [];
  myItemIds = new Set(((items && items.data) || []).map(r => r.item_id));
  const txRows = (tx && tx.data) || [];
  await fetchAuthors(txRows.map(r => r.counterparty).filter(Boolean));
  say(msg, "");
  renderWallet(txRows);
}
let shopFilter = "all";
function applyShopFilter(){
  const g = $("shopList");
  Array.from(g.children).forEach(c => c.classList.toggle("hidden", shopFilter !== "all" && c.dataset.cat !== shopFilter));
  document.querySelectorAll("#shopTabs button").forEach(b => b.classList.toggle("on", b.dataset.f === shopFilter));
}
function renderWallet(txRows){
  const bal = walletData ? Number(walletData.balance) : 0;
  $("walBalance").textContent = bal + " 🪙";
  const next = walletData && walletData.last_daily ? new Date(new Date(walletData.last_daily).getTime() + 24 * 3600 * 1000) : null;
  const ready = !next || next <= new Date();
  $("walDaily").disabled = !ready;
  const prem = premiumActive(profile);
  $("premStatus").textContent = prem ? _t("активен до ") + fmtDT(profile.premium_until) : _t("не активен");
  $("walDaily").textContent = _t("Забрать ежедневную награду (+") + (prem ? 100 : 50) + ")";
  $("walDailyNote").textContent = ready ? _t("Награда готова.") : _t("Следующая награда: ") + fmtDT(next);
  const st = streakData;
  $("streakNum").textContent = st ? st.streak : 0;
  let sn = _t("Лучшая серия: ") + (st ? st.best_streak : 0) + _t(" дн.");
  if (st && st.next_bonus_at) sn += " · " + _t("До бонуса за серию: ещё ") + (st.next_bonus_at - st.streak) + _t(" дн. (+") + st.next_bonus + " 🪙)";
  if (prem && st) sn += " · " + (st.freeze_ready ? _t("Заморозка серии готова ❄️") : _t("Заморозка серии перезаряжается ❄️"));
  $("streakNote").textContent = sn;
  $("freezeNum").textContent = freezeCount;

  const shop = $("shopList");
  shop.replaceChildren();
  shopItems.forEach(it => {
    const row = document.createElement("div");
    row.className = "shop-card"; row.dataset.cat = "cosmetic"; row.dataset.icon = it.kind === "color" ? "🖌️" : it.badge;
    const who = document.createElement("div");
    who.className = "who";
    const nm = document.createElement("strong");
    nm.textContent = _t(it.name);
    if (it.kind === "color" && it.value) nm.style.color = it.value;
    const sub = document.createElement("span");
    sub.textContent = _t(it.description) + " · " + it.price + " 🪙";
    who.append(nm, sub);
    const btns = document.createElement("div");
    btns.className = "btns";
    if (!myItemIds.has(it.id)) btns.appendChild(mkBtn(_t("Купить"), "primary", () => buyItem(it.id)));
    else if (profile && ((it.kind === "color" && profile.name_color === it.value) || (it.kind === "frame" && profile.frame === it.value) || (it.kind === "badge" && profile.badge === it.badge))) btns.appendChild(mkBtn(_t("Снять"), "", () => (it.kind === "color" ? clearColor() : it.kind === "frame" ? equipItem("frame:none") : equipItem(""))));
    else btns.appendChild(mkBtn(_t("Надеть"), "", () => equipItem(it.id)));
    row.append(who, btns);
    shop.appendChild(row);
  });
  const extraCard = (icon, name, price, cat, label, fn, desc) => {
    const row = document.createElement("div");
    row.className = "shop-card"; row.dataset.cat = cat; row.dataset.icon = icon;
    const who = document.createElement("div"); who.className = "who";
    const nm = document.createElement("strong"); nm.textContent = name;
    const sub = document.createElement("span"); sub.textContent = desc + " · " + price + " 🪙";
    who.append(nm, sub);
    const btns = document.createElement("div"); btns.className = "btns";
    btns.appendChild(mkBtn(label, "primary", fn));
    row.append(who, btns);
    shop.appendChild(row);
  };
  extraCard("👑", _t("Premium"), 1000, "premium", prem ? _t("Продлить") : _t("Купить"), () => $("premBuy").click(), _t("30 дней"));
  extraCard("❄️", _t("Заморозка серии"), 150, "other", _t("Купить"), () => $("freezeBuy").click(), _t("Сохраняет ударный режим"));
  $("shopBal").textContent = String(bal);
  applyShopFilter();
  const list = $("txList");
  list.replaceChildren();
  if (!txRows.length) {
    const p = document.createElement("p");
    p.className = "hint"; p.textContent = _t("Операций пока нет.");
    list.appendChild(p);
  }
  txRows.forEach(r => {
    const row = document.createElement("div");
    row.className = "person";
    const who = document.createElement("div");
    who.className = "who";
    const nm = document.createElement("strong");
    const who2 = (r.kind === "transfer_in" || r.kind === "transfer_out") && r.counterparty ? " " + authorName(r.counterparty) : "";
    nm.textContent = (TX_LABELS[r.kind] || r.kind) + who2 + (r.kind === "purchase" && r.note ? ": " + noteT(r.note) : "");
    const sub = document.createElement("span");
    sub.textContent = fmtDT(r.created_at) + (r.note && r.kind !== "purchase" ? " · " + noteT(r.note) : "");
    who.append(nm, sub);
    const amt = document.createElement("div");
    amt.className = "btns";
    amt.textContent = (r.amount > 0 ? "+" : "") + r.amount + " 🪙";
    row.append(who, amt);
    list.appendChild(row);
  });
}
$("walDaily").addEventListener("click", async () => {
  const msg = $("walMsg");
  if (!sb || !session) return;
  $("walDaily").disabled = true;
  const { error } = await sb.rpc("claim_daily");
  await loadWallet();
  if (error) { say($("walMsg"), friendlyError(error)); return; }
  try { celebrateStreak(streakData ? Number(streakData.streak) : 1); } catch (e) {}
  let t = _t("Получено +") + (premiumActive(profile) ? 100 : 50) + " 🪙";
  const bonus = streakData ? Number(streakData.last_bonus) : 0;
  if (bonus > 0) t += _t(" и бонус за серию +") + bonus + " 🪙";
  say($("walMsg"), t, "ok");
});
async function buyItem(id){
  const { error } = await sb.rpc("buy_item", { p_item: id });
  if (error) { say($("walMsg"), friendlyError(error)); return; }
  await loadWallet();
  say($("walMsg"), _t("Покупка совершена."), "ok");
}
async function equipItem(id){
  const { error } = await sb.rpc("equip_item", { p_item: id });
  if (error) { say($("walMsg"), friendlyError(error)); return; }
  const it = shopItems.find(x => x.id === id);
  const a = authorCache.get(myId());
  if (id === "frame:none") { if (profile) profile.frame = null; if (a) a.frame = null; }
  else if (it && it.kind === "frame") { if (profile) profile.frame = it.value; if (a) a.frame = it.value; }
  else if (it && it.kind === "color") {
    if (profile) profile.name_color = it.value;
    if (a) a.name_color = it.value;
  } else {
    if (profile) profile.badge = it ? it.badge : null;
    if (a) a.badge = it ? it.badge : null;
  }
  await loadWallet();
}
async function clearColor(){
  const { error } = await sb.rpc("clear_name_color");
  if (error) { say($("walMsg"), friendlyError(error)); return; }
  if (profile) profile.name_color = null;
  const a = authorCache.get(myId());
  if (a) a.name_color = null;
  await loadWallet();
}
$("freezeBuy").addEventListener("click", async () => {
  if (!sb || !session) return;
  if (!confirm(_t("Купить заморозку серии за 150 монет?"))) return;
  const { error } = await sb.rpc("buy_freeze");
  if (error) { say($("walMsg"), friendlyError(error)); return; }
  await loadWallet();
  say($("walMsg"), _t("Заморозка куплена ❄️"), "ok");
});
$("premBuy").addEventListener("click", async () => {
  if (!sb || !session) return;
  if (!confirm(_t("Купить или продлить Premium на 30 дней за 1000 монет?"))) return;
  const { data, error } = await sb.rpc("buy_premium");
  if (error) { say($("walMsg"), friendlyError(error)); return; }
  if (profile) profile.premium_until = data;
  const a = authorCache.get(myId());
  if (a) a.premium_until = data;
  await loadWallet();
  say($("walMsg"), _t("Premium активен до ") + fmtDT(data), "ok");
});
$("transferForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("trMsg");
  run(e.target, msg, async () => {
    const user = $("trUser").value.trim(), amount = Number($("trAmount").value), note = $("trNote").value.trim();
    if (!USERNAME_RE.test(user)) return say(msg, _t("Введи username получателя (3–24 символа)."));
    if (!Number.isInteger(amount) || amount < 1 || amount > 5000) return say(msg, _t("Сумма — целое число от 1 до 5000."));
    if (note.length > 100) return say(msg, _t("Комментарий — до 100 символов."));
    const { error } = await sb.rpc("transfer_coins", { p_username: user, p_amount: amount, p_note: note });
    if (error) throw error;
    $("trAmount").value = ""; $("trNote").value = "";
    await loadWallet();
    say(msg, _t("Монеты отправлены."), "ok");
  });
});
$("grantForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("grMsg");
  run(e.target, msg, async () => {
    if (staffRole !== "owner") return say(msg, _t("Это действие доступно только владельцу."));
    const user = $("grUser").value.trim(), amount = Number($("grAmount").value), reason = $("grReason").value.trim();
    if (!USERNAME_RE.test(user)) return say(msg, _t("Введи username (3–24 символа)."));
    if (!Number.isInteger(amount) || amount < 1 || amount > 100000) return say(msg, _t("Сумма — целое число от 1 до 100000."));
    const { error } = await sb.rpc("grant_coins", { p_username: user, p_amount: amount, p_reason: reason });
    if (error) throw error;
    $("grAmount").value = ""; $("grReason").value = "";
    say(msg, _t("Монеты выданы."), "ok");
    loadWallet();
  });
});

/* ---------- V14: боты ---------- */
let myBots = [], myBotCommands = [];
const BOT_API_URL = SUPABASE_URL + "/functions/v1/bot-api";
$("botApiHelp").textContent = "POST " + BOT_API_URL + _t("\nAuthorization: Bearer psb_ТВОЙ_ТОКЕН\nContent-Type: application/json\n\n{ \"channel_id\": 123, \"content\": \"Привет!\", \"reply_to\": 456 }\n\nchannel_id — номер канала (бот должен быть добавлен на этот сервер). До 1 сообщения в секунду.");
/* ---------- Developer Portal (V19) ---------- */
(function(){
  const url = BOT_API_URL;
  const ok = '{ "ok": true, "message_id": 456 }';
  $("devRequest").textContent = "POST " + url + "\nAuthorization: Bearer psb_YOUR_TOKEN\nContent-Type: application/json\n\n{ \"channel_id\": 123, \"content\": \"Hello!\", \"reply_to\": 456 }";
  $("devOk").textContent = ok;
  $("devCurl").textContent = "curl -X POST \"" + url + "\" \\\n  -H \"Authorization: Bearer $PIXELSPACE_BOT_TOKEN\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"channel_id\":123,\"content\":\"Hello from my bot!\"}'";
  $("devJs").textContent = "const res = await fetch(\"" + url + "\", {\n  method: \"POST\",\n  headers: {\n    \"Authorization\": \"Bearer \" + process.env.PIXELSPACE_BOT_TOKEN,\n    \"Content-Type\": \"application/json\"\n  },\n  body: JSON.stringify({ channel_id: 123, content: \"Hello from my bot!\" })\n});\nconsole.log(res.status, await res.json());";
  $("devPy").textContent = "import os, requests\n\nr = requests.post(\n    \"" + url + "\",\n    headers={\"Authorization\": \"Bearer \" + os.environ[\"PIXELSPACE_BOT_TOKEN\"]},\n    json={\"channel_id\": 123, \"content\": \"Hello from my bot!\"},\n)\nprint(r.status_code, r.json())";
  document.querySelectorAll(".dev-copy").forEach(b => b.addEventListener("click", async () => {
    const t = $(b.dataset.for).textContent;
    try { await navigator.clipboard.writeText(t); b.textContent = _t("Скопировано ✓"); setTimeout(() => { b.textContent = _t("Копировать"); }, 1500); }
    catch (e) { b.textContent = _t("Выдели и скопируй вручную"); }
  }));
  $("devToBots").addEventListener("click", () => go("bots"));
  $("devForm").addEventListener("submit", e => {
    e.preventDefault();
    run($("devForm"), $("devMsg"), async () => {
      const token = $("devToken").value.trim(), ch = Number($("devChannel").value), content = $("devContent").value;
      $("devResult").textContent = "";
      if (!/^psb_[0-9a-f]{64}$/.test(token)) { say($("devMsg"), _t("Токен выглядит так: psb_ и 64 символа 0–9 a–f.")); return; }
      if (!Number.isSafeInteger(ch) || ch <= 0) { say($("devMsg"), _t("ID канала — положительное число.")); return; }
      if (!content.trim() || content.length > 500) { say($("devMsg"), _t("Сообщение — от 1 до 500 символов.")); return; }
      const body = { channel_id: ch, content };
      const rt = $("devReply").value.trim();
      if (rt) {
        const n = Number(rt);
        if (!Number.isSafeInteger(n) || n <= 0) { say($("devMsg"), _t("ID сообщения для ответа — положительное число.")); return; }
        body.reply_to = n;
      }
      const res = await fetch(url, { method: "POST", headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      let data = null;
      try { data = await res.json(); } catch (err) { data = null; }
      $("devResult").textContent = res.status + " " + JSON.stringify(data);
      if (res.ok) say($("devMsg"), _t("Сообщение отправлено."), "ok");
      else say($("devMsg"), _t("Сервер вернул ошибку — подробности ниже."));
    });
  });
})();
function showToken(token){
  $("botTokenValue").textContent = token;
  $("botTokenBox").classList.remove("hidden");
}
$("botTokenHide").addEventListener("click", () => { $("botTokenValue").textContent = ""; $("botTokenBox").classList.add("hidden"); });
$("botTokenCopy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("botTokenValue").textContent); say($("botMsg"), _t("Токен скопирован."), "ok"); }
  catch (e) { say($("botMsg"), _t("Не удалось скопировать: выдели токен и скопируй вручную.")); }
});
async function loadBots(){
  if (!sb || !session) return;
  const [b, c] = await Promise.all([
    sb.from("bots").select("id,name,description,created_at").eq("owner_id", myId()).order("created_at"),
    sb.from("bot_commands").select("id,bot_id,name,response").order("name")
  ]);
  if (b.error) { say($("botMsg"), friendlyError(b.error)); return; }
  myBots = b.data || [];
  const mine = new Set(myBots.map(x => x.id));
  myBotCommands = ((c && c.data) || []).filter(x => mine.has(x.bot_id));
  renderBots();
}
function renderBots(){
  const list = $("botList");
  list.replaceChildren();
  if (!myBots.length) {
    const p = document.createElement("p");
    p.className = "hint"; p.textContent = _t("У тебя пока нет ботов.");
    list.appendChild(p);
    return;
  }
  myBots.forEach(bot => {
    const box = document.createElement("div");
    box.className = "person bot-row";
    box.dataset.i = bot.name.charAt(0).toUpperCase();
    box.style.flexDirection = "column";
    box.style.alignItems = "stretch";
    const top = document.createElement("div");
    top.className = "row"; top.dataset.i = bot.name.charAt(0).toUpperCase();
    const who = document.createElement("div");
    who.className = "who";
    const nm = document.createElement("strong");
    nm.textContent = bot.name;
    const ver = document.createElement("span");
    ver.className = "bot-ver"; ver.textContent = "✔"; ver.title = _t("Бот");
    nm.appendChild(ver);
    const st = document.createElement("small");
    st.className = "bot-st"; st.textContent = "● " + _t("Активен");
    who.append(nm, st);
    const btns = document.createElement("div");
    btns.className = "btns";
    const det = document.createElement("div");
    det.className = "bot-det hidden";
    const gear = mkBtn("⚙", "", () => det.classList.toggle("hidden"));
    gear.title = _t("Настройки бота"); gear.setAttribute("aria-label", _t("Настройки бота"));
    btns.appendChild(gear);
    top.append(who, btns);
    box.appendChild(top);
    const act = document.createElement("div");
    act.className = "btns";
    act.append(mkBtn(_t("Новый токен"), "", () => regenToken(bot.id)), mkBtn(_t("Удалить бота"), "danger", () => deleteBot(bot)));
    det.appendChild(act);
    if (bot.description) {
      const d = document.createElement("span");
      d.className = "hint"; d.textContent = bot.description;
      det.appendChild(d);
    }
    myBotCommands.filter(c => c.bot_id === bot.id).forEach(c => {
      const row = document.createElement("div");
      row.className = "cmd-row";
      const t = document.createElement("span");
      t.textContent = "/" + c.name + " → " + c.response;
      row.append(t, mkBtn(_t("Убрать"), "danger", () => deleteCommand(c.id)));
      det.appendChild(row);
    });
    const add = document.createElement("div");
    add.className = "cmd-add";
    const inName = document.createElement("input");
    inName.maxLength = 20; inName.placeholder = _t("команда (например ping)"); inName.setAttribute("aria-label", _t("Команда"));
    const inResp = document.createElement("input");
    inResp.maxLength = 300; inResp.placeholder = _t("ответ бота"); inResp.setAttribute("aria-label", _t("Ответ"));
    add.append(inName, inResp, mkBtn(_t("Добавить команду"), "", () => addCommand(bot.id, inName.value, inResp.value)));
    det.appendChild(add);
    box.appendChild(det);
    list.appendChild(box);
  });
}
async function addCommand(botId, rawName, rawResp){
  const name = rawName.trim().toLowerCase().replace(/^\//, ""), response = rawResp.trim();
  const msg = $("botMsg");
  if (!/^[a-z0-9_]{1,20}$/.test(name)) return say(msg, _t("Команда: 1–20 символов, маленькие латинские буквы, цифры и _."));
  if (response.length < 1 || response.length > 300) return say(msg, _t("Ответ — от 1 до 300 символов."));
  const { error } = await sb.from("bot_commands").insert({ bot_id: botId, name, response });
  if (error) { say(msg, friendlyError(error)); return; }
  say(msg, _t("Команда добавлена."), "ok");
  loadBots();
}
async function deleteCommand(id){
  const { error } = await sb.from("bot_commands").delete().eq("id", id);
  if (error) { say($("botMsg"), friendlyError(error)); return; }
  loadBots();
}
async function deleteBot(bot){
  if (!confirm(_t("Удалить бота «") + bot.name + _t("» вместе с командами? Он пропадёт со всех серверов."))) return;
  const { error } = await sb.from("bots").delete().eq("id", bot.id);
  if (error) { say($("botMsg"), friendlyError(error)); return; }
  botCache.delete(bot.id);
  loadBots();
}
async function regenToken(id){
  if (!confirm(_t("Старый токен перестанет работать. Создать новый?"))) return;
  const { data, error } = await sb.rpc("regenerate_bot_token", { p_bot: id });
  if (error) { say($("botMsg"), friendlyError(error)); return; }
  showToken(String(data));
}
$("botForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("botMsg");
  run(e.target, msg, async () => {
    const name = $("botName").value.trim(), description = $("botDesc").value.trim();
    if (!USERNAME_RE.test(name)) return say(msg, _t("Имя бота: 3–24 символа, латиница, цифры и _."));
    if (description.length > 200) return say(msg, _t("Описание — не длиннее 200 символов."));
    const { data, error } = await sb.rpc("create_bot", { p_name: name, p_description: description });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    $("botName").value = ""; $("botDesc").value = "";
    if (row && row.token) showToken(row.token);
    say(msg, _t("Бот создан. Сохрани токен ниже."), "ok");
    loadBots();
  });
});

