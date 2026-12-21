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
const selos = JSON.parse(readFileSync(join(raiz, "Selos", "nuvio.json"), "utf8"));
const selo = selos.filters.find((f) => f.id === "lang-pt");
if (!selo) { console.error("ERRO: filtro lang-pt não encontrado em Selos/nuvio.json"); process.exit(1); }
const filtros = JSON.parse(readFileSync(join(raiz, "Selos", "filtros.json"), "utf8"));
const dub = filtros.quickFilters.find((f) => f.name === "[Dub]");
if (!dub) { console.error("ERRO: quick filter [Dub] não encontrado em Selos/filtros.json"); process.exit(1); }

// O formatter precisa manter a lógica: 🇧🇷 se há português no áudio
// (uLanguages contém Portuguese*), 💬 só se não há áudio PT mas há legenda PT.
// Usar ::in('Portuguese',...) e não ulanguageEmojis::exists: este último
// acende para qualquer idioma configurado, não só português.
const PT = "'Portuguese','Portuguese (Brazil)','Portuguese (Portugal)'";
const trechoAudio = `{stream.uLanguages::in(${PT})[" • 🇧🇷"||""]}`;
const trechoLegenda = `{stream.uLanguages::in(${PT})::isfalse::and::stream.uSubtitles::in(${PT})[" • 💬"||""]}`;
let erros = 0;
for (const trecho of [trechoAudio, trechoLegenda]) {
  if (!formatter.name.includes(trecho)) { console.error(`ERRO: formatter sem o trecho ${trecho}`); erros++; }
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
  // Mesma decisão do formatter: áudio PT manda; legenda só aparece sem áudio PT.
  const marcador = caso.audioPT ? "🇧🇷" : caso.legendaPT ? "💬" : "";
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

console.log(`Casos: ${casos.length} | erros: ${erros}`);
process.exit(erros ? 1 : 0);
