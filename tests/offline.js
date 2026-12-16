/* Офлайн: после первого захода сайт открывается без сети (node tests/offline.js) */
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), http = require("http");
const root = path.join(__dirname, "..");
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json" };
(async () => {
  const srv = http.createServer((q, r) => { let f = path.join(root, q.url.split("?")[0]); if (f.endsWith(path.sep)) f += "index.html"; fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { "content-type": types[path.extname(f)] || "" }); r.end(b); }); }).listen(0);
  const browser = await chromium.launch(), ctx = await browser.newContext();
  await ctx.addInitScript(() => localStorage.setItem("ps_lang", "pl"));
  const stub = fs.readFileSync(path.join(__dirname, "stub.js"), "utf8");
  await ctx.route(u => u.hostname !== "127.0.0.1", r => r.request().url().includes("supabase-js") ? r.fulfill({ contentType: "text/javascript", body: stub }) : r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  // сайт сам регистрирует sw.js только на https, в тесте — вручную
  await page.evaluate(async () => { await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready; }); await page.waitForTimeout(1500);
  srv.closeAllConnections(); srv.close();
  await page.reload(); await page.waitForTimeout(1500);
  const r = await page.evaluate(() => [typeof go, _t("Друзья"), getComputedStyle(document.body).backgroundColor, document.styleSheets.length]);
  console.log(r, errors);
  await browser.close();
  process.exit(r[0] === "function" && r[1] === "Znajomi" && !errors.length ? 0 : 1);
})();
