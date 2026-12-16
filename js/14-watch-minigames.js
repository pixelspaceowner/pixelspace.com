/* ---------- V41: push-to-talk, громкость, шумоподавление, Go Live, смотреть вместе ---------- */
const vrPrefs = (() => { try { return JSON.parse(localStorage.getItem("ps_vr") || "{}"); } catch (e) { return {}; } })();
function vrSavePrefs(){ try { localStorage.setItem("ps_vr", JSON.stringify(vrPrefs)); } catch (e) {} }
vrPrefs.vol = vrPrefs.vol || {};
let pttDown = false;
function vrApplyMic(){
  if (!vr || !vr.stream) return;
  const on = !vr.muted && (!vrPrefs.ptt || pttDown);
  vr.stream.getAudioTracks().forEach(t => { t.enabled = on; });
  const b = $("vrPttHold"); if (b) b.classList.toggle("on", pttDown);
}
document.addEventListener("keydown", e => {
  if (!vrPrefs.ptt || !vr || !vr.joined || e.repeat) return;
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.code === "KeyV") { pttDown = true; vrApplyMic(); }
});
document.addEventListener("keyup", e => { if (e.code === "KeyV" && pttDown) { pttDown = false; vrApplyMic(); } });
function vrApplyVolumes(){ if (!vr) return; vr.peers.forEach((p, uid) => { if (p.au) p.au.volume = Math.max(0, Math.min(1, (vrPrefs.vol[uid] ?? 100) / 100)); }); }
function vrVolumePop(chip, uid){
  if (!vr || uid === myId()) return;
  const old = $("vrVolPop"); if (old) old.remove();
  const d = document.createElement("div"); d.id = "vrVolPop"; d.className = "vol-pop";
  const n = document.createElement("small"); n.textContent = "🔊 " + authorName(uid);
  const r = document.createElement("input"); r.type = "range"; r.min = "0"; r.max = "100"; r.value = String(vrPrefs.vol[uid] ?? 100);
  const v = document.createElement("small"); v.textContent = r.value + "%";
  r.addEventListener("input", () => { vrPrefs.vol[uid] = Number(r.value); v.textContent = r.value + "%"; vrApplyVolumes(); vrSavePrefs(); });
  d.append(n, r, v); chip.appendChild(d);
  setTimeout(() => document.addEventListener("click", function h(e){ if (!d.contains(e.target)) { d.remove(); document.removeEventListener("click", h); } }), 0);
}
async function vrNoiseToggle(on){
  vrPrefs.ns = on; vrSavePrefs();
  if (vr && vr.stream) for (const t of vr.stream.getAudioTracks()) { try { await t.applyConstraints({ noiseSuppression: on, echoCancellation: on, autoGainControl: on }); } catch (e) {} }
}
function vrTrackMeta(){ if (vr && vr.joined && vr.ch) { try { vr.ch.track({ t: vr.joinT, live: !!(vr.extra && vr.extra.get("screen")) }); } catch (e) {} } }
function vrExtraControls(){
  const c = $("voiceRoomCard"); if (!c || $("vrExtra")) return;
  const box = document.createElement("div"); box.id = "vrExtra"; box.className = "vr-extra hidden";
  const mk = (id, label, checked, fn) => { const l = document.createElement("label"); l.className = "vr-opt"; const i = document.createElement("input"); i.type = "checkbox"; i.id = id; i.checked = !!checked; i.addEventListener("change", () => fn(i.checked)); const s = document.createElement("span"); s.textContent = label; l.append(i, s); return l; };
  box.appendChild(mk("vrPtt", _t("Рация (держи V, чтобы говорить)"), vrPrefs.ptt, on => { vrPrefs.ptt = on; vrSavePrefs(); vrApplyMic(); $("vrPttHold").classList.toggle("hidden", !on); }));
  box.appendChild(mk("vrNs", _t("Шумоподавление"), vrPrefs.ns !== false, vrNoiseToggle));
  const hold = document.createElement("button"); hold.type = "button"; hold.id = "vrPttHold"; hold.className = "btn ptt-hold" + (vrPrefs.ptt ? "" : " hidden"); hold.textContent = "🎙 " + _t("Держи, чтобы говорить");
  const down = e => { e.preventDefault(); pttDown = true; vrApplyMic(); }, up = () => { pttDown = false; vrApplyMic(); };
  hold.addEventListener("pointerdown", down); hold.addEventListener("pointerup", up); hold.addEventListener("pointerleave", up); hold.addEventListener("pointercancel", up);
  const watch = document.createElement("button"); watch.type = "button"; watch.className = "btn"; watch.textContent = "🍿 " + _t("Смотреть вместе"); watch.addEventListener("click", vrPickWatch);
  box.append(hold, watch);
  const wv = document.createElement("div"); wv.id = "vrWatch"; wv.className = "vr-watch hidden";
  const btns = c.querySelector(".vr-btns"); btns.insertAdjacentElement("afterend", box); box.insertAdjacentElement("afterend", wv);
}
/* смотреть вместе: синхронный просмотр клипа из ленты */
let vrWatchSuppress = 0;




/* Go Live: полноэкранный просмотр плитки */
document.addEventListener("dblclick", e => { const t = e.target.closest && e.target.closest(".vtile"); if (t && t.requestFullscreen) t.requestFullscreen().catch(() => {}); });
setInterval(() => { try { vrExtraControls(); const x = $("vrExtra"); if (x) x.classList.toggle("hidden", !(vr && vr.joined)); } catch (e) {} }, 1000);


/* ---------- V42: мини-игры в чатах и викторина ---------- */
const GAME_RE = /^🎲game:(\d{1,18})$/, QUIZ_RE = /^🧠quiz:(\d{1,18})$/;
const RPS_IC = { rock: "✊", paper: "✋", scissors: "✌️" };
const liveWidgets = new Map(); // key -> { el, kind, id }
async function startGame(kind, formId, inputId){
  const form = $(formId), input = $(inputId), msg = form && form.querySelector(".msg");
  const go2 = async peer => {
    const { data, error } = await sb.rpc("start_chat_game", { p_kind: kind, p_with: peer });
    if (error) return msg && say(msg, friendlyError(error));
    sendToken(form, input, "🎲game:" + data);
  };
  if (formId === "dmForm") return dmPeer && go2(dmPeer);
  if (formId === "grpForm") {
    const others = grpMembers.filter(id => id !== myId());
    if (!others.length) return;
    openPop($("grpForm").querySelector(".cmp-plus") || $("grpForm"), others.map(id => ({ label: authorName(id), value: id })), go2);
  }
}
function renderGame(box, g){
  box.replaceChildren();
  const me = myId(), opp = g.a === me ? g.b : g.a;
  const h = document.createElement("strong");
  h.textContent = (g.kind === "ttt" ? "❌⭕ " + _t("Крестики-нолики") : "✊✋✌️ " + _t("Камень, ножницы, бумага")) + " · " + authorName(g.a) + " vs " + authorName(g.b);
  box.appendChild(h);
  const st = document.createElement("small"); st.className = "game-st";
  if (g.kind === "ttt") {
    const grid = document.createElement("div"); grid.className = "ttt";
    for (let i = 0; i < 9; i++) {
      const c = document.createElement("button"); c.type = "button"; const ch = g.board.charAt(i);
      c.textContent = ch === "X" ? "❌" : ch === "O" ? "⭕" : ""; c.disabled = ch !== "." || g.status !== "active" || g.turn !== me || (me !== g.a && me !== g.b);
      c.addEventListener("click", async () => { const { error } = await sb.rpc("chat_game_move", { p_id: g.id, p_move: String(i + 1) }); if (!error) refreshWidget("g" + g.id); });
      grid.appendChild(c);
    }
    box.appendChild(grid);
    st.textContent = g.status === "done" ? (g.winner ? "🏆 " + _t("Победил(а) ") + authorName(g.winner) : "🤝 " + _t("Ничья")) : (g.turn === me ? "👉 " + _t("Твой ход") : "⏳ " + _t("Ход: ") + authorName(g.turn));
  } else {
    const sc = document.createElement("div"); sc.className = "rps-score"; sc.textContent = authorName(g.a) + " " + g.a_score + " : " + g.b_score + " " + authorName(g.b) + " · " + _t("до 2 побед");
    box.appendChild(sc);
    if (g.last_a) { const l = document.createElement("small"); l.textContent = _t("Прошлый раунд: ") + RPS_IC[g.last_a] + " vs " + RPS_IC[g.last_b]; box.appendChild(l); }
    if (g.status === "active" && (me === g.a || me === g.b)) {
      const row = document.createElement("div"); row.className = "rps-row";
      ["rock", "paper", "scissors"].forEach(k => { const b = document.createElement("button"); b.type = "button"; b.textContent = RPS_IC[k]; b.disabled = !!g.my_pick; b.className = g.my_pick === k ? "on" : ""; b.addEventListener("click", async () => { const { error } = await sb.rpc("chat_game_move", { p_id: g.id, p_move: k }); if (!error) refreshWidget("g" + g.id); }); row.appendChild(b); });
      box.appendChild(row);
    }
    st.textContent = g.status === "done" ? "🏆 " + _t("Победил(а) ") + authorName(g.winner) : g.my_pick ? (g.opp_picked ? "…" : "⏳ " + _t("Ждём выбор ") + authorName(opp)) : "👉 " + _t("Выбери знак") + (g.opp_picked ? " · " + authorName(opp) + " " + _t("уже выбрал(а)") : "");
  }
  box.appendChild(st);
  box.dataset.done = g.status === "done" ? "1" : "";
}
function renderQuiz(box, q){
  box.replaceChildren();
  const h = document.createElement("strong"); h.textContent = "🧠 " + q.q; box.appendChild(h);
  const grid = document.createElement("div"); grid.className = "quiz-opts";
  q.options.forEach((o, i) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = o;
    if (q.correct !== null && q.correct !== undefined) { if (i === q.correct) b.classList.add("ok"); else if (i === q.my_option) b.classList.add("bad"); }
    b.disabled = q.my_option !== null && q.my_option !== undefined || q.correct !== null && q.correct !== undefined;
    b.addEventListener("click", async () => { const { error } = await sb.rpc("answer_quiz", { p_round: q.id, p_option: i }); if (error) return toast(friendlyError(error)); refreshWidget("q" + q.id); });
    grid.appendChild(b);
  });
  box.appendChild(grid);
  const s = document.createElement("small"); s.className = "game-st";
  s.textContent = q.winner ? "🏆 " + _t("Первым ответил(а) ") + authorName(q.winner) + " (+1)" : (q.correct !== null && q.correct !== undefined ? _t("Время вышло") : _t("Ответов: ") + q.answers + " · " + _t("60 секунд на ответ"));
  box.appendChild(s);
  box.dataset.done = (q.winner || (q.correct !== null && q.correct !== undefined)) ? "1" : "";
}
async function refreshWidget(key){
  const w = liveWidgets.get(key); if (!w || !document.body.contains(w.el)) { liveWidgets.delete(key); return; }
  if (w.kind === "g") { const { data } = await sb.rpc("get_chat_game", { p_id: w.id }); const g = Array.isArray(data) ? data[0] : data; if (g) { await fetchAuthors([g.a, g.b]); renderGame(w.el, g); w.cache = g; } }
  else { const { data } = await sb.rpc("get_quiz", { p_round: w.id }); const q = Array.isArray(data) ? data[0] : data; if (q) { if (q.winner) await fetchAuthors([q.winner]); renderQuiz(w.el, q); w.cache = q; } }
}
function gameify(item, m){
  const c = m.content || ""; let mt = GAME_RE.exec(c), kind = "g";
  if (!mt) { mt = QUIZ_RE.exec(c); kind = "q"; }
  if (!mt) return;
  const p = Array.from(item.children).find(x => x.tagName === "P"); if (!p) return;
  const key = kind + mt[1], box = document.createElement("div"); box.className = "game-msg";
  const prev = liveWidgets.get(key);
  liveWidgets.set(key, { el: box, kind, id: Number(mt[1]), cache: prev && prev.cache });
  if (prev && prev.cache) (kind === "g" ? renderGame : renderQuiz)(box, prev.cache); else box.textContent = kind === "g" ? "🎲 …" : "🧠 …";
  p.replaceWith(box); setTimeout(() => refreshWidget(key), 0);
}
setInterval(() => { liveWidgets.forEach((w, k) => { if (!document.body.contains(w.el)) { liveWidgets.delete(k); return; } if (w.el.dataset.done !== "1" && !document.hidden) refreshWidget(k); }); }, 2500);
async function startQuiz(){
  if (!curServer) return;
  const { data, error } = await sb.rpc("start_quiz", { p_server: curServer.id });
  if (error) return say($("srvChatMsg"), friendlyError(error));
  sendToken($("srvForm"), $("srvInput"), "🧠quiz:" + data);
}
async function showQuizTop(){
  if (!curServer) return;
  const { data } = await sb.from("quiz_scores").select("user_id,points").eq("server_id", curServer.id).order("points", { ascending: false }).limit(10);
  await fetchAuthors((data || []).map(x => x.user_id));
  toast("🧠 " + _t("Топ викторины: ") + ((data || []).map((x, i) => (i + 1) + ". " + authorName(x.user_id) + " " + x.points).join(" · ") || _t("пока пусто")));
}


