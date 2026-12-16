/* ---------- V30: значки персонала, уведомления, PWA, 2FA ---------- */
let staffBadges = new Map();
async function loadStaffBadges(){ if (!sb || !session) return; const { data } = await sb.rpc("get_staff_badges"); if (Array.isArray(data)) staffBadges = new Map(data.map(r => [r.user_id, r.role])); }
function staffTok(id){ if (ownerIds.has(id)) return "♛"; const r = staffBadges.get(id); return r === "admin" ? "♜" : r === "moderator" ? "♝" : ""; }
/* уведомления браузера */
function canNotify(){ return typeof Notification !== "undefined" && Notification.permission === "granted" && prefs.notify; }
function pushNote(title, body){ try { if (canNotify() && document.hidden) { const n = new Notification(title, { body: String(body || "").slice(0, 120), icon: "icon-192.png", tag: "ps-" + title }); n.onclick = () => { window.focus(); n.close(); }; } } catch (e) {} }
function initNotifySetting(){
  const panel = document.querySelector('#settings .set-panel[data-tab="notif"]'); if (!panel || $("notifySetRow")) return;
  const row = document.createElement("div"); row.id = "notifySetRow"; row.className = "set-row";
  const l = document.createElement("div"); const s = document.createElement("strong"); s.textContent = _t("Уведомления браузера"); const sm = document.createElement("small"); sm.textContent = _t("Личные сообщения и упоминания, когда вкладка свёрнута.");
  l.append(s, sm);
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn primary";
  const msg = document.createElement("div"); msg.className = "msg"; msg.setAttribute("aria-live", "polite");
  const sync = () => { btn.textContent = prefs.notify && typeof Notification !== "undefined" && Notification.permission === "granted" ? _t("Выключить") : _t("Включить"); };
  btn.addEventListener("click", async () => {
    if (typeof Notification === "undefined") return say(msg, _t("Этот браузер не поддерживает уведомления."));
    if (prefs.notify && Notification.permission === "granted") { prefs.notify = false; savePrefs(); sync(); pushUnsubscribe(); return; }
    const r = await Notification.requestPermission();
    if (r !== "granted") return say(msg, _t("Уведомления запрещены в настройках браузера."));
    prefs.notify = true; savePrefs(); sync(); say(msg, _t("Уведомления включены ✓"), "ok"); pushSubscribe(msg);
  });
  sync(); row.append(l, btn); panel.append(row, msg);
}
function mentionsMe(text){ return !!(profile && profile.username && new RegExp("@" + profile.username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(String(text || ""))); }
/* PWA */
let installEvt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; const b = $("pwaInstallBtn"); if (b) b.classList.remove("hidden"); });
function initPwa(){
  try { if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {}); } catch (e) {}
  const panel = document.querySelector('#settings .set-panel[data-tab="look"]'); if (!panel || $("pwaRow")) return;
  const row = document.createElement("div"); row.id = "pwaRow"; row.className = "set-row";
  const l = document.createElement("div"); const s = document.createElement("strong"); s.textContent = _t("Приложение на телефон"); const sm = document.createElement("small");
  sm.textContent = _t("Установи PixelSpace как приложение: иконка на главном экране, без адресной строки. Работает, когда сайт открыт по https.");
  l.append(s, sm);
  const b = document.createElement("button"); b.type = "button"; b.id = "pwaInstallBtn"; b.className = "btn primary" + (installEvt ? "" : " hidden"); b.textContent = _t("Установить");
  b.addEventListener("click", async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) {} installEvt = null; b.classList.add("hidden"); });
  row.append(l, b); panel.appendChild(row);
  if (!installEvt) { const hint = document.createElement("small"); hint.className = "hint"; hint.textContent = _t("Если кнопки нет: в меню браузера выбери «Добавить на главный экран»."); panel.appendChild(hint); }
}
/* 2FA (TOTP через Supabase Auth) */
async function mfaFactors(){ try { const { data } = await sb.auth.mfa.listFactors(); return (data && data.totp || []).filter(f => f.status === "verified"); } catch (e) { return []; } }
function initMfaSetting(){
  const panel = document.querySelector('#settings .set-panel[data-tab="account"]'); if (!panel || $("mfaBox")) return;
  const box = document.createElement("div"); box.id = "mfaBox"; box.className = "mfa-box";
  const h = document.createElement("h2"); h.className = "section-title"; h.textContent = _t("Двухэтапный вход (2FA)");
  const st = document.createElement("p"); st.id = "mfaState"; st.className = "hint";
  const btn = document.createElement("button"); btn.type = "button"; btn.id = "mfaBtn"; btn.className = "btn primary";
  const area = document.createElement("div"); area.id = "mfaArea"; area.className = "mfa-area";
  const msg = document.createElement("div"); msg.id = "mfaMsg"; msg.className = "msg"; msg.setAttribute("aria-live", "polite");
  const h2 = document.createElement("h2"); h2.className = "section-title"; h2.textContent = _t("Устройства");
  const out = document.createElement("button"); out.type = "button"; out.className = "btn danger"; out.textContent = _t("Выйти на всех устройствах");
  out.addEventListener("click", async () => { const { error } = await sb.auth.signOut({ scope: "global" }); if (error) say(msg, friendlyError(error)); });
  if (sb && sb.auth && sb.auth.mfa) box.append(h, st, btn, area); box.append(msg, h2, out);
  panel.prepend(box);
  btn.addEventListener("click", mfaToggle);
  mfaRefresh();
}
async function mfaRefresh(){
  if (!$("mfaState") || !sb || !session || !sb.auth.mfa) return;
  const f = await mfaFactors();
  $("mfaState").textContent = f.length ? _t("2FA включена: при входе нужен код из приложения-аутентификатора.") : _t("Защити аккаунт: после пароля попросим код из Google Authenticator, Authy или похожего приложения.");
  $("mfaBtn").textContent = f.length ? _t("Отключить 2FA") : _t("Включить 2FA");
  $("mfaBtn").dataset.on = f.length ? "1" : "";
}
async function mfaToggle(){
  const msg = $("mfaMsg"), area = $("mfaArea"); area.replaceChildren();
  if ($("mfaBtn").dataset.on) {
    const f = await mfaFactors();
    for (const x of f) { const { error } = await sb.auth.mfa.unenroll({ factorId: x.id }); if (error) return say(msg, friendlyError(error)); }
    say(msg, _t("2FA отключена."), "ok"); return mfaRefresh();
  }
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "PixelSpace " + Date.now() });
  if (error || !data) return say(msg, error ? friendlyError(error) : _t("Не удалось включить 2FA."));
  const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Отсканируй QR-код в приложении-аутентификаторе и введи 6 цифр.");
  const img = document.createElement("img"); img.className = "mfa-qr"; img.alt = "QR"; img.src = data.totp.qr_code;
  const sec = document.createElement("code"); sec.className = "mfa-secret"; sec.textContent = data.totp.secret;
  const inp = document.createElement("input"); inp.inputMode = "numeric"; inp.maxLength = 6; inp.placeholder = "123456"; inp.autocomplete = "one-time-code";
  const ok = document.createElement("button"); ok.type = "button"; ok.className = "btn primary"; ok.textContent = _t("Подтвердить");
  ok.addEventListener("click", async () => {
    const r = await sb.auth.mfa.challengeAndVerify({ factorId: data.id, code: inp.value.trim() });
    if (r.error) return say(msg, _t("Код не подошёл. Попробуй ещё раз."));
    area.replaceChildren(); say(msg, _t("2FA включена ✓"), "ok"); mfaRefresh();
  });
  area.append(p, img, sec, inp, ok);
}
async function mfaGate(){
  try {
    if (!sb || !session || !sb.auth.mfa) return;
    const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (!data || data.nextLevel !== "aal2" || data.currentLevel === "aal2") return;
    const f = await mfaFactors(); if (!f.length) return;
    if ($("mfaGate")) return;
    const back = document.createElement("div"); back.id = "mfaGate"; back.className = "pdlg-back";
    const d = document.createElement("form"); d.className = "pdlg"; d.noValidate = true;
    const h = document.createElement("strong"); h.textContent = "🔐 " + _t("Введи код 2FA");
    const inp = document.createElement("input"); inp.inputMode = "numeric"; inp.maxLength = 6; inp.placeholder = "123456"; inp.autocomplete = "one-time-code";
    const msg = document.createElement("div"); msg.className = "msg";
    const ok = document.createElement("button"); ok.type = "submit"; ok.className = "btn primary"; ok.textContent = _t("Войти");
    const out = document.createElement("button"); out.type = "button"; out.className = "btn"; out.textContent = _t("Выход"); out.addEventListener("click", () => { back.remove(); sb.auth.signOut(); });
    d.append(h, inp, msg, ok, out); back.appendChild(d); document.body.appendChild(back); inp.focus();
    d.addEventListener("submit", async e => { e.preventDefault(); const r = await sb.auth.mfa.challengeAndVerify({ factorId: f[0].id, code: inp.value.trim() }); if (r.error) return say(msg, _t("Код не подошёл. Попробуй ещё раз.")); back.remove(); location.reload(); });
  } catch (e) {}
}


/* ---------- V31: push, каталог серверов, подсветка говорящего ---------- */
function b64uToU8(s){ const p = "=".repeat((4 - s.length % 4) % 4); const b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); }
async function pushSubscribe(msg){
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || location.protocol !== "https:") return false;
    const reg = await navigator.serviceWorker.ready;
    const r = await sb.functions.invoke("send-push", { body: { kind: "key" } });
    const pub = r && r.data && r.data.pub; if (!pub) return false;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToU8(pub) });
    const j = sub.toJSON();
    const { error } = await sb.from("push_subscriptions").upsert({ endpoint: j.endpoint, user_id: myId(), p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: "endpoint" });
    if (error) throw error;
    if (msg) say(msg, _t("Push включены: уведомления придут, даже когда сайт закрыт ✓"), "ok");
    return true;
  } catch (e) { if (msg) say(msg, _t("Push не удалось включить (нужен https и разрешение уведомлений).")); return false; }
}
async function pushUnsubscribe(){
  try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) { await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); } } catch (e) {}
}
function firePush(body){ try { if (sb && session && sb.functions) sb.functions.invoke("send-push", { body }).catch(() => {}); } catch (e) {} }

/* каталог публичных серверов */
let catQuery = "";
async function loadCatalog(){
  const box = $("srvCatalog"); if (!box || !sb || !session) return;
  const { data, error } = await sb.rpc("public_servers", { p_q: catQuery || null });
  box.replaceChildren();
  if (error) { const p = document.createElement("p"); p.className = "hint"; p.textContent = friendlyError(error); box.appendChild(p); return; }
  const rows = data || [];
  if (!rows.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Публичных серверов пока нет. Владелец может открыть свой сервер в его настройках."); box.appendChild(p); return; }
  rows.forEach(s => {
    const row = document.createElement("div"); row.className = "srv-row cat-row";
    const ic = document.createElement("span"); ic.className = "cat-ic"; ic.textContent = s.name.charAt(0).toUpperCase();
    const who = document.createElement("div"); who.className = "who";
    const n = document.createElement("strong"); n.textContent = s.name;
    const d = document.createElement("span"); d.textContent = (s.description ? s.description + " · " : "") + s.members + " " + _t("участников");
    who.append(n, d);
    const btns = document.createElement("div"); btns.className = "btns";
    if (s.is_member) btns.appendChild(mkBtn(_t("Открыть"), "", () => openServer(Number(s.id))));
    else btns.appendChild(mkBtn(_t("Вступить"), "primary", async () => {
      const { data: sid, error: e2 } = await sb.rpc("join_server", { p_code: s.invite_code });
      if (e2) return say($("serversMsg"), friendlyError(e2));
      await loadServers(); openServer(Number(sid));
    }));
    row.append(ic, who, btns); box.appendChild(row);
  });
}
function initCatalog(){
  const list = $("serversList"); if (!list || $("srvCatalog")) return;
  const h = document.createElement("h2"); h.className = "section-title"; h.textContent = _t("Каталог серверов");
  const q = document.createElement("input"); q.id = "catSearch"; q.placeholder = _t("Найти сервер…"); q.autocomplete = "off";
  const box = document.createElement("div"); box.id = "srvCatalog"; box.className = "people";
  let t = null; q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { catQuery = q.value.trim(); loadCatalog(); }, 300); });
  const more = $("srvMore"); const anchor = more || list;
  anchor.insertAdjacentElement("afterend", box); anchor.insertAdjacentElement("afterend", q); anchor.insertAdjacentElement("afterend", h);
}
function srvPublicToggle(){
  const bar = $("srvActions"); if (!bar || !curServer || curServer.role !== "owner" || $("srvPubBtn")) return;
  const b = mkBtn(curServer.is_public ? _t("Сделать закрытым") : _t("Показать в каталоге"), "", async () => {
    const val = !curServer.is_public;
    const { error } = await sb.rpc("set_server_public", { p_server: curServer.id, p_public: val });
    if (error) return say($("srvMsg"), friendlyError(error));
    curServer.is_public = val; const f = myServers.find(x => x.id === curServer.id); if (f) f.is_public = val;
    b.textContent = val ? _t("Сделать закрытым") : _t("Показать в каталоге");
    say($("srvMsg"), val ? _t("Сервер теперь в каталоге — любой может вступить.") : _t("Сервер убран из каталога."), "ok");
  });
  b.id = "srvPubBtn"; bar.appendChild(b);
}
setInterval(() => { try { if (session && currentPage() === "server") srvPublicToggle(); } catch (e) {} }, 1200);

/* подсветка говорящего в голосовой комнате */
let vrAC = null; const vrMeters = new Map();
function vrMeter(id, stream){
  try {
    if (!stream || vrMeters.has(id + ":" + stream.id)) return;
    vrAC = vrAC || new (window.AudioContext || window.webkitAudioContext)();
    const src = vrAC.createMediaStreamSource(stream); const an = vrAC.createAnalyser(); an.fftSize = 256; src.connect(an);
    vrMeters.set(id + ":" + stream.id, { id, an, buf: new Uint8Array(an.frequencyBinCount) });
  } catch (e) {}
}
setInterval(() => {
  if (!vr || !vr.joined) { if (vrMeters.size) vrMeters.clear(); return; }
  try {
    if (vr.stream) vrMeter(myId(), vr.stream);
    vr.peers.forEach((p, uid) => { if (p.au && p.au.srcObject) vrMeter(uid, p.au.srcObject); });
    const talking = new Set();
    vrMeters.forEach(m => { m.an.getByteFrequencyData(m.buf); let s = 0; for (const v of m.buf) s += v; if (s / m.buf.length > 18) talking.add(m.id); });
    if (vr.muted) talking.delete(myId());
    document.querySelectorAll("#vrList .vr-chip").forEach(c => c.classList.toggle("talk", talking.has(c.dataset.uid)));
  } catch (e) {}
}, 200);


