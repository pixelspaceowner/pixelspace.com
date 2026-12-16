/* Обновление страницы не должно перекидывать в другой раздел (node tests/reload.js) */
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), http = require("http");
const root = path.join(__dirname, ".."), shots = process.argv[2];
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".png": "image/png" };
(async () => {
  const srv = http.createServer((q, r) => { let f = path.join(root, q.url.split("?")[0]); if (f.endsWith(path.sep)) f += "index.html"; fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { "content-type": types[path.extname(f)] || "" }); r.end(b); }); }).listen(0);
  const base = `http://127.0.0.1:${srv.address().port}/`, stub = fs.readFileSync(path.join(__dirname, "stub.js"), "utf8");
  const browser = await chromium.launch(); let fail = 0, pass = 0;
  // dm и server без выбранного собеседника/сервера открывают свой список
  const cases = ["profile", "archive", "friends", "reports", "appeals", "servers", "admin", "audit", "wallet", "bots", "feed", "market", "settings", "support", "shop", "lfg", "rewards", "groups", "games", "tournaments", "clips"].map(p => [p, p]).concat([["dm", "friends"], ["server", "servers"]]);
  for (const [vp, size] of [["pc", { width: 1366, height: 850 }], ["phone", { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport: size, serviceWorkers: "block" });
    await ctx.route(u => !u.href.startsWith(base), r => r.request().url().includes("supabase-js") ? r.fulfill({ contentType: "text/javascript", body: stub }) : r.abort());
    const page = await ctx.newPage(), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(base);
    for (const [from, to] of cases) {
      await page.evaluate(h => history.replaceState(null, "", "#" + h), from);
      await page.reload(); await page.waitForTimeout(700);
      const got = await page.evaluate(() => location.hash.slice(1));
      if (got === to) pass++; else { fail++; console.log("FAIL", vp, "#" + from, "->", "#" + got); }
      if (shots && ["wallet", "friends", "admin"].includes(from)) await page.screenshot({ path: `${shots}/${vp}-${from}.png` });
    }
    if (errors.length) { fail++; console.log("FAIL ошибки JS", errors.slice(0, 5)); }
    await ctx.close();
  }
  console.log(`${pass} PASS, ${fail} FAIL`);
  await browser.close(); srv.close(); process.exit(fail ? 1 : 0);
})();
