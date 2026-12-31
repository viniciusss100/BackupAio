#!/usr/bin/env node
// Simula o trecho de idioma do formatter e testa o selo dublado2 e o
// quick filter [Dub] (Selos/filtros.json) contra os casos.
// Uso: node Formatador/Teste/testar.mjs   (sem dependências; Node >= 18)
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..", "..");
const formatter = JSON.parse(readFileSync(join(aqui, "formatador-reduzido-aiosapp.json"), "utf8"));
const { casos } = JSON.parse(readFileSync(join(aqui, "casos.json"), "utf8"));
const selos = JSON.parse(readFileSync(join(raiz, "Selos", "selo_dublado.json"), "utf8"));
const selo = selos.filters.find((f) => f.id === "lang-pt");
if (!selo) { console.error("ERRO: filtro lang-pt não encontrado em Selos/selo_dublado.json"); process.exit(1); }
const filtros = JSON.parse(readFileSync(join(raiz, "Selos", "filtros.json"), "utf8"));
const dub = filtros.quickFilters.find((f) => f.name === "[Dub]");
if (!dub) { console.error("ERRO: quick filter [Dub] não encontrado em Selos/filtros.json"); process.exit(1); }

// O formatter precisa manter a lógica: 🇧🇷 se há português no áudio por
// QUALQUER via — metadado de faixa (uLanguages contém Portuguese*) OU
// categoria ranked de áudio PT (rseMatched: evidência de filename/fonte,
// a mesma que ordena). Sem a segunda via, dublado sem metadado de faixa
// (DUAL-Rick.SD, WEBRip.Dublado — print 2026-12-21 08:52) ficava sem tag.
// 💬 só se não há áudio PT por nenhuma via, mas há legenda PT (metadado
// ou categoria de legenda). Indício fraco não acende 🇧🇷. Usar
// ::in('Portuguese',...) e não ulanguageEmojis::exists: este último
// acende para qualquer idioma configurado, não só português.
const PT = "'Portuguese','Portuguese (Brazil)','Portuguese (Portugal)'";
const CAT_AUDIO = "'Audio PT verificado na faixa','Audio PT confirmado pela fonte'," +
  "'Possivel audio PT','Audio PT provavel (Included)','Audio PT provavel (Included) 2'," +
  "'Audio PT provavel (Included) 3'";
const CAT_LEGENDA = "'Legenda PT confirmada','Legenda PT forcada','Possivel legenda PT'";
// Conjunto Prokyo (alternativo ao Preferred): o tier Preferred de áudio
// PT (adaptado sem cache e original em/sem cache) e as categorias
// ranked Audio PT confirmado/indicado também acendem 🇧🇷 — sem isso,
// release confirmado só pelo probe/categoria Prokyo (filename sem
// DUAL) ficava sem tag e o selo dublado não aparecia (2026-12-28).
// Legenda Prokyo idem, só no ramo sem áudio PT.
const TIER_AUDIO_PROKYO = "'Dublado PT','Dublado PT - em cache','Dublado PT - sem cache'";
const CAT_AUDIO_PROKYO = "'Audio PT confirmado','Audio PT indicado'";
const TIER_LEGENDA_PROKYO = "'Legendado PT','Legendado PT - em cache','Legendado PT - sem cache'";
const CAT_LEGENDA_PROKYO = "'Legenda PT indicada'";
const condAudio = `stream.uLanguages::in(${PT})::or::stream.rseMatched::in(${CAT_AUDIO})` +
  `::or::stream.seMatched::in(${TIER_AUDIO_PROKYO})::or::stream.rseMatched::in(${CAT_AUDIO_PROKYO})`;
const trechoAudio = `{${condAudio}[" • 🇧🇷"||""]}`;
const trechoLegenda = `{${condAudio}[""||"{stream.uSubtitles::in(${PT})::or::stream.rseMatched::in(${CAT_LEGENDA})::or::stream.seMatched::in(${TIER_LEGENDA_PROKYO})::or::stream.rseMatched::in(${CAT_LEGENDA_PROKYO})[" • 💬"||""]}"]}`;
const diagnostico = JSON.parse(readFileSync(join(aqui, "formatador-diagnostico.json"), "utf8"));
let erros = 0;
for (const [fmt, nome] of [[formatter, "reduzido"], [diagnostico, "diagnóstico"]])
  for (const trecho of [trechoAudio, trechoLegenda])
    if (!fmt.name.includes(trecho)) { console.error(`ERRO: formatter ${nome} sem o trecho ${trecho}`); erros++; }
// Os nomes de categoria citados precisam existir no ranked vigente
// (provavel foi dividido em 3 no PR #14; renomear categoria sem
// atualizar o formatter apaga a tag silenciosamente).
const ranked = JSON.parse(readFileSync(join(raiz, "StreamExpression", "Preferred",
  "ranked-stream-expressions.json"), "utf8"));
const nomesRanked = new Set(ranked.map((e) => e.expression.match(/^\/\*\s*(.+?)\s*\*\//)?.[1]));
for (const cat of [...CAT_AUDIO.split(","), ...CAT_LEGENDA.split(",")]) {
  const nome = cat.replace(/^'|'$/g, "");
  if (!nomesRanked.has(nome)) { console.error(`ERRO: categoria do formatter fora do ranked: '${nome}'`); erros++; }
}
// Categorias Prokyo citadas precisam existir no ranked do conjunto
// Prokyo (Audio PT confirmado/indicado, Legenda PT indicada).
const rankedProkyo = JSON.parse(readFileSync(join(raiz, "StreamExpression", "Prokyo",
  "ranked-stream-expressions.json"), "utf8"));
const nomesProkyo = new Set(rankedProkyo.map((e) => e.expression.match(/^\/\*\s*(.+?)\s*\*\//)?.[1]));
for (const cat of [...CAT_AUDIO_PROKYO.split(","), ...CAT_LEGENDA_PROKYO.split(",")]) {
  const nome = cat.replace(/^'|'$/g, "");
  if (!nomesProkyo.has(nome)) { console.error(`ERRO: categoria do formatter fora do ranked Prokyo: '${nome}'`); erros++; }
}
// Regressões da revisão do formatter (dez/2026):
// - seeders de P2P: service.cached ausente faz isfalse ser falso, então a
//   condição precisa aceitar stream.type=p2p explicitamente;
// - idade negativa (data futura) não pode cair no balde "<1h";
// - duração 0 não pode bloquear o fallback de runtime dos metadados.
const trechosDesc = [
  '{service.cached::isfalse::or::stream.type::=p2p::and::stream.seeders::>0',
  'stream.ageHours::>=0::and::stream.ageHours::<0.5',
  "{stream.duration::>0[\" • ⏱️ {stream.duration::time('[%-Hh ]%-Mm')}\"",
  '{stream.duration::>0::isfalse::and::metadata.episodeRuntime::>0',
];
for (const trecho of trechosDesc) {
  if (!formatter.description.includes(trecho)) { console.error(`ERRO: description sem o trecho ${trecho}`); erros++; }
}

// Variáveis recentes do AIOStreams (commits de 2026-12-31, ainda fora
// da estável 2.39.4): dimensões/aspecto do frame codificado na
// description e contagem de cópias removidas pelo deduplicator no
// name. No reduzido vai só a contagem — nome de addon/serviço das
// cópias na description acenderia selo de fonte que não é a do stream;
// o detalhe completo fica no diagnóstico.
for (const [fmt, nome] of [[formatter, "reduzido"], [diagnostico, "diagnóstico"]]) {
  if (!fmt.name.includes('{stream.duplicates::exists[" ⧉ +{stream.duplicates::length}"'))
    { console.error(`ERRO: formatter ${nome} sem contagem de duplicatas`); erros++; }
  if (!fmt.description.includes('{stream.videoWidth}×{stream.videoHeight} ({stream.aspectRatio}:1)'))
    { console.error(`ERRO: formatter ${nome} sem dimensões/aspecto`); erros++; }
}
if (formatter.description.includes("stream.duplicates::each") ||
    formatter.description.includes("stream.duplicates::pluck"))
  { console.error("ERRO: reduzido expõe addon/serviço das duplicatas"); erros++; }
if (!diagnostico.description.includes("stream.duplicates::each") ||
    !diagnostico.description.includes("{stream.dvCompatibilityId}") ||
    !diagnostico.description.includes("{stream.dvLevel}"))
  { console.error("ERRO: diagnóstico sem duplicatas/DV detalhado"); erros++; }

// (?i) é sintaxe do dialeto Nuvio; no JS vira a flag i.
let src = selo.pattern, flags = "";
if (src.startsWith("(?i)")) { src = src.slice(4); flags = "i"; }
const regexSelo = new RegExp(src, flags);

// A query do [Dub] vem como /regex/ e é aplicada a cada field separadamente,
// sem distinção de maiúsculas (as queries misturam "torbox" e "PORTUGUESE").
const mDub = dub.query.match(/^\/(.*)\/([a-z]*)$/s);
if (!mDub) { console.error(`ERRO: query do [Dub] fora do formato /regex/: ${dub.query}`); process.exit(1); }
const regexDub = new RegExp(mDub[1], mDub[2].includes("i") ? mDub[2] : mDub[2] + "i");

for (const caso of casos) {
  // Mesma decisão do formatter: áudio PT (metadado ou categoria ranked)
  // manda; legenda só aparece sem áudio PT por nenhuma via.
  const catsAudio = new Set([...CAT_AUDIO.split(","), ...CAT_AUDIO_PROKYO.split(",")]
    .map((c) => c.replace(/^'|'$/g, "")));
  const catsLegenda = new Set([...CAT_LEGENDA.split(","), ...CAT_LEGENDA_PROKYO.split(",")]
    .map((c) => c.replace(/^'|'$/g, "")));
  const tiersAudio = new Set(TIER_AUDIO_PROKYO.split(",").map((c) => c.replace(/^'|'$/g, "")));
  const tiersLegenda = new Set(TIER_LEGENDA_PROKYO.split(",").map((c) => c.replace(/^'|'$/g, "")));
  const temAudioPT = caso.audioPT || (caso.rseMatched || []).some((c) => catsAudio.has(c)) ||
    (caso.seMatched || []).some((c) => tiersAudio.has(c));
  const temLegendaPT = caso.legendaPT || (caso.rseMatched || []).some((c) => catsLegenda.has(c)) ||
    (caso.seMatched || []).some((c) => tiersLegenda.has(c));
  const marcador = temAudioPT ? "🇧🇷" : temLegendaPT ? "💬" : "";
  // O Nuvio testa o pattern contra nome/título/descrição/filename (juntos).
  const texto = `${caso.nome}${marcador ? ` • ${marcador}` : ""} ${caso.arquivo}`;
  const mostraSelo = regexSelo.test(texto);
  // Fields do [Dub]: languages é idioma de ÁUDIO (legenda PT não entra),
  // name já formatado (com 🇧🇷/💬), filename, folderName e regexMatched.
  const valores = {
    languages: caso.audioPT ? ["Portuguese"] : [],
    name: `${caso.nome}${marcador ? ` • ${marcador}` : ""}`,
    filename: caso.arquivo,
    folderName: "",
    regexMatched: [],
  };
  const casaFiltro = dub.fields.some((field) => {
    const v = valores[field];
    return Array.isArray(v) ? v.some((x) => regexDub.test(x)) : typeof v === "string" && regexDub.test(v);
  });
  const ok = marcador === caso.esperadoMarcador && mostraSelo === caso.esperadoSelo && casaFiltro === caso.esperadoFiltro;
  if (!ok) erros++;
  console.log(`${ok ? "OK  " : "FALHA"} ${caso.id}: marcador=${marcador || "(nenhum)"} selo=${mostraSelo ? "mostra" : "oculta"} filtro[Dub]=${casaFiltro ? "casa" : "não casa"}` +
    (ok ? "" : ` (esperado marcador=${caso.esperadoMarcador || "(nenhum)"} selo=${caso.esperadoSelo ? "mostra" : "oculta"} filtro[Dub]=${caso.esperadoFiltro ? "casa" : "não casa"}) texto="${texto}"`));
}

// Print Clayface (2026-12-28): selo ausente em release com áudio PT
// verificado (score 602 mil) cujo filename não traz DUAL/MULTI+grupo
// (Meteor, [Ben The Men] sem MULTI, STARCKFILMES) — o selo só lia
// filename/grupo/🇧🇷, e o formatter do Ethan mostra a linha de áudio
// "♪ PT" sem bandeira. A linha de áudio do formatter é evidência
// estruturada (♪ = faixa de áudio; legenda usa 💬): selo e [Dub]
// reconhecem "♪ PT/PT-BR", sem acender para legenda-only. O
// formatter original do Prokyo expõe a mesma evidência no name como
// "🔊 PT ·" (categoria Preferred Dublado PT em cache/sem cache) e a
// legenda como "SUB PT ·": selo e [Dub] reconhecem "🔊 PT/PT-BR",
// nunca "SUB PT" sozinho nem "🔊 EN". E MULTI[Ben The Men]
// (colchete + espaços) casa como MULTI+grupo BR.
const casosSeloAudio = [
  ["Clayface Meteor ♪ PT • 💬 PT", true],
  ["Clayface Ben ♪ PT-BR • 💬 PT-BR", true],
  ["Clayface ♪ EN • 💬 PT", false],
  ["Filme.2026.MULTI[Ben The Men].mkv", true],
  ["Filme.2026.MULTI[GrupoAlemao].mkv", false],
  ["Filme.2026.NAO.DUBLADO ♪ PT", false],
  ["Filme.2026.Legendado.PT-BR-GRUPO", false],
  // Formatter original do Prokyo (name): 🔊 = áudio, SUB = legenda.
  ["🔊 PT · 4K · BluRay REMUX · DV · PACK Game.of.Thrones.S01E01.2160p.BluRay.REMUX.mkv", true],
  ["🔊 PT-BR · 4K · BluRay REMUX · PACK Filme.2026.2160p.BluRay.REMUX.mkv", true],
  ["🔊 PT · SUB EN · 4K · BluRay REMUX · PACK Filme.2026.2160p.BluRay.REMUX.mkv", true],
  ["SUB PT · 4K · BluRay REMUX · PACK Filme.2026.2160p.BluRay.REMUX.mkv", false],
  ["🔊 EN · SUB PT · 4K · BluRay REMUX · PACK Filme.2026.2160p.BluRay.REMUX.mkv", false],
  ["🔊 EN · 4K · BluRay REMUX · PACK Filme.2026.2160p.BluRay.REMUX.mkv", false],
  ["🔊 PT · Filme.2026.NAO.DUBLADO.mkv", false],
  // Anime (regras prowjack 2026-12-28): Multi ToonsHub/Varyg dublado;
  // [LEG] veta sem evidência forte, exceção vence; Tags A sem PT veta
  // filename, mas marcador estruturado (🇧🇷/♪ PT) manda.
  ["Anime.2026.1080p.MULTI-ToonsHub.mkv", true],
  ["Anime.2026.1080p.MULTI-VARYG.mkv", true],
  ["Anime.2026.1080p.[LEG].[COMANDOTORRENTS.COM].mkv", false],
  ["Anime.2026.1080p.[LEG].MULTI-ToonsHub.mkv", true],
  ["Anime.2026.1080p.DUAL-GRUPO.{Tags:A=ja,en;S=ptbr}.mkv", false],
  ["Anime.2026.1080p.DUAL-GRUPO.{Tags:A=ja,ptbr;S=en}.mkv", true],
  ["Anime.2026.1080p.DUAL-GRUPO.{Tags:A=ja,en;S=ptbr} 🇧🇷", true],
  ["🔊 PT · Anime.2026.1080p.[LEG].mkv", true],
  ["🔊 PT · Anime.2026.1080p.DUAL-GRUPO.{Tags:A=ja,en;S=ptbr}.mkv", true],
  // Formatter do Ethan com conjunto Prokyo: 🇧🇷 emitido pelo tier/
  // categoria Prokyo acende; 💬 de legenda Prokyo não.
  ["⛓️‍💥 [TB] ⚡ • Torz • 🇧🇷 Game.of.Thrones.S01E01.2160p.BluRay.REMUX.mkv", true],
  ["⛓️‍💥 [TB] ⚡ • Torz • 💬 Game.of.Thrones.S01E01.2160p.BluRay.REMUX.mkv", false],
  // Prints TV 2026-12-28 (Em Nome de Outro, usenet integrado): lista
  // MULTI de idiomas sem PT não acende — o ramo multi-<grupo> do selo
  // não tinha fronteira final e MULTI.CZECH casava o grupo BR "c".
  // MULTI.PORTUGUESE é evidência de áudio PT no filename.
  ["En.Nombre.De.Otro.2026.MULTi.CZECH.SPANiSH.2160p.DV.HDR10.x265.DDP.5.1", false],
  ["En.Nombre.De.Otro.2026.MULTi.CZECH.SPANiSH.1080p.x264.DDP.5.1", false],
  ["Em.Nome.De.Outro.2026.MULTi.PORTUGUESE.SPANiSH.1080p.WEB-DL.x264.AAC.5.1", true],
  ["En.Nombre.De.Otro.2027.MULTi.SPANiSH.TURKiSH.720p.NF.WEB-DL.x264.DDP.Atmos.5.1-TURG", false],
  ["Proxies.2026.MULTI.VF2.AD.2160p.WEBRip.NF.DV.HDR.x265.EAC3.5.1.Atmos-Amen", false],
  ["Proxies.2026.2160p.NF.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-C76", true],
  ["Proxies.2026.2160p.NF.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-CYPHER", true],
  ["Proxies.2026.720p.NF.WEB-DL.DUAL.DDP5.1.Atmos.H.264-FLUX", false],
  // Grupos BR novos (2026-12-28): dual/multi-JXF, LuanHarper e LUP1N
  // acendem selo e passam no [Dub]; grupo sozinho, NAO DUBLADO, [LEG]
  // e Tags A sem PT nao acendem (excecao [LEG] segue ToonsHub/Varyg).
  ["Filme.2026.2160p.WEB-DL.DUAL-JXF.mkv", true],
  ["Filme.2026.2160p.WEB-DL.MULTI-JXF.mkv", true],
  ["Filme.2026.2160p.WEB-DL.DUAL-LuanHarper.mkv", true],
  ["Filme.2026.2160p.WEB-DL.MULTI-LuanHarper.mkv", true],
  ["Filme.2026.2160p.WEB-DL.DUAL-LUP1N.mkv", true],
  ["Filme.2026.2160p.WEB-DL.MULTI-LUP1N.mkv", true],
  ["Filme.2026.2160p.WEB-DL-JXF.mkv", false],
  ["Filme.2026.2160p.WEB-DL.NAO.DUBLADO.DUAL-JXF.mkv", false],
  ["Anime.2026.1080p.WEB-DL.[LEG].DUAL-JXF.mkv", false],
  ["Anime.2026.1080p.WEB-DL.DUAL-LUP1N.{Tags:A=ja,en;S=ptbr}.mkv", false],
];
// Fundo do selo como o Prokyo Fusion: tagColor transparente (imagem
// sobre o card escuro), texto/borda visíveis — texto/borda também
// transparentes deixavam a pill clara/lavada no Nuvio.
for (const f of selos.filters) {
  if (f.tagColor !== "#00000000" || f.textColor === "#00000000" ||
      f.borderColor === "#00000000") {
    console.error(`ERRO: selo '${f.name}' fora do fundo transparente/texto visível`);
    erros++;
  }
}
for (const [texto, esperado] of casosSeloAudio) {
  const seloOk = regexSelo.test(texto) === esperado;
  const dubOk = regexDub.test(texto) === esperado;
  if (!seloOk || !dubOk) erros++;
  console.log(`${seloOk && dubOk ? "OK  " : "FALHA"} selo-audio "${texto}": selo=${regexSelo.test(texto)} filtro[Dub]=${regexDub.test(texto)} (esperado ${esperado})`);
}

// Padrões ranqueados (Prokio): "NAO/SEM DUBLADO" não é dublagem — antes
// casava 'Dublagem sem idioma explicito', 'TRASH contexto audio' e até
// 'PT Audio declarado' (NAO.DUBLADO.PT-BR), virando possível áudio PT.
const padroes = JSON.parse(readFileSync(join(raiz, "StreamExpression", "Prokio",
  "ranked-regex-patterns-2026-11-08.18-07.json"), "utf8"));
const porNome = Object.fromEntries(padroes.map((p) => {
  const m = p.pattern.match(/^\/(.*)\/([a-z]*)$/s);
  return [p.name, new RegExp(m[1], m[2])];
}));
const casosPadrao = [
  // [filename, padrão, deveCasar]
  ["Filme.2026.NAO.DUBLADO.Legendado-GRUPO", "Dublagem sem idioma explicito", false],
  ["Filme.2026.NAO.DUBLADO.PT-BR-GRUPO", "PT Audio declarado", false],
  ["Filme.2026.SEM.DUBLADO-GRUPO", "TRASH contexto audio", false],
  ["Filme.2026.DUBLADO-GRUPO", "Dublagem sem idioma explicito", true],
  ["Filme.2026.DUAL.AUDIO.PT-BR-GRUPO", "PT Audio declarado", true],
  ["Filme.2026.PT-BR.Legendado-GRUPO", "PT Audio declarado", false],
  ["Filme.2026.PT-BR.Legendado-GRUPO", "PT Legenda declarada", true],
];
for (const [arquivo, nome, esperado] of casosPadrao) {
  const casou = porNome[nome].test(arquivo);
  const ok = casou === esperado;
  if (!ok) erros++;
  console.log(`${ok ? "OK  " : "FALHA"} padrao '${nome}' em "${arquivo}": ${casou ? "casa" : "não casa"}`);
}

// Perfis de ordenação do Nuvio nativo (nuvio.stream-ranking): as regras
// BOOST somam, então as evidências de áudio PT vivem numa regra só
// (6000, matchAny com 8 condições) e legenda/indício ficam em bandas
// abaixo (1000/500). A hierarquia resolução/fonte entra no score em
// degraus de 40 (máx. 360) e os bônus pequenos somam no máximo 28,
// sem cruzar o degrau vizinho nem a banda de idioma: o pior dublado
// penalizado continua acima do melhor legendado, e o melhor indício
// abaixo do pior legendado. Compensação quando áudio e legenda
// aparecem juntos, veto de [LEG]/Tags sem PT sobre inferência de
// grupo (Multi ToonsHub/Varyg vence [LEG]) e negação forte para
// NAO/SEM DUBLADO. topPerBucket=0: o limite de diversidade do motor
// empurraria o 5º dublado do mesmo bucket para depois dos legendados.
// Sem campo de bitrate/cache no perfil: SIZE é o desempate de
// tamanho/bitrate aproximado e INDEXER/AGE fecham a ordem. Limites do player
// (StreamRanking.kt dos dois apps): value até 512 caracteres, regex
// MATCHES até 256, RE2 sem lookaround/backreference, 1–8 condições por
// regra, até 80 regras. Simulação fiel ao motor: MATCHES é
// case-insensitive, LANGUAGE é inferido do título (sem metadado de
// faixa), GROUP é o sufixo -GRUPO ou [Grupo], QUALITY/VISUAL/AUDIO são
// parseados do título, IS compara sem caixa e matchAny=false exige
// todas as condições.
function fatosRanking(titulo) {
  const texto = titulo.replace(/\.(?:mkv|mp4|m2ts|ts|nzb)$/i, "");
  const token = (v) => new RegExp(`(?:^|[^a-z0-9])(?:${v})(?:$|[^a-z0-9])`, "i").test(texto);
  const quality = token("cam|hdcam|telesync|telecine|hdts|ts|tc|scr|dvdscr") ? "CAM"
    : token("remux") ? "REMUX"
    : token("blu[ ._-]?ray|b[dr]rip|bdremux|b[dr]mv") ? "BLURAY"
    : token("web[ ._-]?rip") ? "WEBRIP"
    : token("web[ ._-]?dl|webdl") ? "WEB_DL"
    : token("hdtv") ? "HDTV"
    : token("dvd|dvdrip|dvdremux") ? "DVD"
    : token("web") ? "WEB_DL" : "UNKNOWN";
  const visual = new Set();
  if (token("dv|dovi|dolby[ ._-]?vision") && token("hdr|hdr10|hdr10plus|hdr10\\+|hlg")) visual.add("HDR_DV");
  const audio = new Set();
  if (token("atmos")) audio.add("ATMOS");
  if (token("true[ ._-]?hd")) audio.add("TRUEHD");
  if (token("dts[ ._-]?(?:hd|x)")) audio.add("DTS_HD");
  const grupo = texto.match(/-((?:D-Z0N3)|[a-z0-9][a-z0-9._]{1,31})$/i)?.[1]
    || texto.match(/^\[([a-z][a-z0-9 _-]{1,30})\]/i)?.[1] || "";
  const resolucao = texto.match(/(?:^|[^0-9])(2160|1440|1080|720|576|480|360)p?(?:$|[^0-9])/i);
  const resolution = resolucao ? Number(resolucao[1]) : token("4k|uhd") ? 2160 : 0;
  const languages = new Set();
  if (token("portuguese|por|ptbr|pt")) languages.add("pt");
  if (token("dual|dual[ ._-]?audio")) languages.add("dual");
  if (token("multi|multi[ ._-]?audio")) languages.add("multi");
  return { titulo, quality, visual, audio, group: grupo, languages, resolution };
}
function pontuaRanking(perfil, titulo) {
  const fatos = fatosRanking(titulo);
  let total = 0;
  for (const regra of perfil.rules) {
    if (regra.action !== "BOOST" || regra.enabled === false) continue;
    const res = regra.conditions.map((c) => {
      const valores = c.value.split(",").map((x) => x.trim().toLowerCase());
      switch (c.field) {
        case "TITLE": return new RegExp(c.value, "i").test(fatos.titulo);
        case "LANGUAGE": return [...fatos.languages].some((l) => valores.includes(l));
        case "GROUP": return !!fatos.group && valores.includes(fatos.group.toLowerCase());
        case "QUALITY": return valores.includes(fatos.quality.toLowerCase());
        case "VISUAL": return [...fatos.visual].some((v) => valores.includes(v.toLowerCase()));
        case "AUDIO": return [...fatos.audio].some((a) => valores.includes(a.toLowerCase()));
        case "RESOLUTION": return c.operator === "AT_LEAST" ? fatos.resolution >= Number(c.value)
          : c.operator === "AT_MOST" ? fatos.resolution <= Number(c.value)
          : fatos.resolution === Number(c.value);
        default: return false;
      }
    });
    if (regra.matchAny ? res.some(Boolean) : res.every(Boolean)) total += regra.score;
  }
  return total;
}
const casosRanking = [
  // [id, titulo, scoreEsperado]
  ["dual-bioma-2160", "Dexter.Resurrection.S02E08.2160p.ATV.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-BiOMA", 6216],
  ["pmtp-dual-pia", "Dexter.Ressurreicao.S02E08.PMTP.WEB-DL.DDP5.1.DV.HDR.H.265.DUAL-PiA", 6013],
  ["pt-br-eng-lcd", "Dexter.Resurrection.S02E08.Rule.Number.One.1080p.AMZN.WEB-DL.DDP5.1.H.264.pt-BR.ENG-LCD", 6130],
  ["legendado-pt-br", "Filme.2026.2160p.WEB-DL.PT-BR.Legendado-GRUPO", 1200],
  ["marcador-pt-br-so", "Filme.2026.1080p.WEB-DL.PT-BR-GRUPO", 620],
  ["multi-sem-pt", "Movie.2026.1080p.WEB-DL.MULTI.AUDIO-GROUP", 120],
  ["dual-alemao", "Film.2026.1080p.WEB-DL.GERMAN.DL.DUAL-GRUPO", 120],
  ["nao-dublado-legendado", "Filme.2026.1080p.WEB-DL.NAO.DUBLADO.Legendado-GRUPO", -1880],
  ["sem-dublado", "Filme.2026.1080p.WEB-DL.SEM.DUBLADO-GRUPO", -1880],
  ["dublado-e-legendado", "Filme.2026.1080p.WEB-DL.DUBLADO.Legendado-GRUPO", 6120],
  ["brasil-dub", "Filme.2026.1080p.WEB-DL.BRASIL.DUB-GRUPO", 6120],
  ["multi-ben-the-men", "Filme.2026.2160p.WEB-DL.MULTI-Ben.The.Men", 6210],
  ["dual-marotinhos", "Filme.2026.2160p.WEB-DL.DUAL-Marotinhos", 6200],
  ["falso-bluray-bludv", "2001.Uma.Odisseia.no.Espaco.1961.1080p.BluRay.5.1.x264.DUAL-WWW.BLUDV.COM", 6120],
  ["webdl-bludv", "Filme.2026.1080p.WEB-DL.DUAL-BLUDV", 6123],
  ["hdlatino-lista", "Como robar un banco (2026) [1080p] X265 [Latino-Ingles-Portugues] vip.hdlatino.us", 6000],
  ["subs-pt-br-eng", "Filme.2026.1080p.WEB-DL.SUBS.pt-BR.ENG-GRUPO", 1120],
  // Anime nativo: Multi ToonsHub/Varyg banda de áudio; dual/multi
  // solto nada; [LEG]/Tags S=ptbr legenda; Tags A=ptbr áudio.
  ["anime-multi-toonshub", "Anime.2026.1080p.WEB-DL.MULTI-ToonsHub", 6123],
  ["anime-multi-varyg", "Anime.2026.1080p.WEB-DL.MULTI-VARYG", 6123],
  ["anime-dual-solto", "Anime.2026.1080p.WEB-DL.DUAL", 120],
  ["anime-multi-solto", "Anime.2026.1080p.WEB-DL.MULTI", 120],
  ["anime-leg", "Anime.2026.1080p.WEB-DL.[LEG].COMANDOTORRENTS", 1120],
  ["anime-tags-legenda", "Anime.2026.1080p.WEB-DL.DUAL-GRUPO.{Tags:A=ja,en;S=ptbr}", 1120],
  ["anime-tags-audio-pt", "Anime.2026.1080p.WEB-DL.{Tags:A=ja,ptbr;S=en}", 6120],
  // Ben/BTM sem penalidade de grupo, marcadores dos formatters e
  // vetos de legenda declarada sobre inferência de grupo.
  ["multi-ben-colchetes", "Filme.2026.2160p.WEB-DL.MULTI[Ben The Men]", 6200],
  ["multi-btm", "Filme.2026.2160p.WEB-DL.MULTI-BTM", 6210],
  ["bluray-btm-sem-alerta", "Filme.2026.2160p.BluRay.MULTI-BTM", 6290],
  ["anime-leg-multi-toonshub", "Anime.2026.1080p.WEB-DL.[LEG].MULTI-ToonsHub", 6123],
  ["anime-leg-dual-bioma", "Anime.2026.1080p.WEB-DL.[LEG].DUAL-BiOMA", 1130],
  ["anime-tags-veta-grupo", "Anime.2026.1080p.WEB-DL.DUAL-BiOMA.{Tags:A=ja,en;S=ptbr}", 1120],
  ["dual-bioma-legendado", "Filme.2026.1080p.WEB-DL.DUAL-BiOMA.Legendado", 6120],
  ["marcador-prokyo-audio", "🔊 PT Filme.2026.2160p.WEB-DL-GRUPO", 6200],
  ["marcador-prokyo-legenda", "SUB PT Filme.2026.2160p.WEB-DL-GRUPO", 1200],
  ["dublado-720-acima-legendado-4k", "Filme.2026.720p.WEB-DL.DUAL-BiOMA", 6050],
  // Prints TV 2026-12-28 (Em Nome de Outro): com o perfil aplicado,
  // todo dublado (6120+) fica acima de todo MULTI sem PT (<=166); a
  // sequência dos prints (1080p dublado antes de 4K dublado, MULTI
  // sem PT antes de dublado) é a ordem do addon, não a do perfil.
  ["print-dual-c76-2160", "Proxies.2026.2160p.NF.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-C76", 6216],
  ["print-dual-bioma-2160", "Proxies.2026.2160p.NF.WEB-DL.DDP5.1.Atmos.H.265.DUAL-BiOMA", 6213],
  ["print-dual-cypher-1080", "Proxies.2026.1080p.NF.WEB-DL.DDP5.1.Atmos.H.264.DUAL-CYPHER", 6133],
  ["print-multi-portuguese-1080", "Em.Nome.De.Outro.2026.MULTi.PORTUGUESE.SPANiSH.1080p.WEB-DL.x264.AAC.5.1", 6120],
  ["print-multi-vf2-2160", "Proxies.2026.MULTI.VF2.AD.2160p.WEBRip.NF.DV.HDR.x265.EAC3.5.1.Atmos-Amen", 166],
  ["print-multi-czech-spanish-2160", "En.Nombre.De.Otro.2026.MULTi.CZECH.SPANiSH.2160p.DV.HDR10.x265.DDP.5.1", 3],
  ["print-multi-czech-spanish-1080", "En.Nombre.De.Otro.2026.MULTi.CZECH.SPANiSH.1080p.x264.DDP.5.1", 0],
  ["print-dual-flux-720", "Proxies.2026.720p.NF.WEB-DL.DUAL.DDP5.1.Atmos.H.264-FLUX", 53],
  // Grupos BR novos (2026-12-28): dual/multi-JXF, LuanHarper e LUP1N
  // na banda de audio (6000) + qualidade + Tier 1 do grupo (10);
  // grupo sozinho so Tier 1; [LEG]/NAO DUBLADO vetam como os demais.
  ["dual-jxf-2160", "Filme.2026.2160p.WEB-DL.DUAL-JXF", 6210],
  ["multi-luanharper-2160", "Filme.2026.2160p.WEB-DL.MULTI-LuanHarper", 6210],
  ["dual-lup1n-2160", "Filme.2026.2160p.WEB-DL.DUAL-LUP1N", 6210],
  ["jxf-sozinho-1080", "Filme.2026.1080p.WEB-DL-JXF", 130],
  ["anime-leg-dual-jxf", "Anime.2026.1080p.WEB-DL.[LEG].DUAL-JXF", 1130],
  ["nao-dublado-dual-jxf", "Filme.2026.1080p.WEB-DL.NAO.DUBLADO.DUAL-JXF", -1870],
];
for (const arquivo of ["Nuvio/ordenacao_usenet_nativo.json"]) {
  const perfil = JSON.parse(readFileSync(join(raiz, arquivo), "utf8")).profile;
  // Hierarquia de vídeo (trash-guides): FHD Remux acima de UHD BluRay/WEB.
  const tiers = perfil.tiers.map((t) => t.name);
  const esperadoTiers = ["4K remux", "1080p remux", "4K Blu-ray encode", "1080p Blu-ray encode",
    "4K WEB-DL", "4K WEBRip", "1080p WEB-DL", "1080p WEBRip", "720p and HD", "Other known HD"];
  if (JSON.stringify(tiers) !== JSON.stringify(esperadoTiers)) {
    console.error(`ERRO: tiers fora da hierarquia em ${arquivo}: ${tiers.join(" > ")}`); erros++;
  }
  const sortEsperado = ["SCORE", "TIER", "SIZE", "RESOLUTION", "QUALITY", "LANGUAGE", "INDEXER", "AGE"];
  if (JSON.stringify(perfil.sort.map((x) => x.key)) !== JSON.stringify(sortEsperado) ||
      perfil.sort.some((x) => x.descending !== true)) {
    console.error(`ERRO: sort fora do esperado em ${arquivo}`); erros++;
  }
  if (perfil.topPerBucket !== 0) {
    console.error(`ERRO: topPerBucket deveria ser 0 em ${arquivo} (diversidade empurra dublado)`); erros++;
  }
  if (JSON.stringify(perfil.preferredLanguages) !== JSON.stringify(["pt"])) {
    console.error(`ERRO: preferredLanguages deveria ser só ["pt"] em ${arquivo}`); erros++;
  }
  for (const [id, titulo, esperado] of casosRanking) {
    const obtido = pontuaRanking(perfil, titulo);
    const ok = obtido === esperado;
    if (!ok) erros++;
    console.log(`${ok ? "OK  " : "FALHA"} ranking ${arquivo} ${id}: score=${obtido}` +
      (ok ? "" : ` (esperado ${esperado})`));
  }
}


// --- Formatter nativo do Nuvio (debrid/usenet integrado) ---
// Simulador fiel ao DebridStreamTemplateEngine do Nuvio (código público
// NuvioMedia/NuvioTV): placeholder {campo::op[ "sim" || "não" ]},
// condições com ::or::/::and::, ops exists/istrue/isfalse/=valor/~trecho/
// >numero, transforms join/bytes/time. Variáveis fora da lista que o
// Nuvio fornece (buildValues + UsenetResultValues) são erro aqui e no
// validate.mjs — o motor renderiza variável desconhecida como vazio,
// sem avisar.
const fmtNuvio = {
  name: readFileSync(join(raiz, "Formatador", "Nuvio", "name.txt"), "utf8").trim(),
  description: readFileSync(join(raiz, "Formatador", "Nuvio", "description.txt"), "utf8").trim(),
};
function fimPlaceholder(texto, inicio) {
  let aspas = null;
  for (let i = inicio; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === aspas && texto[i - 1] !== "\\") aspas = null; }
    else if (c === "'" || c === '"') aspas = c;
    else if (c === "}") return i;
  }
  return -1;
}
function divideOps(texto) {
  const tokens = []; let aspas = null, prof = 0, ini = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === aspas && texto[i - 1] !== "\\") aspas = null; continue; }
    if (c === "'" || c === '"') aspas = c;
    else if (c === "(") prof++;
    else if (c === ")") prof = Math.max(0, prof - 1);
    else if (c === ":" && prof === 0 && texto[i + 1] === ":") {
      tokens.push(texto.slice(ini, i).trim()); i++; ini = i + 1;
    }
  }
  tokens.push(texto.slice(ini).trim());
  return tokens.filter(Boolean);
}
const existe = (v) => v != null && (typeof v !== "string" || v.trim() !== "") &&
  (!Array.isArray(v) || v.length > 0);
function condSimples(valor, ops) {
  let resultado = false, tem = false;
  for (const op of ops) {
    if (op === "exists") { resultado = existe(valor); tem = true; }
    else if (op === "istrue") { resultado = tem ? resultado : valor === true; tem = true; }
    else if (op === "isfalse") { resultado = tem ? !resultado : valor === false; tem = true; }
    else if (op.startsWith("~")) {
      const alvo = op.replace(/^~=?/, "").trim().toLowerCase();
      resultado = (Array.isArray(valor) ? valor : [valor])
        .some((v) => String(v ?? "").toLowerCase().includes(alvo)); tem = true;
    } else if (op.startsWith("=")) {
      const alvo = op.slice(1).trim().toLowerCase();
      resultado = (Array.isArray(valor) ? valor : [valor])
        .some((v) => String(v ?? "").trim().toLowerCase() === alvo); tem = true;
    } else if (/^[<>]=?/.test(op)) {
      const n = Number(String(valor ?? "").replace(/[^\d.]/g, ""));
      const alvo = Number(op.replace(/^[<>]=?/, ""));
      resultado = Number.isFinite(n) && (op.startsWith(">=") ? n >= alvo :
        op.startsWith("<=") ? n <= alvo : op.startsWith(">") ? n > alvo : n < alvo);
      tem = true;
    }
  }
  return tem ? resultado : existe(valor) && valor !== false;
}
function avaliaCondicao(expr, valores) {
  const tokens = divideOps(expr);
  const grupos = [[]]; let i = 0;
  while (i < tokens.length) {
    if (tokens[i] === "or") { grupos.push([]); i++; }
    else if (tokens[i] === "and") i++;
    else {
      const campo = tokens[i++]; const ops = [];
      while (i < tokens.length && tokens[i] !== "and" && tokens[i] !== "or" &&
        !/^(stream|service|addon)\./.test(tokens[i])) ops.push(tokens[i++]);
      grupos[grupos.length - 1].push(condSimples(valores[campo], ops));
    }
  }
  return grupos.some((g) => g.length && g.every(Boolean));
}
function textoValor(v) {
  if (v == null) return "";
  if (Array.isArray(v)) return v.filter(Boolean).join(", ");
  return String(v);
}
function renderNuvio(template, valores) {
  let out = "", i = 0;
  while (i < template.length) {
    const ini = template.indexOf("{", i);
    if (ini < 0) { out += template.slice(i); break; }
    out += template.slice(i, ini);
    const fim = fimPlaceholder(template, ini + 1);
    if (fim < 0) { out += template.slice(ini); break; }
    const expr = template.slice(ini + 1, fim);
    // colchete de condicional no nível superior
    let aspas = null, prof = 0, colchete = -1;
    for (let j = 0; j < expr.length; j++) {
      const c = expr[j];
      if (aspas) { if (c === aspas && expr[j - 1] !== "\\") aspas = null; continue; }
      if (c === "'" || c === '"') aspas = c;
      else if (c === "(") prof++;
      else if (c === ")") prof = Math.max(0, prof - 1);
      else if (c === "[" && prof === 0) { colchete = j; break; }
    }
    if (colchete >= 0 && expr.endsWith("]")) {
      const dentro = expr.slice(colchete + 1, -1);
      let aspas2 = null, sep = -1;
      for (let j = 0; j < dentro.length; j++) {
        const c = dentro[j];
        if (aspas2) { if (c === aspas2 && dentro[j - 1] !== "\\") aspas2 = null; continue; }
        if (c === "'" || c === '"') aspas2 = c;
        else if (c === "|" && dentro[j + 1] === "|") { sep = j; break; }
      }
      const desquote = (t) => { t = t.trim();
        return t.length >= 2 && (t[0] === '"' || t[0] === "'") && t.at(-1) === t[0]
          ? t.slice(1, -1).replace(/\\n/g, "\n").replace(/\\"/g, '"') : t; };
      const sim = desquote(sep < 0 ? dentro : dentro.slice(0, sep));
      const nao = sep < 0 ? "" : desquote(dentro.slice(sep + 2));
      out += renderNuvio(avaliaCondicao(expr.slice(0, colchete), valores) ? sim : nao, valores);
    } else {
      const tokens = divideOps(expr);
      let valor = valores[tokens[0]];
      for (const op of tokens.slice(1)) {
        if (op.startsWith("join(")) {
          const sep = op.slice(5, -1).replace(/^['"]|['"]$/g, "");
          valor = Array.isArray(valor) ? valor.filter(Boolean).join(sep) : textoValor(valor);
        } else if (op === "bytes") {
          const n = Number(valor); let u = 0; let v = n;
          while (v >= 1024 && u < 4) { v /= 1024; u++; }
          valor = `${Number.isInteger(v) ? v : v.toFixed(1)} ${["B","KB","MB","GB","TB"][u]}`;
        } else if (op.startsWith("replace(")) {
          const args = [...op.slice(8, -1).matchAll(/'([^']*)'/g)].map((m) => m[1]);
          valor = args.length >= 2 ? textoValor(valor).split(args[0]).join(args[1]) : textoValor(valor);
        } else if (op === "time") {
          const s = Number(valor);
          valor = s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m`
            : `${Math.floor(s / 60)}m ${s % 60}s`;
        }
      }
      out += textoValor(valor);
    }
    i = fim + 1;
  }
  return out;
}
const casosNuvio = [
  // [id, valores, trecho esperado no nome, trecho proibido]
  ["debrid-cacheado-dublado",
    { "stream.type": "Debrid", "service.shortName": "TB", "service.cached": true,
      "stream.languages": ["pt", "en"], "stream.resolution": "2160p",
      "stream.quality": "WEB-DL", "stream.visualTags": ["DV", "HDR"],
      "stream.filename": "Filme.2026.2160p.WEB-DL.DUAL-BiOMA" },
    "⛓️‍💥 [TB] ⚡ • 🇧🇷 🟣 4K WEB-DL DV HDR", "💬"],
  ["usenet-legendado",
    { "stream.type": "usenet", "service.shortName": "Usenet", "service.cached": true,
      "stream.languages": ["en"], "stream.resolution": "2160p", "stream.quality": "WEB-DL",
      "stream.filename": "Filme.2026.2160p.WEB-DL.PT-BR.Legendado-GRUPO" },
    "📰 [Usenet] ⚡ • 💬 🟣 4K", "🇧🇷"],
  ["debrid-sem-cache-sem-pt",
    { "stream.type": "Debrid", "service.shortName": "PM", "service.cached": false,
      "stream.languages": ["en"], "stream.resolution": "1080p", "stream.quality": "WEB-DL",
      "stream.filename": "Movie.2026.1080p.WEB-DL-GROUP" },
    "⛓️‍💥 [PM] ⏳ 🔵 FHD", "🇧🇷"],
  ["dublado-via-selo",
    { "stream.type": "Debrid", "service.shortName": "TB", "service.cached": true,
      "stream.languages": [], "stream.rseMatched": ["Portuguese"],
      "stream.resolution": "1080p", "stream.quality": "WEB-DL",
      "stream.filename": "Filme.2026.1080p.WEB-DL.pt-BR.ENG-LCD" },
    "🇧🇷", "💬"],
  ["nao-dublado-legendado",
    { "stream.type": "usenet", "service.shortName": "Usenet", "service.cached": true,
      "stream.languages": ["en"], "stream.rseMatched": [],
      "stream.resolution": "1080p", "stream.quality": "WEB-DL",
      "stream.filename": "Filme.2026.1080p.WEB-DL.NAO.DUBLADO.Legendado-GRUPO" },
    "💬", "🇧🇷"],
];
casosNuvio.push(
  ["biblioteca-dublado-sem-bitrate",
    { "stream.library": true, "stream.type": "usenet", "service.shortName": "Usenet", "service.cached": true,
      "stream.languages": ["pt", "dual"], "stream.resolution": "1080p",
      "stream.quality": "WEB-DL",
      "stream.filename": "Filme.2026.1080p.WEB-DL.DUBLADO-GRUPO" },
    "📚 📰 [Usenet] ⚡ • 🇧🇷 🔵 FHD WEB-DL", "📊"],
  ["usenet-bitrate-smallcaps",
    { "service.shortName": "Usenet", "service.cached": true,
      "stream.languages": ["pt"], "stream.resolution": "2160p",
      "stream.quality": "WEB-DL", "stream.bitrate": "30.2 Mbps",
      "stream.filename": "Filme.2026.2160p.WEB-DL.pt-BR.ENG-LCD" },
    "• 🇧🇷 🟣 4K WEB-DL", "💬"],
  ["nao-dublado-com-pt-no-nome",
    { "service.shortName": "Usenet", "service.cached": true,
      "stream.languages": ["pt"], "stream.resolution": "1080p",
      "stream.filename": "Filme.2026.1080p.WEB-DL.NAO.DUBLADO.PT-BR.Legendado-GRUPO" },
    "💬", "🇧🇷"],
);
casosNuvio.push(
  ["debrid-addon-torz",
    { "stream.type": "Debrid", "service.shortName": "TB", "service.cached": true,
      "addon.name": "Torz", "stream.languages": ["pt"],
      "stream.resolution": "2160p", "stream.quality": "REMUX",
      "stream.filename": "Interstellar.2014.2160p.REMUX.Por-SGF.mkv" },
    "⛓️‍💥 [TB] ⚡ • Torz • 🇧🇷 🟣 4K REMUX", "💬"],
  ["usenet-dual-grupo-br-sem-idioma",
    { "stream.type": "usenet", "service.shortName": "Usenet", "service.cached": true,
      "stream.languages": [], "stream.resolution": "1080p", "stream.quality": "WEB-DL",
      "stream.filename": "Filme.2026.1080p.WEB-DL.DUAL-BiOMA" },
    "• 🇧🇷 🔵 FHD", "💬"],
  ["dublado-via-badge-prokyo",
    { "stream.type": "Debrid", "service.shortName": "TB", "service.cached": true,
      "stream.languages": [], "stream.rseMatched": ["Áudio em português"],
      "stream.resolution": "2160p", "stream.quality": "REMUX",
      "stream.filename": "Interstellar.2014.2160p.REMUX.mkv" },
    "• 🇧🇷 🟣 4K REMUX", "💬"],
  // Prints TV 2026-12-28: DUAL-C76/CYPHER são grupos BR conhecidos
  // (selo/perfil), mas a lista curta do formatter não os tinha e o
  // nome ficava sem 🇧🇷; MULTI.PORTUGUESE idem pelo filename.
  ["usenet-dual-c76-sem-idioma",
    { "stream.type": "usenet", "service.shortName": "Usenet", "service.cached": true,
      "addon.name": "Built-in Usenet", "stream.languages": [],
      "stream.resolution": "2160p", "stream.quality": "WEB-DL",
      "stream.visualTags": ["DV", "HDR"],
      "stream.filename": "Proxies.2026.2160p.NF.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-C76" },
    "• 🇧🇷 🟣 4K WEB-DL DV HDR", "💬"],
  ["usenet-dual-cypher-sem-idioma",
    { "stream.type": "usenet", "service.shortName": "Usenet", "service.cached": true,
      "addon.name": "Built-in Usenet", "stream.languages": [],
      "stream.resolution": "2160p", "stream.quality": "WEB-DL",
      "stream.filename": "Proxies.2026.2160p.NF.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-CYPHER" },
    "• 🇧🇷 🟣 4K WEB-DL", "💬"],
  ["usenet-multi-portuguese-sem-idioma",
    { "stream.type": "usenet", "service.shortName": "Usenet", "service.cached": true,
      "addon.name": "Built-in Usenet", "stream.languages": [],
      "stream.resolution": "1080p", "stream.quality": "WEB-DL",
      "stream.filename": "Em.Nome.De.Outro.2026.MULTi.PORTUGUESE.SPANiSH.1080p.WEB-DL.x264.AAC.5.1" },
    "• 🇧🇷 🔵 FHD WEB-DL", "💬"],
  ["usenet-dual-jxf-sem-idioma",
    { "stream.type": "usenet", "service.shortName": "Usenet", "service.cached": true,
      "addon.name": "Built-in Usenet", "stream.languages": [],
      "stream.resolution": "2160p", "stream.quality": "WEB-DL",
      "stream.filename": "Filme.2026.2160p.WEB-DL.DUAL-JXF" },
    "• 🇧🇷 🟣 4K WEB-DL", "💬"],
  ["usenet-multi-czech-sem-pt",
    { "stream.type": "usenet", "service.shortName": "Usenet", "service.cached": true,
      "addon.name": "Built-in Usenet", "stream.languages": [],
      "stream.resolution": "2160p", "stream.quality": "",
      "stream.filename": "En.Nombre.De.Otro.2026.MULTi.CZECH.SPANiSH.2160p.DV.HDR10.x265.DDP.5.1" },
    "🟣 4K", "🇧🇷"],
);
for (const [id, valores, esperado, proibido] of casosNuvio) {
  const nome = renderNuvio(fmtNuvio.name, valores).replace(/\s+/g, " ").trim();
  const ok = nome.includes(esperado) && !nome.includes(proibido);
  if (!ok) erros++;
  console.log(`${ok ? "OK  " : "FALHA"} nuvio ${id}: ${nome}`);
}
{
  const desc = renderNuvio(fmtNuvio.description, {
    "stream.size": 12884901888, "stream.bitrate": "30.2 Mbps", "stream.age": "2d",
    "stream.duration": 3180, "stream.audioTags": ["Atmos", "DDP"],
    "stream.audioChannels": ["5.1"], "stream.encode": "HEVC",
    "stream.indexer": "Newznab1", "stream.releaseGroup": "BiOMA",
    "stream.filename": "Dexter.Resurrection.S02E08.2160p.DUAL-BiOMA" });
  const ok = desc.includes("📦 12 GB") && desc.includes("30.2 ᴍʙᴘs") &&
    desc.includes("📅 2d") && desc.includes("⏱️ 53m 0s") && desc.includes("Newznab1") &&
    desc.includes("DUAL-BiOMA");
  if (!ok) erros++;
  console.log(`${ok ? "OK  " : "FALHA"} nuvio descricao: ${desc.replace(/\n/g, " | ")}`);
}

console.log(`Casos: ${casos.length} | erros: ${erros}`);
process.exit(erros ? 1 : 0);
