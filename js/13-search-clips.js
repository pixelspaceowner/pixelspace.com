/* ---------- V38: глобальный поиск, офлайн-режим ---------- */
let gsTimer = null, gsBox = null;
function gsClose(){ if (gsBox) gsBox.classList.add("hidden"); }
async function globalSearch(q){
  if (!gsBox) { gsBox = document.createElement("div"); gsBox.id = "gsBox"; gsBox.className = "gs-box hidden"; $("topSearch").appendChild(gsBox); }
  q = safeQ(q);
  if (q.length < 2 || !sb || !session) { gsClose(); return; }
  const [pp, ss, gg] = await Promise.all([
    sb.from("profiles").select("id,username,display_name,avatar_url").or("username.ilike.%" + q + "%,display_name.ilike.%" + q + "%").limit(5),
    sb.rpc("public_servers", { p_q: q }),
    sb.rpc("top_games")
  ]);
  if (safeQ($("topSearchInput").value) !== q) return;
  gsBox.replaceChildren();
  const sect = (title, items) => {
    if (!items.length) return;
    const h = document.createElement("small"); h.className = "gs-h"; h.textContent = title; gsBox.appendChild(h);
    items.forEach(([label, fn]) => { const b = document.createElement("button"); b.type = "button"; b.className = "gs-item"; b.textContent = label; b.addEventListener("click", () => { gsClose(); fn(); }); gsBox.appendChild(b); });
  };
  sect(_t("Люди"), (pp.data || []).map(p => ["👤 " + (p.display_name || p.username) + " · @" + p.username, () => openUserCard(p.id)]));
  const mine = myServers.filter(s => s.name.toLowerCase().includes(q.toLowerCase())).slice(0, 3).map(s => ["🏠 " + s.name, () => openServer(s.id)]);
  const pub = ((ss && ss.data) || []).filter(s => !myServers.some(m => m.id === Number(s.id))).slice(0, 4).map(s => ["🌐 " + s.name + " · " + s.members, async () => { const j = await sb.rpc("join_server", { p_code: s.invite_code }); if (!j.error) { await loadServers(); openServer(Number(j.data)); } }]);
  sect(_t("Серверы"), mine.concat(pub));
  sect(_t("Игры"), ((gg && gg.data) || []).filter(g => g.game.toLowerCase().includes(q.toLowerCase())).slice(0, 4).map(g => ["🎮 " + g.game, () => { go("games"); setTimeout(() => openGame(g.game), 200); }]));
  if (!gsBox.children.length) { const e = document.createElement("small"); e.className = "gs-h"; e.textContent = _t("Ничего не найдено."); gsBox.appendChild(e); }
  gsBox.classList.remove("hidden");
}
function initGlobalSearch(){
  const i = $("topSearchInput"); if (!i || i.dataset.gs) return; i.dataset.gs = "1";
  i.setAttribute("autocomplete", "off");
  i.addEventListener("input", () => { clearTimeout(gsTimer); gsTimer = setTimeout(() => globalSearch(i.value), 250); });
  i.addEventListener("keydown", e => { if (e.key === "Escape") gsClose(); });
  document.addEventListener("click", e => { if (gsBox && !e.target.closest("#topSearch")) gsClose(); });
}
/* офлайн */
function cacheChat(){
  try {
    if (!chatMessages.length) return;
    const msgs = chatMessages.slice(-50);
    const authors = {}; msgs.forEach(m => { const a = authorCache.get(m.user_id); if (a) authors[m.user_id] = { id: a.id, username: a.username, display_name: a.display_name, badge: a.badge, avatar_url: a.avatar_url }; });
    localStorage.setItem("ps_cache_chat", JSON.stringify({ at: Date.now(), msgs, authors }));
  } catch (e) {}
}
function offlineUi(){
  let b = $("offlineBar");
  if (!b) { b = document.createElement("div"); b.id = "offlineBar"; b.className = "offline-bar hidden"; b.textContent = "📡 " + _t("Нет интернета — показаны сохранённые сообщения. Отправка заработает, когда сеть вернётся."); document.body.appendChild(b); }
  const off = navigator.onLine === false;
  b.classList.toggle("hidden", !off);
  if (off && !chatMessages.length) {
    try {
      const c = JSON.parse(localStorage.getItem("ps_cache_chat") || "null");
      if (c && c.msgs && c.msgs.length) { Object.values(c.authors || {}).forEach(a => { if (!authorCache.has(a.id)) authorCache.set(a.id, a); }); chatMessages = c.msgs; renderChatArea(true); }
    } catch (e) {}
  }
}
window.addEventListener("offline", offlineUi);
window.addEventListener("online", () => { offlineUi(); try { if (session) { stopChat(); startChat(); } } catch (e) {} });
setInterval(() => { try { cacheChat(); } catch (e) {} }, 20000);


/* ---------- V39: клипы как в Medal (буфер последних секунд) ---------- */
const CLIP_CYCLE = 30000, CLIP_MAX = 30;
let cap = null;            // { stream, recs: [A, B], timer, startedAt }
let myClips = [];          // { id, blob, url, dur, title }
function clipMime(){ const t = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp8", "video/webm"]; return t.find(x => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(x)) || "video/webm"; }
function canClip(){ return !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && window.MediaRecorder) && !/Android|iPhone|iPad/i.test(navigator.userAgent); }
function makeRec(stream){
  const r = { mr: null, chunks: [], t0: 0 };
  r.start = () => {
    const chunks = []; r.chunks = chunks; r.t0 = Date.now();
    r.mr = new MediaRecorder(stream, { mimeType: clipMime(), videoBitsPerSecond: 2500000, audioBitsPerSecond: 128000 });
    r.mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    r.mr.start(1000);
  };
  r.stopBlob = () => new Promise(res => {
    if (!r.mr || r.mr.state === "inactive") return res(null);
    const chunks = r.chunks, t0 = r.t0;
    r.mr.onstop = () => res({ blob: new Blob(chunks, { type: "video/webm" }), dur: (Date.now() - t0) / 1000 });
    r.mr.stop();
  });
  return r;
}
async function startCapture(){
  const msg = $("clipMsg");
  if (!canClip()) return say(msg, _t("Запись клипов работает только в браузере на компьютере (Chrome, Edge, Firefox)."));
  if (cap) return;
  let stream;
  try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30, width: { max: 1280 }, height: { max: 720 } }, audio: true }); }
  catch (e) { return say(msg, _t("Запись не началась: нужно выбрать экран, окно игры или вкладку.")); }
  const A = makeRec(stream), B = makeRec(stream);
  cap = { stream, recs: [A, B], startedAt: Date.now(), timers: [] };
  A.start();
  cap.timers.push(setTimeout(() => { if (cap) { B.start(); cap.timers.push(setInterval(() => cycle(B), CLIP_CYCLE)); } }, CLIP_CYCLE / 2));
  cap.timers.push(setInterval(() => cycle(A), CLIP_CYCLE));
  stream.getVideoTracks()[0].addEventListener("ended", stopCapture);
  const pv = $("clipPreview"); pv.srcObject = stream; pv.muted = true; const pp = pv.play(); if (pp && pp.catch) pp.catch(() => {});
  say(msg, _t("Запись идёт. Нажми «✂️ Клип» (или Alt+C), чтобы сохранить последние секунды."), "ok");
  renderClipUi();
}
async function cycle(r){ if (!cap || !r.mr || r.busy) return; try { r.mr.onstop = null; r.mr.stop(); } catch (e) {} r.start(); }
function stopCapture(){
  if (!cap) return;
  cap.timers.forEach(t => { clearTimeout(t); clearInterval(t); });
  cap.recs.forEach(r => { try { if (r.mr && r.mr.state !== "inactive") { r.mr.onstop = null; r.mr.stop(); } } catch (e) {} });
  cap.stream.getTracks().forEach(t => t.stop());
  cap = null; const pv = $("clipPreview"); if (pv) pv.srcObject = null;
  renderClipUi();
}
async function takeClip(){
  if (!cap) return;
  const now = Date.now();
  // берём тот рекордер, который пишет дольше (15–30 с истории)
  const live = cap.recs.filter(r => r.mr && r.mr.state === "recording");
  if (!live.length) return;
  const r = live.sort((a, b) => a.t0 - b.t0)[0];
  if (now - r.t0 < 2000) return say($("clipMsg"), _t("Подожди пару секунд после начала записи."));
  r.busy = true;
  const res = await r.stopBlob();
  r.start(); r.busy = false;
  if (!res || !res.blob.size) return;
  const c = { id: newCallId(), blob: res.blob, url: URL.createObjectURL(res.blob), dur: Math.min(CLIP_MAX, Math.round(res.dur)), title: "" };
  myClips.unshift(c); if (myClips.length > 10) { const old = myClips.pop(); URL.revokeObjectURL(old.url); }
  flashClip(); renderClips();
}
function flashClip(){
  const f = document.createElement("div"); f.className = "clip-flash"; f.textContent = "✂️ " + _t("Клип сохранён!");
  document.body.appendChild(f); setTimeout(() => f.remove(), 1600);
  try { beep(); } catch (e) {}
}
document.addEventListener("keydown", e => { if (e.altKey && (e.key === "c" || e.key === "C" || e.code === "KeyC") && cap) { e.preventDefault(); takeClip(); } });
async function trimClip(c, from, to){
  // перекодируем выбранный кусок в реальном времени через captureStream
  const v = document.createElement("video"); v.src = c.url; v.muted = false; v.playsInline = true;
  await new Promise(r => { v.onloadedmetadata = r; });
  v.currentTime = from; await new Promise(r => { v.onseeked = r; });
  const st = v.captureStream ? v.captureStream() : v.mozCaptureStream();
  const mr = new MediaRecorder(st, { mimeType: clipMime(), videoBitsPerSecond: 2500000 });
  const chunks = []; mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  mr.start(500); await v.play();
  await new Promise(r => { const t = setInterval(() => { if (v.currentTime >= to || v.ended) { clearInterval(t); r(); } }, 100); });
  v.pause(); await new Promise(r => { mr.onstop = r; mr.stop(); });
  st.getTracks().forEach(t => t.stop());
  return new Blob(chunks, { type: "video/webm" });
}
function renderClips(){
  const box = $("clipList"); if (!box) return; box.replaceChildren();
  if (!myClips.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = _t("Клипов пока нет. Начни запись и жми «✂️ Клип» после крутого момента."); box.appendChild(p); return; }
  myClips.forEach(c => {
    const card = document.createElement("div"); card.className = "clip-card";
    const v = document.createElement("video"); v.src = c.url; v.controls = true; v.playsInline = true; v.preload = "metadata";
    const ti = document.createElement("input"); ti.maxLength = 120; ti.placeholder = _t("Название клипа"); ti.value = c.title; ti.addEventListener("input", () => { c.title = ti.value; });
    const tr = document.createElement("div"); tr.className = "clip-trim";
    const l1 = document.createElement("label"); l1.textContent = _t("Начало, с");
    const s1 = document.createElement("input"); s1.type = "number"; s1.min = "0"; s1.step = "1"; s1.value = "0";
    const l2 = document.createElement("label"); l2.textContent = _t("Конец, с");
    const s2 = document.createElement("input"); s2.type = "number"; s2.min = "1"; s2.step = "1"; s2.value = String(c.dur);
    v.addEventListener("loadedmetadata", () => { if (isFinite(v.duration)) { c.dur = Math.round(v.duration); s2.value = String(c.dur); s1.max = String(c.dur - 1); s2.max = String(c.dur); } });
    l1.appendChild(s1); l2.appendChild(s2); tr.append(l1, l2);
    const msg = document.createElement("div"); msg.className = "msg";
    const btns = document.createElement("div"); btns.className = "btns";
    btns.appendChild(mkBtn("📤 " + _t("В ленту"), "primary", async () => {
      try {
        let blob = c.blob; const a = Math.max(0, Number(s1.value) || 0), b = Math.min(c.dur || CLIP_MAX, Number(s2.value) || c.dur);
        if (b - a < 1) return say(msg, _t("Слишком короткий кусок."));
        if (a > 0 || b < (c.dur || CLIP_MAX)) { say(msg, _t("Обрезаю… это займёт столько же секунд, сколько длится кусок.")); blob = await trimClip(c, a, b); }
        if (blob.size > 15 * 1048576) return say(msg, _t("Клип больше 15 МБ — обрежь его покороче."));
        say(msg, _t("Загружаю…"));
        const path = myId() + "/" + newCallId() + ".webm";
        const up = await sb.storage.from("feed-media").upload(path, blob, { contentType: "video/webm" });
        if (up.error) return say(msg, _t("Не удалось загрузить файл."));
        const text = ("🎬 " + (c.title.trim() || _t("Мой клип"))).slice(0, 500);
        const { error } = await sb.from("posts").insert({ content: text, media_path: path, media_kind: "video", media_w: 1280, media_h: 720 });
        if (error) return say(msg, friendlyError(error));
        say(msg, _t("Клип опубликован в ленте ✓"), "ok");
      } catch (e) { say(msg, _t("Не удалось обработать клип.")); }
    }));
    btns.appendChild(mkBtn("💾 " + _t("Скачать"), "", () => { const a = document.createElement("a"); a.href = c.url; a.download = (c.title.trim() || "pixelspace-clip") + ".webm"; document.body.appendChild(a); a.click(); a.remove(); }));
    btns.appendChild(mkBtn(_t("Удалить"), "danger", () => { URL.revokeObjectURL(c.url); myClips = myClips.filter(x => x !== c); renderClips(); }));
    card.append(v, ti, tr, btns, msg); box.appendChild(card);
  });
}
function renderClipUi(){
  const on = !!cap;
  $("clipStart").classList.toggle("hidden", on); $("clipTake").classList.toggle("hidden", !on); $("clipStop").classList.toggle("hidden", !on);
  $("clipLive").classList.toggle("hidden", !on);
  const fb = $("clipFloat"); if (fb) fb.classList.toggle("hidden", !on || currentPage() === "clips");
}
function initClips(){
  const s = $("clipStart"); if (!s || s.dataset.on) return; s.dataset.on = "1";
  s.addEventListener("click", startCapture); $("clipTake").addEventListener("click", takeClip); $("clipStop").addEventListener("click", stopCapture);
  if (!canClip()) { s.disabled = true; say($("clipMsg"), _t("Запись клипов работает только в браузере на компьютере (Chrome, Edge, Firefox).")); }
  const fb = document.createElement("button"); fb.type = "button"; fb.id = "clipFloat"; fb.className = "clip-float hidden"; fb.textContent = "✂️ " + _t("Клип"); fb.title = "Alt+C";
  fb.addEventListener("click", takeClip); document.body.appendChild(fb);
  renderClipUi(); renderClips();
}
setInterval(() => { try { if ($("clipFloat")) renderClipUi(); } catch (e) {} }, 1000);


/* ---------- V40: интеграция с приложением PixelSpace для Windows ---------- */
function showSourcePicker(list){
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("div"); d.className = "pdlg src-dlg";
  const h = document.createElement("strong"); h.textContent = "🎬 " + _t("Что записывать?");
  const grid = document.createElement("div"); grid.className = "src-grid";
  let done = false;
  const finish = id => { if (done) return; done = true; back.remove(); pixelDesktop.pickedSource(id); };
  list.sort((a, b) => (b.screen ? 1 : 0) - (a.screen ? 1 : 0)).forEach(s => {
    const b = document.createElement("button"); b.type = "button"; b.className = "src-item";
    const i = document.createElement("img"); i.src = s.thumb; i.alt = "";
    const n = document.createElement("small"); n.textContent = (s.screen ? "🖥 " : "🪟 ") + s.name;
    b.append(i, n); b.addEventListener("click", () => finish(s.id)); grid.appendChild(b);
  });
  const c = document.createElement("button"); c.type = "button"; c.className = "btn"; c.textContent = _t("Отмена"); c.addEventListener("click", () => finish(null));
  d.append(h, grid, c); back.appendChild(d); document.body.appendChild(back);
}
async function initDesktop(){
  if (!window.pixelDesktop) return;
  document.body.classList.add("is-desktop");
  pixelDesktop.onPickSource(showSourcePicker);
  pixelDesktop.onClipHotkey(() => { if (cap) takeClip(); else toast(_t("Сначала включи запись на странице «Клипы».")); });
  let hk = "Alt+C"; try { hk = await pixelDesktop.hotkey(); } catch (e) {}
  const p = document.querySelector("#clips .hint");
  if (p) p.textContent = _t("Приложение PixelSpace: включи запись и играй. Клавиша ") + hk + _t(" сохраняет последние ~30 секунд прямо из игры. Звук игры тоже записывается.");
}


