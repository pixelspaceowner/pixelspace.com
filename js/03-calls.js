/* ---------- V22: голосовые звонки в личных сообщениях (WebRTC, сигналы через call_signals) ---------- */
let callCh = null, call = null, callTimerId = null, ringTimeoutId = null;
const CALL_ICE = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }] };
function newCallId(){ return (crypto && crypto.randomUUID) ? crypto.randomUUID() : "c" + Date.now() + Math.random().toString(16).slice(2); }
async function sendSignal(peer, callId, kind, payload){
  if (!sb || !session) return;
  const row = { recipient: peer, call_id: callId, kind, media: "audio" };
  if (payload) row.payload = payload;
  const { error } = await sb.from("call_signals").insert(row);
  if (error) console.warn("call signal", kind, error.message);
  return error;
}
function callUi(){
  let bar = $("callBar");
  if (bar) return bar;
  bar = document.createElement("div"); bar.id = "callBar"; bar.className = "call-bar hidden"; bar.setAttribute("role", "dialog"); bar.setAttribute("aria-live", "polite");
  const info = document.createElement("div"); info.className = "call-info";
  const nm = document.createElement("strong"); nm.id = "callName";
  const st = document.createElement("span"); st.id = "callStatus"; st.className = "call-status";
  info.append(nm, st);
  const btns = document.createElement("div"); btns.className = "call-btns";
  const acc = document.createElement("button"); acc.type = "button"; acc.id = "callAccept"; acc.className = "call-b call-ok"; acc.textContent = "📞"; acc.title = _t("Принять");
  const mute = document.createElement("button"); mute.type = "button"; mute.id = "callMute"; mute.className = "call-b"; mute.textContent = "🎤"; mute.title = _t("Микрофон");
  const end = document.createElement("button"); end.type = "button"; end.id = "callEnd"; end.className = "call-b call-end"; end.textContent = "✖"; end.title = _t("Завершить");
  const cam = document.createElement("button"); cam.type = "button"; cam.id = "callCam"; cam.className = "call-b"; cam.textContent = "📷"; cam.title = _t("Камера");
  const scr = document.createElement("button"); scr.type = "button"; scr.id = "callScreen"; scr.className = "call-b"; scr.textContent = "🖥"; scr.title = _t("Показать экран");
  if (!canScreen()) scr.classList.add("hidden");
  cam.addEventListener("click", () => callToggleVideo("cam")); scr.addEventListener("click", () => callToggleVideo("screen"));
  btns.append(acc, cam, scr, mute, end);
  const au = document.createElement("audio"); au.id = "callAudio"; au.autoplay = true; au.setAttribute("playsinline", "");
  bar.append(info, btns, au);
  document.body.appendChild(bar);
  acc.addEventListener("click", acceptCall);
  end.addEventListener("click", () => endCall(true));
  mute.addEventListener("click", toggleMute);
  return bar;
}
function callRender(){
  const bar = callUi();
  if (!call) { bar.classList.add("hidden"); return; }
  bar.classList.remove("hidden");
  $("callName").textContent = authorName(call.peer);
  const st = $("callStatus");
  const map = { calling: _t("Вызываем…"), ringing: _t("Входящий звонок"), connecting: _t("Соединяем…"), live: _t("Разговор") };
  st.textContent = map[call.state] || "";
  if (call.state === "live" && call.startedAt) { const s = Math.floor((Date.now() - call.startedAt) / 1000); st.textContent += " · " + String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }
  $("callAccept").classList.toggle("hidden", call.state !== "ringing");
  $("callMute").classList.toggle("hidden", !(call.state === "live" || call.state === "connecting"));
  $("callMute").textContent = call.muted ? "🔇" : "🎤";
  const live = call.state === "live";
  $("callCam").classList.toggle("hidden", !live); $("callScreen").classList.toggle("hidden", !live || !canScreen());
  $("callCam").classList.toggle("on", !!(call.extra && call.extra.get("cam"))); $("callScreen").classList.toggle("on", !!(call.extra && call.extra.get("screen")));
  $("callEnd").title = call.state === "ringing" ? _t("Отклонить") : _t("Завершить");
}
function callCleanup(){
  clearInterval(callTimerId); callTimerId = null; clearTimeout(ringTimeoutId); ringTimeoutId = null;
  if (call) {
    try { call.pc && call.pc.close(); } catch (e) {}
    try { call.stream && call.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
  }
  const au = $("callAudio"); if (au) au.srcObject = null;
  try { if (call && call.extra) call.extra.forEach(x => x.tracks.forEach(t => t.stop())); } catch (e) {}
  const g = $("callStage"); if (g) { g.replaceChildren(); g.classList.add("hidden"); }
  call = null; callRender();
}
async function getMic(){
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("no_media");
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
}
/* ---- V25: перфект-негоциация (видео/экран можно добавлять в любой момент) ---- */
function mkNegotiator(pc, send, polite){
  const st = { making: false, ignore: false, pending: [] };
  pc.onnegotiationneeded = async () => {
    try { st.making = true; await pc.setLocalDescription(); const d = pc.localDescription; send("desc", { desc: { type: d.type, sdp: d.sdp } }); }
    catch (e) { console.warn("neg", e); } finally { st.making = false; }
  };
  st.onDesc = async desc => {
    const collision = desc.type === "offer" && (st.making || pc.signalingState !== "stable");
    st.ignore = !polite && collision;
    if (st.ignore) return;
    await pc.setRemoteDescription(desc);
    for (const c of st.pending.splice(0)) { try { await pc.addIceCandidate(c); } catch (e) {} }
    if (desc.type === "offer") { await pc.setLocalDescription(); const d = pc.localDescription; send("desc", { desc: { type: d.type, sdp: d.sdp } }); }
  };
  st.onIce = async c => {
    if (!pc.remoteDescription) { st.pending.push(c); return; }
    try { await pc.addIceCandidate(c); } catch (e) { if (!st.ignore) console.warn("ice", e); }
  };
  return st;
}
function videoTile(stream, label, mine){
  const d = document.createElement("div"); d.className = "vtile" + (mine ? " mine" : "");
  const v = document.createElement("video"); v.autoplay = true; v.playsInline = true; v.muted = !!mine; v.srcObject = stream;
  const l = document.createElement("span"); l.textContent = label;
  d.append(v, l);
  const p = v.play(); if (p && p.catch) p.catch(() => {});
  return d;
}
async function getCamStream(){ return navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360, frameRate: 24 }, audio: false }); }
async function getScreenStream(){ return navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false }); }
const canScreen = () => !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !/Android|iPhone|iPad/i.test(navigator.userAgent);

function setupPc(){
  const pc = new RTCPeerConnection(CALL_ICE);
  call.pc = pc; call.extra = new Map();
  call.neg = mkNegotiator(pc, (k, d) => sendSignal(call.peer, call.id, k, d), call.role === "callee");
  call.stream.getTracks().forEach(t => pc.addTrack(t, call.stream));
  pc.onicecandidate = e => { if (e.candidate && call) sendSignal(call.peer, call.id, "ice", { c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
  pc.ontrack = e => {
    const st = e.streams[0]; if (!st) return;
    if (e.track.kind === "audio") { const au = $("callAudio"); if (au) { au.srcObject = st; const p = au.play(); if (p && p.catch) p.catch(() => {}); } return; }
    callStageAdd("r:" + st.id, st, authorName(call.peer), false);
    const drop = () => { if (!st.getVideoTracks().length || e.track.readyState === "ended") callStageDel("r:" + st.id); };
    st.onremovetrack = drop; e.track.onended = drop; e.track.onmute = () => setTimeout(() => { if (e.track.muted) callStageDel("r:" + st.id); }, 400); e.track.onunmute = () => callStageAdd("r:" + st.id, st, authorName(call.peer), false);
  };
  pc.onconnectionstatechange = () => {
    if (!call) return;
    if (pc.connectionState === "connected" && call.state !== "live") { call.state = "live"; call.startedAt = Date.now(); clearTimeout(ringTimeoutId); clearInterval(callTimerId); callTimerId = setInterval(callRender, 1000); callRender(); }
    if (["failed", "closed"].includes(pc.connectionState)) endCall(false, _t("Не удалось соединиться. Возможно, мешает сеть."));
  };
  return pc;
}
function callStage(){
  let g = $("callStage");
  if (!g) { g = document.createElement("div"); g.id = "callStage"; g.className = "call-stage hidden"; document.body.appendChild(g); }
  return g;
}
function callStageAdd(key, stream, label, mine){
  const g = callStage(); if (g.querySelector('[data-k="' + key + '"]')) return;
  const t = videoTile(stream, label, mine); t.dataset.k = key; g.appendChild(t); g.classList.remove("hidden");
}
function callStageDel(key){
  const g = callStage(); const t = g.querySelector('[data-k="' + key + '"]'); if (t) { const v = t.querySelector("video"); if (v) v.srcObject = null; t.remove(); }
  if (!g.children.length) g.classList.add("hidden");
}
async function callToggleVideo(kind){
  if (!call || !call.pc || call.state !== "live") return;
  const key = "l:" + kind;
  const cur = call.extra.get(kind);
  if (cur) { call.extra.delete(kind); cur.tracks.forEach(t => { try { cur.senders.forEach(s => call.pc.removeTrack(s)); } catch (e) {} t.stop(); }); callStageDel(key); callRender(); return; }
  let st;
  try { st = kind === "cam" ? await getCamStream() : await getScreenStream(); } catch (e) { return say($("dmStatus"), kind === "cam" ? _t("Нет доступа к камере.") : _t("Не удалось начать показ экрана.")); }
  const senders = st.getTracks().map(t => call.pc.addTrack(t, st));
  call.extra.set(kind, { tracks: st.getTracks(), senders });
  st.getVideoTracks().forEach(t => { t.onended = () => { if (call && call.extra.get(kind)) callToggleVideo(kind); }; });
  callStageAdd(key, st, _t("Ты"), true); callRender();
}
async function startCall(peer){
  const msg = $("dmStatus");
  if (!sb || !session) return say(msg, _t("Войди в аккаунт."));
  if (call) return say(msg, _t("Ты уже в звонке."));
  if (!window.RTCPeerConnection) return say(msg, _t("Этот браузер не поддерживает звонки."));
  let stream;
  try { stream = await getMic(); } catch (e) { return say(msg, window.isSecureContext ? _t("Нет доступа к микрофону. Разреши его в настройках браузера.") : _t("Микрофон работает только на сайте с https (например, на GitHub Pages), а не из файла.")); }
  call = { id: newCallId(), peer, state: "calling", stream, muted: false, role: "caller" };
  callRender();
  const err = await sendSignal(peer, call.id, "invite");
  if (err) { callCleanup(); return say(msg, _t("Не удалось позвонить: ") + friendlyError(err)); }
  ringTimeoutId = setTimeout(() => { if (call && call.state === "calling") endCall(true, _t("Нет ответа.")); }, 45000);
}
async function acceptCall(){
  if (!call || call.state !== "ringing") return;
  let stream;
  try { stream = await getMic(); } catch (e) { declineCall(); return say($("dmStatus"), _t("Нет доступа к микрофону. Разреши его в настройках браузера.")); }
  clearTimeout(ringTimeoutId);
  call.stream = stream; call.state = "connecting"; callRender();
  setupPc();
  sendSignal(call.peer, call.id, "accept");
}
function declineCall(){ if (call) { sendSignal(call.peer, call.id, "decline"); callCleanup(); } }
function endCall(notify, why){
  if (!call) return;
  if (call.state === "ringing") { sendSignal(call.peer, call.id, "decline"); }
  else if (notify) sendSignal(call.peer, call.id, "hangup");
  const m = $("dmStatus"); callCleanup();
  if (why && m) say(m, why);
}
function toggleMute(){
  if (!call || !call.stream) return;
  call.muted = !call.muted;
  call.stream.getAudioTracks().forEach(t => { t.enabled = !call.muted; });
  callRender();
}
async function onSignal(s){
  if (!session || s.recipient !== myId()) return;
  const age = Date.now() - new Date(s.created_at).getTime();
  if (s.kind === "invite") {
    if (age > 60000) return;
    if (call) { if (call.id !== s.call_id) sendSignal(s.sender, s.call_id, "decline", { busy: true }); return; }
    await fetchAuthors([s.sender]);
    call = { id: s.call_id, peer: s.sender, state: "ringing", muted: false, role: "callee" };
    callRender();
    ringTimeoutId = setTimeout(() => { if (call && call.state === "ringing") declineCall(); }, 45000);
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {}
    return;
  }
  if (!call || call.id !== s.call_id || call.peer !== s.sender) return;
  try {
    if (s.kind === "accept" && call.role === "caller" && !call.pc) {
      call.state = "connecting"; callRender();
      setupPc();
    } else if (s.kind === "desc" && call.pc && s.payload && s.payload.desc) {
      await call.neg.onDesc(s.payload.desc);
    } else if (s.kind === "ice" && s.payload && s.payload.c) {
      if (call.neg) await call.neg.onIce(s.payload.c);
      else { call.early = call.early || []; call.early.push(s.payload.c); }
    } else if (s.kind === "decline") {
      endCall(false, s.payload && s.payload.busy ? _t("Занято.") : _t("Звонок отклонён."));
    } else if (s.kind === "hangup") {
      endCall(false, _t("Собеседник завершил звонок."));
    }
  } catch (e) { console.warn("call", e); endCall(true, _t("Звонок прервался.")); }
}
function startCallChannel(){
  stopCallChannel();
  if (!sb || !session) return;
  callCh = sb.channel("calls:" + myId())
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "call_signals", filter: "recipient=eq." + myId() }, p => onSignal(p.new))
    .subscribe();
}
function stopCallChannel(){ if (callCh && sb) { try { sb.removeChannel(callCh); } catch (e) {} } callCh = null; if (call) callCleanup(); }
function initCalls(){
  const head = $("dmTitle"); if (!head || $("dmCallBtn")) return;
  const b = document.createElement("button"); b.type = "button"; b.id = "dmCallBtn"; b.className = "dm-call-btn"; b.textContent = "📞"; b.title = _t("Позвонить");
  b.setAttribute("aria-label", _t("Позвонить"));
  b.addEventListener("click", () => { if (dmPeer) startCall(dmPeer); else say($("dmStatus"), _t("Выбери друга на странице «Друзья».")); });
  head.insertAdjacentElement("afterend", b);
  callUi();
}


