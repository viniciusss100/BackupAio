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
// Provavel dividido em 3 categorias (print 2026-12-21 08:38): a
// expressão única tinha 2.357 caracteres, perto do teto padrão do
// AIOStreams por expressão (MAX_SEL_LENGTH, default 3.000) e acima de
// tetos menores que instâncias podem configurar — expressão acima do
// teto derruba a validação da config inteira ao salvar. Cada parte
// nega as anteriores: continua um bônus só de 600.000.
const provavelCats = ["Audio PT provavel (Included)",
  "Audio PT provavel (Included) 2", "Audio PT provavel (Included) 3"];
const dualGroups = provavelCats.flatMap((n) => keywordsOf(n));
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
  // Anime (regras do prowjack, pedido 2026-12-28): Multi de ToonsHub/
  // Varyg é dublado; os demais só com áudio PT confirmado (faixa/fonte
  // acima, ou evidência explícita no nome). Dual/multi solto em anime
  // indica A=ja,en, não PT — marcador/grupo/contexto NÃO promovem.
  // {Tags:A=...} sem PT veta evidência de filename (S=ptbr é legenda);
  // [LEG] é legenda declarada. Legenda PT fica abaixo de dublado.
  const tagsSemPT = s.isAnime && pattern("Anime Tags audio sem PT").test(s.filename);
  const ptGroup = ["TRASH PT grupos 1", "TRASH PT grupos 2", "TRASH PT grupos 3",
    "TRASH PT grupos 4", "TRASH PT grupos 5", "TRASH PT grupos 6",
    "TRASH PT grupos 7", "TRASH PT grupos 8", "Sterzeck PT-BR Group"]
    .some((n) => pattern(n).test(s.filename));
  if (!tagsSemPT && (pattern("PT Audio declarado").test(s.filename) ||
      (!s.isAnime && (((pattern("PT Marcador sem trilha").test(s.filename) || ptGroup) &&
       pattern("TRASH contexto audio").test(s.filename) &&
       !pattern("TRASH contexto legenda").test(s.filename)) ||
      // language() da SEL lê parsedFile.languages — a MESMA fonte do
      // uLanguages do formatter (sem media info, idiomas parseados do
      // filename, inclusive de legenda). Só promove com contexto de
      // áudio (DUAL/DUBLADO/MULTI...) e sem contexto de legenda:
      // PT-BR.Legendado continua legenda, DUAL alemão não tem PT.
      (s.parsedLangs?.some((l) => PT.includes(l)) &&
       pattern("TRASH contexto audio").test(s.filename) &&
       !pattern("TRASH contexto legenda").test(s.filename) &&
       !pattern("PT Legenda declarada").test(s.filename))))))
    return "Possivel audio PT";
  if (!tagsSemPT && (hasKeyword(s.filename, dualGroups) ||
      pattern("Dublagem sem idioma explicito").test(s.filename)))
    return "Audio PT provavel (Included)";
  if (s.subtitleLangs?.some((l) => PT.includes(l))) return "Legenda PT confirmada";
  if (pattern("PT Legenda declarada").test(s.filename) ||
      (s.isAnime && pattern("Anime legenda declarada").test(s.filename)))
    return "Possivel legenda PT";
  if (pattern("PT Marcador sem trilha").test(s.filename) ||
      pattern("TRASH plataforma GLBO").test(s.filename))
    return "Indicio PT sem trilha";
  if (hasKeyword(s.filename, weakGroups)) return "Indicio PT (grupos Included)";
  return null;
}

// Faixa de bitrate relativa à resolução (espelha as 4 categorias
// ranked "Bitrate ... para a resolucao"; meio = 0, sem categoria).
const BITRATE_BANDS = {
  "2160p": [25, 15, 8, 5],
  "1080p": [14, 9, 5.5, 3.5],
  "720p": [8, 5, 3, 2],
};
function bitrateBand(s, res) {
  const t = BITRATE_BANDS[res];
  if (!t || !(s.bitrate > 0)) return 0;
  if (s.bitrate >= t[0]) return scoreOf("Bitrate alto para a resolucao");
  if (s.bitrate >= t[1]) return scoreOf("Bitrate bom para a resolucao");
  if (s.bitrate > t[2]) return 0;
  if (s.isAnime) return 0;
  return s.bitrate >= t[3]
    ? scoreOf("Bitrate baixo para a resolucao")
    : scoreOf("Bitrate muito baixo para a resolucao");
}

// Score simulado: bônus de idioma (categoria única) + qualidade V + bônus.
function score(s) {
  const f = s.filename;
  let total = s.cat ? scoreOf(s.cat) : 0;
  const res = /2160p/i.test(f) ? "2160p" : /1080p/i.test(f) ? "1080p" : /720p/i.test(f) ? "720p" : null;
  // Sem resolução no filename (print 09:33): nenhum degrau casa; cai
  // em "Fonte SD identificada" (quality WEB-DL etc. sem resolução) ou
  // "Fonte desconhecida" — nunca degrau alto.
  if (!res) {
    total += scoreOf(/WEB-DL|WEBRip|BluRay|HDTV|DVDRip/i.test(f)
      ? "Fonte SD identificada" : "Fonte desconhecida");
  } else
  if (/REMUX/i.test(f)) total += scoreOf(res === "2160p" ? "UHD Remux" : res === "1080p" ? "FHD Remux" : "HD BluRay ou Remux");
  else if (/WEB-DL/i.test(f)) total += scoreOf(res === "2160p" ? "UHD WEB-DL" : res === "1080p" ? "FHD WEB-DL" : "HD WEB-DL");
  else if (/\bWEB\b/i.test(f)) total += scoreOf(res === "2160p" ? "UHD WEBRip" : res === "1080p" ? "FHD WEBRip" : "HD WEBRip");
  else if (/BluRay/i.test(f)) total += scoreOf(res === "2160p" ? "UHD BluRay encode" : res === "1080p" ? "FHD BluRay encode" : "HD BluRay ou Remux");
  else total += scoreOf(res === "2160p" ? "UHD fonte nao classificada" : res === "1080p" ? "FHD fonte nao classificada" : "HD fonte nao classificada");
  if (/\bDV\b|DoVi/i.test(f)) total += scoreOf("Imagem DV declarada");
  else if (/HDR10\+/i.test(f)) total += scoreOf("Imagem HDR10+ - apenas bonus HDR10");
  else if (/HDR10/i.test(f)) total += scoreOf("Imagem HDR10 declarada");
  else if (/\bHDR\b/i.test(f)) total += scoreOf("Imagem HDR ou HLG declarada");
  if (/DDP|DD\+|DD_5\.1|DD5\.1/i.test(f)) total += scoreOf("Audio com perdas multicanal anunciado");
  if (/Atmos/i.test(f)) total += scoreOf("Audio Atmos - desempate");
  if (s.cached) total += scoreOf("Em cache - desempate");
  // LQ (print Tenzing 2026-12-28): grupo da lista LQ com bitrate
  // ALTO medido para a resolução não é o encode fraco que a lista
  // mira — penalidade de desempate (-250, magnitude do bônus DV) em vez
  // dos -12.500 plenos, que derrubavam um 2160p DV 30,4 Mbps abaixo
  // de 1080p DUAL de 3,2-3,6 Mbps. Sem bitrate alto (baixo, médio ou
  // desconhecido), penalidade plena intacta.
  // Ben The Men/BTM (mesmo grupo, regra Ethan 2026-12-28): com
  // evidência de áudio PT (categoria de áudio, não legenda), nenhuma
  // penalidade DE GRUPO (LQ, LQ alto, BluRay de grupo com alerta).
  // Sem áudio PT, regra geral intacta. Penalidades de qualidade
  // medida (faixa de bitrate, falso BluRay por bitrate) continuam.
  const benBtmPt = ["Audio PT verificado na faixa", "Audio PT confirmado pela fonte",
    "Possivel audio PT", "Audio PT provavel (Included)",
    "Audio PT provavel (Included) 2", "Audio PT provavel (Included) 3"].includes(s.cat) &&
    /(?:^|[^a-z0-9])(?:ben[ ._-]?the[ ._-]?(?:man|men)|benthem[ae]n|btm)(?:$|[^a-z0-9])/i.test(f);
  if (!benBtmPt && ["TRaSH LQ origem antes de DUAL/MULTI", "Curupira grupos com alerta",
       "TRASH grupos com alerta", "TRASH LQ Release Title (Radarr)",
       "TRASH LQ Release Title (Sonarr)"].some((n) => pattern(n).test(f)))
    total += bitrateBand(s, res) === scoreOf("Bitrate alto para a resolucao")
      ? scoreOf("LQ com bitrate alto") : scoreOf("LQ");
  // Anti-falso-BluRay (print 2026-12-21 08:27): bitrate incompatível com
  // a fonte declarada e/ou grupo com alerta declarando BluRay/Remux.
  // bitrate() da SEL: stream sem bitrate conta como 0, por isso o piso
  // '1kbps' na expressão (desconhecido nunca é penalizado). Anime fora:
  // encode BD x265 de anime vive abaixo de 6 Mbps legitimamente.
  const bluray = /BluRay/i.test(f), remux = /REMUX/i.test(f);
  const limiar = res === "2160p" ? (remux ? 20 : 10)
    : res === "1080p" ? (remux ? 12 : 6) : 3.5;
  if (!s.isAnime && bluray && s.bitrate > 0 && s.bitrate <= limiar)
    total += scoreOf("Falso BluRay/Remux (bitrate incompativel)");
  if (!benBtmPt && bluray && (/\bbludv\b/i.test(f) ||
      ["TRASH grupos com alerta", "Curupira grupos com alerta"]
        .some((n) => pattern(n).test(f))))
    total += scoreOf("BluRay/Remux de grupo com alerta (tracker publico)");
  // Bitrate como balizador (print Tulsa King 2026-12-22): DV sozinho
  // (+250) e a certeza do áudio PT (+2.000 verificado) faziam um
  // 2160p DV de 3,15 Mbps vencer 2160p DV Atmos de 17,9/28,4 Mbps.
  // Faixas exclusivas relativas à resolução (uma por stream, via
  // negate das acima na lista ranked): alto +2.400, bom +1.200,
  // faixa do meio 0, baixo -1.200, muito baixo -2.400. Amplitude
  // 4.800: vence certeza+DV+Atmos (2.325) quando a diferença de
  // bitrate é grande, cruza no máximo degrau adjacente da hierarquia
  // (2.000) em extremo (2160p ≤5 Mbps x 1080p ≥14 Mbps — o 1080p
  // realmente é melhor), mas NÃO inverte FHD Remux (28.000-2.400)
  // x UHD WEB-DL (20.000+2.400+1.575 de bônus) nem o degrau de
  // idioma (amplitude de qualidade ~70.125 < 100.000). Bitrate
  // desconhecido (0) e resolução desconhecida/SD: neutro (0), nem
  // topo nem fundo — piso '1kbps' nas faixas negativas. Anime isento
  // das negativas (encode eficiente legítimo, como no falso BluRay).
  // Sem função de codec verificada na SEL em uso: limiares calibrados
  // para WEB-DL H.265; H.264 tende a bitrate maior (ganha faixa, não
  // é punido) e AV1 eficiente pode cair uma faixa — limitação aceita.
  total += bitrateBand(s, res);
  return total;
}
const enrich = (s) => { const cat = category(s); return { ...s, cat, score: score({ ...s, cat }) }; };
// Ordenação recomendada: Score (desc) → Bitrate (desc) → Seeders.
// O critério Stream Expressions sai do Sorting (ou fica, com os 3 tiers
// grossos ele não separa dublados entre si).
const byScore = (list) => [...list].sort((a, b) => b.score - a.score || (b.bitrate ?? 0) - (a.bitrate ?? 0));

let errors = 0;
const check = (label, ok) => { console.log(`${ok ? "OK  " : "FALHA"} ${label}`); if (!ok) errors++; };

// Escala de idioma: áudio PT num platô só (~600 mil), legenda/
// indício em degraus de 100.000 abaixo. O AIOStreams limita o score de
// cada expressão ranked a ±1.000.000 (schemas.ts: z.number().min(-1_000_000)
// .max(1_000_000)) — os bônus antigos de até 2.000.000 eram rejeitados/
// zerados na importação. Qualidade segue a hierarquia de vídeo do
// trash-guides-ptbr (ver seção de hierarquia abaixo): degraus de
// 8.000–30.000 espaçados de 2.000; amplitude total com
// bônus/penalidades/faixas de bitrate ≈ -36.150..+33.975 (~70.125),
// menor que a
// distância áudio→legenda (100.000): nenhum salto de qualidade faz
// legenda passar áudio PT, e o total máximo ≈ 635.975 < 1.000.000.
// DENTRO do áudio PT a certeza da evidência é só desempate (print
// 09:33): verificado +2.000 e confirmado +1.000 sobre possivel/
// provavel — antes eram degraus de 100.000 e um WEB-DL sem resolução
// com faixa verificada (usenet com metadado) vencia 2160p Atmos
// possivel (debrid sem metadado de faixa).
const escala = ["Audio PT verificado na faixa", "Audio PT confirmado pela fonte",
  "Possivel audio PT", "Legenda PT confirmada", "Legenda PT forcada",
  "Possivel legenda PT", "Indicio PT sem trilha", "Indicio PT (grupos Included)"];
const escalaEsperada = [602000, 601000, 600000, 500000, 400000, 300000, 200000, 100000];
check("escala: áudio PT platô 600-602 mil (certeza=desempate), legenda/indício -100 mil/degrau",
  escala.every((n, i) => scoreOf(n) === escalaEsperada[i]) &&
  ranked.every((e) => Math.abs(e.score) <= 1000000) &&
  provavelCats.every((n) => scoreOf(n) === scoreOf("Possivel audio PT")));
check("preferenciais: só 3 tiers grossos", preferred.length === 3);
check("legenda/indício excluem áudio PT (um bônus só por stream)",
  ["Legenda PT confirmada", "Legenda PT forcada", "Possivel legenda PT", "Indicio PT sem trilha"]
    .every((n) => provavelCats.every((c) => exprOf(n).expression.includes(`'${c}'`))));

// Exclusividade de verdade depende da ORDEM na lista: rseMatched só
// enxerga categorias ranked já avaliadas (acima na lista). Print de
// 2026-12-21 01:28 (A Odisseia): "Legenda PT confirmada" e "forcada"
// estavam ANTES de "Possivel audio PT"/"Audio PT provavel (Included)",
// então o negate(rseMatched(...)) delas nunca disparava e o stream
// somava 600.000 (provavel) + 500.000 (legenda) + qualidade =
// 1.123.025, acima do teto e dos verificados (~635 mil na escala
// atual). A ordem tem
// que ser prioridade decrescente, cada categoria negando todas as
// acima dela (confirmado exclui verificado pela condição audioTrack,
// superconjunto da do verificado, não por nome).
const prioridade = ["Audio PT verificado na faixa", "Audio PT confirmado pela fonte",
  "Possivel audio PT", ...provavelCats, "Legenda PT confirmada",
  "Legenda PT forcada", "Possivel legenda PT", "Indicio PT sem trilha",
  "Indicio PT (grupos Included)"];
const nomeDe = (e) => e.expression.match(/^\/\* (.*?) \*\//)[1];
const posicao = new Map(ranked.map((e, i) => [nomeDe(e), i]));
check("idioma em ordem de prioridade decrescente na lista ranked",
  prioridade.every((n, i) => i === 0 || posicao.get(prioridade[i - 1]) < posicao.get(n)) &&
  prioridade.every((n, i) => i === 0 || scoreOf(prioridade[i - 1]) >= scoreOf(n)));
check("cada categoria de idioma nega todas as de prioridade maior",
  prioridade.slice(2).every((n, i) =>
    prioridade.slice(0, i + 2).every((h) => exprOf(n).expression.includes(`'${h}'`))) &&
  exprOf("Audio PT confirmado pela fonte").expression
    .includes("negate(merge(merge(audioTrack(streams, 'lang=Portuguese"));
// Nenhuma referência rseMatched para categoria que ainda não foi
// avaliada (nome entre parênteses exige varredura com balanceamento).
const refsRse = (expr) => {
  const refs = [];
  for (const m of expr.matchAll(/rseMatched\(streams,/g)) {
    let depth = 1, i = m.index + m[0].length, buf = "";
    while (i < expr.length && depth > 0) {
      const c = expr[i++];
      if (c === "(") depth++; else if (c === ")") depth--;
      if (depth > 0) buf += c;
    }
    refs.push(...[...buf.matchAll(/'([^']*)'/g)].map((x) => x[1]));
  }
  return refs;
};
check("nenhum rseMatched aponta para categoria abaixo na lista",
  ranked.every((e, i) => refsRse(e.expression)
    .every((r) => !posicao.has(r) || posicao.get(r) < i)));
check(`keywords dual-grupo: ${dualGroups.length}`, dualGroups.length === 147);
check(`keywords de indício: ${weakGroups.length}`, weakGroups.length === 22);
// Limites oficiais do AIOStreams (user-limits.ts/config.ts upstream,
// consulta 2026-12-21): expressão única ≤ MAX_SEL_LENGTH (default
// 3.000), total de caracteres SEL ≤ MAX_STREAM_EXPRESSIONS_TOTAL_
// CHARACTERS (default 50.000), score ranked ±1.000.000. Estourar
// qualquer um faz validateConfig rejeitar a config inteira ao salvar
// — o conjunto novo não entra e o score some (ordem vira bitrate,
// print 08:38). Política deste repo, com folga para instâncias com
// teto menor: expressão única ≤ 1.500 e total do conjunto Preferred
// (ranked + preferred) ≤ 20.000.
const totalChars = [...ranked, ...preferred]
  .reduce((sum, e) => sum + e.expression.length, 0);
const maxExpr = Math.max(...ranked.map((e) => e.expression.length));
check(`limites SEL: maior expressão ${maxExpr} ≤ 1.500, total ${totalChars} ≤ 20.000`,
  maxExpr <= 1500 && totalChars <= 20000);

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

// Screenshot 3 (filme, pós-PR#9): DUAL-Marotinhos sem selo em 4º e
// MULTI-Ben.The.Men sem selo acima de DUAL-DomLara. Pelo filename:
// Marotinhos não estava em nenhuma lista (só contexto DUAL) e Ben.The.Men
// casa grupo PT mas MULTI não era contexto de áudio. Correções: keyword
// dual-marotinhos, MULTI como contexto (só promove com grupo/marcador PT)
// e ben-the-men no selo/[Dub]. Por score, todos os DUAL possivel/provavel
// ficam acima do MULTI (que levava LQ -12.500; desde o print Tenzing
// 2026-12-28, LQ com bitrate alto medido leva só -250 — o Remux
// MULTI de 94,6 Mbps fica atrás só do Remux DUAL-Rick).
const screenshot3 = [
  { id: "remux-dv-dual-rick", filename: "Spider-Man.Brand.New.Day.2026.2026.2160p.UHD.BluRay.Remux.HDR.DV.TrueHD.Atmos.7.1.H265.DUAL-Rick.SD", bitrate: 77.7 },
  { id: "webdl-dv-dual-c76", filename: "Spider-Man.Brand.New.Day.2026.2160p.iT.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-C76", bitrate: 25.6 },
  { id: "imax-dual-highvoltage", filename: "Spider-Man.Brand.New.Day.2026.IMAX.2160p.CORE.WEB-DL.DDP5.1.Atmos.HDR.H.265-NotSoNewDayForSony.DUAL-Highvoltage", bitrate: 79.6 },
  { id: "imax-dual-marotinhos", filename: "Spider-Man.Brand.New.Day.2026.IMAX.2160p.CORE.WEB-DL.DDP5.1.Atmos.HDR.H.265-NotSoNewDayForSony.DUAL-Marotinhos", bitrate: 79.6 },
  { id: "webdl-dual-riper", filename: "Spider-Man.Brand.New.Day.2026.2160p.MA.WEB-DL.DDP5.1.Atmos.H.265.DUAL-RiPER", bitrate: 26.2 },
  { id: "remux1080-dual-byjames", filename: "Spider-Man.Brand.New.Day.2026.BluRay.1080p.ReMuX.AVC.TrueHD.Atmos.7.1-RFX.Dual-ByJames", bitrate: 34.4 },
  { id: "remux-multi-ben", filename: "Spider-Man.Brand.New.Day.2026.2160p.UHD.BluRay.REMUX.DV.P7.HDR.MULTi-Ben.The.Men", bitrate: 94.6 },
  { id: "webdl-dual-domlara", filename: "Spider-Man.Brand.New.Day.2026.2160p.AMZN.WEB-DL.DDP5.1.Atmos.H.265-XEBEC.DUAL-DomLara", bitrate: 19 },
].map(enrich);
const s3 = byScore(screenshot3);
console.log("--- screenshot 3 filme (só score) ---");
for (const s of s3) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id} categoria=${s.cat ?? "(nenhuma)"}`);
const pos3 = (id) => s3.findIndex((s) => s.id === id);
check("screenshot3: Remux DUAL-Rick no topo", pos3("remux-dv-dual-rick") === 0);
check("screenshot3: DUAL-Marotinhos casa provavel (keyword nova)",
  screenshot3[3].cat === "Audio PT provavel (Included)");
check("screenshot3: MULTI-Ben.The.Men casa possivel (MULTI + grupo PT), sem penalidade de grupo",
  screenshot3[6].cat === "Possivel audio PT" && screenshot3[6].score === 632650);
check("screenshot3: Remux MULTI bitrate alto atrás só do Remux DUAL-Rick",
  pos3("remux-multi-ben") === 1 &&
  pos3("remux-multi-ben") < pos3("webdl-dual-domlara"));

// Screenshot 4 (A Odisseia, 2026-12-21 01:28): verificados no
// topo, mas abaixo "Audio PT provavel (Included)" + "Legenda PT
// confirmada" somando 1.123.025/1.121.725 — dois bônus de idioma no
// mesmo stream (ordem da lista, ver checks acima). Pós-fix: um bônus
// só, o maior nível: provavel+legenda ≈ 627 mil, abaixo de qualquer
// verificado; possivel+provavel simultâneo também é um bônus só.
const screenshot4 = [
  { id: "verificado-2160p-remux", filename: "The.Odyssey.2026.2160p.UHD.BluRay.Remux.DV.TrueHD.Atmos.DUAL-Rick.SD", bitrate: 80, cached: true, audioLangs: ["English", "Portuguese (Brazil)"], subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "provavel-mais-legenda", filename: "The.Odyssey.2026.2160p.UHD.BluRay.DV.DDP5.1.Atmos.DUBLADO-GRUPO", bitrate: 30, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "possivel-mais-provavel-mais-legenda", filename: "The.Odyssey.2026.2160p.WEB-DL.DDP5.1.Atmos.DV.DUAL.AUDIO.PT-BR.DUAL-BiOMA", bitrate: 28, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
].map(enrich);
const s4 = byScore(screenshot4);
console.log("--- screenshot 4 A Odisseia (só score) ---");
for (const s of s4) console.log(`score=${s.score} ${s.id} categoria=${s.cat}`);
check("screenshot4: provavel+legenda = um bônus só (~627 mil)",
  screenshot4[1].cat === "Audio PT provavel (Included)" &&
  screenshot4[1].score > 600000 && screenshot4[1].score < 700000);
check("screenshot4: possivel+provavel+legenda = um bônus só (possivel)",
  screenshot4[2].cat === "Possivel audio PT" &&
  screenshot4[2].score > 600000 && screenshot4[2].score < 700000);
check("screenshot4: verificado 2160p Remux no topo, teto teórico 635.975",
  s4[0].id === "verificado-2160p-remux" &&
  screenshot4.every((s) => s.score <= 635975));

// Variantes do trash-guides-ptbr (branch stable, consulta 2026-12-21):
// BRASIL/BR + DUB, [audio-[EN+PT]], PORT-BR e [subs-[PT]] que os
// padrões anteriores não cobriam. NAO BRASIL DUB nunca casa como áudio.
const trash = [
  { id: "brasil-dub", filename: "Filme.2026.1080p.WEB-DL.BRASIL.DUB-GRUPO.mkv", bitrate: 12 },
  { id: "br-dub", filename: "Filme.2026.1080p.WEB-DL.BR.DUB-GRUPO.mkv", bitrate: 12 },
  { id: "dub-brasil", filename: "Filme.2026.1080p.WEB-DL.DUB.BRASIL-GRUPO.mkv", bitrate: 12 },
  { id: "audio-bracket-aninhado", filename: "Filme.2026.1080p.WEB-DL.[audio-[EN+PT]]-GRUPO.mkv", bitrate: 12 },
  { id: "nao-brasil-dub", filename: "Filme.2026.1080p.WEB-DL.NAO.BRASIL.DUB.Legendado-GRUPO.mkv", bitrate: 12, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "port-br-legendado", filename: "Filme.2026.1080p.WEB-DL.LEGENDADO.PORT-BR-GRUPO.mkv", bitrate: 12 },
  { id: "subs-bracket-aninhado", filename: "Filme.2026.1080p.WEB-DL.[subs-[PT]]-GRUPO.mkv", bitrate: 12 },
].map(enrich);
console.log("--- variantes trash-guides-ptbr ---");
for (const s of trash) console.log(`score=${s.score} ${s.id.padEnd(26)} categoria=${s.cat ?? "(nenhuma)"}`);
check("trash: BRASIL.DUB / BR.DUB / DUB.BRASIL = possivel audio PT",
  trash.slice(0, 3).every((s) => s.cat === "Possivel audio PT"));
check("trash: [audio-[EN+PT]] = possivel audio PT",
  trash[3].cat === "Possivel audio PT");
check("trash: NAO BRASIL DUB não casa como áudio (só legenda)",
  trash[4].cat === "Legenda PT confirmada");
check("trash: LEGENDADO PORT-BR e [subs-[PT]] = possivel legenda PT",
  trash[5].cat === "Possivel legenda PT" && trash[6].cat === "Possivel legenda PT");
check("trash: refino de qualidade (HDR10 175 < HDR10+ 200, Atmos 75, premium 100)",
  scoreOf("Imagem HDR10 declarada") === 175 &&
  scoreOf("Imagem HDR10+ - apenas bonus HDR10") === 200 &&
  scoreOf("Audio Atmos - desempate") === 75 &&
  scoreOf("TRASH grupo premium - desempate") === 100);


// Hierarquia de vídeo do trash-guides-ptbr (perfil 4K/HDR, branch
// stable, consulta 2026-12-21) — decisão de Ethan de seguir a dele:
// UHD Remux +7000 > FHD Remux +6750 > UHD BluRay +4000 > FHD BluRay
// +3500 > UHD Web +3000 > FHD Web +2500 > HD Remux +2250 > HD BluRay
// +2000 > HD Web +1750. Aqui: mesmos degraus reescalados com
// espaçamento de 2.000 (WEBRip logo abaixo do WEB-DL da mesma
// resolução; HD BluRay/Remux seguem numa categoria só, como antes).
// Bônus secundários somam no máximo 1.575 (T1 750 + DV 250 + lossless
// 200 + Atmos 75 + SeaDex 75 + premium 100 + cache 125; imagem e áudio
// são exclusivos por família via negate, T1/T2/T3 são grupos disjuntos),
// menos que o espaçamento: nenhum bônus inverte degrau adjacente.
// Fonte não classificada empata com o WEB-DL da resolução abaixo
// (UHD s/ fonte = FHD WEB-DL etc.): bônus reais desempatam, sem
// promover acima do degrau seguinte. Penalidades continuam
// rebaixando de verdade: LQ -12.500 sem bitrate alto (com bitrate
// alto medido, -2.400 — print Tenzing 2026-12-28) e upscale -11.250
// (UHD Remux upscale cai abaixo de UHD WEB-DL).
const hierarquia = ["UHD Remux", "FHD Remux", "UHD BluRay encode",
  "FHD BluRay encode", "UHD WEB-DL", "UHD WEBRip", "FHD WEB-DL",
  "FHD WEBRip", "HD BluRay ou Remux", "HD WEB-DL", "HD WEBRip"];
check("hierarquia trash: degraus decrescentes, espaçamento >= 2.000",
  hierarquia.every((n, i) => i === 0 ||
    scoreOf(hierarquia[i - 1]) - scoreOf(n) >= 2000) &&
  scoreOf("FHD Remux") > scoreOf("UHD BluRay encode") &&
  scoreOf("FHD Remux") > scoreOf("UHD WEB-DL"));
check("hierarquia trash: bônus secundários (máx 1.575) não invertem degrau",
  scoreOf("T1") + scoreOf("Imagem DV declarada") +
  scoreOf("Audio lossless anunciado no arquivo") +
  scoreOf("Audio Atmos - desempate") + scoreOf("SeaDex Best exato - somente anime") +
  scoreOf("TRASH grupo premium - desempate") + scoreOf("Em cache - desempate") === 1575);
const hier = [
  { id: "fhd-remux-dublado", filename: "Filme.2026.1080p.BluRay.REMUX.DUBLADO-GRUPO.mkv", bitrate: 35 },
  { id: "uhd-bluray-dublado", filename: "Filme.2026.2160p.BluRay.DUBLADO-GRUPO.mkv", bitrate: 45 },
  { id: "uhd-webdl-dublado", filename: "Filme.2026.2160p.WEB-DL.DUBLADO-GRUPO.mkv", bitrate: 25 },
  { id: "fhd-remux-legendado", filename: "Filme.2026.1080p.BluRay.REMUX-GRUPO.mkv", bitrate: 35, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "uhd-webdl-legendado", filename: "Filme.2026.2160p.WEB-DL-GRUPO.mkv", bitrate: 25, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "uhd-remux-legendado", filename: "Filme.2026.2160p.BluRay.REMUX-GRUPO.mkv", bitrate: 60, subtitleLangs: ["Portuguese (Brazil)"] },
].map(enrich);
const sh = byScore(hier);
console.log("--- hierarquia de vídeo trash-guides-ptbr ---");
for (const s of sh) console.log(`score=${s.score} ${s.id.padEnd(24)} categoria=${s.cat ?? "(nenhuma)"}`);
const posh = (id) => sh.findIndex((s) => s.id === id);
check("hierarquia: FHD Remux dublado > UHD BluRay dublado > UHD WEB-DL dublado",
  posh("fhd-remux-dublado") < posh("uhd-bluray-dublado") &&
  posh("uhd-bluray-dublado") < posh("uhd-webdl-dublado"));
check("hierarquia: FHD Remux legendado > UHD WEB-DL legendado",
  posh("fhd-remux-legendado") < posh("uhd-webdl-legendado"));
check("hierarquia: dublado FHD Remux > legendado UHD Remux (degrau de idioma)",
  posh("fhd-remux-dublado") < posh("uhd-remux-legendado") &&
  hier[0].score === 630400 && hier[5].score === 532400);

// Print 2026-12-21 08:27 (The Odyssey, TorBox/Comet): "falsos bluray
// de trackers públicos, como bludv". O item 7 declarava BluRay 1080p
// com 3,44 GB / 3,08 Mbps e ganhava o degrau FHD BluRay (22.000),
// acima dos WEB-DL 1080p reais de 10,8 GB / 8,17 Mbps. Nem o LQ
// pegava: o padrão de grupos com alerta não casa BLUDV depois de
// "DUAL-" (DUAL-WWW.BLUDV.COM). Correção em duas categorias ranked
// negativas, sem tocar no bloco de idioma:
// 1. "Falso BluRay/Remux (bitrate incompativel)" -16.000: bitrate()
//    da SEL (min/max, '5Mbps' ou bps; sem bitrate = 0 no código
//    oficial, daí o piso '1kbps') abaixo do plausível para a fonte:
//    UHD Remux ≤20, UHD BluRay ≤10, FHD Remux ≤12, FHD BluRay ≤6,
//    HD BluRay/Remux ≤3,5 Mbps. Bitrate é taxa, não depende de
//    duração (filme longo x episódio curto não muda o limiar).
//    Anime isento (BD x265 de anime é legítimo abaixo de 6 Mbps).
// 2. "BluRay/Remux de grupo com alerta (tracker publico)" -6.000:
//    grupo da lista de alerta (trash "bad"/Curupira) ou keyword
//    bludv, SÓ com BluRay/Remux declarado — WEB-DL do mesmo grupo
//    não é penalizado e o bônus de idioma fica intacto.
// FHD BluRay falso: 22.000-16.000-6.000 = 0 de qualidade, abaixo de
// FHD WEBRip (14.000) e do WEB-DL real; amplitude pior caso
// -36.150..+33.975 (~70.125) segue menor que o degrau de 100.000.
const falsoExpr = exprOf("Falso BluRay/Remux (bitrate incompativel)").expression;
const grupoExpr = exprOf("BluRay/Remux de grupo com alerta (tracker publico)").expression;
check("anti-falso-BluRay: limiares bitrate() com piso anti-desconhecido, anime fora",
  scoreOf("Falso BluRay/Remux (bitrate incompativel)") === -16000 &&
  ["'1kbps', '20Mbps'", "'1kbps', '10Mbps'", "'1kbps', '12Mbps'",
   "'1kbps', '6Mbps'", "'1kbps', '3.5Mbps'"].every((t) => falsoExpr.includes(t)) &&
  falsoExpr.includes("isAnime ? []"));
check("anti-falso-BluRay: grupo com alerta só com BluRay/Remux declarado",
  scoreOf("BluRay/Remux de grupo com alerta (tracker publico)") === -6000 &&
  grupoExpr.includes("keyword(streams, 'filename,releaseGroup', 'bludv')") &&
  grupoExpr.includes("'BluRay', 'BluRay REMUX'") && !grupoExpr.includes("WEB-DL"));
const print0827 = [
  { id: "uhd-remux-dual-byjames", filename: "The.Odyssey.2026.2160p.UHD.Blu-ray.Remux.HDR.HEVC.DTS-HD.MA.5.1-CINEPHILES.Dual-ByJames.mkv", bitrate: 67.2, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "fhd-remux-dual-lactato", filename: "The.Odyssey.2026.1080p.Blu-ray.Remux.AVC.DTS-HD.MA.5.1-CINEPHILES.DUAL-LACTATO.mkv", bitrate: 33.6, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "falso-bluray-bludv", filename: "2001.Uma.Odisseia.no.Espaco.1961.1080p.BluRay.5.1.x264.DUAL-WWW.BLUDV.COM.mkv", bitrate: 3.08, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "webdl-dual-bludv", filename: "A.Odisseia.2026.WEB-DL.1080p.x264.FULLHD.DUAL.5.1.mkv", bitrate: 8.17, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "webdl-dual-starck", filename: "A.Odisseia.no.Espaco.1961.1080p.WEB-DL.x264.FULLHD.DUAL.5.1-STARCKFILMES.mkv", bitrate: 8.17, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "bluray-legitimo-1080p", filename: "Filme.2026.1080p.BluRay.x264.DUAL-GRUPO.mkv", bitrate: 14, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "bluray-bludv-bitrate-alto", filename: "Filme.2026.1080p.BluRay.x264.DUAL-WWW.BLUDV.COM.mkv", bitrate: 14, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "falso-uhd-bluray", filename: "Filme.2026.2160p.BluRay.x265.DUAL-GRUPO.mkv", bitrate: 8, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "falso-uhd-remux", filename: "Filme.2026.2160p.BluRay.REMUX.x265.DUAL-GRUPO.mkv", bitrate: 15, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "bluray-sem-bitrate", filename: "Filme.2026.1080p.BluRay.x264.DUAL-GRUPO.mkv", cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
].map(enrich);
const sp = byScore(print0827);
console.log("--- print 08:27 falso BluRay BLUDV (só score) ---");
for (const s of sp) console.log(`score=${s.score} bitrate=${s.bitrate ?? "?"} ${s.id.padEnd(28)} categoria=${s.cat ?? "(nenhuma)"}`);
const posp = (id) => sp.findIndex((s) => s.id === id);
const byId = (id) => print0827.find((s) => s.id === id);
check("print0827: falso BluRay BLUDV abaixo dos WEB-DL reais (antes: 624.125)",
  posp("falso-bluray-bludv") > posp("webdl-dual-bludv") &&
  posp("falso-bluray-bludv") > posp("webdl-dual-starck") &&
  byId("falso-bluray-bludv").score === 599725);
check("print0827: FHD Remux legítimo 33,6 Mbps intacto, acima do falso",
  byId("fhd-remux-dual-lactato").score === 632525 &&
  posp("fhd-remux-dual-lactato") < posp("falso-bluray-bludv"));
check("print0827: BluRay 1080p legítimo (14 Mbps) sem penalidade",
  byId("bluray-legitimo-1080p").score === 626525);
check("print0827: BLUDV BluRay com bitrate alto só perde o grupo (-6.000)",
  byId("bluray-bludv-bitrate-alto").score === 620525);
check("print0827: falso UHD BluRay/Remux cai abaixo de UHD WEB-DL verificado (~622-624 mil)",
  byId("falso-uhd-bluray").score === 608925 &&
  byId("falso-uhd-remux").score === 617325);
check("print0827: BluRay sem bitrate conhecido não é penalizado",
  byId("bluray-sem-bitrate").score === 624125);
check("print0827: WEB-DL BLUDV/STARCK sem penalidade de grupo",
  byId("webdl-dual-bludv").score === 618125 &&
  byId("webdl-dual-starck").score === 618125);


// Print 2026-12-21 08:38 ("algo quebrou a priorização de dublados"):
// ordem estritamente por bitrate (prologue 1,02 Gbps no topo, extras,
// UHD BluRay/Remux sem PT) = seScore 0 para todos, conjunto ranked
// não atuando naquela instância/perfil. Auditoria com o parser
// oficial (StreamSelector.testSelect do upstream) nas 69 expressões:
// todas avaliam; limites padrão ok (maior 2.357 ≤ 3.000, total
// ~15,5 mil ≤ 50.000). Endurecimento: provavel dividido em 3
// (maior expressão agora 1.341) para caber em tetos menores de
// instância, sem mudar score nem exclusividade. Com o conjunto
// atuando, o mesmo cenário ordena dublado ~616-632 mil no topo e
// prologue/extras sem PT ≤ ~32 mil, apesar do bitrate gigante.
const print0838 = [
  { id: "prologue-sem-pt", filename: "The.Odyssey.Prologue.2025.IMAX.2160p.WEB-DL-hutaoing.mov", bitrate: 1020, cached: true, audioLangs: ["English"] },
  { id: "extras-sem-pt", filename: "the.odyssey.2026.extras.1080p.bluray.h264-risehd.mkv", bitrate: 226, cached: true, audioLangs: ["English"] },
  { id: "uhd-bluray-sem-pt", filename: "The.Odyssey.2026.V3.USA.UHD.Blu-ray.2160p.HDR.HEVC.TrueHD.7.1.Atmos-sh", bitrate: 82.6, cached: true, audioLangs: ["English"] },
  { id: "uhd-remux-dublado", filename: "The.Odyssey.2026.2160p.UHD.Blu-ray.Remux.HDR.HEVC.DTS-HD.MA.5.1-CINEPHILES.Dual-ByJames.mkv", bitrate: 67.2, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "fhd-remux-dublado-0838", filename: "The.Odyssey.2026.1080p.Blu-ray.Remux.AVC.DTS-HD.MA.5.1-CINEPHILES.DUAL-LACTATO.mkv", bitrate: 33.6, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "webdl-dublado-0838", filename: "A.Odisseia.2026.WEB-DL.1080p.x264.FULLHD.DUAL.5.1.mkv", bitrate: 8.17, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
].map(enrich);
const s38 = byScore(print0838);
console.log("--- print 08:38 priorização de dublados (só score) ---");
for (const s of s38) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id.padEnd(26)} categoria=${s.cat ?? "(nenhuma)"}`);
check("print0838: dublados no topo, prologue/extras sem PT ≤ ~32 mil no fim",
  s38.slice(0, 3).every((s) => s.score > 600000) &&
  s38.slice(3).every((s) => s.score <= 32000) &&
  s38[0].id === "uhd-remux-dublado");
check("print0838: ordem é score, não bitrate (prologue 1 Gbps por último entre sem-PT de qualidade menor ou abaixo dos dublados)",
  s38.findIndex((s) => s.id === "prologue-sem-pt") > 2);

// Print 2026-12-21 09:11 (How to Rob a Bank): 2 dublados com 🇧🇷 no
// formatter misturados entre legendados 💬 nos últimos resultados.
// A tag vinha do uLanguages (parsedFile.languages), mas nenhuma
// categoria de áudio casava o filename: "DUAL.5.1" sem grupo/título
// em português e lista "[Latino-Inglés-Portugués] vip.hdlatino.us".
// Com legenda PT no metadado, caíam em "Legenda PT confirmada"
// (~510-516 mil), ordenando pela qualidade entre os legendados.
// Correção: (1) ramo language(PT) + contexto de áudio sem contexto
// de legenda no Possivel (mesma fonte da tag); (2) lista de áudios
// entre colchetes com Portugués + Latino/Inglés e hdlatino+Portugués
// no padrão PT Audio declarado (alinhado em selo/[Dub]/defines).
// DUAL isolado sem PT parseado NÃO sobe: promoveria DUAL alemão/
// francês; título traduzido não é detectável genericamente.
check("print0911: Possivel tem ramo language(PT) + contexto audio sem legenda",
  exprOf("Possivel audio PT").expression.includes(
    "language(streams, 'Portuguese', 'Portuguese (Brazil)', 'Portuguese (Portugal)')"));
const print0911 = [
  { id: "legendado-1080p-webdl", filename: "How to Rob a Bank 2026 1080P AMZN WEB-DL DD+5.1 X265 POOTLED.mkv", bitrate: 4.75, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "dual-sem-grupo-titulo-pt", filename: "Como Roubar um Banco.2026.1080p.WEB-DL.x264.DUAL.5.1.mkv", bitrate: 3.32, cached: true, parsedLangs: ["Portuguese"], subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "legendado-1080p-webrip", filename: "How.to.Rob.a.Bank.2026.1080p.WEBRip.10Bit.DDP5.1.x265-NeoNoir.mkv", bitrate: 2.49, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "hdlatino-lista-audios", filename: "Cómo robar un banco (2026) [1080p] X265 [Latino-Inglés-Portugués] vip.hdlatino.us.mkv", bitrate: 3.16, cached: true, parsedLangs: ["Spanish", "Portuguese"], subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "legendado-2160p-ben", filename: "How.To.Rob.A.Bank.2026.2160p.AMZN.WEB-DL.DV.HDR10+[Ben The Men].mp4", bitrate: 20.8, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "dual-alemao", filename: "Filme.2026.1080p.WEB-DL.GERMAN.DL.mkv", bitrate: 12, cached: true, parsedLangs: ["German"] },
  { id: "hdlatino-sem-portugues", filename: "Filme (2026) [1080p] X265 [Latino-Inglés] vip.hdlatino.us.mkv", bitrate: 3.1, cached: true, parsedLangs: ["Spanish"] },
  { id: "ptbr-legendado", filename: "Filme.2026.1080p.WEB-DL.PT-BR.Legendado.mkv", bitrate: 12, cached: true, parsedLangs: ["Portuguese"], subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "dual-isolado-sem-pt", filename: "Movie.2026.1080p.WEB-DL.x264.DUAL.5.1.mkv", bitrate: 8, cached: true, parsedLangs: ["Dual Audio"] },
].map(enrich);
const s911 = byScore(print0911);
console.log("--- print 09:11 dublados entre legendados (só score) ---");
for (const s of s911) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id.padEnd(28)} categoria=${s.cat ?? "(nenhuma)"}`);
const pos911 = (id) => s911.findIndex((s) => s.id === id);
const byId911 = (id) => print0911.find((s) => s.id === id);
check("print0911: DUAL sem grupo (language PT + contexto) = possivel, acima dos legendados",
  byId911("dual-sem-grupo-titulo-pt").cat === "Possivel audio PT" &&
  byId911("dual-sem-grupo-titulo-pt").score === 613725 &&
  pos911("dual-sem-grupo-titulo-pt") < pos911("legendado-2160p-ben"));
check("print0911: [Latino-Inglés-Portugués] hdlatino = possivel, acima dos legendados",
  byId911("hdlatino-lista-audios").cat === "Possivel audio PT" &&
  byId911("hdlatino-lista-audios").score === 607725 &&
  pos911("hdlatino-lista-audios") < pos911("legendado-1080p-webdl"));
check("print0911: DUAL alemão e [Latino-Inglés] sem Portugués não sobem",
  byId911("dual-alemao").cat === null &&
  byId911("hdlatino-sem-portugues").cat === null);
check("print0911: PT-BR.Legendado continua legenda confirmada, abaixo dos dublados",
  byId911("ptbr-legendado").cat === "Legenda PT confirmada" &&
  pos911("ptbr-legendado") > pos911("hdlatino-lista-audios"));
check("print0911: DUAL isolado sem PT parseado não é promovido",
  byId911("dual-isolado-sem-pt").cat === null);

// Print 2026-12-21 09:33 (Dexter Resurrection S02E08, Nuvio):
// "Este primeiro release usenet fica no topo e não entendi o motivo.
// Funciona bem em debrid". O 1º (PMTP WEB-DL DV sem resolução no
// filename, 2,17 GB) tem metadado de faixa PT no Newznab -> "Audio
// PT verificado na faixa"; os DUAL-BiOMA 2160p Atmos só têm
// evidência de filename -> Possivel. Com degraus de certeza de
// 100.000 (800/700/600 mil), o verificado sem resolução (~804 mil)
// vencia o 2160p possivel (~620 mil) por ~184 mil — qualidade
// (~30 mil no máximo) nunca alcançava. Em debrid ninguém tem
// metadado de faixa, todos caem em possivel/provavel e a qualidade
// decide: por isso lá "funciona bem". Correção: certeza vira
// desempate (602/601/600 mil); dentro dos dublados manda a
// hierarquia de vídeo, como na regra do Ethan. Trade-off: possivel
// falso (filename mentindo) pode passar verificado de qualidade
// menor — mitigado porque possivel exige evidência forte (grupo PT
// + contexto DUAL, marcador declarado, language PT + contexto).
const print0933 = [
  { id: "pmtp-sem-resolucao-verificado", filename: "Dexter.Ressurreicao.S02E08.PMTP.WEB-DL.DDP5.1.DV.HDR.H.265.DUAL-PiA", bitrate: 5.47, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "2160p-atv-dual-bioma", filename: "Dexter.Resurrection.S02E08.2160p.ATV.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-BiOMA", bitrate: 30.2, cached: true },
  { id: "2160p-amzn-dual-bioma", filename: "Dexter.Resurrection.S02E08.2160p.AMZN.WEB-DL.DDP5.1.Atmos.H.265.DUAL-BiOMA", bitrate: 19.2, cached: true },
  { id: "1080p-webdl-dual", filename: "Dexter.Resurrection.S02E08.1080p.WEB-DL.DDP5.1.H.265.DUAL-BiOMA", bitrate: 9.64, cached: true },
  { id: "2160p-verificado-desempate", filename: "Dexter.Resurrection.S02E08.2160p.ATV.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-BiOMA", bitrate: 30.2, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "2160p-legendado-0933", filename: "Dexter.Resurrection.S02E08.2160p.WEB-DL.PT-BR.Legendado-GRUPO.mkv", bitrate: 25, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
].map(enrich);
const s933 = byScore(print0933);
console.log("--- print 09:33 usenet verificado x possivel (só score) ---");
for (const s of s933) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id.padEnd(32)} categoria=${s.cat ?? "(nenhuma)"}`);
const pos933 = (id) => s933.findIndex((s) => s.id === id);
const byId933 = (id) => print0933.find((s) => s.id === id);
check("print0933: PMTP é verificado, BiOMA é possivel (causa do print)",
  byId933("pmtp-sem-resolucao-verificado").cat === "Audio PT verificado na faixa" &&
  byId933("2160p-atv-dual-bioma").cat === "Possivel audio PT");
check("print0933: 2160p possivel acima do verificado sem resolução",
  pos933("2160p-atv-dual-bioma") < pos933("pmtp-sem-resolucao-verificado") &&
  pos933("2160p-amzn-dual-bioma") < pos933("pmtp-sem-resolucao-verificado") &&
  byId933("pmtp-sem-resolucao-verificado").score === 606475);
check("print0933: verificado 2160p vence possivel 2160p no desempate (+2.000)",
  s933[0].id === "2160p-verificado-desempate" &&
  byId933("2160p-verificado-desempate").score ===
    byId933("2160p-atv-dual-bioma").score + 2000);
check("print0933: legendado abaixo de qualquer áudio PT",
  pos933("2160p-legendado-0933") === s933.length - 1);

// Print 2026-12-21 09:42 (Dexter Resurrection S02E08, pós-PR #17
// "Funcionou"): o 4º item, 1080p AMZN WEB-DL "...H.264.pt-BR.ENG-LCD"
// com selo DUBLADO + 🇧🇷, ficou ABAIXO de dois 2160p legendados 💬
// (playWEB/NORViNE). "pt-BR.ENG" é lista de faixas de áudio (pt-BR +
// ENG), mas nenhum padrão casava: pt-BR sozinho deliberadamente não
// promove (pode ser legenda), não há DUAL/DUBLADO/MULTI para o ramo
// language(PT)+contexto do PR #16 e LCD só está nas listas de grupo
// (grupo + contexto de áudio). Só casava "PT Marcador sem trilha" e,
// com legenda PT no metadado, caía em "Legenda PT confirmada"
// (516.225), abaixo dos 2160p legendados (520.225/520.125). A 🇧🇷
// vinha do uLanguages (idioma parseado do filename).
// Correção: lista de códigos de idioma contendo PT no padrão
// "PT Audio declarado" — código PT (pt-BR/pt-PT/ptBR/POR/PT) adjacente
// a outro código (ENG/EN/SPA/LAT/ITA/...) com separador . - _ + ou
// espaço, em qualquer ordem. Não promove: pt-BR sozinho,
// pt-BR.Legendado, lista de legendas (SUBS.pt-BR.ENG, [subs pt-BR
// eng], pt-BR.ENG.SUB), ENG sozinho, NAO DUBLADO antes da lista.
// Alinhado no selo dublado2, no [Dub] e nos defines do StreamNZB
// (define própria, RE2 sem lookbehind). Pós-fix o LCD é Possivel
// (617.425 com a faixa de bitrate): acima dos legendados e do PMTP
// resolução (606.475) — dentro dos dublados manda a qualidade
// (PR #17), e FHD WEB-DL > WEB-DL sem resolução declarada.
const print0942 = [
  { id: "pmtp-verificado-0942", filename: "Dexter.Ressurreicao.S02E08.PMTP.WEB-DL.DDP5.1.DV.HDR.H.265.DUAL-PiA", bitrate: 5.47, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "2160p-playweb-legendado", filename: "Dexter.Resurrection.S02E08.Rule.Number.One.2160p.SKST.WEB-DL.DD_5.1.H.265-playWEB", bitrate: 19.3, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "2160p-norvine-legendado", filename: "Dexter.Resurrection.S02E08.NORDiC.2160p.SKST.WEB-DL.H.265-NORViNE", bitrate: 16.6, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "1080p-ptbr-eng-lcd", filename: "Dexter.Resurrection.S02E08.Rule.Number.One.1080p.AMZN.WEB-DL.DDP5.1.H.264.pt-BR.ENG-LCD", bitrate: 9.64, cached: true, parsedLangs: ["Portuguese (Brazil)", "English"], subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "eng-ptbr", filename: "Filme.2026.1080p.WEB-DL.ENG.pt-BR-GRUPO.mkv", bitrate: 12, cached: true },
  { id: "ptbr-eng-hifen", filename: "Filme.2026.1080p.WEB-DL.pt-BR-ENG.mkv", bitrate: 12, cached: true },
  { id: "por-eng", filename: "Filme.2026.1080p.WEB-DL.POR.ENG-GRUPO.mkv", bitrate: 12, cached: true },
  { id: "eng-por", filename: "Filme.2026.1080p.WEB-DL.ENG.POR-GRUPO.mkv", bitrate: 12, cached: true },
  { id: "ptbr-eng-minusculo", filename: "Filme.2026.1080p.WEB-DL.ptBR.eng-GRUPO.mkv", bitrate: 12, cached: true },
  { id: "en-mais-pt", filename: "Filme.2026.1080p.WEB-DL.EN+PT-GRUPO.mkv", bitrate: 12, cached: true },
  { id: "ptbr-sozinho", filename: "Filme.2026.1080p.WEB-DL.pt-BR-LCD.mkv", bitrate: 12, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "ptbr-legendado-0942", filename: "Filme.2026.1080p.WEB-DL.PT-BR.Legendado-GRUPO.mkv", bitrate: 12, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "subs-ptbr-eng", filename: "Filme.2026.1080p.WEB-DL.SUBS.pt-BR.ENG-GRUPO.mkv", bitrate: 12, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "subs-bracket-ptbr-eng", filename: "Filme.2026.1080p.WEB-DL.[subs pt-BR eng]-GRUPO.mkv", bitrate: 12, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "eng-sozinho", filename: "Filme.2026.1080p.WEB-DL.ENG-GRUPO.mkv", bitrate: 12, cached: true },
  { id: "ptbr-sub", filename: "Filme.2026.1080p.WEB-DL.pt-BR.SUB-GRUPO.mkv", bitrate: 12, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "ptbr-eng-sub", filename: "Filme.2026.1080p.WEB-DL.pt-BR.ENG.SUB-GRUPO.mkv", bitrate: 12, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "nao-dublado-lista-codigos", filename: "Filme.2026.1080p.WEB-DL.NAO.DUBLADO.pt-BR.ENG-GRUPO.mkv", bitrate: 12, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
].map(enrich);
const s942 = byScore(print0942);
console.log("--- print 09:42 lista de códigos pt-BR.ENG (só score) ---");
for (const s of s942) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id.padEnd(28)} categoria=${s.cat ?? "(nenhuma)"}`);
const pos942 = (id) => s942.findIndex((s) => s.id === id);
const byId942 = (id) => print0942.find((s) => s.id === id);
check("print0942: pt-BR.ENG-LCD = possivel (617.425), acima dos 2160p legendados",
  byId942("1080p-ptbr-eng-lcd").cat === "Possivel audio PT" &&
  byId942("1080p-ptbr-eng-lcd").score === 617425 &&
  pos942("1080p-ptbr-eng-lcd") < pos942("2160p-playweb-legendado") &&
  pos942("1080p-ptbr-eng-lcd") < pos942("2160p-norvine-legendado"));
check("print0942: LCD acima do PMTP verificado sem resolução (qualidade manda, PR #17)",
  pos942("1080p-ptbr-eng-lcd") < pos942("pmtp-verificado-0942") &&
  byId942("pmtp-verificado-0942").score === 606475);
check("print0942: variantes da lista casam possivel (ENG.pt-BR, pt-BR-ENG, POR.ENG, ENG.POR, ptBR.eng, EN+PT)",
  ["eng-ptbr", "ptbr-eng-hifen", "por-eng", "eng-por", "ptbr-eng-minusculo", "en-mais-pt"]
    .every((id) => byId942(id).cat === "Possivel audio PT"));
check("print0942: pt-BR sozinho e PT-BR.Legendado continuam legenda confirmada",
  byId942("ptbr-sozinho").cat === "Legenda PT confirmada" &&
  byId942("ptbr-legendado-0942").cat === "Legenda PT confirmada");
check("print0942: lista de legendas não promove (SUBS.pt-BR.ENG, [subs pt-BR eng], pt-BR.ENG.SUB)",
  ["subs-ptbr-eng", "subs-bracket-ptbr-eng", "ptbr-eng-sub"]
    .every((id) => byId942(id).cat === "Legenda PT confirmada"));
check("print0942: ENG sozinho sem categoria; pt-BR.SUB é legenda",
  byId942("eng-sozinho").cat === null &&
  byId942("ptbr-sub").cat === "Legenda PT confirmada");
check("print0942: NAO DUBLADO antes da lista não casa como áudio",
  byId942("nao-dublado-lista-codigos").cat === "Legenda PT confirmada");


// Print 2026-12-22 (Tulsa King T4E10): três 2160p WEB-DL DV DUAL no
// topo, mas o 1º era o PMTP de 994 MB / 3,15 Mbps sem Atmos, acima
// dos DUAL-BiOMA DV Atmos de 17,9 e 28,4 Mbps. Causa: PMTP (usenet
// com metadado de faixa) é "Audio PT verificado" (+2.000 sobre
// possivel) e não havia score de bitrate — só a penalidade de falso
// BluRay/Remux, que não alcança WEB-DL. DV (+250) é igual nos três.
// Correção: faixas de bitrate relativas à resolução (ver bitrateBand
// acima). Antes: PMTP 622.475 > AMZN = ATV 620.550. Depois:
// ATV 622.950 (alto +2.400) > AMZN 621.750 (bom +1.200) >
// PMTP 620.075 (muito baixo -2.400). A certeza continua desempate
// quando o bitrate é comparável (print 09:33 segue verde).
const bandas = ["Bitrate alto para a resolucao", "Bitrate bom para a resolucao",
  "Bitrate baixo para a resolucao", "Bitrate muito baixo para a resolucao"];
check("bitrate: faixas +2.400/+1.200/-1.200/-2.400 em ordem, uma só por stream (negate das acima)",
  bandas.map(scoreOf).join() === "2400,1200,-1200,-2400" &&
  bandas.every((n, i) => i === 0 || posicao.get(bandas[i - 1]) < posicao.get(n)) &&
  bandas.slice(1).every((n, i) =>
    bandas.slice(0, i + 1).every((h) => exprOf(n).expression.includes(`'${h}'`))));
check("bitrate: limiares por resolução, piso anti-desconhecido e anime fora das negativas",
  ["'25Mbps'", "'14Mbps'", "'8Mbps'", "'15Mbps'", "'9Mbps'", "'5Mbps'"]
    .every((t) => exprOf(bandas[0]).expression.includes(t) ||
      exprOf(bandas[1]).expression.includes(t)) &&
  exprOf(bandas[3]).expression.includes("'1kbps'") &&
  bandas.slice(2).every((n) => exprOf(n).expression.includes("isAnime ? []")));
check("bitrate: amplitude 4.800 não inverte FHD Remux x UHD WEB-DL nem o idioma",
  scoreOf("FHD Remux") - 2400 > scoreOf("UHD WEB-DL") + 2400 + 1575 &&
  602000 + 30000 + 1575 + 2400 === 635975 && 635975 < 1000000 &&
  (30000 + 1575 + 2400) - (-33750 - 2400) < 100000);
const tulsa = [
  { id: "pmtp-dv-3mbps-verificado", filename: "Tulsa.King.S04E10.2160p.PMTP.WEB-DL.DDP5.1.DV.HDR.H.265.DUAL-PiA", bitrate: 3.15, cached: true, audioLangs: ["English", "Portuguese (Brazil)"] },
  { id: "amzn-dv-atmos-18mbps", filename: "Tulsa.King.S04E10.2160p.AMZN.WEB-DL.DDP5.1.Atmos.DV.H.265.DUAL-BiOMA", bitrate: 17.9, cached: true },
  { id: "atv-dv-atmos-28mbps", filename: "Tulsa.King.S04E10.2160p.ATV.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-BiOMA", bitrate: 28.4, cached: true },
  { id: "dv-bitrate-baixo", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.DV.HDR.H.265.DUAL-BiOMA.mkv", bitrate: 6, cached: true },
  { id: "hdr-bitrate-alto", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.HDR.H.265.DUAL-BiOMA.mkv", bitrate: 28, cached: true },
  { id: "dv-bitrate-igual", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.DV.HDR.H.265.DUAL-BiOMA.mkv", bitrate: 20, cached: true },
  { id: "hdr-bitrate-igual", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.HDR.H.265.DUAL-BiOMA.mkv", bitrate: 20, cached: true },
  { id: "dv-sem-bitrate", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.DV.HDR.H.265.DUAL-BiOMA.mkv", cached: true },
  { id: "dublado-fraco-720p", filename: "Filme.2026.720p.WEB-DL.DUBLADO-GRUPO.mkv", bitrate: 1.5, cached: true },
  { id: "legendado-forte-remux", filename: "Filme.2026.2160p.BluRay.REMUX-GRUPO.mkv", bitrate: 80, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "fhd-remux-bitrate-minimo", filename: "Filme.2026.1080p.BluRay.REMUX.DUBLADO-GRUPO.mkv", bitrate: 13, cached: true },
  { id: "uhd-webdl-bitrate-maximo", filename: "Filme.2026.2160p.WEB-DL.DUBLADO-GRUPO.mkv", bitrate: 40, cached: true },
  { id: "uhd-webdl-4mbps", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.DV.H.265.DUAL-BiOMA.mkv", bitrate: 4, cached: true },
  { id: "fhd-webdl-16mbps", filename: "Filme.2026.1080p.WEB-DL.DDP5.1.DUAL-BiOMA.mkv", bitrate: 16, cached: true },
  { id: "anime-1080p-3mbps", filename: "Anime.2026.1080p.WEB-DL.DUBLADO-GRUPO.mkv", bitrate: 3, cached: true, isAnime: true },
  { id: "nao-anime-1080p-3mbps", filename: "Filme.2026.1080p.WEB-DL.DUBLADO-GRUPO.mkv", bitrate: 3, cached: true },
].map(enrich);
const st = byScore(tulsa);
console.log("--- print Tulsa King: bitrate como balizador (só score) ---");
for (const s of st) console.log(`score=${s.score} bitrate=${s.bitrate ?? "?"} ${s.id.padEnd(28)} categoria=${s.cat ?? "(nenhuma)"}`);
const post = (id) => st.findIndex((s) => s.id === id);
const byIdT = (id) => tulsa.find((s) => s.id === id);
check("tulsa: ATV 28,4 > AMZN 17,9 > PMTP 3,15 verificado (antes PMTP no topo)",
  post("atv-dv-atmos-28mbps") < post("amzn-dv-atmos-18mbps") &&
  post("amzn-dv-atmos-18mbps") < post("pmtp-dv-3mbps-verificado") &&
  byIdT("atv-dv-atmos-28mbps").score === 622950 &&
  byIdT("amzn-dv-atmos-18mbps").score === 621750 &&
  byIdT("pmtp-dv-3mbps-verificado").score === 620075);
check("bitrate: DV de bitrate baixo perde para HDR de bitrate alto no mesmo degrau",
  post("hdr-bitrate-alto") < post("dv-bitrate-baixo"));
check("bitrate: com bitrate igual, DV continua vencendo HDR",
  post("dv-bitrate-igual") < post("hdr-bitrate-igual") &&
  byIdT("dv-bitrate-igual").score - byIdT("hdr-bitrate-igual").score === 100);
check("bitrate: desconhecido é neutro (entre bom e baixo, sem penalidade)",
  byIdT("dv-sem-bitrate").score === 620475 &&
  post("dv-bitrate-igual") < post("dv-sem-bitrate") &&
  post("dv-sem-bitrate") < post("dv-bitrate-baixo"));
check("bitrate: dublado fraco (720p 1,5 Mbps) segue acima de legendado forte (Remux 80 Mbps)",
  post("dublado-fraco-720p") < post("legendado-forte-remux"));
check("bitrate: hierarquia canônica intacta (FHD Remux > UHD WEB-DL mesmo no extremo)",
  post("fhd-remux-bitrate-minimo") < post("uhd-webdl-bitrate-maximo"));
check("bitrate: extremo cruza degrau adjacente de propósito (1080p 16 Mbps > 2160p DV 4 Mbps)",
  post("fhd-webdl-16mbps") < post("uhd-webdl-4mbps"));
check("bitrate: anime isento da faixa negativa, não-anime não",
  byIdT("anime-1080p-3mbps").score === 616125 &&
  byIdT("nao-anime-1080p-3mbps").score === 613725);

// Print Tenzing (2026-12-28, filme, Global Score>Bitrate>Seeders já
// ajustado): 1080p DUAL de 3,2-3,6 Mbps acima do 2160p WEB-DL DV
// HDR10+ MULTI[Ben The Men] de 28,3 GB / 30,4 Mbps entre os dublados.
// Causa: Ben The Men está na lista LQ do trash (TRASH LQ Release
// Title) e levava -12.500 plenos, mais que a diferença de qualidade
// (UHD WEB-DL + faixa alta + DV = 22.650 contra FHD WEB-DL + faixa
// baixa/muito baixa = 14.800/13.600). Antes: 614.925 / 613.725 /
// 613.725 / 610.275. Correção: LQ com bitrate alto medido para a
// resolução leva -250 (categoria "LQ com bitrate alto", desempate:
// grupo suspeito perde para release equivalente, qualidade medida
// decide); sem bitrate alto, -12.500 intactos. Depois: 2160p
// 622.525 no topo. Print Clayface (2026-12-28): com -2.400 o
// 2160p DV/HDR [Ben The Men] de 23,73 GB / 29 Mbps (622.550) ainda
// perdia para UHD WEB-DL menores (624.700/623.625/623.425); com
// -250 empata 624.700 com o BiOMA e vence no bitrate (29 > 26).
const tenzing = [
  { id: "tenzing-1080-dual-starck", filename: "Tenzing.2026.WEB-DL.1080p.x264.DUAL.5.1-STARCKFILMES.mkv", bitrate: 3.58, cached: true, parsedLangs: ["Portuguese (Brazil)"] },
  { id: "tenzing-1080-dual-a", filename: "Tenzing 2026 WEB-DL 1080p x264 DUAL 5.1.mkv", bitrate: 3.46, cached: true, parsedLangs: ["Portuguese (Brazil)"] },
  { id: "tenzing-1080-dual-b", filename: "Tenzing.2026.1080p.WEB-DL.x264.DUAL.5.1.mkv", bitrate: 3.22, cached: true, parsedLangs: ["Portuguese (Brazil)"] },
  { id: "tenzing-2160-multi-ben", filename: "Tenzing.2026.2160p.WEB-DL.DV.HDR10+.MULTI[Ben The Men].mkv", bitrate: 30.4, cached: true, parsedLangs: ["Portuguese (Brazil)"] },
  { id: "tenzing-2160-multi-ben-baixo", filename: "Tenzing.2026.2160p.WEB-DL.DV.HDR10+.MULTI[Ben The Men].mkv", bitrate: 6, cached: true, parsedLangs: ["Portuguese (Brazil)"] },
].map(enrich);
const stz = byScore(tenzing);
console.log("--- print Tenzing: LQ com bitrate alto (só score) ---");
for (const s of stz) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id} categoria=${s.cat}`);
const postz = (id) => stz.findIndex((s) => s.id === id);
check("tenzing: 2160p MULTI[Ben The Men] 30,4 Mbps no topo dos dublados",
  postz("tenzing-2160-multi-ben") === 0 &&
  tenzing[3].score === 622775 && tenzing[0].score === 614925);
check("tenzing: Ben com áudio PT sem penalidade de grupo mesmo com bitrate baixo (só faixa -1.200)",
  tenzing[4].score === 619175);
check("tenzing: LQ pleno -12.500, LQ bitrate alto -250, expressões com negate do bitrate alto",
  scoreOf("LQ") === -12500 && scoreOf("LQ com bitrate alto") === -250 &&
  exprOf("LQ").expression.includes("negate(merge(bitrate(resolution(streams, '2160p'), '25Mbps'") &&
  exprOf("LQ com bitrate alto").expression.includes("negate(negate(merge(bitrate(resolution(streams, '2160p'), '25Mbps'"));

// Print Clayface (2026-12-28): todos UHD WEB-DL verificados (602.000),
// cached. Decomposição do print: BiOMA 624.700 (faixa alta 26 Mbps +
// DDP 100 + Atmos 75 + cache 125), C76 HDR10+ 623.625 (faixa boa
// 21 Mbps + HDR10+ 200 + DDP 100 + cache), Meteor SDR 623.425 (faixa
// boa 16 Mbps + DDP 100 + cache), Ben The Men DV/HDR 622.550 (faixa
// alta 29 Mbps + DV 250 + DDP 100 + Atmos 75 + cache - LQ alto
// 2.400), FHD 618.225. O maior/melhor perdia só pela penalidade LQ.
const clayface = [
  { id: "clayface-bioma", filename: "Clayface.2026.2160p.WEB-DL.DDP5.1.Atmos.DUAL-BiOMA.mkv", bitrate: 26, cached: true, audioLangs: ["Portuguese (Brazil)"] },
  { id: "clayface-c76", filename: "Clayface.2026.2160p.WEB-DL.HDR10+.DDP5.1.DUAL-C76.mkv", bitrate: 21, cached: true, audioLangs: ["Portuguese (Brazil)"] },
  { id: "clayface-meteor", filename: "Clayface.2026.2160p.WEB-DL.SDR.DDP5.1-Meteor.mkv", bitrate: 16, cached: true, audioLangs: ["Portuguese (Brazil)"] },
  { id: "clayface-ben", filename: "Clayface.2026.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos[Ben The Men].mkv", bitrate: 29, cached: true, audioLangs: ["Portuguese (Brazil)"] },
  { id: "clayface-fhd", filename: "Clayface.2026.1080p.WEB-DL.DDP5.1.DUAL-BiOMA.mkv", bitrate: 8, cached: true, audioLangs: ["Portuguese (Brazil)"] },
].map(enrich);
const scf = byScore(clayface);
console.log("--- print Clayface: LQ alto como desempate (só score) ---");
for (const s of scf) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id} categoria=${s.cat}`);
check("clayface: Ben The Men DV/HDR 29 Mbps no topo sem penalidade (624.950 > BiOMA 624.700)",
  scf[0].id === "clayface-ben" && clayface[3].score === 624950 && clayface[0].score === 624700);
check("clayface: ordem BiOMA > C76 > Meteor > FHD preservada",
  scf.map((s) => s.id).join(",") === "clayface-ben,clayface-bioma,clayface-c76,clayface-meteor,clayface-fhd" &&
  clayface[1].score === 623625 && clayface[2].score === 623425 && clayface[4].score === 618225);


// Ben The Men/BTM sem penalidade de grupo com áudio PT (regra Ethan
// 2026-12-28); sem áudio PT (legenda só ou nada), regra geral.
const benBtm = [
  { id: "btm-dual-webdl", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.DUAL-BTM.mkv", bitrate: 20, cached: true },
  { id: "btm-multi-bluray-pt", filename: "Filme.2026.2160p.BluRay.MULTI-BTM.mkv", bitrate: 30, cached: true, audioLangs: ["Portuguese (Brazil)"] },
  { id: "ben-bluray-pt", filename: "Filme.2026.2160p.BluRay.REMUX.MULTI-Ben.The.Men.mkv", bitrate: 60, cached: true, audioLangs: ["Portuguese (Brazil)"] },
  { id: "ben-sem-pt", filename: "Filme.2026.2160p.WEB-DL.DV.HDR10+[Ben The Men].mkv", bitrate: 20.8, cached: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "btm-sem-pt", filename: "Filme.2026.2160p.BluRay-BTM.mkv", bitrate: 30, cached: true, audioLangs: ["English"] },
].map(enrich);
const sbb = byScore(benBtm);
console.log("--- Ben The Men/BTM: isenção só com áudio PT (só score) ---");
for (const s of sbb) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id} categoria=${s.cat ?? "(nenhuma)"}`);
const byIdBb = (id) => benBtm.find((s) => s.id === id);
check("btm: DUAL-BTM é áudio PT provavel e sem LQ (621.425)",
  byIdBb("btm-dual-webdl").cat === "Audio PT provavel (Included)" &&
  byIdBb("btm-dual-webdl").score === 621425);
check("btm: MULTI-BTM BluRay com faixa PT sem LQ nem alerta (628.525)",
  byIdBb("btm-multi-bluray-pt").score === 628525);
check("ben: Remux MULTI-Ben.The.Men com faixa PT sem penalidade de grupo (634.525)",
  byIdBb("ben-bluray-pt").score === 634525);
check("ben/btm sem áudio PT mantêm penalidade (legenda só não isenta)",
  byIdBb("ben-sem-pt").cat === "Legenda PT confirmada" &&
  byIdBb("ben-sem-pt").score === 509075 &&
  byIdBb("btm-sem-pt").cat === null && byIdBb("btm-sem-pt").score === 20275);

// Anime (regras do prowjack, pedido Ethan 2026-12-28): Multi de
// ToonsHub/Varyg é dublado; demais só com áudio PT confirmado
// (faixa/fonte/explícito); dual/multi solto não promove (A=ja,en);
// {Tags:A=} sem PT veta filename, S=ptbr é legenda; [LEG] legenda
// declarada, exceção Multi-ToonsHub/Varyg vence; legendado PT abaixo.
const anime = [
  { id: "anime-multi-toonshub", filename: "Anime.2026.1080p.WEB-DL.MULTI-ToonsHub.mkv", bitrate: 8, cached: true, isAnime: true },
  { id: "anime-multi-varyg", filename: "Anime.2026.1080p.WEB-DL.MULTI-VARYG.mkv", bitrate: 8, cached: true, isAnime: true },
  { id: "anime-multi-outro-grupo", filename: "Anime.2026.1080p.WEB-DL.MULTI-SiGLA.mkv", bitrate: 8, cached: true, isAnime: true },
  { id: "anime-multi-confirmado", filename: "Anime.2026.1080p.WEB-DL.MULTI-SiGLA.mkv", bitrate: 8, cached: true, isAnime: true, audioLangs: ["Portuguese (Brazil)"] },
  { id: "anime-dual-solto-ptbr", filename: "Anime.2026.1080p.WEB-DL.DUAL.mkv", bitrate: 8, cached: true, isAnime: true, parsedLangs: ["Portuguese (Brazil)"] },
  { id: "anime-dual-grupo-br", filename: "Anime.2026.1080p.WEB-DL.DUAL-SiGLA.mkv", bitrate: 8, cached: true, isAnime: true },
  { id: "anime-leg", filename: "Anime.2026.1080p.WEB-DL.[LEG].[COMANDOTORRENTS.COM].mkv", bitrate: 8, cached: true, isAnime: true },
  { id: "anime-leg-multi-toonshub", filename: "Anime.2026.1080p.WEB-DL.[LEG].MULTI-ToonsHub.mkv", bitrate: 8, cached: true, isAnime: true },
  { id: "anime-tags-sem-pt", filename: "Anime.2026.1080p.WEB-DL.DUAL-GRUPO.{Tags:A=ja,en;S=ptbr}.mkv", bitrate: 8, cached: true, isAnime: true },
  { id: "anime-tags-com-pt", filename: "Anime.2026.1080p.WEB-DL.{Tags:A=ja,ptbr;S=en}.mkv", bitrate: 8, cached: true, isAnime: true },
  { id: "anime-legendado-pt", filename: "Anime.2026.1080p.WEB-DL.MULTI-SiGLA.mkv", bitrate: 8, cached: true, isAnime: true, subtitleLangs: ["Portuguese (Brazil)"] },
  { id: "filme-multi-bioma", filename: "Filme.2026.1080p.WEB-DL.MULTI-BiOMA.mkv", bitrate: 8, cached: true },
].map(enrich);
const san = byScore(anime);
console.log("--- anime: Multi ToonsHub/Varyg dublado, confirmado, legendado (só score) ---");
for (const s of san) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id} categoria=${s.cat ?? "(nenhuma)"}`);
const byIdAn = (id) => anime.find((s) => s.id === id);
check("anime: Multi ToonsHub/Varyg dublado (provavel 600 mil)",
  byIdAn("anime-multi-toonshub").cat === "Audio PT provavel (Included)" &&
  byIdAn("anime-multi-varyg").cat === "Audio PT provavel (Included)" &&
  byIdAn("anime-multi-toonshub").score === 616125);
check("anime: Multi outro grupo sem confirmação não é dublado; com faixa PT é verificado",
  byIdAn("anime-multi-outro-grupo").cat === null &&
  byIdAn("anime-multi-confirmado").cat === "Audio PT verificado na faixa" &&
  byIdAn("anime-multi-confirmado").score === 618125);
check("anime: dual solto com marcador PT não promove (indício); DUAL-grupo BR promove",
  byIdAn("anime-dual-solto-ptbr").cat === null &&
  byIdAn("anime-dual-grupo-br").cat === "Audio PT provavel (Included)");
check("anime: [LEG] é legenda; [LEG]+Multi-ToonsHub é dublado (exceção)",
  byIdAn("anime-leg").cat === "Possivel legenda PT" &&
  byIdAn("anime-leg-multi-toonshub").cat === "Audio PT provavel (Included)");
check("anime: Tags A sem PT veta e S=ptbr é legenda; Tags A com ptbr é áudio PT",
  byIdAn("anime-tags-sem-pt").cat === "Possivel legenda PT" &&
  byIdAn("anime-tags-com-pt").cat === "Possivel audio PT");
check("anime: legendado PT confirmado abaixo de todo dublado; filme Multi-BiOMA intacto",
  byIdAn("anime-legendado-pt").cat === "Legenda PT confirmada" &&
  byIdAn("anime-legendado-pt").score < byIdAn("anime-multi-toonshub").score &&
  byIdAn("filme-multi-bioma").cat === "Possivel audio PT");

// Grupos BR novos (pedido Ethan 2026-12-28): dual/multi-JXF,
// dual/multi-LuanHarper e dual/multi-LUP1N sao audio PT provavel/
// possivel como os demais dual-<grupo BR>; grupo sozinho nao promove
// e em anime o dual-<grupo BR> continua provavel (multi solto nao).
const gruposNovos = [
  { id: "dual-jxf", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.DUAL-JXF.mkv", bitrate: 20, cached: true },
  { id: "multi-jxf", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.MULTI-JXF.mkv", bitrate: 20, cached: true },
  { id: "dual-luanharper", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.DUAL-LuanHarper.mkv", bitrate: 20, cached: true },
  { id: "multi-luanharper", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.MULTI-LuanHarper.mkv", bitrate: 20, cached: true },
  { id: "dual-lup1n", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.DUAL-LUP1N.mkv", bitrate: 20, cached: true },
  { id: "multi-lup1n", filename: "Filme.2026.2160p.WEB-DL.DDP5.1.MULTI-LUP1N.mkv", bitrate: 20, cached: true },
  { id: "jxf-sozinho", filename: "Filme.2026.2160p.WEB-DL.DDP5.1-JXF.mkv", bitrate: 20, cached: true },
  { id: "anime-dual-jxf", filename: "Anime.2026.1080p.WEB-DL.DUAL-JXF.mkv", bitrate: 8, cached: true, isAnime: true },
  { id: "anime-multi-lup1n", filename: "Anime.2026.1080p.WEB-DL.MULTI-LUP1N.mkv", bitrate: 8, cached: true, isAnime: true },
].map(enrich);
const sgn = byScore(gruposNovos);
console.log("--- grupos novos JXF/LuanHarper/LUP1N (so score) ---");
for (const s of sgn) console.log(`score=${s.score} bitrate=${s.bitrate} ${s.id} categoria=${s.cat ?? "(nenhuma)"}`);
const byIdGn = (id) => gruposNovos.find((s) => s.id === id);
check("grupos novos: dual/multi-JXF, LuanHarper e LUP1N sao audio PT (600 mil)",
  ["dual-jxf", "multi-jxf", "dual-luanharper", "multi-luanharper", "dual-lup1n", "multi-lup1n"]
    .every((id) => ["Possivel audio PT", "Audio PT provavel (Included)"].includes(byIdGn(id).cat)));
check("grupos novos: JXF sozinho nao promove; anime dual-JXF provavel, multi-LUP1N nao",
  byIdGn("jxf-sozinho").cat === null &&
  byIdGn("anime-dual-jxf").cat === "Audio PT provavel (Included)" &&
  byIdGn("anime-multi-lup1n").cat === null);

console.log(`Casos: ${cases.length} + ${screenshot.length} + ${screenshot2.length} + ${screenshot3.length} + ${screenshot4.length} (screenshots) + ${trash.length} (trash) + ${hier.length} (hierarquia) + ${print0827.length} (falso BluRay) + ${print0838.length} (print 08:38) + ${print0911.length} (print 09:11) + ${print0933.length} (print 09:33) + ${print0942.length} (print 09:42) + ${tulsa.length} (Tulsa/bitrate) + ${tenzing.length} (Tenzing/LQ) + ${clayface.length} (Clayface/LQ) + ${benBtm.length} (Ben/BTM) + ${anime.length} (anime) + ${gruposNovos.length} (grupos novos) | erros: ${errors}`);
process.exit(errors ? 1 : 0);
