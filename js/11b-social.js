/* ---------- V53: копилка, репутация, отзывы, клип недели ---------- */
const mk = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };

/* Копилка */
async function loadPot(){
  const box = $("potBox"); if (!box || !sb || !session) return;
  const { data: p, error } = await sb.rpc("pot_status");
  if (error || !p) { box.replaceChildren(mk("p", "hint", error ? friendlyError(error) : "")); return; }
  box.replaceChildren(mk("div", "pot-sum", (Number(p.amount) || 0).toLocaleString(LOCALE) + " 🪙"),
    mk("p", "hint", _t("Монеты с покупок на сайте. Участие в розыгрыше бесплатное.")),
    mk("p", "", _t("Участников: ") + (p.entries || 0)));
  const call = async (name, ok) => {
    const res = await sb.rpc(name);
    if (res.error) return toast(friendlyError(res.error));
    ok(res.data); loadPot();
  };
  if (p.owner) box.appendChild(mkBtn(_t("Разыграть копилку"), "primary", () => {
    if (confirm(_t("Разыграть всю копилку прямо сейчас?"))) call("draw_raffle", r => toast(_t("Победитель: ") + "@" + r.username));
  }));
  else if (p.joined) box.appendChild(mk("p", "msg ok", _t("Ты участвуешь ✓")));
  else box.appendChild(mkBtn(_t("Участвовать"), "primary", () => call("join_raffle", () => {})));
  if (p.last) box.appendChild(mk("p", "hint", _t("Прошлый победитель: ") + "@" + (p.last.username || "?") + " · " + Number(p.last.amount).toLocaleString(LOCALE) + " 🪙"));
}

/* Репутация тиммейта */
async function fetchRep(ids){
  if (!ids.length) return new Map();
  const { data } = await sb.rpc("reputation", { p_users: ids });
  return new Map((data || []).map(r => [r.user_id, r]));
}
function repLine(rep, after){
  const line = mk("span", "rep-line");
  if (!rep) return line;
  [[1, "👍", rep.up, _t("Хороший тиммейт")], [-1, "👎", rep.down, _t("Плохой тиммейт")]].forEach(([value, icon, n, title]) => {
    const text = icon + " " + (n || 0);
    if (!rep.can_rate) return line.appendChild(mk("span", "rep-chip", text));
    const b = mkBtn(text, "rep-chip" + (rep.mine === value ? " on" : ""), async () => {
      const res = await sb.rpc("rate_teammate", { p_target: rep.user_id, p_value: value });
      if (res.error) return toast(friendlyError(res.error));
      after();
    });
    b.title = title; b.setAttribute("aria-label", title);
    line.appendChild(b);
  });
  return line;
}
async function fillCardRep(uid, box){
  if (uid === myId()) return;
  const rep = (await fetchRep([uid])).get(uid);
  if (rep) box.replaceChildren(repLine(rep, () => fillCardRep(uid, box)));
}

/* Отзывы об играх (страница «Игры») */
async function loadReviews(game){
  const list = $("reviewList"); if (!list || !sb || !session) return;
  $("reviewForm").dataset.game = game;
  const pattern = game.replace(/[\\%_]/g, "\\$&");
  const { data, error } = await sb.from("game_reviews").select("id,user_id,rating,body,created_at").ilike("game", pattern).order("created_at", { ascending: false }).limit(100);
  if ($("reviewForm").dataset.game !== game) return;
  if (error) return say($("reviewMsg"), friendlyError(error));
  const rows = data || [];
  await fetchAuthors(rows.map(r => r.user_id));
  const mine = rows.find(r => r.user_id === myId());
  $("reviewRating").value = mine ? String(mine.rating) : "5";
  $("reviewText").value = mine ? mine.body : "";
  $("reviewAvg").textContent = rows.length ? "★ " + (rows.reduce((s, r) => s + r.rating, 0) / rows.length).toFixed(1) + " · " + rows.length : _t("Отзывов пока нет.");
  list.replaceChildren(...rows.map(r => {
    const item = mk("div", "review");
    item.append(mk("strong", "", authorName(r.user_id) + " · " + "★".repeat(r.rating) + "☆".repeat(5 - r.rating)));
    if (r.body) item.appendChild(mk("p", "", r.body));
    if (r.user_id === myId() || staffRole) item.appendChild(mkBtn(_t("Удалить"), "danger", async () => {
      if (!confirm(_t("Удалить этот отзыв?"))) return;
      const res = await sb.from("game_reviews").delete().eq("id", r.id);
      if (res.error) return toast(friendlyError(res.error));
      loadReviews(game);
    }));
    return item;
  }));
}
$("reviewForm").addEventListener("submit", e => {
  e.preventDefault();
  const game = e.target.dataset.game, msg = $("reviewMsg");
  if (!game) return;
  run(e.target, msg, async () => {
    const { error } = await sb.rpc("save_review", { p_game: game, p_rating: Number($("reviewRating").value), p_body: $("reviewText").value.trim() });
    if (error) throw error;
    say(msg, _t("Отзыв сохранён."), "ok");
    loadReviews(game);
  });
});

/* Клип недели */
async function loadClipWeek(){
  const box = $("clipWeek"); if (!box || !sb || !session) return;
  const { data: d, error } = await sb.rpc("clip_board");
  if (error || !d) { box.replaceChildren(mk("p", "hint", error ? friendlyError(error) : "")); return; }
  const clips = d.clips || [];
  await fetchAuthors(clips.map(c => c.user_id));
  box.replaceChildren();
  if (d.last) {
    box.appendChild(mk("p", "", "🏆 " + _t("Победитель прошлой недели: ") + "@" + d.last.username + " · " + d.last.votes + " ♥"));
    if (d.owner && !d.last.awarded) box.appendChild(mkBtn(_t("Наградить: 500 монет"), "primary", async () => {
      const res = await sb.rpc("award_clip");
      if (res.error) return toast(friendlyError(res.error));
      toast(_t("Награда выдана.")); loadClipWeek();
    }));
  }
  if (!clips.length) return box.appendChild(mk("p", "hint", _t("На этой неделе клипов пока нет. Добавь видео в «Ленте» кнопкой 📎.")));
  const grid = mk("div", "clips-grid");
  clips.forEach(c => {
    const card = mk("div", "clip-card");
    const media = postMediaEl(c); if (media) card.appendChild(media);
    card.appendChild(mk("strong", "", authorName(c.user_id)));
    card.appendChild(mk("small", "", c.content));
    const label = (c.mine ? "♥ " : "♡ ") + c.votes;
    if (c.user_id === myId()) card.appendChild(mk("span", "rep-chip", label));
    else card.appendChild(mkBtn(label, c.mine ? "primary" : "", async () => {
      const res = await sb.rpc("vote_clip", { p_post: c.id });
      if (res.error) return toast(friendlyError(res.error));
      loadClipWeek();
    }));
    grid.appendChild(card);
  });
  box.appendChild(grid);
}
