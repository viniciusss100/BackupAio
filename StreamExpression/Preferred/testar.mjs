#!/usr/bin/env node
// Simulação determinística da mescla Prokio + Included com o SCORE mandando:
// a prioridade de idioma está codificada nos scores ranked (bônus grandes e
// escalonados, categorias mutuamente exclusivas) e as preferenciais são só
// 3 tiers grossos (Audio PT / Legenda PT ou indicio / resto), para o critério
// Stream Expressions nunca brigar com o Stream Expression Score.
// Ordenação simulada: SÓ score (desc) → bitrate (desc). Sem tier na conta.
// Limitação: NÃO executa o motor SEL do AIOStreams; reproduz a lógica das
// categorias sobre os atributos declarados de cada caso, usando padrões,
// keywords e scores reais dos JSON. Validação real é importar e conferir.
// Uso: node StreamExpression/Preferred/testar.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const read = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const preferred = read("preferred-stream-expressions.json");
const ranked = read("ranked-stream-expressions.json");
const patterns = read("ranked-regex-patterns.json");

const pattern = (name) => {
  const p = patterns.find((x) => x.name === name);
  if (!p) throw new Error(`padrão ausente: ${name}`);
  const m = p.pattern.match(/^\/(.*)\/([a-z]*)$/s);
  return new RegExp(m[1], m[2]);
};
const exprOf = (category) => {
  const e = ranked.find((x) => x.expression.startsWith(`/* ${category} */`));
  if (!e) throw new Error(`categoria ausente: ${category}`);
  return e;
};
const scoreOf = (name) => exprOf(name).score;
const keywordsOf = (category) => {
  const kw = exprOf(category).expression.match(/keyword\(streams, 'filename', ([^)]*)\)/);
  return [...kw[1].matchAll(/'([^']*)'/g)].map((m) => m[1].toLowerCase());
};
const dualGroups = keywordsOf("Audio PT provavel (Included)");
const weakGroups = keywordsOf("Indicio PT (grupos Included)");
const hasKeyword = (filename, words) => {
  const f = filename.toLowerCase();
  return words.some((w) =>
    new RegExp(`(^|[._\\- \\[])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([._\\- \\]]|$)`).test(f));
};
const PT = ["Portuguese", "Portuguese (Brazil)", "Portuguese (Portugal)"];

// Categoria de idioma: exatamente UMA por stream (as expressões ranked se
// excluem via negate, inclusive legenda/indício excluindo áudio PT).
function category(s) {
  if (s.audioLangs?.some((l) => PT.includes(l))) return "Audio PT verificado na faixa";
  if (s.indexerDeclaredAudioPT) return "Audio PT confirmado pela fonte";
  const ptGroup = ["TRASH PT grupos 1", "TRASH PT grupos 2", "TRASH PT grupos 3",
    "TRASH PT grupos 4", "TRASH PT grupos 5", "TRASH PT grupos 6",
    "TRASH PT grupos 7", "TRASH PT grupos 8", "Sterzeck PT-BR Group"]
    .some((n) => pattern(n).test(s.filename));
  if (pattern("PT Audio declarado").test(s.filename) ||
      ((pattern("PT Marcador sem trilha").test(s.filename) || ptGroup) &&
       pattern("TRASH contexto audio").test(s.filename) &&
       !pattern("TRASH contexto legenda").test(s.filename)))
    return "Possivel audio PT";
  if (hasKeyword(s.filename, dualGroups) ||
      pattern("Dublagem sem idioma explicito").test(s.filename))
    return "Audio PT provavel (Included)";
  if (s.subtitleLangs?.some((l) => PT.includes(l))) return "Legenda PT confirmada";
  if (pattern("PT Legenda declarada").test(s.filename)) return "Possivel legenda PT";
  if (pattern("PT Marcador sem trilha").test(s.filename) ||
      pattern("TRASH plataforma GLBO").test(s.filename))
    return "Indicio PT sem trilha";
  if (hasKeyword(s.filename, weakGroups)) return "Indicio PT (grupos Included)";
  return null;
}

// Score simulado: bônus de idioma (categoria única) + qualidade V + bônus.
function score(s) {
  const f = s.filename;
  let total = s.cat ? scoreOf(s.cat) : 0;
  const res = /2160p/i.test(f) ? "2160p" : /1080p/i.test(f) ? "1080p" : /720p/i.test(f) ? "720p" : null;
  if (!res) throw new Error(`resolução não simulada: ${s.id}`);
  if (/REMUX/i.test(f)) total += scoreOf(res === "2160p" ? "V100 UHD Remux" : res === "1080p" ? "V80 FHD Remux" : "V50 HD BluRay ou Remux");
  else if (/WEB-DL/i.test(f)) total += scoreOf(res === "2160p" ? "V85 UHD WEB-DL" : res === "1080p" ? "V65 FHD WEB-DL" : "V45 HD WEB-DL");
  else if (/\bWEB\b/i.test(f)) total += scoreOf(res === "2160p" ? "V75 UHD WEBRip" : res === "1080p" ? "V60 FHD WEBRip" : "V40 HD WEBRip");
  else total += scoreOf(res === "2160p" ? "V70 UHD fonte nao classificada" : res === "1080p" ? "V50 FHD fonte nao classificada" : "V30 HD fonte nao classificada");
  if (/\bDV\b|DoVi/i.test(f)) total += scoreOf("Imagem DV declarada");
  else if (/\bHDR\b/i.test(f)) total += scoreOf("Imagem HDR ou HLG declarada");
  if (/DDP|DD\+|DD_5\.1|DD5\.1/i.test(f)) total += scoreOf("Audio com perdas multicanal anunciado");
  if (/Atmos/i.test(f)) total += scoreOf("Audio Atmos - desempate");
  if (s.cached) total += scoreOf("Em cache - desempate");
  return total;
}
const enrich = (s) => { const cat = category(s); return { ...s, cat, score: score({ ...s, cat }) }; };
// Ordenação recomendada: Score (desc) → Bitrate (desc) → Seeders.
// O critério Stream Expressions sai do Sorting (ou fica, com os 3 tiers
// grossos ele não separa dublados entre si).
const byScore = (list) => [...list].sort((a, b) => b.score - a.score || (b.bitrate ?? 0) - (a.bitrate ?? 0));

let errors = 0;
const check = (label, ok) => { console.log(`${ok ? "OK  " : "FALHA"} ${label}`); if (!ok) errors++; };

// Escala de idioma: degraus de 250.000 > faixa total de qualidade
// (V10–V100 + bônus ≈ 107.000; pior caso com LQ/upscale ≈ -75.000).
const escala = ["Audio PT verificado na faixa", "Audio PT confirmado pela fonte",
  "Possivel audio PT", "Legenda PT confirmada", "Legenda PT forcada",
  "Possivel legenda PT", "Indicio PT sem trilha", "Indicio PT (grupos Included)"];
check("escala de idioma em degraus de 250.000",
  escala.every((n, i) => scoreOf(n) === 2000000 - i * 250000) &&
  scoreOf("Audio PT provavel (Included)") === scoreOf("Possivel audio PT"));
check("preferenciais: só 3 tiers grossos", preferred.length === 3);
check("legenda/indício excluem áudio PT (um bônus só por stream)",
  ["Legenda PT confirmada", "Legenda PT forcada", "Possivel legenda PT", "Indicio PT sem trilha"]
    .every((n) => exprOf(n).expression.includes("'Audio PT provavel (Included)'")));
check(`keywords dual-grupo: ${dualGroups.length}`, dualGroups.length === 142);
check(`keywords de indício: ${weakGroups.length}`, weakGroups.length === 22);

const cases = [
  { id: "so-legendado-2160p", filename: "Filme.2026.2160p.WEB-DL.PT-BR.Legendado-GRUPO.mkv", bitrate: 25, cached: true, audioLangs: ["English"], subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "original-remux-2160p", filename: "Filme.2026.2160p.BluRay.REMUX-FLUX.mkv", bitrate: 60, cached: true, audioLangs: ["English"] },
  { id: "dual-1080p", filename: "Filme.2026.1080p.WEB-DL.DUAL.AUDIO.PT-BR-GRUPO.mkv", bitrate: 12, cached: true },
  { id: "multi-audio-sem-pt", filename: "Filme.2026.2160p.MULTI.AUDIO-GRUPO.mkv", bitrate: 25, cached: true, audioLangs: ["English", "Spanish"] },
  { id: "nao-dublado", filename: "Filme.2026.1080p.NAO.DUBLADO.PT-BR.Legendado-GRUPO.mkv", bitrate: 12, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "grupo-br-dual-720p", filename: "Filme.2026.720p.WEB-DL.DUAL-ECK.mkv", bitrate: 6, cached: false },
  { id: "audio-pt-pt-verificado", filename: "Filme.2026.1080p.WEB-DL-GRUPO.mkv", bitrate: 12, cached: false, audioLangs: ["English", "Portuguese (Portugal)"] },
  { id: "dublado-sem-marcador-pt", filename: "Filme.2026.1080p.WEB-DL.DUBLADO-GRUPO.mkv", bitrate: 12, cached: true },
  { id: "grupo-br-solto", filename: "Filme.2026.2160p.WEB-DL-BRSTREAM.mkv", bitrate: 25, cached: true },
].map(enrich);
const sorted = byScore(cases);
console.log("--- casos base (só score) ---");
for (const s of sorted) console.log(`score=${s.score} ${s.id.padEnd(26)} categoria=${s.cat ?? "(nenhuma)"}`);
const pos = (id) => sorted.findIndex((s) => s.id === id);
check("áudio PT-PT verificado no topo", pos("audio-pt-pt-verificado") === 0);
check("dublado 720p acima do original 2160p Remux", pos("grupo-br-dual-720p") < pos("original-remux-2160p"));
check("dual 1080p acima do só-legendado 2160p", pos("dual-1080p") < pos("so-legendado-2160p"));
check("só-legendado acima do sem-PT e abaixo de qualquer dublado",
  pos("so-legendado-2160p") < pos("original-remux-2160p") &&
  pos("so-legendado-2160p") > pos("grupo-br-dual-720p"));
check("NAO DUBLADO não casa como dublagem", cases[4].cat === "Legenda PT confirmada");
check("multi-audio sem PT sem categoria PT", cases[3].cat === null);
check("grupo BR solto é só indício, abaixo da legenda", pos("grupo-br-solto") > pos("so-legendado-2160p"));

// Screenshot 1: 5 DUAL do mesmo episódio; antes 1080p acima de 2160p DV.
const screenshot = [
  { id: "1080p-dual-bioma", filename: "12.12.12.S01E07.1080p.ATVP.WEB-DL.DDP5.1.Atmos.H.264.DUAL-BiOMA", bitrate: 12.9, cached: true },
  { id: "1080p-dual-sigla", filename: "12.12.12.S01E07.Youre.One.of.Us.Maybe.You.Always.Were.1080p.ATVP.WEB-DL.DDP5.1.Atmos.H.264.DUAL-SiGLA", bitrate: 12.7, cached: true },
  { id: "2160p-dv-hdr-dual-bioma", filename: "12.12.12.S01E07.2160p.ATVP.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-BiOMA", bitrate: 28.9, cached: false },
  { id: "2160p-dual-riper", filename: "12.12.12.S01E07.Youre.One.of.Us.Maybe.You.Always.Were.2160p.ATVP.WEB-DL.DDP5.1.Atmos.HEVC.DUAL-RiPER", bitrate: 23.9, cached: false },
  { id: "1080p-dual-5", filename: "12.12.12.S01E07.Youre.One.of.Us.Maybe.You.Always.Were.1080p.ATVP.WEB-DL.DDP5.1.Atmos.H.264.DUAL-BiOMA", bitrate: 12.4, cached: true },
].map(enrich);
const s1 = byScore(screenshot);
console.log("--- screenshot 1 (só score) ---");
for (const s of s1) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id} categoria=${s.cat}`);
check("screenshot1: 2160p DV > 2160p > 1080p, cache não vence resolução",
  s1[0].id === "2160p-dv-hdr-dual-bioma" && s1[1].id === "2160p-dual-riper" &&
  s1.slice(2).every((s) => s.id.startsWith("1080p")));

// Screenshot 2: ordem por bitrate com DUAL-BiOMA em 3º; por score ele lidera.
const screenshot2 = [
  { id: "2160p-playweb", filename: "12.12.12.S01E07.You_re.One.of.Us.Maybe.You.Always.Were.2160p.ATVP.WEB-DL.DD_5.1.Atmos.DoVi.HDR.H.265-playWEB", bitrate: 30.9 },
  { id: "2160p-cakes-dv", filename: "12.12.12.S01E07.DV.2160p.WEB.H265-CAKES", bitrate: 29.4 },
  { id: "2160p-dv-dual-bioma", filename: "12.12.12.S01E07.2160p.ATVP.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-BiOMA", bitrate: 28.9 },
  { id: "2160p-german-dl-rile", filename: "12.12.12.S01E07.GERMAN.DL.DV.2160P.WEB.H265-RiLE", bitrate: 28.0 },
  { id: "2160p-multi-higgsboson", filename: "12.12.12.S01E07.MULTI.DV.2160p.WEB.H265-HiggsBoson", bitrate: 27.9 },
  { id: "2160p-power", filename: "12.12.12.S01E07.Youre.One.of.Us.Maybe.You.Always.Were.2160p.ATVP.WEB-DL.DDP5.1.Atmos.DV.H.265-POWER", bitrate: 27.5 },
].map(enrich);
const s2 = byScore(screenshot2);
console.log("--- screenshot 2 (só score) ---");
for (const s of s2) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id} categoria=${s.cat ?? "(nenhuma)"}`);
check("screenshot2: DUAL-BiOMA no topo apesar do bitrate menor",
  s2[0].id === "2160p-dv-dual-bioma" &&
  screenshot2.filter((s) => s.cat).length === 1);

console.log(`Casos: ${cases.length} + ${screenshot.length} + ${screenshot2.length} (screenshots) | erros: ${errors}`);
process.exit(errors ? 1 : 0);
