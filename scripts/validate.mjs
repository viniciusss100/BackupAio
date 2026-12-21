#!/usr/bin/env node
// Valida as configurações deste backup: JSON, regex, CSS e duplicados.
// Uso: node scripts/validate.mjs   (sem dependências; Node >= 18)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const root = new URL("..", import.meta.url).pathname;
let errors = 0, jsonCount = 0, regexCount = 0;
const fail = (where, msg) => { errors++; console.error(`ERRO ${where}: ${msg}`); };

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === ".git" || e.name === "node_modules") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

// (?i) é sintaxe RE2/Go usada pelo Nuvio/StreamNZB; no JS vira a flag i.
function checkRegex(src, flags, where) {
  regexCount++;
  let f = flags || "";
  if (src.startsWith("(?i)")) { src = src.slice(4); if (!f.includes("i")) f += "i"; }
  try { new RegExp(src, f); } catch (e) { fail(where, `regex inválida: ${e.message}`); }
}
function checkPattern(value, where) {
  const m = value.match(/^\/(.*)\/([a-z]*)$/s);
  if (m) checkRegex(m[1], m[2], where); else checkRegex(value, "", where);
}
function scan(node, where) {
  if (Array.isArray(node)) {
    const strs = node.filter((x) => typeof x === "string").map((x) => x.toLowerCase());
    const dup = strs.filter((x, i) => strs.indexOf(x) !== i);
    if (dup.length) fail(where, `valores duplicados: ${[...new Set(dup)].join(", ")}`);
    node.forEach((x, i) => scan(x, `${where}[${i}]`));
  } else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if ((k === "pattern" || k === "query") && typeof v === "string") checkPattern(v, `${where}.${k}`);
      else if (k === "expression" && typeof v === "string") {
        if (/\bmerge\s+\w+\(/.test(v)) fail(`${where}.expression`, "merge sem parêntese: use merge(...)");
        const open = (v.match(/\(/g) || []).length, close = (v.match(/\)/g) || []).length;
        if (open !== close) fail(`${where}.expression`, `parênteses desbalanceados (${open} abertos, ${close} fechados)`);
      } else scan(v, `${where}.${k}`);
    }
  }
}

for (const file of walk(root)) {
  const rel = file.slice(root.length);
  const ext = extname(file).toLowerCase();
  if (ext === ".json") {
    jsonCount++;
    let data;
    try { data = JSON.parse(readFileSync(file, "utf8")); }
    catch (e) { fail(rel, `JSON inválido: ${e.message}`); continue; }
    scan(data, rel);
    if (rel.endsWith("excluded-regex.json"))
      for (const v of data.values || []) checkRegex(v, "i", rel);
  } else if (ext === ".css") {
    const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const open = (css.match(/\{/g) || []).length, close = (css.match(/\}/g) || []).length;
    if (open !== close) fail(rel, `chaves desbalanceadas (${open} abertas, ${close} fechadas)`);
  } else if (rel === "StreamNZB/streamnzb-defines.txt") {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/matches "([^"]+)"/g)) checkRegex(m[1], "", rel);
  }
  if (statSync(file).size === 0) fail(rel, "arquivo vazio");
}

console.log(`JSON: ${jsonCount} arquivos | regex verificadas: ${regexCount} | erros: ${errors}`);
process.exit(errors ? 1 : 0);
