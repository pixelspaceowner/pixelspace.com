/* ---------- V28: картинки, опросы, закрепы, поиск ---------- */
const IMG_RE = /^🖼img:([0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp|gif))\|(\d{1,4})x(\d{1,4})$/;
const POLL_RE = /^📊poll:(\d{1,18})$/;
function plainContent(c){
  c = String(c || "");
  if (VOICE_RE.test(c)) return "🎤 " + _t("Голосовое сообщение");
  if (IMG_RE.test(c)) return "🖼 " + _t("Картинка");
  if (POLL_RE.test(c)) return "📊 " + _t("Опрос");
  if (/^🎲game:/.test(c)) return "🎲 " + _t("Мини-игра");
  if (/^🧠quiz:/.test(c)) return "🧠 " + _t("Викторина");
  return c;
}
function sendToken(form, input, token){
  const draft = input.value;
  input.value = token;
  if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
  setTimeout(() => { if (input.value === "" || input.value === token) input.value = draft; }, 600);
}
/* --- картинки --- */
const signedCache = new Map();
async function signedUrl(bucket, path){
  const k = bucket + "/" + path, c = signedCache.get(k);
  if (c && c.exp > Date.now()) return c.url;
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
  if (error || !data || !data.signedUrl) return null;
  signedCache.set(k, { url: data.signedUrl, exp: Date.now() + 3000e3 });
  return data.signedUrl;
}
function openLightbox(url){
  const d = document.createElement("div"); d.className = "lightbox";
  const i = document.createElement("img"); i.src = url; d.appendChild(i);
  d.addEventListener("click", () => d.remove());
  document.body.appendChild(d);
}
function imageify(item, m){
  const mt = IMG_RE.exec(m.content || ""); if (!mt) return false;
  const p = Array.from(item.children).find(c => c.tagName === "P"); if (!p) return true;
  const w = Number(mt[2]), h = Number(mt[3]);
  const box = document.createElement("div"); box.className = "img-msg";
  box.style.aspectRatio = w + " / " + h;
  const img = document.createElement("img"); img.alt = _t("Картинка"); img.loading = "lazy";
  box.appendChild(img);
  signedUrl("chat-images", mt[1]).then(u => { if (u) { img.src = u; box.addEventListener("click", () => openLightbox(u)); } else box.classList.add("broken"); });
  p.replaceWith(box); item.classList.add("has-img");
  return true;
}
async function processImage(file){
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw new Error("type");
  if (file.type === "image/gif") {
    if (file.size > 3000000) throw new Error("size");
    const bm = await createImageBitmap(file);
    return { blob: file, w: bm.width, h: bm.height, ext: "gif", ct: "image/gif" };
  }
  const bm = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bm.width, bm.height));
  const w = Math.max(1, Math.round(bm.width * k)), h = Math.max(1, Math.round(bm.height * k));
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  cv.getContext("2d").drawImage(bm, 0, 0, w, h);
  const blob = await new Promise(r => cv.toBlob(r, "image/jpeg", 0.85));
  if (!blob || blob.size > 3000000) throw new Error("size");
  return { blob, w, h, ext: "jpg", ct: "image/jpeg" };
}
function pickImage(formId, inputId){
  const form = $(formId), input = $(inputId), msg = form && form.querySelector(".msg");
  let f = $("imgPicker");
  if (!f) { f = document.createElement("input"); f.type = "file"; f.id = "imgPicker"; f.accept = "image/jpeg,image/png,image/webp,image/gif"; f.style.display = "none"; document.body.appendChild(f); }
  f.value = "";
  f.onchange = async () => {
    const file = f.files && f.files[0]; if (!file) return;
    try {
      const r = await processImage(file);
      const path = myId() + "/" + newCallId() + "." + r.ext;
      const up = await sb.storage.from("chat-images").upload(path, r.blob, { contentType: r.ct });
      if (up.error) throw new Error("upload");
      sendToken(form, input, "🖼img:" + path + "|" + r.w + "x" + r.h);
    } catch (e) { if (msg) say(msg, e.message === "size" ? _t("Картинка слишком большая (максимум 3 МБ).") : e.message === "type" ? _t("Подходят JPG, PNG, WebP и GIF.") : _t("Не удалось отправить картинку.")); }
  };
  f.click();
}
/* --- опросы --- */
const pollCache = new Map();
async function loadPoll(id){
  const c = pollCache.get(id);
  if (c && Date.now() - c.t < 8000) return c;
  const [p, v] = await Promise.all([
    sb.from("polls").select("id,creator,question,options").eq("id", id).maybeSingle(),
    sb.from("poll_votes").select("user_id,option").eq("poll_id", id)
  ]);
  const r = { t: Date.now(), poll: p.data, votes: v.data || [] };
  pollCache.set(id, r); return r;
}
function renderPoll(box, r){
  box.replaceChildren();
  if (!r.poll) { const e = document.createElement("small"); e.textContent = "📊 " + _t("Опрос недоступен."); box.appendChild(e); return; }
  const q = document.createElement("strong"); q.textContent = "📊 " + r.poll.question; box.appendChild(q);
  const total = r.votes.length, mine = r.votes.find(x => x.user_id === myId());
  r.poll.options.forEach((o, i) => {
    const n = r.votes.filter(x => x.option === i).length, pct = total ? Math.round(n / total * 100) : 0;
    const b = document.createElement("button"); b.type = "button"; b.className = "poll-opt" + (mine && mine.option === i ? " on" : "");
    const bar = document.createElement("i"); bar.style.width = pct + "%";
    const t = document.createElement("span"); t.textContent = o;
    const c = document.createElement("small"); c.textContent = n + " · " + pct + "%";
    b.append(bar, t, c);
    b.addEventListener("click", async () => {
      const res = mine && mine.option === i
        ? await sb.from("poll_votes").delete().eq("poll_id", r.poll.id).eq("user_id", myId())
        : await sb.from("poll_votes").upsert({ poll_id: r.poll.id, user_id: myId(), option: i }, { onConflict: "poll_id,user_id" });
      if (res.error) return;
      pollCache.delete(r.poll.id); const nr = await loadPoll(r.poll.id); renderPoll(box, nr);
    });
    box.appendChild(b);
  });
  const f = document.createElement("small"); f.className = "poll-foot"; f.textContent = total + " " + _t("голосов");
  box.appendChild(f);
}
function pollify(item, m){
  const mt = POLL_RE.exec(m.content || ""); if (!mt) return false;
  const p = Array.from(item.children).find(c => c.tagName === "P"); if (!p) return true;
  const box = document.createElement("div"); box.className = "poll-msg";
  const id = Number(mt[1]), c = pollCache.get(id);
  if (c) renderPoll(box, c); else { box.textContent = "📊 …"; }
  loadPoll(id).then(r => renderPoll(box, r));
  p.replaceWith(box); item.classList.add("has-poll");
  return true;
}
function openPollDialog(formId, inputId, serverId){
  const form = $(formId), input = $(inputId);
  const back = document.createElement("div"); back.className = "pdlg-back";
  const d = document.createElement("form"); d.className = "pdlg"; d.noValidate = true;
  const h = document.createElement("strong"); h.textContent = "📊 " + _t("Новый опрос");
  const q = document.createElement("input"); q.maxLength = 120; q.placeholder = _t("Вопрос"); q.autocomplete = "off";
  const opts = document.createElement("div"); opts.className = "pdlg-opts";
  const addOpt = () => { if (opts.children.length >= 6) return; const o = document.createElement("input"); o.maxLength = 40; o.placeholder = _t("Вариант") + " " + (opts.children.length + 1); o.autocomplete = "off"; opts.appendChild(o); };
  addOpt(); addOpt();
  const more = document.createElement("button"); more.type = "button"; more.className = "btn"; more.textContent = "+ " + _t("Вариант"); more.addEventListener("click", addOpt);
  const msg = document.createElement("div"); msg.className = "msg";
  const row = document.createElement("div"); row.className = "btns";
  const ok = document.createElement("button"); ok.type = "submit"; ok.className = "btn primary"; ok.textContent = _t("Создать");
  const no = document.createElement("button"); no.type = "button"; no.className = "btn"; no.textContent = _t("Отмена"); no.addEventListener("click", () => back.remove());
  row.append(ok, no); d.append(h, q, opts, more, msg, row); back.appendChild(d); document.body.appendChild(back);
  back.addEventListener("click", e => { if (e.target === back) back.remove(); });
  q.focus();
  d.addEventListener("submit", async e => {
    e.preventDefault();
    const question = q.value.trim(), options = Array.from(opts.children).map(o => o.value.trim()).filter(Boolean);
    if (question.length < 2 || options.length < 2) return say(msg, _t("Нужны вопрос и минимум 2 варианта."));
    const row2 = { question, options }; if (serverId) row2.server_id = serverId;
    const { data, error } = await sb.from("polls").insert(row2).select("id").single();
    if (error || !data) return say(msg, error ? friendlyError(error) : _t("Не удалось создать опрос."));
    back.remove(); sendToken(form, input, "📊poll:" + data.id);
  });
}
/* --- закрепы --- */
let pinsData = { global: [], srv: [] };
function canPin(areaId){
  if (areaId === "chatMessages") return ["owner", "admin", "moderator"].includes(staffRole);
  if (areaId === "srvMessages") return isSrvAdmin();
  return false;
}
async function loadPins(){
  if (!sb || !session) return;
  try {
    const g = await sb.from("pinned_messages").select("id,scope,server_id,channel_id,message_id,author,content,created_at").eq("scope", "global").order("created_at", { ascending: false }).limit(5);
    pinsData.global = g.data || [];
    if (curServer && currentPage() === "server") {
      const s = await sb.from("pinned_messages").select("id,scope,server_id,channel_id,message_id,author,content,created_at").eq("scope", "srv").eq("server_id", curServer.id).order("created_at", { ascending: false }).limit(10);
      pinsData.srv = s.data || [];
    } else pinsData.srv = [];
    await fetchAuthors([...pinsData.global, ...pinsData.srv].map(x => x.author).filter(Boolean));
    renderPins();
  } catch (e) {}
}
function pinBar(areaId){
  const id = areaId === "chatMessages" ? "chatPinBar" : "srvPinBar";
  let b = $(id); if (b) return b;
  const area = $(areaId); if (!area) return null;
  b = document.createElement("div"); b.id = id; b.className = "pin-bar hidden";
  area.parentNode.insertBefore(b, area);
  return b;
}
function renderPins(){
  [["chatMessages", pinsData.global], ["srvMessages", pinsData.srv.filter(p => !curChannel || p.channel_id === curChannel.id)]].forEach(([areaId, list]) => {
    const bar = pinBar(areaId); if (!bar) return;
    bar.replaceChildren();
    bar.classList.toggle("hidden", !list.length);
    if (!list.length) return;
    list.forEach((p, i) => {
      const row = document.createElement("div"); row.className = "pin-row";
      const t = document.createElement("span"); t.textContent = "📌 " + (p.author ? authorName(p.author) + ": " : "") + plainContent(p.content).slice(0, 140);
      row.appendChild(t);
      if (canPin(areaId)) { const x = mkBtn(_t("Открепить"), "", async () => { const r = await sb.from("pinned_messages").delete().eq("id", p.id); if (!r.error) loadPins(); }); row.appendChild(x); }
      bar.appendChild(row);
    });
  });
}
async function pinMessage(areaId, m){
  const row = { scope: areaId === "chatMessages" ? "global" : "srv", message_id: m.id, content: String(m.content || "").slice(0, 500), author: m.user_id || null };
  if (row.scope === "srv") { if (!curServer) return; row.server_id = curServer.id; row.channel_id = curChannel ? curChannel.id : null; }
  const { error } = await sb.from("pinned_messages").insert(row);
  if (error && error.code !== "23505") { const s = $(areaId === "chatMessages" ? "chatMsg" : "srvChatMsg"); if (s) say(s, friendlyError(error)); return; }
  loadPins();
}
/* --- поиск по сообщениям --- */
function initFeedTools(){
  [["chatMessages", "chatSearch"], ["dmMessages", "dmSearch"], ["srvMessages", "srvSearch"]].forEach(([areaId, id]) => {
    const area = $(areaId); if (!area || $(id)) return;
    const bar = document.createElement("div"); bar.id = id; bar.className = "feed-tools";
    const b = document.createElement("button"); b.type = "button"; b.className = "feed-tool-btn"; b.textContent = "🔍"; b.title = _t("Поиск по сообщениям"); b.setAttribute("aria-label", _t("Поиск по сообщениям"));
    const inp = document.createElement("input"); inp.className = "hidden"; inp.placeholder = _t("Поиск среди загруженных сообщений…"); inp.autocomplete = "off";
    bar.append(b, inp);
    const pin = $(areaId === "chatMessages" ? "chatPinBar" : areaId === "srvMessages" ? "srvPinBar" : "");
    area.parentNode.insertBefore(bar, pin || area);
    const apply = () => {
      const q = inp.value.trim().toLowerCase();
      area.querySelectorAll(".chat-message").forEach(it => { it.style.display = !q || it.textContent.toLowerCase().includes(q) ? "" : "none"; });
      area.querySelectorAll(".day-sep").forEach(d => { d.style.display = q ? "none" : ""; });
    };
    b.addEventListener("click", () => { inp.classList.toggle("hidden"); if (!inp.classList.contains("hidden")) inp.focus(); else { inp.value = ""; apply(); } });
    inp.addEventListener("input", apply);
    new MutationObserver(() => { if (inp.value) apply(); }).observe(area, { childList: true });
  });
}
setInterval(() => { try { if (session) { initFeedTools(); pinBar("chatMessages"); pinBar("srvMessages"); loadPins(); } } catch (e) {} }, 15000);


