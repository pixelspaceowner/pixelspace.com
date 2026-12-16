/* Быстрые проверки без браузера: node tests/check.js */
const fs = require("fs"), path = require("path"), vm = require("vm");
const R = path.join(__dirname, ".."), read = f => fs.readFileSync(path.join(R, f), "utf8");
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const html = read("index.html"), sw = read("sw.js");
const assets = [...html.matchAll(/(?:href|src)="((?:css|js|i18n)\/[^"?]+)(\?v=\d+)?"/g)];
ok(assets.length > 0, "в index.html нет css/js");
for (const [, f, v] of assets) { ok(fs.existsSync(path.join(R, f)), "нет файла " + f); ok(sw.includes(`"./${f}${v || ""}"`), "нет в кэше sw.js: " + f); }
for (const d of ["js", "css", "i18n"]) for (const f of fs.readdirSync(path.join(R, d))) ok(assets.some(a => a[1] === `${d}/${f}`), "файл не подключён: " + d + "/" + f);
let all = "";
for (const [, f] of assets.filter(a => a[1].startsWith("js/"))) { const s = read(f); all += s; try { new vm.Script(s, { filename: f }); pass++; } catch (e) { ok(false, f + ": " + e.message); } }
try { new vm.Script(all); pass++; } catch (e) { ok(false, "общая область видимости: " + e.message); }
// единственное разрешённое место: постоянные SVG-значки в js/02-shell.js
ok((all.match(/\.innerHTML\s*=|insertAdjacentHTML/g) || []).length <= 1, "новый innerHTML");
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
const dup = ids.filter((x, i) => ids.indexOf(x) !== i && !["cg", "cr"].includes(x)); // cg, cr — градиенты внутри SVG
ok(!dup.length, "повторяющиеся id: " + dup);
const w = {}; w.window = w; vm.createContext(w); for (const l of ["pl", "en"]) vm.runInContext(read(`i18n/${l}.js`), w);
const { pl, en } = w.I18N;
for (const k in pl) ok(k in en, "нет в en: " + k);
for (const k in en) ok(k in pl, "нет в pl: " + k);
console.log(`${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
