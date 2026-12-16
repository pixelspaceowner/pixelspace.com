/* Заглушка supabase-js для тестов: без сети, с фиксированными данными */
(function () {
  const ME = "00000000-0000-0000-0000-000000000001", PAL = "00000000-0000-0000-0000-000000000002";
  const T = "2026-12-01T12:00:00Z";
  const prof = (id, u) => ({ id, username: u, display_name: u, bio: "bio " + u, avatar_url: null, badge: null, premium_until: null, name_color: null, status: "online", playing: "Minecraft", games: [], frame: null, links: {}, banner: null, listening: null, created_at: T });
  const db = {
    profiles: [prof(ME, "Tester"), prof(PAL, "Buddy")],
    staff: [{ user_id: ME, role: "owner" }],
    messages: [{ id: 1, user_id: PAL, content: "привет всем", created_at: T, reply_to: null, edited_at: null }],
    servers: [{ id: 1, name: "Тестовый", description: "сервер", owner_id: ME, invite_code: "ABCD2345", is_public: true, created_at: T }],
    server_members: [{ server_id: 1, user_id: ME, role: "owner", servers: null }],
    channels: [{ id: 1, server_id: 1, name: "general", topic: "", position: 0, is_private: false }],
    posts: [{ id: 1, user_id: PAL, content: "первый пост", created_at: T }],
    wallets: [{ user_id: ME, balance: 1000 }],
  };
  db.server_members[0].servers = db.servers[0];
  const builder = table => {
    let rows = (db[table] || []).slice(), one = false, head = false;
    const p = new Proxy(function () {}, {
      get(_, k) {
        if (k === "then") return (ok, bad) => Promise.resolve({ data: head ? null : one ? rows[0] || null : rows, error: null, count: rows.length }).then(ok, bad);
        if (k === "catch") return f => p.then(x => x).catch(f);
        return (...a) => {
          if (k === "single" || k === "maybeSingle") one = true;
          if (k === "eq" && rows.some(r => a[0] in r)) rows = rows.filter(r => String(r[a[0]]) === String(a[1]));
          if (k === "select" && a[1] && a[1].head) head = true;
          return p;
        };
      },
    });
    return p;
  };
  const channel = () => { const c = { on: () => c, subscribe: f => { if (f) setTimeout(() => f("SUBSCRIBED"), 0); return c; }, send: async () => "ok", track: async () => "ok", untrack: async () => "ok", unsubscribe: async () => "ok", presenceState: () => ({}) }; return c; };
  const user = { id: ME, email: "test@example.com" };
  const session = () => (window.__PS_GUEST || localStorage.getItem("__guest") ? null : { user, access_token: "test", refresh_token: "test" });
  const ok = async (data = null) => ({ data, error: null });
  window.supabase = { createClient: () => ({
    from: builder,
    rpc: () => builder("__rpc"),
    channel, removeChannel: async () => "ok", getChannels: () => [],
    realtime: { setAuth: async () => {} },
    storage: { from: () => ({ upload: ok, remove: ok, list: () => ok([]), createSignedUrl: () => ok({ signedUrl: "data:," }), createSignedUrls: () => ok([]), getPublicUrl: () => ({ data: { publicUrl: "data:," } }) }) },
    functions: { invoke: ok },
    auth: {
      onAuthStateChange: cb => { setTimeout(() => cb("INITIAL_SESSION", session()), 0); return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: () => ok({ session: session() }), getUser: () => ok({ user: session() && user }),
      signOut: ok, signUp: ok, signInWithPassword: ok, updateUser: ok, resetPasswordForEmail: ok, refreshSession: ok,
      mfa: { listFactors: () => ok({ totp: [], all: [] }), getAuthenticatorAssuranceLevel: () => ok({ currentLevel: "aal2", nextLevel: "aal2" }), enroll: ok, challenge: ok, verify: ok, unenroll: ok, challengeAndVerify: ok },
    },
  }) };
})();
