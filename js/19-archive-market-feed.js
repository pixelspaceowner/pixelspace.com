/* ---------- Архив удалённых сообщений (только владелец) ---------- */
async function loadArchive(){
  const msg = $("archiveMsg"), list = $("archiveList");
  if (!sb || !session || staffRole !== "owner") return;
  say(msg, _t("Загружаю…"), "ok");
  const { data, error } = await sb.from("deleted_messages")
    .select("id,user_id,content,created_at,deleted_at,deleted_by")
    .order("deleted_at", { ascending: false }).limit(200);
  if (error) { say(msg, friendlyError(error)); return; }
  const rows = data || [];
  await fetchAuthors(rows.flatMap(m => [m.user_id, m.deleted_by]));
  say(msg, "");
  list.replaceChildren();
  if (rows.length === 0) {
    const empty = document.createElement("p");
    empty.className = "chat-empty";
    empty.textContent = _t("Архив пуст.");
    list.appendChild(empty);
    return;
  }
  const fmt = d => new Date(d).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" });
  rows.forEach(m => {
    const item = document.createElement("article");
    item.className = "chat-message";
    const author = document.createElement("strong");
    author.textContent = authorName(m.user_id);
    item.dataset.i = author.textContent.charAt(0).toUpperCase();
    const body = document.createElement("p");
    body.textContent = m.content;
    const time = document.createElement("time");
    let info = _t("Написано: ") + fmt(m.created_at) + _t(" · Удалено: ") + fmt(m.deleted_at);
    if (m.deleted_by && m.deleted_by !== m.user_id) info += _t(" · удалил: ") + authorName(m.deleted_by);
    time.textContent = info;
    item.append(author, body, time);
    list.appendChild(item);
  });
}
$("archiveRefresh").addEventListener("click", () => { loadArchive(); loadEditArchive(); });



/* ---------- V17: рынок ников ---------- */
let marketRows = [];
async function loadMarket(){
  if (!sb || !session) return;
  const msg = $("mkMsg");
  const [list, w] = await Promise.all([
    sb.from("username_listings").select("id,seller_id,username,price,created_at").eq("status", "active").order("created_at", { ascending: false }).limit(50),
    sb.rpc("my_wallet")
  ]);
  if (list.error) { say(msg, friendlyError(list.error)); return; }
  marketRows = list.data || [];
  const wd = w && !w.error ? (Array.isArray(w.data) ? w.data[0] : w.data) : null;
  $("mkBalance").textContent = wd ? Number(wd.balance) + " 🪙" : "—";
  $("mkMyName").textContent = profile ? "@" + profile.username : "—";
  await fetchAuthors(marketRows.map(r => r.seller_id));
  say(msg, "");
  renderMarket();
}
function renderMarket(){
  const me = myId();
  const mine = marketRows.find(r => r.seller_id === me);
  const box = $("mkMine");
  box.classList.toggle("hidden", !mine);
  box.replaceChildren();
  if (mine) {
    const t = document.createElement("span");
    t.textContent = _t("Твой ник @") + mine.username + _t(" выставлен за ") + mine.price + " 🪙. ";
    box.append(t, mkBtn(_t("Снять с продажи"), "danger small", cancelListing));
  }
  $("listForm").classList.toggle("hidden", !!mine);
  const list = $("marketList");
  list.replaceChildren();
  if (!marketRows.length) {
    const p = document.createElement("p");
    p.className = "hint"; p.textContent = _t("Сейчас никто ничего не продаёт.");
    list.appendChild(p);
    return;
  }
  marketRows.forEach(r => {
    const row = document.createElement("div");
    row.className = "person";
    const who = document.createElement("div");
    who.className = "who";
    const nm = document.createElement("strong");
    nm.textContent = "@" + r.username;
    const sub = document.createElement("span");
    sub.textContent = r.price + _t(" 🪙 · продаёт ") + authorName(r.seller_id) + " · " + fmtDT(r.created_at);
    who.append(nm, sub);
    const btns = document.createElement("div");
    btns.className = "btns";
    if (r.seller_id !== me) btns.appendChild(mkBtn(_t("Купить"), "primary", () => buyUsername(r)));
    row.append(who, btns);
    list.appendChild(row);
  });
}
async function buyUsername(r){
  if (!confirm(_t("Купить ник @") + r.username + _t(" за ") + r.price + _t(" 🪙? Твой текущий ник сменится на него, а прежний освободится. Комиссия 10% уходит платформе."))) return;
  const { data, error } = await sb.rpc("buy_username", { p_listing: r.id });
  if (error) { say($("mkMsg"), friendlyError(error)); loadMarket(); return; }
  authorCache.delete(myId()); authorCache.delete(r.seller_id);
  await loadProfile();
  await fetchAuthors([myId()]);
  await loadMarket();
  say($("mkMsg"), _t("Готово! Теперь твой ник @") + String(data) + ".", "ok");
}
async function cancelListing(){
  const { error } = await sb.rpc("cancel_username_listing");
  if (error) { say($("mkMsg"), friendlyError(error)); loadMarket(); return; }
  loadMarket();
}
$("listForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("mkListMsg");
  run(e.target, msg, async () => {
    const price = Number($("mkPrice").value);
    if (!Number.isInteger(price) || price < 50 || price > 100000) return say(msg, _t("Цена — целое число от 50 до 100000."));
    const { error } = await sb.rpc("list_username", { p_price: price });
    if (error) throw error;
    $("mkPrice").value = "";
    say(msg, _t("Ник выставлен на продажу."), "ok");
    loadMarket();
  });
});
$("mkRefresh").addEventListener("click", () => loadMarket());

/* ---------- V16: лента сообщества ---------- */
const FEED_STEP = 20;
let feedLimit = FEED_STEP, feedPosts = [], feedLikes = new Map(), feedComments = new Map(), openComments = new Set(), feedRt = null, feedBusy = false;
const canModerateFeed = () => REPORT_ROLES.includes(staffRole);
async function loadFeed(){
  if (!sb || !session || feedBusy) return;
  refreshTopBal(); loadMissions();
  feedBusy = true;
  try {
    const { data, error } = await sb.from("posts").select("id,user_id,content,created_at,media_path,media_kind,media_w,media_h").order("created_at", { ascending: false }).limit(feedLimit);
    if (error) { say($("feedMsg"), friendlyError(error)); return; }
    feedPosts = data || [];
    const ids = feedPosts.map(p => p.id);
    feedLikes = new Map(); feedComments = new Map();
    let comments = [];
    if (ids.length) {
      const [lk, cm] = await Promise.all([
        sb.from("post_likes").select("post_id,user_id").in("post_id", ids),
        sb.from("post_comments").select("id,post_id,user_id,content,created_at").in("post_id", ids).order("created_at")
      ]);
      ((lk && lk.data) || []).forEach(r => { const l = feedLikes.get(r.post_id) || []; l.push(r.user_id); feedLikes.set(r.post_id, l); });
      comments = (cm && cm.data) || [];
      comments.forEach(c => { const l = feedComments.get(c.post_id) || []; l.push(c); feedComments.set(c.post_id, l); });
    }
    await fetchAuthors(feedPosts.map(p => p.user_id).concat(comments.map(c => c.user_id)));
    say($("feedMsg"), "");
    $("feedMore").classList.toggle("hidden", feedPosts.length < feedLimit);
    renderFeed();
  } finally { feedBusy = false; }
}
function renderFeed(){
  const list = $("feedList");
  list.replaceChildren();
  if (!feedPosts.length) {
    const p = document.createElement("p");
    p.className = "hint"; p.textContent = _t("Пока постов нет. Напиши первый!");
    list.appendChild(p);
    return;
  }
  const me = myId();
  feedPosts.forEach(post => {
    const mine = post.user_id === me;
    const box = document.createElement("article");
    box.className = "post";
    const head = document.createElement("div");
    head.className = "row";
    const who = document.createElement("strong");
    who.textContent = (badgeOf(post.user_id) ? badgeOf(post.user_id) + " " : "") + (mine ? authorName(post.user_id) + _t(" (ты)") : authorName(post.user_id));
    colorName(who, post.user_id); who.dataset.uidCard = post.user_id; who.classList.add("clickable");
    const time = document.createElement("time");
    time.textContent = fmtDT(post.created_at);
    const av = document.createElement("span");
    av.className = "post-av"; av.setAttribute("aria-hidden", "true"); av.textContent = authorName(post.user_id).slice(0, 1).toUpperCase();
    head.append(av, who, time);
    const body = document.createElement("p");
    body.textContent = post.content;
    const likes = feedLikes.get(post.id) || [], comments = feedComments.get(post.id) || [];
    const liked = likes.includes(me);
    const tools = document.createElement("div");
    tools.className = "post-tools";
    tools.appendChild(mkBtn((liked ? "💜 " : "🤍 ") + likes.length, liked ? "primary small" : "small", () => toggleLike(post.id)));
    tools.appendChild(mkBtn("💬 " + comments.length, "small", () => { if (openComments.has(post.id)) openComments.delete(post.id); else openComments.add(post.id); renderFeed(); }));
    if (!mine) tools.appendChild(reportLink(() => openReport({ source: "post", source_id: post.id, target_user: post.user_id, quote: post.content })));
    if (mine || canModerateFeed()) tools.appendChild(mkBtn(_t("Удалить"), "danger small", () => deletePost(post.id)));
    const pm = postMediaEl(post);
    if (pm) box.append(head, body, pm, tools); else box.append(head, body, tools);
    if (openComments.has(post.id)) box.appendChild(commentsBlock(post, comments));
    list.appendChild(box);
  });
}
function commentsBlock(post, comments){
  const wrap = document.createElement("div");
  wrap.className = "comments";
  const me = myId();
  comments.forEach(c => {
    const item = document.createElement("div");
    item.className = "comment";
    const top = document.createElement("div");
    top.className = "row";
    const who = document.createElement("strong");
    who.textContent = (badgeOf(c.user_id) ? badgeOf(c.user_id) + " " : "") + authorName(c.user_id);
    colorName(who, c.user_id);
    const tools = document.createElement("span");
    tools.className = "post-tools";
    if (c.user_id !== me) tools.appendChild(reportLink(() => openReport({ source: "comment", source_id: c.id, target_user: c.user_id, quote: c.content })));
    if (c.user_id === me || canModerateFeed()) tools.appendChild(mkBtn(_t("Удалить"), "danger small", () => deleteComment(c.id, post.id)));
    top.append(who, tools);
    const text = document.createElement("span");
    text.textContent = c.content;
    const time = document.createElement("time");
    time.textContent = fmtDT(c.created_at);
    item.append(top, text, time);
    wrap.appendChild(item);
  });
  const form = document.createElement("div");
  form.className = "comment-form";
  const input = document.createElement("input");
  input.maxLength = 300; input.placeholder = _t("Написать комментарий…"); input.setAttribute("aria-label", _t("Комментарий"));
  const msg = document.createElement("div");
  msg.className = "msg";
  const send = () => sendComment(post.id, input, msg);
  input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); send(); } });
  form.append(input, mkBtn(_t("Отправить"), "small", send));
  wrap.append(form, msg);
  return wrap;
}
async function sendComment(postId, input, msg){
  const text = input.value.trim();
  const mutedNow = activeMute();
  if (mutedNow) return say(msg, muteText(mutedNow));
  if (!text) return say(msg, _t("Напиши комментарий."));
  if (text.length > 300) return say(msg, _t("Комментарий — не длиннее 300 символов."));
  const { data, error } = await sb.from("post_comments").insert({ post_id: postId, content: text }).select("id,post_id,user_id,content,created_at").single();
  if (error) return say(msg, friendlyError(error));
  const l = feedComments.get(postId) || [];
  if (data && !l.some(x => x.id === data.id)) l.push(data);
  feedComments.set(postId, l);
  renderFeed();
}
async function toggleLike(postId){
  const me = myId(), l = feedLikes.get(postId) || [];
  if (l.includes(me)) {
    const { error } = await sb.from("post_likes").delete().eq("post_id", postId).eq("user_id", me);
    if (error) { say($("feedMsg"), friendlyError(error)); return; }
    feedLikes.set(postId, l.filter(x => x !== me));
  } else {
    const { error } = await sb.from("post_likes").insert({ post_id: postId });
    if (error) { say($("feedMsg"), friendlyError(error)); return; }
    l.push(me); feedLikes.set(postId, l);
  }
  renderFeed();
}
async function deletePost(id){
  if (!confirm(_t("Удалить этот пост вместе с комментариями?"))) return;
  const { data, error } = await sb.from("posts").delete().eq("id", id).select("id");
  if (error) { say($("feedMsg"), friendlyError(error)); return; }
  if (!data || !data.length) { say($("feedMsg"), _t("Не удалось удалить пост.")); return; }
  feedPosts = feedPosts.filter(p => p.id !== id); feedLikes.delete(id); feedComments.delete(id); openComments.delete(id);
  renderFeed();
}
async function deleteComment(id, postId){
  const { data, error } = await sb.from("post_comments").delete().eq("id", id).select("id");
  if (error) { say($("feedMsg"), friendlyError(error)); return; }
  if (!data || !data.length) { say($("feedMsg"), _t("Не удалось удалить комментарий.")); return; }
  feedComments.set(postId, (feedComments.get(postId) || []).filter(c => c.id !== id));
  renderFeed();
}
$("postForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("postMsg");
  run(e.target, msg, async () => {
    const text = $("postInput").value.trim();
    const mutedNow = activeMute();
    if (mutedNow) return say(msg, muteText(mutedNow));
    if (!text && !postMedia) return say(msg, _t("Напиши что-нибудь."));
    if (text.length > 500) return say(msg, _t("Пост — не длиннее 500 символов."));
    const media = await uploadPostMedia();
    const { data, error } = await sb.from("posts").insert(Object.assign({ content: text || "📎" }, media || {})).select("id,user_id,content,created_at,media_path,media_kind,media_w,media_h").single();
    if (error) throw error;
    $("postInput").value = "";
    if (data && !feedPosts.some(p => p.id === data.id)) feedPosts.unshift(data);
    await fetchAuthors([myId()]);
    renderFeed();
    say(msg, _t("Опубликовано."), "ok");
  });
});
$("feedMore").addEventListener("click", () => { feedLimit += FEED_STEP; loadFeed(); });
$("feedRefresh").addEventListener("click", () => loadFeed());
function startFeedRt(){
  if (!sb || !session || feedRt) return;
  feedRt = sb.channel("feed-live")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "posts" }, payload => {
      const p = payload.new;
      if (!p || p.user_id === myId() || !$("feed").classList.contains("active")) return;
      loadFeed();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "post_comments" }, payload => {
      const c = payload.new;
      if (!c || c.user_id === myId() || !$("feed").classList.contains("active")) return;
      if (feedPosts.some(p => p.id === c.post_id)) loadFeed();
    })
    .subscribe();
}
function stopFeedRt(){
  if (feedRt && sb) sb.removeChannel(feedRt);
  feedRt = null; feedPosts = []; feedLikes = new Map(); feedComments = new Map(); openComments = new Set(); feedLimit = FEED_STEP;
}

