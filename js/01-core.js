/* ---------- Настройки Supabase ----------
   Publishable key можно держать в коде сайта: его безопасность обеспечивает RLS в базе.
   Секретные ключи (secret / service_role) сюда класть НЕЛЬЗЯ. */
const SUPABASE_URL = "https://nmghjyckqjalhcvyzkeb.supabase.co";
const SUPABASE_KEY = "sb_publishable_v6G2oShc51_a9ggwARLI4Q_hZNUEgHX";
const AVATAR_BASE = SUPABASE_URL + "/storage/v1/object/public/avatars/";
const USERNAME_RE = /^[A-Za-z0-9_]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const pages = ["home","register","login","forgot","reset","profile","archive","friends","dm","reports","appeal","appeals","servers","server","admin","audit","wallet","bots","feed","market","settings","support","dev","shop","lfg","rewards","groups","games","tournaments","clips"];
const ADMIN_ROLES = ["owner","admin","moderator"];
const ADMIN_TABS = ["admin","reports","appeals","support","audit","archive"];
const REPORT_ROLES = ["owner","admin","moderator"]; // кто видит страницу жалоб; настоящая защита — RLS в базе
// Ссылка, на которую вернётся пользователь из письма (работает только на http/https)
const REDIRECT_URL = location.protocol.startsWith("http") ? location.origin + location.pathname : undefined;

let sb = null;          // клиент Supabase
let session = null;     // текущая сессия
let profile = null;     // строка из таблицы profiles
let profileState = "idle"; // idle | loading | ready | error
let staffRole = null;      // роль сотрудника (например, owner); настоящая защита — RLS в базе
// Обновили закрытую страницу: вход и роль ещё не загружены, show() временно уводит — вернёмся после загрузки
const STAFF_PAGES = ["archive","reports","appeals","admin","audit"];
const AUTH_PAGES = ["friends","dm","servers","server","wallet","bots","feed","market","shop","lfg","rewards","groups","games","tournaments","clips"];
let pendingPage = [...STAFF_PAGES, ...AUTH_PAGES].includes(location.hash.slice(1)) ? location.hash.slice(1) : null;

try { if (window.supabase) sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY); } catch (e) { sb = null; }
if (!sb) document.getElementById("fatal").classList.remove("hidden");

const $ = id => document.getElementById(id);
function say(el, text, kind){
  el.textContent = text || ""; el.className = "msg" + (text ? (kind === "ok" ? " ok" : " err") : "");
  if (el.id === "walMsg") { const m = document.getElementById("shopMsg"); if (m) { m.textContent = text || ""; m.className = el.className; } }
}

/* ---------- Понятные тексты ошибок ---------- */
function friendlyError(err){
  const m = String((err && err.message) || "").toLowerCase();
  const code = String((err && (err.code || err.error_code)) || "");
  if (m.includes("invalid login credentials")) return _t("Неверная почта или пароль.");
  if (m.includes("email not confirmed")) return _t("Сначала подтверди почту: перейди по ссылке из письма.");
  if (m.includes("already registered") || code === "user_already_exists") return _t("Эта почта уже зарегистрирована.");
  if (m.includes("database error saving new user")) return _t("Не удалось создать аккаунт. Имя может быть занято, регистрация с этой почтой ограничена или временно закрыта.");
  if (m.includes("too_many_lfg")) return _t("У тебя уже 3 активных объявления. Закрой одно.");
  if (m.includes("too_fast_lfg")) return _t("Слишком много объявлений за час. Подожди немного.");
  if (m.includes("event_in_past")) return _t("Время события уже прошло.");
  if (m.includes("too_many_events")) return _t("На сервере уже 20 будущих событий.");
  if (m.includes("too_many_polls")) return _t("Слишком много опросов за час. Подожди немного.");
  if (m.includes("bad_poll_option")) return _t("Вариант опроса: от 1 до 40 символов.");
  if (m.includes("feature_off")) return _t("Эта функция временно выключена.");
  if (m.includes("lfg_full")) return _t("В лобби уже нет мест.");
  if (m.includes("lfg_closed")) return _t("Это объявление уже закрыто.");
  if (m.includes("not_teammates")) return _t("Оценить можно того, с кем был в одном лобби (через 10 минут после вступления).");
  if (m.includes("raffle_empty")) return _t("Копилка пока пуста.");
  if (m.includes("raffle_nobody")) return _t("В розыгрыше пока никто не участвует.");
  if (m.includes("raffle_owner")) return _t("Владелец не участвует в розыгрыше.");
  if (m.includes("clip_old")) return _t("Голосовать можно только за клипы этой недели.");
  if (m.includes("clip_own")) return _t("За свой клип голосовать нельзя.");
  if (m.includes("no_winner")) return _t("На прошлой неделе голосов не было.");
  if (m.includes("already_awarded")) return _t("Награда за эту неделю уже выдана.");
  if (m.includes("games_limit")) return _t("В библиотеке может быть до 30 игр.");
  if (m.includes("game_played")) return _t("Сегодня уже играл. Приходи завтра!");
  if (m.includes("quest_not_done")) return _t("Задание ещё не выполнено.");
  if (m.includes("quest_claimed")) return _t("Награда уже получена.");
  if (m.includes("mfa_required")) return _t("Сначала введи код 2FA.");
  if (m.includes("not_owner")) return _t("Это может сделать только владелец сервера.");
  if (m.includes("server_muted")) return _t("Тебя замьютили на этом сервере. Подожди, пока мут закончится.");
  { const sm = m.match(/slowmode_(\d+)/); if (sm) return _t("Медленный режим: можно писать раз в ") + sm[1] + " " + _t("с") + "."; }
  if (m.includes("links_blocked")) return _t("Ссылки на этом сервере запрещены.");
  if (m.includes("links_new_account")) return _t("Новые аккаунты не могут отправлять ссылки первые 24 часа.");
  if (m.includes("new_account_slow")) return _t("Новые аккаунты пишут не чаще раза в несколько секунд. Подожди немного.");
  if (m.includes("not_admin")) return _t("Это может сделать только админ сервера.");
  if (m.includes("too_many_roles")) return _t("На сервере может быть до 15 ролей.");
  if (m.includes("too_many_emojis")) return _t("На сервере может быть до 30 эмодзи.");
  if (m.includes("bad_role")) return _t("Такой роли нет на этом сервере.");
  if (m.includes("too_many_groups")) return _t("Можно создать до 10 групп.");
  if (m.includes("group_size")) return _t("В группе от 3 до 10 человек (ты + 2–9 друзей).");
  if (m.includes("group_not_friend")) return _t("В группу можно добавить только друзей.");
  if (m.includes("too_many_saved")) return _t("В избранном до 200 сообщений. Убери старые.");
  if (m.includes("bad_media")) return _t("Файл не подошёл. Попробуй другой.");
  if (m.includes("bad_links")) return _t("Ник: до 40 символов — буквы, цифры, _ . # @ - и пробел.");
  if (m.includes("too_many_tournaments")) return _t("Можно вести до 3 турниров одновременно.");
  if (m.includes("tourn_full")) return _t("Все места в турнире заняты.");
  if (m.includes("tourn_closed")) return _t("Регистрация уже закрыта.");
  if (m.includes("tourn_few")) return _t("Нужно хотя бы 2 участника.");
  if (m.includes("tourn_not_found")) return _t("Турнир не найден.");
  if (m.includes("match_locked")) return _t("Следующий матч уже сыгран — изменить нельзя.");
  if (m.includes("match_not_ready")) return _t("В матче ещё нет двух соперников.");
  if (m.includes("pass_locked")) return _t("Этот уровень пропуска ещё не открыт.");
  if (m.includes("no_season")) return _t("Сейчас нет активного сезона.");
  if (m.includes("too_many_gifts")) return _t("Не больше 10 подарков в день.");
  if (m.includes("gift_owned")) return _t("У друга уже есть этот предмет.");
  if (m.includes("not_your_turn")) return _t("Сейчас не твой ход.");
  if (m.includes("too_many_games")) return _t("Слишком много игр за час.");
  if (m.includes("quiz_too_fast")) return _t("Подожди 20 секунд перед новым вопросом.");
  if (m.includes("quiz_closed")) return _t("Время на ответ вышло.");
  if (m.includes("duplicate key") && m.includes("quiz_answers")) return _t("Ты уже ответил(а).");
  if (m.includes("rules_not_accepted")) return _t("Сначала прими правила сервера.");
  if (m.includes("not_member")) return _t("Ты не участник этого сервера.");
  if (m.includes("too_many_servers")) return _t("Можно владеть не более чем 5 серверами.");
  if (m.includes("too_many_memberships")) return _t("Ты уже состоишь в максимальном числе серверов (20, с Premium — 40). Выйди из какого-нибудь.");
  if (m.includes("server_full")) return _t("Сервер заполнен (обычный — 100 участников, у владельца с Premium — 500).");
  if (m.includes("too_many_channels")) return _t("На сервере уже 10 каналов.");
  if (m.includes("last_channel")) return _t("Последний канал удалить нельзя.");
  if (m.includes("bad_invite")) return _t("Код приглашения не найден. Проверь его или попроси новый.");
  if (m.includes("bad_channel")) return _t("Этого канала больше нет.");
  if (m.includes("member_forbidden")) return _t("Эту роль нельзя изменить.");
  if (m.includes("channels_server_id_name_key")) return _t("Канал с таким названием уже есть.");
  if (m.includes("servers_invite_code_idx")) return _t("Этот код уже занят. Попробуй ещё раз.");
  if (m.includes("channels_name_check")) return _t("Название канала: 2–24 символа, маленькие латинские буквы, цифры и дефис.");
  if (m.includes("channels_topic_check")) return _t("Тема канала — до 100 символов.");
  if (m.includes("servers_name_check")) return _t("Название сервера — от 3 до 32 символов.");
  if (m.includes("servers_description_check")) return _t("Описание сервера — до 120 символов.");
  if (m.includes("muted or banned cannot")) return _t("Модерация ограничила тебе отправку сообщений.");
  if (m.includes("banned cannot")) return _t("Твой аккаунт ограничен модерацией.");
  if (code === "user_banned" || m.includes("user is banned")) return _t("Аккаунт заблокирован модерацией.");
  if (m.includes("appeal_not_allowed")) return _t("Апелляцию можно подать только на действующий мут или бан. Проверь username.");
  if (m.includes("appeal_exists")) return _t("У тебя уже есть апелляция на рассмотрении.");
  if (m.includes("appeal_too_soon")) return _t("Апелляцию на это наказание уже подавали сегодня. Попробуй через сутки.");
  if (m.includes("appeal_forbidden")) return _t("Это решение могут принять только владелец и админы.");
  if (m.includes("appeal_bad")) return _t("Проверь данные: апелляция — от 20 до 1000 символов, ответ игроку — от 3 до 500.");
  if (m.includes("sanction_active")) return _t("Пока действует мут или бан, удалить аккаунт нельзя.");
  if (m.includes("sanction_forbidden")) return _t("Твоя роль не позволяет это действие.");
  if (m.includes("sanction_target_staff")) return _t("Нельзя наказать сотрудника.");
  if (m.includes("sanction_bad")) return _t("Проверь причину и срок наказания.");
  if (m.includes("too_many_reports")) return _t("Ты отправил слишком много жалоб за сутки. Попробуй завтра.");
  if (m.includes("bad_report")) return _t("Не удалось отправить жалобу: сообщение или пользователь не найден.");
  if (m.includes("reports_not_self")) return _t("Нельзя пожаловаться на самого себя.");
  if (m.includes("reports_unique_item")) return _t("Ты уже отправлял жалобу на это сообщение.");
  if (m.includes("reports_unique_user_open")) return _t("Твоя жалоба на этого пользователя уже рассматривается.");
  if (m.includes("reports_details_check")) return _t("Описание — не длиннее 300 символов.");
  if (m.includes("bad_reply")) return _t("Сообщение, на которое ты отвечаешь, не найдено.");
  if (m.includes("admin_forbidden")) return _t("Это действие доступно только владельцу или админам.");
  if (m.includes("admin_bad_role")) return _t("Такой роли нет.");
  if (m.includes("admin_no_user")) return _t("Игрок с таким username не найден.");
  if (m.includes("admin_owner_locked")) return _t("Роль владельца изменить нельзя.");
  if (m.includes("too_many_posts")) return _t("Не больше 30 постов за сутки. Попробуй завтра.");
  if (m.includes("posts_content_check") || m.includes("post_comments_content_check")) return _t("Текст не должен быть пустым: пост — до 500 символов, комментарий — до 300.");
  if (m.includes("market_bad_price")) return _t("Цена — целое число от 50 до 100000.");
  if (m.includes("market_already_listed")) return _t("Твой ник уже выставлен на продажу.");
  if (m.includes("market_name_hold")) return _t("Этот ник недавно менялся: выставить его можно через 7 дней после смены.");
  if (m.includes("market_staff")) return _t("Сотрудники платформы не продают ники.");
  if (m.includes("market_self")) return _t("Свой ник покупать не нужно.");
  if (m.includes("market_gone")) return _t("Лот уже недоступен: его купили, сняли или ник сменился.");
  if (m.includes("username_listings_active_name_uq")) return _t("Такой ник уже в продаже.");
  if (m.includes("premium_required")) return _t("Цвет ника доступен только с активным Premium.");
  if (m.includes("profiles_name_color_chk")) return _t("Неверный цвет.");
  if (m.includes("server_banned")) return _t("Тебя заблокировали на этом сервере.");
  if (m.includes("ban_forbidden")) return _t("Твоя роль на сервере не позволяет это действие.");
  if (m.includes("transfer_forbidden")) return _t("Передать сервер может только его владелец.");
  if (m.includes("transfer_bad_target")) return _t("Новым владельцем может стать только другой участник сервера.");
  if (m.includes("bot_bad_name") || m.includes("bots_name_chk")) return _t("Имя бота: 3–24 символа, латиница, цифры и _.");
  if (m.includes("bot_name_taken") || m.includes("bots_name_uq")) return _t("Бот с таким именем уже есть.");
  if (m.includes("bot_bad_description") || m.includes("bots_desc_chk")) return _t("Описание бота — до 200 символов.");
  if (m.includes("too_many_bots")) return _t("На этом сервере уже 10 ботов.");
  if (m.includes("too_many_commands")) return _t("У бота уже 20 команд.");
  if (m.includes("bot_commands_name_chk")) return _t("Команда: 1–20 символов, маленькие латинские буквы, цифры и _.");
  if (m.includes("bot_commands_resp_chk")) return _t("Ответ команды — от 1 до 300 символов.");
  if (m.includes("bot_commands_bot_id_name_key")) return _t("Такая команда у бота уже есть.");
  if (m.includes("bot_not_found")) return _t("Бот с таким именем не найден.");
  if (m.includes("bot_forbidden")) return _t("Эти действия доступны владельцу или админу сервера.");
  if (m.includes("too_many_tickets")) return _t("У тебя уже 5 открытых обращений. Дождись ответа.");
  if (m.includes("support_tickets_subject_check") || m.includes("support_tickets_message_check") || m.includes("ticket_bad")) return _t("Проверь данные обращения: тема 3–80 символов, описание 10–2000.");
  if (m.includes("ticket_not_found")) return _t("Обращение не найдено.");
  if (m.includes("daily_wait")) return _t("Награда уже получена. Приходи позже.");
  if (m.includes("coins_bad_amount")) return _t("Сумма указана неверно.");
  if (m.includes("coins_no_user")) return _t("Игрок с таким username не найден.");
  if (m.includes("coins_self")) return _t("Нельзя переводить монеты самому себе.");
  if (m.includes("coins_blocked")) return _t("Перевод невозможен: один из вас заблокировал другого.");

  if (m.includes("coins_not_enough")) return _t("Не хватает монет.");
  if (m.includes("shop_owned")) return _t("Этот значок у тебя уже есть.");
  if (m.includes("shop_not_owned")) return _t("Сначала купи этот значок.");
  if (m.includes("shop_no_item")) return _t("Такого товара нет.");
  if (m.includes("owner_cannot_delete")) return _t("Владелец не может удалить свой аккаунт.");
  if (m.includes("not_signed_in")) return _t("Сначала войди в аккаунт.");
  if (m.includes("row-level security") && m.includes("friendships")) return _t("Этот пользователь не принимает заявки в друзья.");
  if (m.includes("friendships_pair_key")) return _t("Заявка уже отправлена, или вы уже друзья.");
  if (code === "42501" || m.includes("row-level security")) return _t("Это действие сейчас недоступно.");
  if (code === "23505" || m.includes("duplicate key")) return _t("Это имя уже занято.");
  if (m.includes("too_fast")) return _t("Не так быстро! Подожди секунду.");
  if (m.includes("messages_content_len") || m.includes("dm_content_len")) return _t("Сообщение должно быть от 1 до 500 символов.");
  if (code === "23514" || m.includes("violates check constraint")) return _t("Проверь данные: username — 3–24 символа (латиница, цифры, _), имя — до 32, о себе — до 160.");
  if (m.includes("password should be") || code === "weak_password") return _t("Пароль слишком простой. Используй минимум 8 символов.");
  if (m.includes("auth session missing")) return _t("Ссылка устарела. Запроси письмо для сброса пароля заново.");
  if (m.includes("same password") || code === "same_password") return _t("Новый пароль должен отличаться от старого.");
  if (m.includes("rate limit") || code === "over_email_send_rate_limit" || code === "over_request_rate_limit") return _t("Слишком много попыток. Подожди немного и повтори.");
  if (m.includes("failed to fetch") || m.includes("network")) return _t("Нет связи с сервером. Проверь интернет.");
  return _t("Что-то пошло не так. Попробуй ещё раз.");
}

/* ---------- Запуск действия формы с защитой от двойного нажатия ---------- */
async function run(form, msgEl, fn){
  const btn = form.querySelector("button[type=submit]");
  if (btn.disabled) return;
  if (!sb) { say(msgEl, _t("Не удалось загрузить Supabase. Обнови страницу.")); return; }
  btn.disabled = true; say(msgEl, "");
  try { await fn(); } catch (err) { say(msgEl, friendlyError(err)); }
  finally { btn.disabled = false; }
}

/* ---------- Навигация через hash ---------- */
function currentPage(){ const h = location.hash.slice(1); return pages.includes(h) ? h : "home"; }
function show(id){
  const navId = id;
  if (id === "chat") id = "home";
  if (!pages.includes(id)) id = "home";
  if (session && ["login","register","forgot"].includes(id)) { id = "profile"; history.replaceState(null, "", "#profile"); }
  if (id === "archive" && staffRole !== "owner") { id = "home"; history.replaceState(null, "", "#home"); }
  if (id === "reports" && !REPORT_ROLES.includes(staffRole)) { id = "home"; history.replaceState(null, "", "#home"); }
  if (id === "appeals" && !REPORT_ROLES.includes(staffRole)) { id = "home"; history.replaceState(null, "", "#home"); }
  if (id === "admin" && !ADMIN_ROLES.includes(staffRole)) { id = "home"; history.replaceState(null, "", "#home"); }
  if (id === "audit" && !["owner","admin"].includes(staffRole)) { id = "home"; history.replaceState(null, "", "#home"); }
  if (!session && AUTH_PAGES.includes(id)) { id = "login"; history.replaceState(null, "", "#login"); }
  if (id === "dm" && !dmPeer) { id = "friends"; history.replaceState(null, "", "#friends"); }
  if (id === "server" && !curServer) { id = "servers"; history.replaceState(null, "", "#servers"); }
  pages.forEach(p => $(p).classList.toggle("active", p === id));
  $("adminpage").classList.toggle("active", ADMIN_TABS.includes(id));
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.go === id));
  document.querySelectorAll("nav button[data-page]").forEach(b => {
    const active = b.dataset.page === (navId === "chat" ? "chat" : id) || (b.dataset.page === "admin" && ADMIN_TABS.includes(id));
    b.classList.toggle("active", active);
    if (active) b.setAttribute("aria-current","page"); else b.removeAttribute("aria-current");
  });
  if (id === "profile") renderProfile();
  if (id === "home" && session) { renderChatArea(true); renderOnlineList(); loadDashboard(); }
  if (id === "archive") { loadArchive(); loadServerArchive(); loadEditArchive(); }
  if (id === "reports") loadReports();
  if ((id === "home" && session) || id === "dm") loadMySanctions();
  if (id === "appeals") loadAppeals();
  if (id === "support") loadSupport();
  if (id === "admin") loadAdmin();
  if (id === "audit") loadAudit();
  if (id === "settings") loadSettingsPage();
  if (id === "wallet" || id === "shop") loadWallet();
  if (id === "market") loadMarket();
  if (id === "feed") loadFeed();
  if (id === "lfg") { initLfg(); loadLfg(); }
  if (id === "games") { initGamesPage(); loadGames(); }
  if (id === "tournaments") { initTourns(); loadTourns(); }
  if (id === "clips") { initClips(); loadClipWeek(); }
  if (id === "profile") { initProfileClips(); }
  if (id === "groups") { initGroups(); loadGroups(); loadSaved(); loadFriends().then(renderGroupFriendPicker).catch(() => {}); }
  if (id === "servers") { initCatalog(); loadCatalog(); }
  if (id === "rewards") { initRewards(); loadRewards(); loadPot(); }
  if (id === "bots") { initBotCatalog(); loadBots().then(loadBotCatalog); }
  if (id === "appeal" && profile) $("appealUsername").value = profile.username;
  if (id === "friends") loadFriends();
  if (id === "servers") loadServers();
  if (id === "server") { loadServerData(); if (curServer) markServerRead(curServer.id); }
  renderRail();
  if (id === "dm") renderDm();
  if (navId === "chat" && session && typeof document.querySelector === "function") { const cc = document.querySelector(".chat-card"); if (cc && cc.scrollIntoView) cc.scrollIntoView({ behavior: "smooth", block: "start" }); }
  else window.scrollTo({top:0, behavior:"smooth"});
}
function go(id){ if (location.hash === "#" + id) show(id); else location.hash = id; }
window.addEventListener("hashchange", () => show(currentPage()));
document.querySelectorAll("nav button[data-page]").forEach(b => b.addEventListener("click", () => go(b.dataset.page)));

function updateNav(){
  $("topbar").classList.toggle("hidden", !session);
  if (session) { refreshTopBal(); refreshPending(); } else { pendingIn = 0; updateUnread(); }
  const prem = !!(session && profile && premiumActive(profile));
  $("promoCard").classList.toggle("hidden", prem);
  $("navPromo").classList.toggle("hidden", !session || prem);
  document.querySelectorAll("[data-auth]").forEach(el => {
    const hide = (el.dataset.auth === "in" && !session) || (el.dataset.auth === "out" && !!session);
    el.classList.toggle("hidden", hide);
  });
  document.querySelectorAll("[data-staff]").forEach(el => {
    el.classList.toggle("hidden", !(session && staffRole && el.dataset.staff.split(",").includes(staffRole)));
  });
  const up = $("userPanel");
  if (up) {
    up.classList.toggle("hidden", !(session && profile));
    if (session && profile) {
      const nm = profile.display_name || profile.username;
      $("upName").textContent = ownDecor($("upName"), nm);
      $("upAv").textContent = nm.charAt(0).toUpperCase();
      const role = { owner: _t("владелец"), admin: _t("админ"), moderator: _t("модератор") }[staffRole];
      $("upSub").textContent = (ST_LABEL()[(profile && profile.status) || "online"]) + (profile && profile.playing ? " · 🎮 " + profile.playing : (role ? " · " + role : ""));
      setAvatarBg($("upAv"), profile.avatar_url);
    }
  }
}

/* ---------- Настройки (V18.3) ---------- */
const PREF_KEY = "ps_prefs";
const PREF_DEFAULT = { font: "normal", compact: false, calm: false, sound: false, theme: "night", notify: false, v47: true, dock: ["feed","friends","servers","rewards"] };
/* Нижнее меню на телефоне: 4 кнопки на выбор вокруг профиля */
const DOCK_IDS = ["feed","friends","servers","rewards","chat","groups","lfg","games","tournaments","clips","shop","wallet","home","settings"];
function dockList(){
  const d = prefs.dock;
  return Array.isArray(d) && d.length === 4 && new Set(d).size === 4 && d.every(x => DOCK_IDS.includes(x)) ? d : PREF_DEFAULT.dock;
}
function setDock(i, id){
  const d = dockList().slice(), j = d.indexOf(id);
  if (j >= 0) d[j] = d[i];
  d[i] = id; prefs.dock = d; savePrefs(); applyDock();
}
function applyDock(){
  const d = dockList(), label = id => { const s = document.querySelector('header nav button[data-page="' + id + '"] .nl'); return s ? s.textContent : id; };
  DOCK_IDS.forEach(id => {
    const b = document.querySelector('header nav button[data-page="' + id + '"]');
    if (!b || !b.classList) return;
    const i = d.indexOf(id);
    b.classList.toggle("dock", i >= 0);
    if (i >= 0) b.setAttribute("data-dock", String(i + 1)); else b.removeAttribute("data-dock");
  });
  document.querySelectorAll("select.dock-sel").forEach((sel, i) => {
    sel.replaceChildren(...DOCK_IDS.map(id => { const o = document.createElement("option"); o.value = id; o.textContent = label(id); return o; }));
    sel.value = d[i];
  });
}
let prefs = Object.assign({}, PREF_DEFAULT);
let mySettings = { show_online: true, allow_friend_requests: true };
function loadPrefs(){
  try { prefs = Object.assign({}, PREF_DEFAULT, JSON.parse(localStorage.getItem(PREF_KEY) || "{}")); }
  catch (e) { prefs = Object.assign({}, PREF_DEFAULT); }
  if (!["small","normal","large"].includes(prefs.font)) prefs.font = "normal";
  let old = null; try { old = JSON.parse(localStorage.getItem(PREF_KEY) || "null"); } catch (e) {}
  if (old && !old.v47 && prefs.theme === "violet") prefs.theme = "night";
  if (!["night","dark","violet","light"].includes(prefs.theme)) prefs.theme = "night";
}
function savePrefs(){ try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) {} }
function applyPrefs(){
  try { applyDock(); } catch (e) {}
  try { if (typeof applyAccent === "function") applyAccent(); } catch (e) {}
  const b = document.body;
  if (!b || !b.classList) return;
  b.classList.toggle("pref-small", prefs.font === "small");
  b.classList.toggle("pref-large", prefs.font === "large");
  b.classList.toggle("pref-compact", !!prefs.compact);
  b.classList.toggle("pref-calm", !!prefs.calm);
  if (document.documentElement && document.documentElement.dataset) document.documentElement.dataset.theme = prefs.theme;
}
let audioCtx = null;
function beep(){
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = audioCtx || new AC();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = "sine"; o.frequency.value = 880; g.gain.value = 0.06;
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + 0.12);
  } catch (e) {}
}
function notifySound(){ if (prefs.sound) beep(); }
async function loadMySettings(){
  mySettings = { show_online: true, allow_friend_requests: true };
  if (!sb || !session) return;
  try {
    const { data } = await sb.from("user_settings").select("show_online,allow_friend_requests").maybeSingle();
    if (data) mySettings = { show_online: data.show_online !== false, allow_friend_requests: data.allow_friend_requests !== false };
  } catch (e) {}
}
function loadSettingsPage(){
  markSettingsCards();
  $("langSel").value = LANG;
  $("prefFont").value = prefs.font;
  $("prefCompact").checked = !!prefs.compact;
  $("prefCalm").checked = !!prefs.calm;
  $("prefSound").checked = !!prefs.sound;
  $("setPrivacy").classList.toggle("hidden", !session);
  if (session) {
    $("setShowOnline").checked = mySettings.show_online;
    $("setAllowReq").checked = mySettings.allow_friend_requests;
    $("setEmail").placeholder = session.user && session.user.email ? session.user.email : "";
    loadMyTickets();
    $("supPremNote").classList.toggle("hidden", !premiumActive(profile));
    loadMySettings().then(() => {
      if (!$("settings").classList.contains("active")) return;
      $("setShowOnline").checked = mySettings.show_online;
      $("setAllowReq").checked = mySettings.allow_friend_requests;
    });
  }
}
function setupSettings(){
  document.querySelectorAll("select.dock-sel").forEach((sel, i) => sel.addEventListener("change", () => setDock(i, sel.value)));
  $("dockReset").addEventListener("click", () => { prefs.dock = PREF_DEFAULT.dock.slice(); savePrefs(); applyDock(); });
  window.addEventListener("hashchange", applyDock);
  $("prefFont").addEventListener("change", () => { prefs.font = $("prefFont").value; savePrefs(); applyPrefs(); });
  $("prefCompact").addEventListener("change", () => { prefs.compact = $("prefCompact").checked; savePrefs(); applyPrefs(); });
  $("prefCalm").addEventListener("change", () => { prefs.calm = $("prefCalm").checked; savePrefs(); applyPrefs(); });
  $("prefSound").addEventListener("change", () => { prefs.sound = $("prefSound").checked; savePrefs(); if (prefs.sound) beep(); });
  $("setToFriends").addEventListener("click", () => go("friends"));
  $("privacyForm").addEventListener("submit", e => {
    e.preventDefault();
    run($("privacyForm"), $("privacyMsg"), async () => {
      const showOnline = $("setShowOnline").checked, allow = $("setAllowReq").checked;
      const { error } = await sb.rpc("save_settings", { p_show_online: showOnline, p_allow_requests: allow });
      if (error) throw error;
      const changed = mySettings.show_online !== showOnline;
      mySettings = { show_online: showOnline, allow_friend_requests: allow };
      if (changed) { stopPresence(); startPresence(); }
      say($("privacyMsg"), _t("Настройки приватности сохранены."), "ok");
    });
  });
  $("emailForm").addEventListener("submit", e => {
    e.preventDefault();
    run($("emailForm"), $("emailMsg"), async () => {
      const em = $("setEmail").value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { say($("emailMsg"), _t("Введи корректную почту.")); return; }
      const { error } = await sb.auth.updateUser({ email: em }, REDIRECT_URL ? { emailRedirectTo: REDIRECT_URL } : undefined);
      if (error) throw error;
      $("setEmail").value = "";
      say($("emailMsg"), _t("Мы отправили письма на старую и новую почту. Перейди по ссылкам, чтобы подтвердить смену."), "ok");
    });
  });
  $("passForm").addEventListener("submit", e => {
    e.preventDefault();
    run($("passForm"), $("passMsg"), async () => {
      const p1 = $("setPass").value, p2 = $("setPass2").value;
      if (p1.length < 8) { say($("passMsg"), _t("Пароль — минимум 8 символов.")); return; }
      if (p1 !== p2) { say($("passMsg"), _t("Пароли не совпадают.")); return; }
      const { error } = await sb.auth.updateUser({ password: p1 });
      if (error) throw error;
      $("setPass").value = ""; $("setPass2").value = "";
      say($("passMsg"), _t("Пароль изменён."), "ok");
    });
  });
  $("setSignOutAll").addEventListener("click", async () => {
    if (!sb) return;
    if (!confirm(_t("Выйти на всех устройствах, включая это?"))) return;
    logoutTarget = "login";
    const { error } = await sb.auth.signOut({ scope: "global" });
    if (error) { logoutTarget = null; say($("accMsg"), friendlyError(error)); }
  });
  $("setExport").addEventListener("click", exportMyData);
}
async function exportMyData(){
  if (!sb || !session) return;
  const btn = $("setExport");
  if (btn.disabled) return;
  btn.disabled = true; say($("accMsg"), _t("Собираю данные…"), "ok");
  try {
    const me = myId();
    const q = async (table, cols, col, lim) => {
      let r = sb.from(table).select(cols).order("created_at", { ascending: false }).limit(lim || 1000);
      if (col) r = r.eq(col, me);
      const { data, error } = await r;
      if (error) throw error;
      return data || [];
    };
    const out = {
      exported_at: new Date().toISOString(),
      account: { id: me, email: session.user.email || null },
      profile: profile ? { username: profile.username, display_name: profile.display_name, bio: profile.bio } : null,
      settings: mySettings,
      chat_messages: await q("messages", "id,content,created_at,edited_at", "user_id"),
      server_messages: await q("server_messages", "id,server_id,channel_id,content,created_at", "user_id"),
      direct_messages: await q("direct_messages", "id,sender,recipient,content,created_at", null),
      posts: await q("posts", "id,content,created_at", "user_id"),
      comments: await q("post_comments", "id,post_id,content,created_at", "user_id"),
      coin_transactions: await q("coin_transactions", "id,kind,amount,note,created_at", "user_id")
    };
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "pixelspace-my-data.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    say($("accMsg"), _t("Файл с данными скачан."), "ok");
  } catch (err) { say($("accMsg"), friendlyError(err)); }
  finally { btn.disabled = false; }
}
