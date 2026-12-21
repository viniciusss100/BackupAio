#!/usr/bin/env node
// Simulação determinística da mescla Prokio + Included (expressões
// preferenciais): lê a ordem dos tiers de preferred-stream-expressions.json,
// os padrões reais de ranked-regex-patterns.json e as listas de keywords das
// categorias novas de ranked-stream-expressions.json, classifica streams
// fictícios e ordena por tier (primeira expressão preferencial que casa,
// conforme a doc oficial do AIOStreams) e resolução.
// Limitação: isto NÃO executa o motor SEL do AIOStreams; reproduz a lógica
// das categorias (áudio PT verificado/possível/provável, legenda, indício)
// sobre os atributos declarados de cada caso. A ordem final real também
// depende dos critérios de Sorting configurados (posição do critério de
// expressões preferenciais e desempates como qualidade/cache).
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
const keywordsOf = (category) => {
  const e = ranked.find((x) => x.expression.startsWith(`/* ${category} */`));
  if (!e) throw new Error(`categoria ausente: ${category}`);
  const kw = e.expression.match(/keyword\(streams, 'filename', ([^)]*)\)/);
  return [...kw[1].matchAll(/'([^']*)'/g)].map((m) => m[1].toLowerCase());
};
const dualGroups = keywordsOf("Audio PT provavel (Included)");
const weakGroups = keywordsOf("Indicio PT (grupos Included)");

// Keyword com fronteira de separador, como a heurística de keyword do SEL.
const hasKeyword = (filename, words) => {
  const f = filename.toLowerCase();
  return words.some((w) =>
    new RegExp(`(^|[._\\- \\[])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([._\\- \\]]|$)`).test(f));
};
const PT = ["Portuguese", "Portuguese (Brazil)", "Portuguese (Portugal)"];

// Categoria de idioma do stream, na ordem de força das definições ranked.
function category(s) {
  if (s.audioLangs?.some((l) => PT.includes(l))) return "Audio PT verificado na faixa";
  if (s.indexerDeclaredAudioPT) return "Audio PT confirmado pela fonte";
  // Como na expressão ranked real: marcador PT ou grupo PT conhecido,
  // em contexto de áudio (DUAL/DUBLADO/...), sem contexto de legenda.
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

// Tier = índice da primeira expressão preferencial que casa (doc oficial:
// Preferred casa só a primeira; a ordem da lista é a prioridade).
function tier(s) {
  const cat = category(s);
  for (let i = 0; i < preferred.length; i++) {
    const e = preferred[i].expression;
    const name = e.match(/^\/\* (.+?) \*\//)[1];
    if (name.startsWith("Outras opcoes")) return { index: i, name, cat };
    const cats = [...e.slice(e.indexOf("rseMatched")).matchAll(/'([^']*)'/g)].map((x) => x[1]);
    if (!cats.includes(cat)) continue;
    return { index: i, name, cat };
  }
  throw new Error(`sem tier: ${s.id}`);
}

const cases = [
  { id: "so-legendado-2160p", filename: "Filme.2026.2160p.WEB-DL.PT-BR.Legendado-GRUPO.mkv", resolution: 2160, cached: true, audioLangs: ["English"], subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "original-sem-pt-2160p", filename: "Filme.2026.2160p.BluRay.REMUX-FLUX.mkv", resolution: 2160, cached: true, audioLangs: ["English"] },
  { id: "dual-1080p", filename: "Filme.2026.1080p.WEB-DL.DUAL.AUDIO.PT-BR-GRUPO.mkv", resolution: 1080, cached: true },
  { id: "multi-audio-sem-pt", filename: "Filme.2026.2160p.MULTI.AUDIO-GRUPO.mkv", resolution: 2160, cached: true, audioLangs: ["English", "Spanish"] },
  { id: "nao-dublado", filename: "Filme.2026.1080p.NAO.DUBLADO.PT-BR.Legendado-GRUPO.mkv", resolution: 1080, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "grupo-br-dual-720p", filename: "Filme.2026.720p.WEB-DL.DUAL-ECK.mkv", resolution: 720, cached: false },
  { id: "audio-pt-pt-verificado", filename: "Filme.2026.1080p.WEB-DL-GRUPO.mkv", resolution: 1080, cached: false, audioLangs: ["English", "Portuguese (Portugal)"] },
  { id: "dublado-sem-marcador-pt", filename: "Filme.2026.1080p.WEB-DL.DUBLADO-GRUPO.mkv", resolution: 1080, cached: true },
  { id: "grupo-br-solto", filename: "Filme.2026.2160p.WEB-DL-BRSTREAM.mkv", resolution: 2160, cached: true },
];

const rankedCases = cases
  .map((s) => ({ ...s, ...tier(s) }))
  .sort((a, b) => a.index - b.index || b.resolution - a.resolution);

let errors = 0;
for (const s of rankedCases)
  console.log(`${String(s.index).padStart(2)} ${s.id.padEnd(26)} categoria=${s.cat ?? "(nenhuma)"} tier=${s.name}`);

const pos = (id) => rankedCases.findIndex((s) => s.id === id);
const check = (label, ok) => { console.log(`${ok ? "OK  " : "FALHA"} ${label}`); if (!ok) errors++; };
check("áudio PT-PT verificado no topo", pos("audio-pt-pt-verificado") === 0);
check("dual 1080p acima do só-legendado 2160p", pos("dual-1080p") < pos("so-legendado-2160p"));
check("grupo BR dual acima do só-legendado", pos("grupo-br-dual-720p") < pos("so-legendado-2160p"));
check("dublado sem marcador PT acima do só-legendado", pos("dublado-sem-marcador-pt") < pos("so-legendado-2160p"));
check("só-legendado não é promovido a dublado", category(cases[0]) === "Legenda PT confirmada");
check("NAO DUBLADO não casa como dublagem", category(cases[4]) === "Legenda PT confirmada");
check("multi-audio sem PT sem categoria PT", category(cases[3]) === null);
check("original sem PT por último entre os 2160p sem PT", pos("original-sem-pt-2160p") > pos("multi-audio-sem-pt") || category(cases[1]) === null);
check("grupo BR solto é só indício, abaixo da legenda", pos("grupo-br-solto") > pos("so-legendado-2160p"));
check(`keywords dual-grupo importadas: ${dualGroups.length}`, dualGroups.length === 142);
check(`keywords de indício importadas: ${weakGroups.length}`, weakGroups.length === 22);
check(`tiers preferenciais: ${preferred.length}`, preferred.length === 9);

// --- Caso real (screenshot 2026-12-21): 5 releases DUAL do mesmo episódio,
// todos com selo DUBLADO, mas a lista vinha 1080p, 1080p, 2160p DV, 2160p,
// 1080p com o Sorting já na ordem certa. Aqui: mesmo tier para todos e
// score (lido das categorias ranked reais) ordenando 2160p DV > 2160p >
// 1080p — ou seja, o score está certo; quem anulava era a divisão de tiers
// em cache/sem cache e Possivel × Provavel (corrigido: 9 tiers).
const scoreOf = (name) => {
  const e = ranked.find((x) => x.expression.startsWith(`/* ${name} */`));
  if (!e) throw new Error(`categoria ranked ausente: ${name}`);
  return e.score;
};
function score(s) {
  const f = s.filename;
  let total = 0;
  if (/2160p/i.test(f) && /WEB-DL/i.test(f)) total += scoreOf("V85 UHD WEB-DL");
  else if (/1080p/i.test(f) && /WEB-DL/i.test(f)) total += scoreOf("V65 FHD WEB-DL");
  else throw new Error(`qualidade não simulada: ${s.id}`);
  if (/\bDV\b/i.test(f)) total += scoreOf("Imagem DV declarada");
  else if (/\bHDR\b/i.test(f)) total += scoreOf("Imagem HDR ou HLG declarada");
  if (/DDP|DD\+/i.test(f)) total += scoreOf("Audio com perdas multicanal anunciado");
  if (/Atmos/i.test(f)) total += scoreOf("Audio Atmos - desempate");
  if (s.cached) total += scoreOf("Em cache - desempate");
  return total;
}
const screenshot = [
  { id: "1080p-dual-bioma", filename: "12.12.12.S01E07.1080p.ATVP.WEB-DL.DDP5.1.Atmos.H.264.DUAL-BiOMA", bitrate: 12.9, cached: true },
  { id: "1080p-dual-sigla", filename: "12.12.12.S01E07.Youre.One.of.Us.Maybe.You.Always.Were.1080p.ATVP.WEB-DL.DDP5.1.Atmos.H.264.DUAL-SiGLA", bitrate: 12.7, cached: true },
  { id: "2160p-dv-hdr-dual-bioma", filename: "12.12.12.S01E07.2160p.ATVP.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-BiOMA", bitrate: 28.9, cached: false },
  { id: "2160p-dual-riper", filename: "12.12.12.S01E07.Youre.One.of.Us.Maybe.You.Always.Were.2160p.ATVP.WEB-DL.DDP5.1.Atmos.HEVC.DUAL-RiPER", bitrate: 23.9, cached: false },
  // 5º release: grupo cortado no screenshot; qualquer dual-<grupo BR> dá o
  // mesmo tier/score, então BiOMA aqui é só representativo.
  { id: "1080p-dual-5", filename: "12.12.12.S01E07.Youre.One.of.Us.Maybe.You.Always.Were.1080p.ATVP.WEB-DL.DDP5.1.Atmos.H.264.DUAL-BiOMA", bitrate: 12.4, cached: true },
].map((s) => ({ ...s, ...tier(s), score: score(s) }));
// Ordem recomendada do Sorting: Stream Expressions (tier) →
// Stream Expression Score (desc) → Bitrate (desc) → Seeders por último.
const screenshotSorted = [...screenshot]
  .sort((a, b) => a.index - b.index || b.score - a.score || b.bitrate - a.bitrate);
console.log("--- screenshot S01E07 (tier → score → bitrate) ---");
for (const s of screenshotSorted)
  console.log(`tier=${s.index} score=${s.score} bitrate=${s.bitrate} ${s.id} categoria=${s.cat}`);
check("screenshot: todos no mesmo tier (Possivel audio PT)",
  screenshot.every((s) => s.cat === "Possivel audio PT" && s.index === screenshot[0].index));
check("screenshot: score 2160p DV > 2160p > 1080p",
  screenshotSorted[0].id === "2160p-dv-hdr-dual-bioma" &&
  screenshotSorted[1].id === "2160p-dual-riper" &&
  screenshotSorted.slice(2).every((s) => s.id.startsWith("1080p")));
check("screenshot: cache não vence resolução (bônus < diferença de tier de qualidade)",
  screenshotSorted[2].score - 500 < screenshotSorted[1].score);
check("screenshot: 1080p empatados no score, bitrate desempata",
  screenshotSorted.slice(2).map((s) => s.bitrate).join(",") === "12.9,12.7,12.4");

// --- Caso real 2 (screenshot 2026-12-21, pós-correção): lista em ordem pura
// de bitrate (30.9 playWEB, 29.4 CAKES DV, 28.9 DUAL-BiOMA em 3º, GERMAN.DL,
// MULTI HiggsBoson...), sem estrelas de score no nome. Com o conjunto
// importado e ativo, o DUAL-BiOMA é o único em tier de áudio PT e sobe ao
// topo apesar do bitrate menor; os demais não têm evidência PT no filename.
// Ordem pura de bitrate + score zerado = empate nos dois primeiros
// critérios = conjunto não importado/desativado na instância (ver checklist
// de importação no README), não erro destes arquivos.
const screenshot2 = [
  { id: "2160p-playweb", filename: "12.12.12.S01E07.You_re.One.of.Us.Maybe.You.Always.Were.2160p.ATVP.WEB-DL.DD_5.1.Atmos.DoVi.HDR.H.265-playWEB", bitrate: 30.9 },
  { id: "2160p-cakes-dv", filename: "12.12.12.S01E07.DV.2160p.WEB.H265-CAKES", bitrate: 29.4 },
  { id: "2160p-dv-dual-bioma", filename: "12.12.12.S01E07.2160p.ATVP.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-BiOMA", bitrate: 28.9 },
  { id: "2160p-german-dl-rile", filename: "12.12.12.S01E07.GERMAN.DL.DV.2160P.WEB.H265-RiLE", bitrate: 28.0 },
  { id: "2160p-multi-higgsboson", filename: "12.12.12.S01E07.MULTI.DV.2160p.WEB.H265-HiggsBoson", bitrate: 27.9 },
  { id: "2160p-power", filename: "12.12.12.S01E07.Youre.One.of.Us.Maybe.You.Always.Were.2160p.ATVP.WEB-DL.DDP5.1.Atmos.DV.H.265-POWER", bitrate: 27.5 },
].map((s) => ({ ...s, ...tier(s) }));
const screenshot2Sorted = [...screenshot2]
  .sort((a, b) => a.index - b.index || b.bitrate - a.bitrate);
console.log("--- screenshot 2 S01E07 (tier → bitrate; score não simulado) ---");
for (const s of screenshot2Sorted)
  console.log(`tier=${s.index} bitrate=${s.bitrate} ${s.id} categoria=${s.cat ?? "(nenhuma)"}`);
check("screenshot2: DUAL-BiOMA é o único em tier de áudio PT e vai ao topo",
  screenshot2Sorted[0].id === "2160p-dv-dual-bioma" &&
  screenshot2.filter((s) => s.index < 8).length === 1);
check("screenshot2: playWEB/CAKES/GERMAN.DL/MULTI/POWER sem categoria PT",
  screenshot2.filter((s) => s.id !== "2160p-dv-dual-bioma").every((s) => s.cat === null));

console.log(`Casos: ${cases.length} + ${screenshot.length} + ${screenshot2.length} (screenshots) | erros: ${errors}`);
process.exit(errors ? 1 : 0);
