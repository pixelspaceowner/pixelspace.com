const LANGS = ["ru","pl","en"];
function detectLang(){
  let saved = null;
  try { saved = typeof localStorage === "undefined" ? null : localStorage.getItem("ps_lang"); } catch (e) { saved = null; }
  if (LANGS.includes(saved)) return saved;
  return "en";
}
const LANG = detectLang();
const LOCALE = { ru: "ru-RU", pl: "pl-PL", en: "en-GB" }[LANG];
/* Словари лежат в i18n/pl.js и i18n/en.js и подключаются перед этим файлом. */
const DICT_NOW = LANG === "ru" ? null : (window.I18N && I18N[LANG]) || null;
function _t(str){ return DICT_NOW && Object.prototype.hasOwnProperty.call(DICT_NOW, str) ? DICT_NOW[str] : str; }
function noteT(n){
  const direct = _t(n);
  if (direct !== n) return direct;
  let m = n.match(/^Ник (\S+)$/);
  if (m) return _t("Ник ") + m[1];
  m = n.match(/^Продажа ника (\S+) \(комиссия (\d+)\)$/);
  if (m) return _t("Продажа ника ") + m[1] + " " + _t("(комиссия ") + m[2] + ")";
  return n;
}
function detailsT(d){
  const m = String(d).match(/^(\d+) монет(.*)$/);
  return m ? m[1] + " " + _t("монет") + m[2] : d;
}
function contextT(c){
  const direct = _t(c);
  if (direct !== c) return direct;
  const m = String(c).match(/^Сервер «(.*)» #(.*)$/);
  return m ? _t("Сервер «") + m[1] + _t("» #") + m[2] : c;
}
function setLang(l){
  if (!LANGS.includes(l)) return;
  try { localStorage.setItem("ps_lang", l); } catch (e) { /* без сохранения: язык вернётся при перезагрузке */ }
  if (typeof location !== "undefined") location.reload();
}
function translateStatic(){
  if (document.documentElement) document.documentElement.lang = LANG;
  if (!DICT_NOW || !document.createTreeWalker) return;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(n => {
    const p = n.parentNode && n.parentNode.nodeName;
    if (p === "SCRIPT" || p === "STYLE") return;
    const raw = n.nodeValue;
    if (!/[А-Яа-яЁё]/.test(raw)) return;
    const key = raw.split(/\s+/).filter(Boolean).join(" ");
    if (!Object.prototype.hasOwnProperty.call(DICT_NOW, key)) return;
    const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
    n.nodeValue = lead + DICT_NOW[key] + trail;
  });
  document.querySelectorAll("[placeholder],[aria-label],[title],[alt]").forEach(el => {
    ["placeholder","aria-label","title","alt"].forEach(a => {
      const v = el.getAttribute(a);
      if (!v || !/[А-Яа-яЁё]/.test(v)) return;
      const key = v.split(/\s+/).filter(Boolean).join(" ");
      if (Object.prototype.hasOwnProperty.call(DICT_NOW, key)) el.setAttribute(a, DICT_NOW[key]);
    });
  });
}
translateStatic();
const langSel = document.getElementById ? document.getElementById("langSel") : null;
if (langSel) { langSel.value = LANG; langSel.addEventListener("change", () => setLang(langSel.value)); }


"use strict";

