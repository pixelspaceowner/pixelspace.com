/* ---------- V36: турниры ---------- */
let tourns = [], curTourn = null, tEntries = [], tMatches = [];
const T_STATUS = () => ({ registration: _t("Регистрация"), running: _t("Идёт"), finished: _t("Завершён"), cancelled: _t("Отменён") });
async function loadTourns(){
  if (!sb || !session) return;
  const { data } = await sb.from("tournaments").select("id,creator,server_id,title,game,size,prize,status,winner,created_at").order("created_at", { ascending: false }).limit(40);
  tourns = data || [];
  await fetchAuthors(tourns.flatMap(t => [t.creator, t.winner]).filter(Boolean));
  const box = $("tList"); box.replaceChildren();
  if (!tourns.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Турниров пока нет. Создай первый!"); box.appendChild(p); }
  tourns.forEach(t => {
    const row = document.createElement("div"); row.className = "srv-row cat-row" + (curTourn && curTourn.id === t.id ? " on" : "");
    const ic = document.createElement("span"); ic.className = "cat-ic"; ic.textContent = t.status === "finished" ? "🏆" : "⚔️";
    const who = document.createElement("div"); who.className = "who";
    const n = document.createElement("strong"); n.textContent = t.title;
    const d = document.createElement("span"); d.textContent = "🎮 " + t.game + " · " + t.size + " " + _t("мест") + " · " + T_STATUS()[t.status] + (t.prize ? " · " + t.prize + " 🪙" : "") + (t.winner ? " · 🏆 " + authorName(t.winner) : "");
    who.append(n, d);
    row.append(ic, who, mkBtn(_t("Открыть"), "primary", () => openTourn(t.id)));
    box.appendChild(row);
  });
}
async function openTourn(id){
  const [t, e, m] = await Promise.all([
    sb.from("tournaments").select("id,creator,server_id,title,game,size,prize,status,winner").eq("id", id).maybeSingle(),
    sb.from("tournament_entries").select("user_id,team_name,seed").eq("tournament_id", id),
    sb.from("tournament_matches").select("id,round,slot,a,b,winner,score,done").eq("tournament_id", id).order("round").order("slot")
  ]);
  if (!t.data) return;
  curTourn = t.data; tEntries = e.data || []; tMatches = m.data || [];
  await fetchAuthors(tEntries.map(x => x.user_id).concat([curTourn.creator]));
  renderTourn(); loadTourns();
}
function entryName(uid){ if (!uid) return "—"; const e = tEntries.find(x => x.user_id === uid); return (e && e.team_name ? e.team_name + " (" + authorName(uid) + ")" : authorName(uid)); }
function renderTourn(){
  const v = $("tView"); v.classList.remove("hidden"); v.replaceChildren();
  const t = curTourn, me = myId(), mine = t.creator === me, joined = tEntries.some(x => x.user_id === me);
  const h = document.createElement("div"); h.className = "grp-head";
  const tt = document.createElement("h2"); tt.textContent = "⚔️ " + t.title;
  const btns = document.createElement("div"); btns.className = "btns";
  if (t.status === "registration") {
    if (!joined && tEntries.length < t.size) btns.appendChild(mkBtn(_t("Участвовать"), "primary", async () => {
      const team = ($("tTeam") && $("tTeam").value.trim()) || null;
      const { error } = await sb.rpc("join_tournament", { p_id: t.id, p_team: team }); if (error) return say($("tMsg"), friendlyError(error)); openTourn(t.id);
    }));
    if (joined) btns.appendChild(mkBtn(_t("Выйти"), "", async () => { const { error } = await sb.rpc("leave_tournament", { p_id: t.id }); if (error) return say($("tMsg"), friendlyError(error)); openTourn(t.id); }));
    if (mine) btns.appendChild(mkBtn(_t("Начать турнир"), "primary", async () => { const { error } = await sb.rpc("start_tournament", { p_id: t.id }); if (error) return say($("tMsg"), friendlyError(error)); openTourn(t.id); }));
  }
  if (mine && (t.status === "registration" || t.status === "running")) btns.appendChild(mkBtn(_t("Отменить"), "danger", async () => { const { error } = await sb.rpc("cancel_tournament", { p_id: t.id }); if (error) return say($("tMsg"), friendlyError(error)); openTourn(t.id); }));
  h.append(tt, btns);
  const info = document.createElement("small"); info.className = "hint";
  info.textContent = "🎮 " + t.game + " · " + _t("Организатор: ") + authorName(t.creator) + " · " + T_STATUS()[t.status] + " · " + tEntries.length + "/" + t.size + (t.prize ? " · " + _t("Приз: ") + t.prize + " 🪙" : "");
  v.append(h, info);
  if (t.status === "registration" && !joined) { const i = document.createElement("input"); i.id = "tTeam"; i.maxLength = 30; i.placeholder = _t("Название команды (необязательно)"); i.autocomplete = "off"; v.appendChild(i); }
  const msg = document.createElement("div"); msg.id = "tMsg"; msg.className = "msg"; v.appendChild(msg);
  if (t.winner) { const w = document.createElement("div"); w.className = "t-winner"; w.textContent = "🏆 " + _t("Победитель: ") + entryName(t.winner); v.appendChild(w); }
  if (t.status === "registration") {
    const l = document.createElement("div"); l.className = "games-top";
    tEntries.forEach(x => { const c = document.createElement("span"); c.className = "game-chip"; c.textContent = entryName(x.user_id); l.appendChild(c); });
    if (!tEntries.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Пока никто не записался."); l.appendChild(p); }
    v.appendChild(l); return;
  }
  const rounds = Math.max(0, ...tMatches.map(x => x.round));
  const br = document.createElement("div"); br.className = "bracket";
  for (let r = 1; r <= rounds; r++) {
    const col = document.createElement("div"); col.className = "br-col";
    const rt = document.createElement("small"); rt.className = "br-title"; rt.textContent = r === rounds ? _t("Финал") : r === rounds - 1 ? _t("Полуфинал") : _t("Раунд ") + r; col.appendChild(rt);
    tMatches.filter(x => x.round === r).forEach(m => {
      const box = document.createElement("div"); box.className = "br-match" + (m.done ? " done" : "");
      [m.a, m.b].forEach(p => {
        const b = document.createElement("button"); b.type = "button"; b.className = "br-p" + (m.winner && m.winner === p ? " win" : "") + (!p ? " empty" : "");
        b.textContent = p ? entryName(p) : (m.done || r === 1 ? _t("пусто") : "…");
        const canReport = (mine || (t.server_id && isSrvAdmin())) && t.status === "running" && m.a && m.b && p;
        if (canReport) { b.title = _t("Отметить победителя"); b.addEventListener("click", async () => {
          const sc = prompt(_t("Счёт (необязательно), например 2:1"), m.score || "") ;
          const { error } = await sb.rpc("report_match", { p_match: m.id, p_winner: p, p_score: sc || null });
          if (error) return say($("tMsg"), friendlyError(error)); openTourn(t.id);
        }); } else b.disabled = true;
        box.appendChild(b);
      });
      if (m.score) { const s = document.createElement("small"); s.className = "br-score"; s.textContent = m.score; box.appendChild(s); }
      col.appendChild(box);
    });
    br.appendChild(col);
  }
  v.appendChild(br);
  if (mine && t.status === "running") { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Нажми на игрока в матче, чтобы отметить его победителем."); v.appendChild(p); }
}
function initTourns(){
  const f = $("tCreate"); if (!f || f.dataset.on) return; f.dataset.on = "1";
  const mg = myGames(); if (mg.length) $("tGame").value = mg[0];
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const title = $("tTitle").value.trim(), game = $("tGame").value.trim(), size = Number($("tSize").value), prize = Math.max(0, Math.min(5000, Number($("tPrize").value) || 0));
    if (title.length < 2 || !game) return say($("tCreateMsg"), _t("Укажи название и игру."));
    const { data, error } = await sb.rpc("create_tournament", { p_title: title, p_game: game, p_size: size, p_prize: prize, p_server: null });
    if (error) return say($("tCreateMsg"), friendlyError(error));
    $("tTitle").value = ""; say($("tCreateMsg"), _t("Турнир создан ✓"), "ok"); refreshTopBal(); await loadTourns(); openTourn(Number(data));
  });
}


/* ---------- V37: уровни, сезонный пропуск, подарки, коллекция значков ---------- */
const levelCache = new Map();
async function getLevel(uid){
  const c = levelCache.get(uid); if (c && Date.now() - c.t < 60000) return c.v;
  const { data } = await sb.rpc("user_level", { p_user: uid });
  const v = Array.isArray(data) ? data[0] : data; if (v) levelCache.set(uid, { t: Date.now(), v }); return v;
}
function levelChip(v){ const s = document.createElement("span"); s.className = "lvl-chip"; s.textContent = _t("Ур.") + " " + (v ? v.level : 1); return s; }
async function renderMyLevel(){
  if (!profile) return;
  const v = await getLevel(profile.id); if (!v) return;
  let box = $("pfLevel");
  if (!box) { const st = document.querySelector("#profile .pf-stats"); if (!st) return; box = document.createElement("div"); box.id = "pfLevel"; box.className = "pf-level"; st.parentNode.insertBefore(box, st); }
  box.replaceChildren();
  const top = document.createElement("div"); top.className = "pf-level-top";
  const l = levelChip(v); const t = document.createElement("small"); t.textContent = v.xp + " / " + v.next_xp + " XP";
  top.append(l, t);
  const bar = document.createElement("div"); bar.className = "q-bar"; const f = document.createElement("i"); f.style.width = Math.min(100, Math.round((v.xp - v.cur_xp) / Math.max(1, v.next_xp - v.cur_xp) * 100)) + "%"; bar.appendChild(f);
  box.append(top, bar);
}
/* пропуск */
async function loadPass(){
  const box = $("passBox"); if (!box || !sb || !session) return;
  const { data } = await sb.rpc("my_pass");
  const p = Array.isArray(data) ? data[0] : data;
  box.replaceChildren();
  if (!p) { const e = document.createElement("p"); e.className = "hint"; e.textContent = _t("Сейчас нет активного сезона."); box.appendChild(e); return; }
  const h = document.createElement("div"); h.className = "pass-head";
  const n = document.createElement("strong"); n.textContent = "🌌 " + _t(p.name);
  const d = document.createElement("small"); d.textContent = _t("до ") + new Date(p.ends_at).toLocaleDateString(LOCALE, { dateStyle: "medium" }) + " · " + _t("Уровень пропуска: ") + p.tier + "/30 · " + p.season_xp + " XP";
  h.append(n, d);
  const bar = document.createElement("div"); bar.className = "q-bar"; const fi = document.createElement("i"); fi.style.width = (p.tier >= 30 ? 100 : (p.season_xp % 100)) + "%"; bar.appendChild(fi);
  const hint = document.createElement("small"); hint.className = "hint"; hint.textContent = p.tier >= 30 ? _t("Все уровни открыты!") : _t("До следующего уровня: ") + (100 - p.season_xp % 100) + " XP";
  const row = document.createElement("div"); row.className = "pass-row";
  for (let t = 1; t <= 30; t++) {
    const c = document.createElement("div"); c.className = "pass-cell" + (t <= p.tier ? " open" : "");
    const num = document.createElement("small"); num.textContent = String(t);
    const mk1 = (prem) => {
      const claimed = (prem ? p.claimed_premium : p.claimed_free).includes(t);
      const reward = t === 30 ? (prem ? "💠" : "🌌") : (prem ? (20 + t * 4) : (10 + t * 2)) + "🪙";
      const b = document.createElement("button"); b.type = "button"; b.className = "pass-btn" + (prem ? " prem" : "") + (claimed ? " got" : "");
      b.textContent = claimed ? "✓" : reward;
      b.disabled = claimed || t > p.tier || (prem && !p.premium);
      b.title = prem && !p.premium ? _t("Нужен Premium") : "";
      b.addEventListener("click", async () => {
        const { error } = await sb.rpc("claim_pass_tier", { p_tier: t, p_premium: prem });
        if (error) return say($("rwMsg"), friendlyError(error));
        say($("rwMsg"), _t("Награда пропуска получена!"), "ok"); refreshTopBal(); loadPass();
      });
      return b;
    };
    c.append(num, mk1(false), mk1(true)); row.appendChild(c);
  }
  const lg = document.createElement("small"); lg.className = "hint"; lg.textContent = _t("Верхний ряд — бесплатно, нижний — Premium. XP дают сообщения, посты, лайки, задания, ежедневные награды и турниры.");
  box.append(h, bar, hint, row, lg);
  const open = row.querySelector(".pass-cell.open:last-of-type"); if (open) setTimeout(() => { try { open.scrollIntoView({ inline: "center", block: "nearest" }); } catch (e) {} }, 50);
}
/* подарки */
async function openGiftDialog(uid){
  const { data } = await sb.from("shop_items").select("id,name,badge,price,kind").eq("hidden", false).order("sort");
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("form"); d.className = "pdlg"; d.noValidate = true;
  const h = document.createElement("strong"); h.textContent = "🎁 " + _t("Подарок для ") + authorName(uid);
  const sel = document.createElement("select"); sel.className = "gift-sel";
  const o0 = document.createElement("option"); o0.value = "premium"; o0.textContent = "👑 Premium 30 " + _t("дней") + " · 1000 🪙"; sel.appendChild(o0);
  (data || []).forEach(it => { const o = document.createElement("option"); o.value = it.id; o.textContent = (it.kind === "color" ? "🎨" : it.badge) + " " + _t(it.name) + " · " + it.price + " 🪙"; sel.appendChild(o); });
  const note = document.createElement("input"); note.maxLength = 80; note.placeholder = _t("Подпись (необязательно)"); note.autocomplete = "off";
  const msg = document.createElement("div"); msg.className = "msg";
  const row = document.createElement("div"); row.className = "btns";
  const ok = document.createElement("button"); ok.type = "submit"; ok.className = "btn primary"; ok.textContent = _t("Подарить");
  const no = document.createElement("button"); no.type = "button"; no.className = "btn"; no.textContent = _t("Отмена"); no.addEventListener("click", () => back.remove());
  row.append(ok, no); d.append(h, sel, note, msg, row); back.appendChild(d); document.body.appendChild(back);
  back.addEventListener("click", e => { if (e.target === back) back.remove(); });
  d.addEventListener("submit", async e => {
    e.preventDefault();
    const prem = sel.value === "premium";
    const { error } = await sb.rpc("send_gift", { p_to: uid, p_item: prem ? null : sel.value, p_premium: prem, p_note: note.value.trim() || null });
    if (error) return say(msg, friendlyError(error));
    back.remove(); toast(_t("Подарок отправлен 🎁")); refreshTopBal();
  });
}
async function checkGifts(){
  if (!sb || !session) return;
  const { data } = await sb.from("gifts").select("id,sender,item_id,premium_days,note").eq("recipient", myId()).eq("seen", false).limit(5);
  if (!(data || []).length) return;
  await fetchAuthors(data.map(g => g.sender));
  const ids = data.filter(g => g.item_id).map(g => g.item_id);
  const its = ids.length ? (await sb.from("shop_items").select("id,name,badge").in("id", ids)).data || [] : [];
  for (const g of data) {
    const it = its.find(x => x.id === g.item_id);
    const d = document.createElement("div"); d.className = "streak-party gift-party";
    const big = document.createElement("div"); big.className = "gift-ic"; big.textContent = g.premium_days ? "👑" : (it ? it.badge : "🎁");
    const t = document.createElement("strong"); t.className = "gift-t"; t.textContent = "🎁 " + authorName(g.sender) + " " + _t("подарил(а) тебе") + " " + (g.premium_days ? "Premium " + g.premium_days + " " + _t("дней") : (it ? _t(it.name) : ""));
    d.append(big, t);
    if (g.note) { const s = document.createElement("span"); s.textContent = "«" + g.note + "»"; d.appendChild(s); }
    d.addEventListener("click", () => d.remove()); document.body.appendChild(d);
    await sb.from("gifts").update({ seen: true }).eq("id", g.id);
  }
}
/* коллекция значков */
async function renderCollection(){
  const g = $("pfAch"); if (!g || !sb || !session) return;
  let box = $("pfCollection");
  if (!box) { box = document.createElement("div"); box.id = "pfCollection"; box.className = "collection"; g.parentNode.appendChild(box); }
  const own = await sb.from("user_items").select("item_id");
  const ids = (own.data || []).map(x => x.item_id);
  const its = ids.length ? (await sb.from("shop_items").select("id,name,badge,kind,hidden").in("id", ids)).data || [] : [];
  box.replaceChildren();
  const h = document.createElement("h3"); h.className = "q-title"; h.textContent = _t("Коллекция значков") + " (" + its.filter(i => i.kind === "badge").length + ")"; box.appendChild(h);
  const grid = document.createElement("div"); grid.className = "coll-grid";
  its.filter(i => i.kind === "badge").forEach(i => {
    const c = document.createElement("div"); c.className = "coll-item" + (i.hidden ? " rare" : "") + (profile && profile.badge === i.badge ? " on" : "");
    const e = document.createElement("span"); e.className = "coll-ic"; e.textContent = i.badge;
    const n = document.createElement("small"); n.textContent = _t(i.name) + (i.hidden ? " ★" : "");
    c.append(e, n);
    c.appendChild(mkBtn(profile && profile.badge === i.badge ? _t("Надет") : _t("Надеть"), "small", async () => { await equipItem(i.id); renderCollection(); }));
    grid.appendChild(c);
  });
  if (!grid.children.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Значков пока нет — их можно купить в магазине или заработать в турнирах, ивентах и пропуске."); grid.appendChild(p); }
  box.appendChild(grid);
}


