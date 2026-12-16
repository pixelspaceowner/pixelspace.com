/* Снимки всех страниц (компьютер и телефон, гость и владелец):
   скриншот + вычисленные стили всех элементов + ошибки JS.
   node tests/snapshot.js <папка_сайта> <папка_результата> [задержка_js_мс] */
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), http = require("http");
const root = path.resolve(process.argv[2] || "."), out = path.resolve(process.argv[3] || "/tmp/snap"), delay = +process.argv[4] || 0;
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json" };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = http.createServer((q, r) => {
    let f = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (f.endsWith(path.sep)) f += "index.html";
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); setTimeout(() => r.end(b), f.endsWith(".js") ? delay : 0); });
  }).listen(0);
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  const stub = fs.readFileSync(path.join(__dirname, "stub.js"), "utf8");
  const errors = [];
  await Promise.all([["pc", { width: 1366, height: 850 }], ["phone", { width: 390, height: 844 }]].flatMap(v => ["guest", "owner"].map(async who => {
    const [vp, size] = v;
    const ctx = await browser.newContext({ viewport: size, serviceWorkers: "block", isMobile: vp === "phone", hasTouch: vp === "phone", locale: "ru-RU", timezoneId: "Europe/Warsaw" });
    await ctx.route(u => !u.href.startsWith(base), r => r.request().url().includes("supabase-js") ? r.fulfill({ contentType: "text/javascript", body: stub }) : r.abort());
    await ctx.addInitScript(([g, lang]) => { if (lang) localStorage.setItem("ps_lang", lang); window.__PS_GUEST = g; let s = 1; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; }, [who === "guest", process.env.PS_LANG || ""]);
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    page.on("pageerror", e => errors.push(`${vp}/${who} ${page.url().split("#")[1] || ""}: ${e.message}`));
    await page.goto(base); await page.waitForTimeout(3000);
    const pages = await page.evaluate(() => pages);
    for (const id of pages) {
      await page.evaluate(i => go(i), id); await page.waitForTimeout(350);
      await page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}" });
      const name = `${vp}-${who}-${id}`;
      await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
      const styles = await page.evaluate(() => [...document.body.querySelectorAll("*")].filter(e => !["SCRIPT", "STYLE"].includes(e.tagName)).map((e, i) => ["", "::before", "::after"].map(ps => { const c = getComputedStyle(e, ps || null); if (ps && c.content === "none") return ""; let h = 0; const t = [...c].sort().map(p => p + ":" + c.getPropertyValue(p)).join(";").split(location.origin).join("BASE"); for (let k = 0; k < t.length; k++) h = (h * 31 + t.charCodeAt(k)) | 0; return `${i} ${e.tagName}#${e.id}.${e.getAttribute("class")}${ps} ${h}`; }).filter(Boolean).join("\n")).join("\n"));
      fs.writeFileSync(`${out}/${name}.css.txt`, styles);
      const dom = await page.evaluate(() => { const b = document.body.cloneNode(true); b.querySelectorAll("script").forEach(x => x.remove()); return b.innerHTML.replace(/>/g, ">\n").split(location.origin).join("BASE").replace(/\n\s*(?=\n)/g, ""); });
      fs.writeFileSync(`${out}/${name}.dom.txt`, dom);
    }
    await ctx.close();
  })));
  fs.writeFileSync(`${out}/errors.txt`, errors.join("\n"));
  console.log("снимков:", fs.readdirSync(out).filter(f => f.endsWith(".png")).length, "ошибок JS:", errors.length);
  console.log([...new Set(errors)].slice(0, 20).join("\n"));
  await browser.close(); srv.close();
})();
