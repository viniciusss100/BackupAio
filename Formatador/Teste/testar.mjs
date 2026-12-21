#!/usr/bin/env node
// Simula o trecho de idioma do formatter e testa o selo dublado2 contra os casos.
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

// O formatter precisa manter a lógica: 🇧🇷 se há idioma do usuário no áudio
// (ulanguageEmojis), 💬 só se não há áudio mas há legenda (usubtitleEmojis).
const trechoAudio = '{stream.ulanguageEmojis::exists[" • 🇧🇷"||""]}';
const trechoLegenda = '{stream.ulanguageEmojis::exists::isfalse::and::stream.usubtitleEmojis::exists[" • 💬"||""]}';
let erros = 0;
for (const trecho of [trechoAudio, trechoLegenda]) {
  if (!formatter.name.includes(trecho)) { console.error(`ERRO: formatter sem o trecho ${trecho}`); erros++; }
}

// (?i) é sintaxe do dialeto Nuvio; no JS vira a flag i.
let src = selo.pattern, flags = "";
if (src.startsWith("(?i)")) { src = src.slice(4); flags = "i"; }
const regexSelo = new RegExp(src, flags);

for (const caso of casos) {
  // Mesma decisão do formatter: áudio PT manda; legenda só aparece sem áudio PT.
  const marcador = caso.audioPT ? "🇧🇷" : caso.legendaPT ? "💬" : "";
  // O Nuvio testa o pattern contra nome/título/descrição/filename (juntos).
  const texto = `${caso.nome}${marcador ? ` • ${marcador}` : ""} ${caso.arquivo}`;
  const mostraSelo = regexSelo.test(texto);
  const ok = marcador === caso.esperadoMarcador && mostraSelo === caso.esperadoSelo;
  if (!ok) erros++;
  console.log(`${ok ? "OK  " : "FALHA"} ${caso.id}: marcador=${marcador || "(nenhum)"} selo=${mostraSelo ? "mostra" : "oculta"}` +
    (ok ? "" : ` (esperado marcador=${caso.esperadoMarcador || "(nenhum)"} selo=${caso.esperadoSelo ? "mostra" : "oculta"}) texto="${texto}"`));
}

console.log(`Casos: ${casos.length} | erros: ${erros}`);
process.exit(erros ? 1 : 0);
