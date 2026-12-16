/* V21.1: значок 👑 -> градиентная корона (без innerHTML) */
(function(){
  if(typeof MutationObserver==="undefined"||!document.body) return;
  const TOKS={"♛":["crown","Owner"],"♜":["sbadge sb-admin","Admin"],"♝":["sbadge sb-mod","Moderator"]};
  function conv(node){
    if(node.nodeType===3){
      let guard=0;
      while(guard++<3&&node.parentNode&&node.data&&TOKS[node.data.charAt(0)]&&!(node.parentNode.classList&&(node.parentNode.classList.contains("crown")||node.parentNode.classList.contains("sbadge")))){
        const t=TOKS[node.data.charAt(0)];
        const c=document.createElement("span"); c.className=t[0]; c.setAttribute("role","img"); c.setAttribute("aria-label",t[1]); c.title=t[1];
        node.parentNode.insertBefore(c,node); node.data=node.data.slice(1).replace(/^\s/,"");
      }
    } else if(node.nodeType===1){ node.childNodes.forEach(conv); }
  }
  const mo=new MutationObserver(ms=>{ for(const m of ms){ if(m.type==="characterData") conv(m.target); else m.addedNodes.forEach(conv); } });
  mo.observe(document.body,{childList:true,subtree:true,characterData:true});
  conv(document.body);
})();


/* ---------- Поддержка (V18.8) ---------- */
const TICKET_CATS = { bug: _t("Ошибка на сайте"), account: _t("Аккаунт и вход"), payment: _t("Монеты и Premium"), report: _t("Жалоба на игрока"), idea: _t("Идея"), other: _t("Другое") };
const TICKET_STATUS = { open: _t("Новое"), in_progress: _t("В работе"), closed: _t("Закрыто") };
function ticketCard(t, withReply){
  const item = document.createElement("article");
  item.className = "report";
  const head = document.createElement("strong");
  head.textContent = _t("Обращение №") + t.id + " · " + t.subject;
  const badge = document.createElement("span");
  badge.className = "badge"; badge.textContent = TICKET_STATUS[t.status] || t.status;
  head.appendChild(badge);
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = (withReply ? _t("От: ") + authorName(t.user_id) + " · " : "") + (TICKET_CATS[t.category] || t.category) + " · " + fmtDT(t.created_at);
  const quote = document.createElement("p");
  quote.className = "quote"; quote.textContent = t.message;
  item.append(head, meta, quote);
  if (t.staff_reply) {
    const r = document.createElement("p");
    r.style.margin = "0"; r.textContent = _t("Ответ поддержки: ") + t.staff_reply;
    item.appendChild(r);
  }
  return item;
}
async function loadMyTickets(){
  const list = $("myTickets");
  if (!sb || !session) return;
  const { data, error } = await sb.from("support_tickets")
    .select("id,user_id,category,subject,message,status,staff_reply,created_at")
    .eq("user_id", myId()).order("created_at", { ascending: false }).limit(20);
  if (error) { say($("supportMsg"), friendlyError(error)); return; }
  list.replaceChildren();
  if (!(data || []).length) {
    const p = document.createElement("p");
    p.className = "chat-empty"; p.textContent = _t("Обращений пока нет.");
    list.appendChild(p);
    return;
  }
  data.forEach(t => list.appendChild(ticketCard(t, false)));
}
$("supportForm").addEventListener("submit", e => {
  e.preventDefault();
  run($("supportForm"), $("supportMsg"), async () => {
    const subject = $("supSubject").value.trim(), message = $("supText").value.trim();
    if (subject.length < 3 || subject.length > 80) { say($("supportMsg"), _t("Тема — от 3 до 80 символов.")); return; }
    if (message.length < 10 || message.length > 2000) { say($("supportMsg"), _t("Опиши проблему: от 10 до 2000 символов.")); return; }
    const { error } = await sb.from("support_tickets").insert({ category: $("supCat").value, subject, message });
    if (error) throw error;
    $("supSubject").value = ""; $("supText").value = "";
    await loadMyTickets();
    say($("supportMsg"), _t("Обращение отправлено. Ответ появится здесь."), "ok");
  });
});
async function loadSupport(){
  const msg = $("supportAdminMsg"), list = $("supportAdminList"), premList = $("supportPremList");
  if (!sb || !session || !REPORT_ROLES.includes(staffRole)) return;
  say(msg, _t("Загружаю…"), "ok");
  let q = sb.from("support_tickets")
    .select("id,user_id,category,subject,message,status,staff_reply,handled_by,handled_at,created_at")
    .order("created_at", { ascending: false }).limit(100);
  const f = $("supportFilter").value;
  if (f === "active") q = q.in("status", ["open", "in_progress"]);
  else if (f !== "all") q = q.eq("status", f);
  const { data, error } = await q;
  if (error) { say(msg, friendlyError(error)); return; }
  const rows = data || [];
  await fetchAuthors(rows.flatMap(t => [t.user_id, t.handled_by]));
  say(msg, "");
  list.replaceChildren(); premList.replaceChildren();
  const premRows = rows.filter(t => t.status !== "closed" && premiumActive(authorCache.get(t.user_id)));
  const premIds = new Set(premRows.map(t => t.id));
  $("supportPrem").classList.toggle("hidden", !premRows.length);
  if (!rows.length) {
    const p = document.createElement("p");
    p.className = "chat-empty"; p.textContent = _t("Обращений нет.");
    list.appendChild(p);
    return;
  }
  const fill = (target, arr) => arr.forEach(t => {
    const item = ticketCard(t, true);
    const reply = document.createElement("textarea");
    reply.maxLength = 1000; reply.rows = 2; reply.placeholder = _t("Ответ (необязательно)");
    reply.setAttribute("aria-label", _t("Ответ (необязательно)"));
    const btns = document.createElement("div");
    btns.className = "btns";
    if (t.status === "open") btns.appendChild(mkBtn(_t("В работу"), "", () => setTicket(t.id, "in_progress", reply.value)));
    if (t.status !== "closed") btns.appendChild(mkBtn(_t("Ответить и закрыть"), "primary", () => setTicket(t.id, "closed", reply.value)));
    else btns.appendChild(mkBtn(_t("Открыть снова"), "", () => setTicket(t.id, "open", "")));
    if (t.status !== "closed") item.appendChild(reply);
    item.appendChild(btns);
    target.appendChild(item);
  });
  fill(premList, premRows);
  fill(list, rows.filter(t => !premIds.has(t.id)));
}
async function setTicket(id, status, reply){
  const msg = $("supportAdminMsg");
  say(msg, "");
  const { error } = await sb.rpc("answer_ticket", { p_id: id, p_status: status, p_reply: (reply || "").trim() || null });
  if (error) { say(msg, friendlyError(error)); return; }
  loadSupport();
}
$("supportFilter").addEventListener("change", loadSupport);
$("supportRefresh").addEventListener("click", loadSupport);

/* ---------- Состояние авторизации ---------- */
async function loadProfile(){
  if (!sb || !session) { profile = null; profileState = "idle"; staffRole = null; updateNav(); return; }
  profileState = "loading";
  const { data, error } = await sb.from("profiles")
    .select("id,username,display_name,bio,avatar_url,badge,premium_until,name_color,status,playing,games,frame,links,banner,listening")
    .eq("id", session.user.id).maybeSingle();
  if (error || !data) { profile = null; profileState = "error"; }
  else { profile = data; profileState = "ready"; }
  // Роль видит только сам пользователь (RLS); нужна, чтобы показать кнопку «Архив»
  const st = await sb.from("staff").select("role").eq("user_id", session.user.id).maybeSingle();
  staffRole = st.data ? st.data.role : null;
  updateNav();
}

/* Подписка на авторизацию — в js/24-start-admin.js: обработчик вызывает функции из всех файлов. */

/* ---------- Регистрация ---------- */
$("registerForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("registerMsg");
  run(e.target, msg, async () => {
    const username = $("regUsername").value.trim();
    const display = $("regDisplay").value.trim();
    const email = $("regEmail").value.trim();
    const password = $("regPassword").value;
    if (!USERNAME_RE.test(username)) return say(msg, _t("Username: 3–24 символа, только латиница, цифры и _."));
    if (display.length > 32) return say(msg, _t("Отображаемое имя — не длиннее 32 символов."));
    if (!EMAIL_RE.test(email)) return say(msg, _t("Проверь адрес почты."));
    if (password.length < 8) return say(msg, _t("Пароль — минимум 8 символов."));
    const { data, error } = await sb.auth.signUp({
      email, password,
      options: { data: { username, display_name: display || username, ref: localStorage.getItem("ps_ref") || undefined }, emailRedirectTo: REDIRECT_URL }
    });
    if (error) throw error;
    // Если почта уже занята, Supabase не выдаёт ошибку, а возвращает пользователя без identities
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return say(msg, _t("Эта почта уже зарегистрирована."));
    }
    e.target.reset();
    if (data.session) { go("profile"); }
    else { say(msg, _t("Готово! Мы отправили письмо — подтверди почту и войди в аккаунт."), "ok"); }
  });
});

/* ---------- Вход ---------- */
$("loginForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("loginMsg");
  run(e.target, msg, async () => {
    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value;
    if (!EMAIL_RE.test(email) || !password) return say(msg, _t("Введи почту и пароль."));
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    e.target.reset();
    // Дальше переход на профиль сделает onAuthStateChange
  });
});

/* ---------- Выход ---------- */
$("logoutBtn").addEventListener("click", async () => {
  if (!sb) return;
  await sb.auth.signOut();
});

/* ---------- Восстановление доступа ---------- */
$("forgotForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("forgotMsg");
  run(e.target, msg, async () => {
    const email = $("forgotEmail").value.trim();
    if (!EMAIL_RE.test(email)) return say(msg, _t("Проверь адрес почты."));
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: REDIRECT_URL });
    if (error) throw error;
    // Одинаковый ответ всегда: так нельзя выяснить, какие почты зарегистрированы
    say(msg, _t("Если такой аккаунт есть, мы отправили письмо со ссылкой."), "ok");
  });
});
$("resetForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("resetMsg");
  run(e.target, msg, async () => {
    const password = $("resetPassword").value;
    if (password.length < 8) return say(msg, _t("Пароль — минимум 8 символов."));
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;
    e.target.reset();
    go("profile");
  });
});

/* ---------- Профиль ---------- */
function setAvatarBg(el, url){
  const u = safeAvatarUrl(url);
  if (u && el.style) { el.style.backgroundImage = 'url("' + u.replace(/"/g, "%22") + '")'; el.classList.add("has-img"); }
  else if (el.style) { el.style.backgroundImage = ""; el.classList.remove("has-img"); }
}
function safeAvatarUrl(url){ return typeof url === "string" && url.startsWith(AVATAR_BASE) ? url : null; }

function renderProfile(){
  const loggedIn = !!session;
  $("profileOut").classList.toggle("hidden", loggedIn);
  if (!loggedIn) { $("profileLoading").classList.add("hidden"); $("profileIn").classList.add("hidden"); return; }
  if (!profile) {
    $("profileLoading").classList.remove("hidden");
    $("profileIn").classList.add("hidden");
    $("profileLoadingText").textContent = profileState === "error" ? _t("Не удалось загрузить профиль. Обнови страницу.") : _t("Загружаю профиль…");
    return;
  }
  $("profileLoading").classList.add("hidden");
  $("profileIn").classList.remove("hidden");
  $("profileName").textContent = ownDecor($("profileName"), profile.display_name || profile.username);
  $("profileHandle").textContent = "@" + profile.username;
  $("profileBio").textContent = profile.bio || _t("Пока ничего не рассказано о себе.");
  $("profileEmail").textContent = session.user.email || "";
  $("editUsername").value = profile.username;
  $("editDisplay").value = profile.display_name || "";
  $("editBio").value = profile.bio || "";
  const url = safeAvatarUrl(profile.avatar_url);
  if (url) { $("avatarImage").src = url; $("avatarImage").classList.remove("hidden"); $("avatarEmoji").classList.add("hidden"); }
  else { $("avatarImage").removeAttribute("src"); $("avatarImage").classList.add("hidden"); $("avatarEmoji").classList.remove("hidden"); }
  renderProfileExtras(); loadProfileExtras();
}

$("editForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("editMsg");
  run(e.target, msg, async () => {
    if (!session || !profile) return;
    const username = $("editUsername").value.trim();
    const display = $("editDisplay").value.trim();
    const bio = $("editBio").value.trim();
    if (!USERNAME_RE.test(username)) return say(msg, _t("Username: 3–24 символа, только латиница, цифры и _."));
    if (display.length > 32) return say(msg, _t("Отображаемое имя — не длиннее 32 символов."));
    if (bio.length > 160) return say(msg, _t("Поле «О себе» — не длиннее 160 символов."));
    const { data, error } = await sb.from("profiles")
      .update({ username, display_name: display || username, bio })
      .eq("id", session.user.id)
      .select("id,username,display_name,bio,avatar_url").single();
    if (error) throw error;
    profile = data;
    renderProfile();
    say(msg, _t("Сохранено ✓"), "ok");
    setTimeout(() => { if ($("editMsg").classList.contains("ok")) say($("editMsg"), ""); }, 2500);
  });
});

/* ---------- Аватар (Supabase Storage, папка с id пользователя) ---------- */
function loadImage(file){
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(objectUrl); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error("bad image")); };
    img.src = objectUrl;
  });
}
$("avatarFile").addEventListener("change", async e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = "";
  const msg = $("avatarMsg");
  if (!file) return;
  if (!sb || !session || !profile) return say(msg, _t("Сначала войди в аккаунт."));
  if (!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)) return say(msg, _t("Выбери изображение JPG, PNG, WEBP или GIF."));
  if (file.size > 5 * 1024 * 1024) return say(msg, _t("Файл слишком большой. Максимум — 5 МБ."));
  say(msg, _t("Загружаю…"), "ok");
  try {
    const img = await loadImage(file);
    // Квадратная обрезка по центру, 256×256. Фон заливаем, чтобы у прозрачных PNG не было чёрного.
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#242743";
    ctx.fillRect(0, 0, 256, 256);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, 256, 256);
    const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) throw new Error("bad image");
    const path = session.user.id + "/avatar.jpg";
    const up = await sb.storage.from("avatars").upload(path, blob, { upsert: true, contentType: "image/jpeg", cacheControl: "3600" });
    if (up.error) throw up.error;
    const pub = sb.storage.from("avatars").getPublicUrl(path);
    const url = pub.data.publicUrl + "?v=" + Date.now(); // v — чтобы браузер не показывал старую картинку
    const upd = await sb.from("profiles").update({ avatar_url: url }).eq("id", session.user.id);
    if (upd.error) throw upd.error;
    profile.avatar_url = url;
    renderProfile();
    say(msg, _t("Аватар обновлён ✓"), "ok");
  } catch (err) {
    say(msg, err && err.message === "bad image" ? _t("Не удалось прочитать изображение. Попробуй другой файл.") : friendlyError(err));
  }
});
$("removeAvatarBtn").addEventListener("click", async () => {
  const msg = $("avatarMsg");
  if (!sb || !session || !profile || !profile.avatar_url) return;
  try {
    await sb.storage.from("avatars").remove([session.user.id + "/avatar.jpg"]);
    const upd = await sb.from("profiles").update({ avatar_url: null }).eq("id", session.user.id);
    if (upd.error) throw upd.error;
    profile.avatar_url = null;
    renderProfile();
    say(msg, _t("Аватар убран."), "ok");
  } catch (err) { say(msg, friendlyError(err)); }
});

