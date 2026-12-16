/* ---------- V23: голосовые сообщения ---------- */
const VOICE_RE = /^🎤voice:([0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:webm|m4a|ogg))\|(\d{1,3})$/;
function fmtDur(s){ s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function voicePlayer(path, secs){
  const box = document.createElement("div"); box.className = "voice-msg";
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "voice-play"; btn.textContent = "▶"; btn.title = _t("Голосовое сообщение");
  const bar = document.createElement("div"); bar.className = "voice-bar"; const fill = document.createElement("i"); bar.appendChild(fill);
  const tm = document.createElement("span"); tm.className = "voice-time"; tm.textContent = fmtDur(secs);
  box.append(btn, bar, tm);
  let au = null;
  btn.addEventListener("click", async () => {
    try {
      if (!au) {
        btn.disabled = true;
        const { data, error } = await sb.storage.from("voice").createSignedUrl(path, 3600);
        btn.disabled = false;
        if (error || !data || !data.signedUrl) { tm.textContent = _t("Не удалось воспроизвести."); return; }
        au = new Audio(data.signedUrl);
        au.addEventListener("timeupdate", () => { const d = au.duration && isFinite(au.duration) ? au.duration : secs; fill.style.width = Math.min(100, au.currentTime / d * 100) + "%"; tm.textContent = fmtDur(au.currentTime); });
        au.addEventListener("ended", () => { btn.textContent = "▶"; fill.style.width = "0"; tm.textContent = fmtDur(secs); });
        au.addEventListener("pause", () => { btn.textContent = "▶"; });
        au.addEventListener("play", () => { document.querySelectorAll("audio").forEach(a => { if (a !== au && a.id !== "callAudio") a.pause(); }); btn.textContent = "❚❚"; });
        window.__voiceAudios = (window.__voiceAudios || []).concat(au);
      }
      if (au.paused) { (window.__voiceAudios || []).forEach(a => { if (a !== au) a.pause(); }); await au.play(); } else au.pause();
    } catch (e) { btn.disabled = false; tm.textContent = _t("Не удалось воспроизвести."); }
  });
  bar.addEventListener("click", e => { if (au && au.duration && isFinite(au.duration)) { const r = bar.getBoundingClientRect(); au.currentTime = au.duration * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); } });
  return box;
}
function voiceify(item, m){
  if (!m || typeof m.content !== "string") return;
  const mt = VOICE_RE.exec(m.content);
  if (!mt) return;
  const p = Array.from(item.children).find(c => c.tagName === "P");
  if (!p) return;
  p.replaceWith(voicePlayer(mt[1], Number(mt[2])));
  item.classList.add("has-voice");
}
let rec = null;
function stopRec(send){
  if (!rec) return;
  rec.send = send;
  try { if (rec.mr.state !== "inactive") rec.mr.stop(); } catch (e) { rec.stream.getTracks().forEach(t => t.stop()); }
}
async function toggleRecord(btn, formId, inputId){
  const form = $(formId), input = $(inputId), msg = form && form.querySelector(".msg");
  if (rec) { stopRec(true); return; }
  if (!sb || !session) return;
  if (!window.MediaRecorder) { if (msg) say(msg, _t("Запись не поддерживается в этом браузере.")); return; }
  let stream;
  try { stream = await getMic(); } catch (e) { if (msg) say(msg, _t("Нет доступа к микрофону. Разреши его в настройках браузера.")); return; }
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  const mime = types.find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || "";
  const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  const base = (mr.mimeType || mime || "audio/webm").split(";")[0];
  const ext = base === "audio/mp4" ? "m4a" : base === "audio/ogg" ? "ogg" : "webm";
  const chunks = [];
  const t0 = Date.now();
  rec = { mr, stream, send: false, btn };
  mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  btn.classList.add("rec");
  const tick = setInterval(() => { const s = (Date.now() - t0) / 1000; btn.textContent = "■ " + fmtDur(s); if (s >= 60) stopRec(true); }, 250);
  btn.textContent = "■ 0:00"; btn.title = _t("Остановить и отправить");
  mr.onstop = async () => {
    clearInterval(tick); stream.getTracks().forEach(t => t.stop());
    const send = rec && rec.send; rec = null;
    btn.classList.remove("rec"); btn.textContent = "🎤"; btn.title = _t("Записать голосовое");
    const secs = Math.round((Date.now() - t0) / 1000);
    if (!send) return;
    if (secs < 1) { if (msg) say(msg, _t("Слишком короткое.")); return; }
    const blob = new Blob(chunks, { type: base });
    if (blob.size > 1400000) { if (msg) say(msg, _t("Слишком длинное.")); return; }
    const path = myId() + "/" + newCallId() + "." + ext;
    btn.disabled = true;
    const up = await sb.storage.from("voice").upload(path, blob, { contentType: base });
    btn.disabled = false;
    if (up.error) { if (msg) say(msg, _t("Не удалось отправить голосовое.")); return; }
    const draft = input.value;
    input.value = "🎤voice:" + path + "|" + Math.min(999, secs);
    if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    setTimeout(() => { if (input.value === "" || input.value.startsWith("🎤voice:")) input.value = draft; }, 600);
  };
  mr.start();
}
document.addEventListener("keydown", e => { if (e.key === "Escape" && rec) stopRec(false); });


/* ---------- V24: голосовые комнаты на серверах (WebRTC mesh до 6 человек, сигналы через Realtime) ---------- */
const VROOM_MAX = 6;
let vr = null;      // { sid, name, ch, joined, joinT, stream, peers: Map, muted, state }
function vrCard(){
  let c = $("voiceRoomCard");
  if (c) return c;
  const anchor = $("srvActions"); if (!anchor) return null;
  c = document.createElement("div"); c.id = "voiceRoomCard"; c.className = "vr-card hidden";
  const h = document.createElement("strong"); h.className = "vr-title"; h.textContent = "🔊 " + _t("Голосовая комната");
  const list = document.createElement("div"); list.id = "vrList"; list.className = "vr-list";
  const btns = document.createElement("div"); btns.className = "vr-btns";
  const join = document.createElement("button"); join.type = "button"; join.id = "vrJoin"; join.className = "btn primary"; join.textContent = _t("Войти в комнату");
  const mute = document.createElement("button"); mute.type = "button"; mute.id = "vrMute"; mute.className = "btn hidden"; mute.textContent = "🎤";
  const leave = document.createElement("button"); leave.type = "button"; leave.id = "vrLeave"; leave.className = "btn danger hidden"; leave.textContent = _t("Выйти");
  const cam = document.createElement("button"); cam.type = "button"; cam.id = "vrCam"; cam.className = "btn hidden"; cam.textContent = "📷";
  const scr = document.createElement("button"); scr.type = "button"; scr.id = "vrScreen"; scr.className = "btn hidden"; scr.textContent = "🖥";
  cam.addEventListener("click", () => vrToggleVideo("cam")); scr.addEventListener("click", () => vrToggleVideo("screen"));
  btns.append(join, mute, cam, scr, leave);
  const vids = document.createElement("div"); vids.id = "vrVideos"; vids.className = "vr-videos hidden";
  const msg = document.createElement("div"); msg.id = "vrMsg"; msg.className = "msg"; msg.setAttribute("aria-live", "polite");
  const hold = document.createElement("div"); hold.id = "vrAudio"; hold.style.display = "none";
  c.append(h, list, vids, btns, msg, hold);
  anchor.insertAdjacentElement("afterend", c);
  join.addEventListener("click", vrJoin); leave.addEventListener("click", () => vrLeave(true)); mute.addEventListener("click", vrToggleMute);
  return c;
}
function vrMembers(){
  if (!vr || !vr.ch) return [];
  const st = vr.ch.presenceState();
  return Object.keys(st).map(k => ({ id: k, t: (st[k][0] && st[k][0].t) || 0, live: !!(st[k][0] && st[k][0].live) }));
}
function vrRender(){
  const c = vrCard(); if (!c) return;
  const onServer = currentPage() === "server" && curServer;
  c.classList.toggle("hidden", !onServer);
  const list = $("vrList"); list.replaceChildren();
  const mem = vr ? vrMembers() : [];
  if (!mem.length) { const e = document.createElement("span"); e.className = "hint"; e.textContent = _t("В комнате пока никого."); list.appendChild(e); }
  mem.forEach(m => { const chip = document.createElement("span"); chip.className = "vr-chip" + (m.id === myId() ? " me" : ""); chip.dataset.uid = m.id; chip.textContent = (m.live ? "🔴 LIVE · " : "") + (m.id === myId() ? _t("Ты") : authorName(m.id)); if (m.id !== myId()) { chip.classList.add("clickable"); chip.title = _t("Громкость"); chip.addEventListener("click", e => { if (e.target === chip) vrVolumePop(chip, m.id); }); } list.appendChild(chip); });
  const joined = !!(vr && vr.joined);
  $("vrJoin").classList.toggle("hidden", joined); $("vrMute").classList.toggle("hidden", !joined); $("vrLeave").classList.toggle("hidden", !joined);
  $("vrMute").textContent = vr && vr.muted ? "🔇" : "🎤";
  $("vrCam").classList.toggle("hidden", !joined); $("vrScreen").classList.toggle("hidden", !joined || !canScreen());
  $("vrCam").classList.toggle("on", !!(vr && vr.extra && vr.extra.get("cam"))); $("vrScreen").classList.toggle("on", !!(vr && vr.extra && vr.extra.get("screen")));
  vrBar();
}
function vrBar(){
  let b = $("vrBar");
  if (!b) {
    b = document.createElement("div"); b.id = "vrBar"; b.className = "call-bar vr-bar hidden";
    const info = document.createElement("div"); info.className = "call-info";
    const s1 = document.createElement("strong"); s1.id = "vrBarName"; const s2 = document.createElement("span"); s2.id = "vrBarSub"; s2.className = "call-status";
    info.append(s1, s2);
    const btns = document.createElement("div"); btns.className = "call-btns";
    const m = document.createElement("button"); m.type = "button"; m.className = "call-b"; m.id = "vrBarMute"; m.textContent = "🎤";
    const e = document.createElement("button"); e.type = "button"; e.className = "call-b call-end"; e.textContent = "✖"; e.title = _t("Выйти");
    btns.append(m, e); b.append(info, btns); document.body.appendChild(b);
    m.addEventListener("click", vrToggleMute); e.addEventListener("click", () => vrLeave(true));
  }
  const on = !!(vr && vr.joined) && !(currentPage() === "server" && curServer && vr.sid === curServer.id);
  b.classList.toggle("hidden", !on);
  if (vr && vr.joined) { $("vrBarName").textContent = "🔊 " + vr.name; $("vrBarSub").textContent = vrMembers().length + " " + _t("в комнате"); $("vrBarMute").textContent = vr.muted ? "🔇" : "🎤"; }
}
function vrOpenObserver(){
  if (!sb || !session) return;
  const onServer = currentPage() === "server" && curServer;
  if (vr && vr.joined) { vrRender(); return; }
  if (!onServer) { if (vr) vrCloseCh(); vrRender(); return; }
  if (vr && vr.sid === curServer.id) { vrRender(); return; }
  if (vr) vrCloseCh();
  vr = { sid: curServer.id, name: curServer.name, ch: null, joined: false, peers: new Map(), muted: false, extra: new Map() };
  const ch = sb.channel("voice:srv:" + vr.sid, { config: { private: true, presence: { key: myId() }, broadcast: { self: false } } });
  vr.ch = ch;
  ch.on("presence", { event: "sync" }, vrOnSync).on("broadcast", { event: "sig" }, ({ payload }) => vrOnSig(payload)).on("broadcast", { event: "watch" }, ({ payload }) => vrOnWatch(payload)).subscribe();
  vrRender();
}
function vrCloseCh(){ if (vr && vr.ch && sb) { try { sb.removeChannel(vr.ch); } catch (e) {} } if (vr) { vr.peers.forEach(p => { try { p.pc.close(); } catch (e) {} }); } vr = null; }
async function vrJoin(){
  const msg = $("vrMsg");
  if (!vr || !vr.ch) return say(msg, _t("Открой сервер."));
  if (call) return say(msg, _t("Ты уже в звонке."));
  if (!window.RTCPeerConnection) return say(msg, _t("Этот браузер не поддерживает звонки."));
  if (vrMembers().length >= VROOM_MAX) return say(msg, _t("В комнате нет мест (максимум 6)."));
  try { vr.stream = await getMic(); } catch (e) { return say(msg, _t("Нет доступа к микрофону. Разреши его в настройках браузера.")); }
  vr.joined = true; vr.joinT = Date.now(); vr.muted = false;
  await vr.ch.track({ t: vr.joinT });
  if (vrPrefs.ns === false) vrNoiseToggle(false);
  vrApplyMic();
  vrRender();
}
function vrLeave(){
  if (!vr) return;
  try { vr.ch.untrack(); } catch (e) {}
  vr.peers.forEach(p => { try { p.pc.close(); } catch (e) {} if (p.au) p.au.remove(); });
  vr.peers.clear();
  if (vr.stream) vr.stream.getTracks().forEach(t => t.stop());
  if (vr.extra) vr.extra.forEach(x => x.tracks.forEach(t => t.stop())); if (vr.extra) vr.extra.clear();
  const vv = $("vrVideos"); if (vv) { vv.replaceChildren(); vv.classList.add("hidden"); }
  vr.stream = null; vr.joined = false;
  if (!(currentPage() === "server" && curServer && curServer.id === vr.sid)) vrCloseCh();
  vrRender();
}
function vrToggleMute(){ if (!vr || !vr.stream) return; vr.muted = !vr.muted; vrApplyMic(); vrRender(); }
function vrNewer(uid, theirT){ return vr.joinT > theirT || (vr.joinT === theirT && myId() > uid); }
function vrOnSync(){
  if (!vr) return;
  const mem = vrMembers();
  fetchAuthors(mem.map(m => m.id)).then(vrRender);
  if (vr.joined) {
    const ids = new Set(mem.map(m => m.id));
    vr.peers.forEach((p, uid) => { if (!ids.has(uid)) { try { p.pc.close(); } catch (e) {} if (p.au) p.au.remove(); vr.peers.delete(uid); } });
    if (mem.length > VROOM_MAX && vrNewer(myId(), 0) && mem.filter(m => m.t < vr.joinT).length >= VROOM_MAX) { vrLeave(); say($("vrMsg"), _t("В комнате нет мест (максимум 6).")); return; }
    mem.forEach(m => { if (m.id !== myId() && !vr.peers.has(m.id) && vrNewer(m.id, m.t)) vrConnect(m.id, true); });
  }
  vrRender();
}
function vrConnect(uid, initiator){
  const pc = new RTCPeerConnection(CALL_ICE);
  const p = { pc, au: null, neg: null };
  vr.peers.set(uid, p);
  p.neg = mkNegotiator(pc, (k, d) => vrSend(uid, k, d), !initiator);
  vr.stream.getTracks().forEach(t => pc.addTrack(t, vr.stream));
  vr.extra.forEach(x => x.tracks.forEach(t => pc.addTrack(t, x.stream)));
  pc.onicecandidate = e => { if (e.candidate) vrSend(uid, "ice", { c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
  pc.ontrack = e => {
    const st = e.streams[0]; if (!st) return;
    if (e.track.kind === "audio") { if (!p.au) { p.au = document.createElement("audio"); p.au.autoplay = true; p.au.setAttribute("playsinline", ""); $("vrAudio").appendChild(p.au); } p.au.srcObject = st; p.au.volume = Math.max(0, Math.min(1, (vrPrefs.vol[uid] ?? 100) / 100)); const pr = p.au.play(); if (pr && pr.catch) pr.catch(() => {}); return; }
    vrTileAdd("r:" + uid + ":" + st.id, st, authorName(uid), false);
    const drop = () => vrTileDel("r:" + uid + ":" + st.id);
    st.onremovetrack = () => { if (!st.getVideoTracks().length) drop(); }; e.track.onended = drop;
    e.track.onmute = () => setTimeout(() => { if (e.track.muted) drop(); }, 400); e.track.onunmute = () => vrTileAdd("r:" + uid + ":" + st.id, st, authorName(uid), false);
  };
  pc.onconnectionstatechange = () => { if (["failed", "closed"].includes(pc.connectionState) && vr && vr.peers.get(uid) === p) { try { pc.close(); } catch (e) {} if (p.au) p.au.remove(); vr.peers.delete(uid); } };
  return p;
}
function vrTileAdd(key, stream, label, mine){
  const g = $("vrVideos"); if (!g || g.querySelector('[data-k="' + key + '"]')) return;
  const t = videoTile(stream, label, mine); t.dataset.k = key; g.appendChild(t); g.classList.remove("hidden");
}
function vrTileDel(key){
  const g = $("vrVideos"); if (!g) return; const t = g.querySelector('[data-k="' + key + '"]'); if (t) { const v = t.querySelector("video"); if (v) v.srcObject = null; t.remove(); }
  if (!g.children.length) g.classList.add("hidden");
}
async function vrToggleVideo(kind){
  if (!vr || !vr.joined) return;
  const cur = vr.extra.get(kind), key = "l:" + kind;
  if (cur) {
    vr.extra.delete(kind);
    vr.peers.forEach(p => { p.pc.getSenders().forEach(snd => { if (snd.track && cur.tracks.includes(snd.track)) { try { p.pc.removeTrack(snd); } catch (e) {} } }); });
    cur.tracks.forEach(t => t.stop()); vrTileDel(key); vrRender(); vrTrackMeta(); return;
  }
  let st;
  try { st = kind === "cam" ? await getCamStream() : await getScreenStream(); } catch (e) { return say($("vrMsg"), kind === "cam" ? _t("Нет доступа к камере.") : _t("Не удалось начать показ экрана.")); }
  vr.extra.set(kind, { stream: st, tracks: st.getTracks() });
  vr.peers.forEach(p => st.getTracks().forEach(t => p.pc.addTrack(t, st)));
  st.getVideoTracks().forEach(t => { t.onended = () => { if (vr && vr.extra.get(kind)) vrToggleVideo(kind); }; });
  vrTileAdd(key, st, _t("Ты"), true); vrRender(); vrTrackMeta();
}
function vrSend(to, kind, data){ if (vr && vr.ch) vr.ch.send({ type: "broadcast", event: "sig", payload: { to, from: myId(), kind, data } }); }
async function vrOnSig(s){
  if (!vr || !vr.joined || !s || s.to !== myId() || !s.from) return;
  try {
    let p = vr.peers.get(s.from);
    if (s.kind === "desc" && s.data && s.data.desc) {
      if (!p) p = vrConnect(s.from, false);
      await p.neg.onDesc(s.data.desc);
    } else if (s.kind === "ice" && p && s.data && s.data.c) {
      await p.neg.onIce(s.data.c);
    }
  } catch (e) { console.warn("vr sig", e); }
}
setInterval(() => { try { if (typeof session !== "undefined" && session) vrOpenObserver(); else if (vr) vrCloseCh(); } catch (e) {} }, 1200);


/* ---------- V24.1: запрос доступа к микрофону ---------- */
async function micPermState(){
  try { if (navigator.permissions && navigator.permissions.query) return (await navigator.permissions.query({ name: "microphone" })).state; } catch (e) {}
  return "unknown";
}
async function requestMic(msgEl){
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (msgEl) say(msgEl, _t("Микрофон работает только на сайте с https (например, на GitHub Pages), а не из файла."));
    return false;
  }
  try { const s = await getMic(); s.getTracks().forEach(t => t.stop()); if (msgEl) say(msgEl, _t("Микрофон разрешён ✓"), "ok"); return true; }
  catch (e) { if (msgEl) say(msgEl, _t("Доступ запрещён. Разреши микрофон в настройках сайта в браузере.")); return false; }
}
function micBanner(){
  let b = $("micBanner");
  if (b) return b;
  b = document.createElement("div"); b.id = "micBanner"; b.className = "mic-banner hidden"; b.setAttribute("role", "dialog");
  const t = document.createElement("span"); t.textContent = "🎤 " + _t("Разреши доступ к микрофону для звонков, голосовых сообщений и комнат.");
  const m = document.createElement("span"); m.id = "micBannerMsg"; m.className = "msg";
  const ok = document.createElement("button"); ok.type = "button"; ok.className = "btn primary"; ok.textContent = _t("Разрешить");
  const no = document.createElement("button"); no.type = "button"; no.className = "btn"; no.textContent = _t("Позже");
  b.append(t, ok, no, m); document.body.appendChild(b);
  ok.addEventListener("click", async () => { const good = await requestMic($("micBannerMsg")); if (good) setTimeout(() => b.classList.add("hidden"), 900); });
  no.addEventListener("click", () => { b.classList.add("hidden"); try { sessionStorage.setItem("ps_mic_later", "1"); } catch (e) {} });
  return b;
}
async function checkMicPrompt(){
  const b = micBanner();
  let later = false; try { later = sessionStorage.getItem("ps_mic_later") === "1"; } catch (e) {}
  if (!session || later) { b.classList.add("hidden"); return; }
  const st = await micPermState();
  b.classList.toggle("hidden", st === "granted" || st === "denied");
}
setInterval(() => { try { checkMicPrompt(); } catch (e) {} }, 4000);
function initMicSetting(){
  const panel = document.querySelector('#settings .set-panel[data-tab="notif"]'); if (!panel || $("micSetRow")) return;
  const row = document.createElement("div"); row.id = "micSetRow"; row.className = "set-row";
  const l = document.createElement("div"); const s = document.createElement("strong"); s.textContent = _t("Микрофон"); const sm = document.createElement("small"); sm.textContent = _t("Нужен для звонков, голосовых сообщений и комнат.");
  l.append(s, sm);
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn primary"; btn.textContent = _t("Разрешить доступ");
  const msg = document.createElement("div"); msg.className = "msg"; msg.setAttribute("aria-live", "polite");
  btn.addEventListener("click", () => requestMic(msg));
  row.append(l, btn); panel.append(row, msg);
}


