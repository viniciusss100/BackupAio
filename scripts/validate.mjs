#!/usr/bin/env node
// Valida as configurações deste backup: JSON, regex, CSS, duplicados,
// expressões SEL do AIOStreams (funções/serviços/nomes referenciados) e
// variáveis/modificadores do custom formatter.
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

// Contrato de importação dos ranked regex patterns no AIOStreams
// (upstream 2.39.2, consulta 2026-12-21): o handler do frontend
// (RankedRegexInputs) só aceita array em que todo item tem
// pattern string e score number — fora disso, "Invalid import
// format"; o schema do servidor (db/schemas.ts) exige pattern
// min(1), name string opcional e score em ±1.000.000, sem limite
// de tamanho de pattern/total; ao salvar, validateRegexes compila
// cada pattern com parseRegex (/^\/(.+)\/([gimuyn]*)$/, sem flag s:
// quebra de linha faz as barras virarem parte da regex) + RegExp,
// removendo a flag customizada n. Nome duplicado torna o
// regexMatched('nome') ambíguo e pattern duplicado é deduplicado
// no sync — ambos falham aqui antes de chegar na instância.
function checkRankedRegexImport(data, where) {
  if (!Array.isArray(data)) {
    fail(where, "import de ranked regex espera array [{pattern, name, score}]");
    return;
  }
  const names = new Set(), patterns = new Set();
  data.forEach((e, i) => {
    const w = `${where}[${i}]`;
    if (!e || typeof e !== "object") { fail(w, "item não é objeto {pattern, name, score}"); return; }
    if (typeof e.pattern !== "string" || e.pattern.length < 1)
      fail(w, "pattern precisa ser string não vazia (handler de import + schema)");
    if (typeof e.score !== "number" || !Number.isFinite(e.score))
      fail(w, "score precisa ser number (handler de import rejeita o arquivo inteiro sem isso)");
    if (e.name !== undefined && typeof e.name !== "string")
      fail(w, "name precisa ser string quando presente");
    if (typeof e.pattern !== "string") return;
    if (/[\r\n]/.test(e.pattern))
      fail(w, "pattern com quebra de linha: parseRegex oficial não casa /.../flags e as barras viram regex");
    if (e.pattern.startsWith("/")) {
      const m = e.pattern.match(/^\/(.+)\/([gimuyn]*)$/);
      if (!m) fail(w, "pattern /.../ com flags fora de [gimuyn] (parseRegex oficial)");
      else {
        regexCount++;
        try { new RegExp(m[1], m[2].replace("n", "") || undefined); }
        catch (err) { fail(w, `regex inválida no compile oficial: ${err.message}`); }
      }
    }
    if (e.name) {
      if (names.has(e.name)) fail(w, `name duplicado: '${e.name}'`);
      names.add(e.name);
    }
    if (patterns.has(e.pattern)) fail(w, "pattern duplicado");
    patterns.add(e.pattern);
  });
}

// --- SEL (Stream Expression Language) do AIOStreams ---
// Funções e serviços conforme a referência oficial
// (aiostreams.org/reference/stream-expressions), revisão de dez/2026.
const SEL_FUNCS = new Set(("merge negate slice perGroup values health query header includes matches " +
  "indexer resolution quality encode mediaInfoQuality mediaInfoSource type visualTag dvProfile " +
  "audioTag audioChannels language subtitle subtitles audioTrack subtitleTrack editions network " +
  "container extension seeders age size folderSize bitrate service cached uncached releaseGroup " +
  "seasonPack multiEpisode addon library idMatched message seadex keyword keywords regexMatched " +
  "regexMatchedInRange seMatched seMatchedInRange rseMatched streamExpressionScore regexScore " +
  "passthrough pin count max min avg mean sum median mode range variance stddev percentile q1 q3 iqr skewness kurtosis").split(" "));
const SEL_SERVICES = new Set(("realdebrid debridlink premiumize alldebrid torbox easydebrid debrider " +
  "putio pikpak offcloud seedr easynews nzbdav altmount nntp stremthru_newz aiostreams torrin qbittorrent").split(" "));

// Argumentos (texto entre parênteses balanceados) de cada chamada fn(...).
function callArgs(fn, x) {
  const out = []; const re = new RegExp(`\\b${fn}\\s*\\(`, "g"); let m;
  while ((m = re.exec(x))) {
    let i = re.lastIndex, d = 1; const s = i;
    while (i < x.length && d > 0) { if (x[i] === "(") d++; else if (x[i] === ")") d--; i++; }
    out.push(x.slice(s, i - 1));
  }
  return out;
}
const quoted = (s) => [...s.matchAll(/'([^']*)'/g)].map((m) => m[1]);
// Argumentos de topo (separados por vírgula fora de parênteses/aspas).
function topArgs(args) {
  const out = []; let d = 0, cur = "", q = false;
  for (const ch of args) {
    if (ch === "'") q = !q;
    if (!q && ch === "(") d++;
    if (!q && ch === ")") d--;
    if (!q && d === 0 && ch === ",") { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const topQuoted = (args) => topArgs(args).slice(1)
  .map((a) => a.match(/^'([^']*)'$/)?.[1]).filter((a) => a !== undefined);

const expressions = []; // {expr, where} para checar nomes referenciados no fim
function checkExpression(v, where) {
  expressions.push({ expr: v, where });
  if (/\bmerge\s+\w+\(/.test(v)) fail(where, "merge sem parêntese: use merge(...)");
  const open = (v.match(/\(/g) || []).length, close = (v.match(/\)/g) || []).length;
  if (open !== close) fail(where, `parênteses desbalanceados (${open} abertos, ${close} fechados)`);
  // funções chamadas (ignora texto entre aspas, ex.: 'Portuguese (Brazil)')
  const semAspas = v.replace(/'[^']*'/g, "''").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of semAspas.matchAll(/\b([a-zA-Z]+)\s*\(/g))
    if (!SEL_FUNCS.has(m[1])) fail(where, `função SEL desconhecida: ${m[1]}()`);
  for (const args of callArgs("service", v))
    for (const s of topQuoted(args))
      if (!SEL_SERVICES.has(s)) fail(where, `service id fora da lista oficial: '${s}'`);
  for (const args of callArgs("keyword", v).concat(callArgs("keywords", v))) {
    const kws = topQuoted(args).slice(1).map((k) => k.toLowerCase()); // 1º é o atributo
    const dup = kws.filter((k, i) => kws.indexOf(k) !== i);
    if (dup.length) fail(where, `keywords duplicadas: ${[...new Set(dup)].join(", ")}`);
  }
}

// --- Custom formatter do AIOStreams ---
const FMT_VARS = new Set(("config.addonName stream.type stream.proxied stream.library stream.idMatched " +
  "stream.failovers stream.indexer stream.message stream.infoHash stream.filename stream.folderName " +
  "stream.size stream.folderSize stream.bitrate stream.duration stream.container stream.extension " +
  "stream.quality stream.resolution stream.videoWidth stream.videoHeight stream.aspectRatio stream.visualTags stream.dvProfile stream.dvCompatibilityId " +
  "stream.dvLevel stream.encode stream.network stream.hasChapters stream.audioTags stream.audioChannels " +
  "stream.audioTracks stream.languages stream.languageEmojis stream.languageCodes stream.smallLanguageCodes " +
  "stream.uLanguages stream.uLanguageEmojis stream.uLanguageCodes stream.uSmallLanguageCodes stream.dubbed " +
  "stream.subtitles stream.subtitleEmojis stream.subtitleCodes stream.smallSubtitleCodes stream.uSubtitles " +
  "stream.uSubtitleEmojis stream.uSubtitleCodes stream.uSmallSubtitleCodes stream.subtitleTracks stream.subbed " +
  "stream.mediaInfoQuality stream.mediaInfoSource stream.title stream.year stream.country stream.date " +
  "stream.releaseGroup stream.site stream.editions stream.repack stream.proper stream.regraded " +
  "stream.uncensored stream.unrated stream.upscaled stream.seasonPack stream.seasons stream.formattedSeasons " +
  "stream.folderSeasons stream.formattedFolderSeasons stream.episodes stream.formattedEpisodes " +
  "stream.folderEpisodes stream.formattedFolderEpisodes stream.seasonEpisode stream.episodeTitle " +
  "stream.seeders stream.private stream.freeleech stream.age stream.ageHours stream.seadex stream.seadexBest " +
  "stream.regexMatched stream.rankedRegexMatched stream.regexScore stream.nRegexScore stream.seScore " +
  "stream.nSeScore stream.seMatched stream.rseMatched stream.duplicates service.id service.shortName service.name service.cached " +
  "addon.presetId addon.name addon.manifestUrl metadata.queryType metadata.type metadata.isAnime " +
  "metadata.title metadata.titles metadata.year metadata.yearEnd metadata.runtime metadata.episodeRuntime " +
  "metadata.genres metadata.originalLanguage metadata.country metadata.season metadata.episode " +
  "metadata.absoluteEpisode metadata.relativeAbsoluteEpisode metadata.episodeTitle metadata.episodeTitles " +
  "metadata.latestSeason metadata.daysSinceRelease metadata.daysSinceFirstAired metadata.daysSinceLastAired " +
  "metadata.hasNextEpisode metadata.daysUntilNextEpisode metadata.anilistId metadata.malId metadata.hasSeaDex " +
  "user.languages user.subtitles user.resolutions user.qualities user.visualTags user.audioTags " +
  "user.audioChannels user.encodes user.streamTypes user.releaseGroups user.keywords debug.json debug.jsonf " +
  "tools.newLine tools.removeLine").split(" ").map((s) => s.toLowerCase()));
const FMT_MODS = new Set(("default string upper lower trim smallcaps subscript superscript translate title " +
  "replace remove truncate date length reverse base64 languagecode languageemoji bytes bytes10 sbytes " +
  "sbytes10 bytes2 sbytes2 rbytes rbytes10 rbytes2 bitrate rbitrate sbitrate time star pstar hex octal " +
  "binary join keep unique slice first last random sort rsort lsort where pluck each istrue isfalse " +
  "exists in and or xor").split(" "));
const FMT_ARRAY_VARS = new Set(("stream.visualTags stream.audioTags stream.audioChannels stream.languages " +
  "stream.languageEmojis stream.languageCodes stream.smallLanguageCodes stream.uLanguages stream.uLanguageEmojis " +
  "stream.uLanguageCodes stream.uSmallLanguageCodes stream.subtitles stream.subtitleEmojis stream.subtitleCodes " +
  "stream.smallSubtitleCodes stream.uSubtitles stream.uSubtitleEmojis stream.uSubtitleCodes " +
  "stream.uSmallSubtitleCodes stream.editions stream.seasons stream.episodes stream.seasonEpisode " +
  "stream.rankedRegexMatched stream.rseMatched stream.duplicates metadata.titles metadata.genres").split(" ").map((s) => s.toLowerCase()));
function checkFormatter(text, where) {
  for (const m of text.matchAll(/\{([a-zA-Z]+\.[a-zA-Z]+)/g))
    if (!FMT_VARS.has(m[1].toLowerCase())) fail(where, `variável de formatter desconhecida: {${m[1]}}`);
  // Variável array sem modificador quebra a importação do formatter
  // (ex.: {stream.rseMatched} cru); exige ::join/::first/condicional etc.
  for (const m of text.matchAll(/\{([a-zA-Z]+\.[a-zA-Z]+)(::[a-zA-Z]+)?/g))
    if (FMT_ARRAY_VARS.has(m[1].toLowerCase()) && !m[2])
      fail(where, `variável array sem modificador no formatter: {${m[1]}} (use ::join(', '))`);
  for (const m of text.matchAll(/::([a-zA-Z]+)(?=\(|::|\[|\}|$)/g))
    if (!FMT_MODS.has(m[1].toLowerCase())) fail(where, `modificador de formatter desconhecido: ::${m[1]}`);
}

// --- Formatter nativo do Nuvio (debrid/usenet integrado) ---
// Variáveis que o Nuvio fornece ao template, subconjunto comum do
// Android TV (NuvioMedia/NuvioTV) e do mobile (NuvioMedia/NuvioMobile):
// buildValues do DebridStreamFormatter + UsenetResultValues/
// ReleaseNameValues de cada player. Variável fora da lista renderiza
// vazio em silêncio no app, então o validador reprova — é o caso de
// tools.newLine e dos modificadores ::sbitrate/::smallcaps do
// AIOStreams, que não existem em nenhum dos dois players.
// Modificadores do DebridStreamTemplateEngine (idêntico nos dois):
// exists/istrue/isfalse/and/or e comparações nas condições;
// join/bytes/time/title/lower/upper/replace nos valores.
const NUVIO_FMT_VARS = new Set(("stream.title stream.year stream.season stream.episode " +
  "stream.seasons stream.episodes stream.seasonEpisode stream.formattedEpisodes " +
  "stream.formattedSeasons stream.resolution stream.library stream.quality stream.visualTags " +
  "stream.audioTags stream.audioChannels stream.languages stream.languageEmojis stream.size " +
  "stream.folderSize stream.encode stream.indexer stream.network stream.releaseGroup " +
  "stream.duration stream.edition stream.filename stream.regexMatched stream.rseMatched " +
  "stream.type stream.age stream.bitrate stream.tier service.cached service.shortName " +
  "service.name addon.name").split(" ").map((x) => x.toLowerCase()));
const NUVIO_FMT_MODS = new Set("exists istrue isfalse and or join bytes time title lower upper replace".split(" "));
function checkFormatterNuvio(text, where) {
  for (const m of text.matchAll(/\{([a-zA-Z]+\.[a-zA-Z]+)/g))
    if (!NUVIO_FMT_VARS.has(m[1].toLowerCase()))
      fail(where, `variável fora do formatter nativo do Nuvio: {${m[1]}}`);
  for (const m of text.matchAll(/::([a-zA-Z]+)(?=\(|::|\[|\}|$)/g))
    if (!NUVIO_FMT_MODS.has(m[1].toLowerCase()))
      fail(where, `modificador fora do formatter nativo do Nuvio: ::${m[1]}`);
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
      else if (k === "expression" && typeof v === "string") checkExpression(v, `${where}.expression`);
      else scan(v, `${where}.${k}`);
    }
  }
}

const patternNames = new Set(), expressionNames = new Set();
for (const file of walk(root)) {
  const rel = file.slice(root.length);
  const ext = extname(file).toLowerCase();
  if (ext === ".json") {
    jsonCount++;
    let data;
    try { data = JSON.parse(readFileSync(file, "utf8")); }
    catch (e) { fail(rel, `JSON inválido: ${e.message}`); continue; }
    scan(data, rel);
    if (/(^|\/)ranked-regex-patterns[^/]*\.json$/.test(rel))
      checkRankedRegexImport(data, rel);
    if (rel.endsWith("excluded-regex.json"))
      for (const v of data.values || []) checkRegex(v, "i", rel);
    // Teto do AIOStreams: score de expressão/padrão ranked é
    // z.number().min(-1_000_000).max(1_000_000) (schemas.ts oficial);
    // acima disso a entrada é rejeitada/zerada na importação.
    if (Array.isArray(data)) for (const e of data)
      if (e && typeof e.score === "number" && Math.abs(e.score) > 1000000)
        fail(rel, `score fora do teto do AIOStreams (±1.000.000): ${e.score}`);
    if (Array.isArray(data)) for (const e of data) {
      if (e && typeof e.name === "string" && typeof e.pattern === "string") patternNames.add(e.name);
      if (e && typeof e.expression === "string") {
        const m = e.expression.match(/^\/\*\s*(.+?)\s*\*\//);
        if (m) expressionNames.add(m[1]);
      }
    }
    if (data && typeof data.name === "string" && typeof data.description === "string" && rel.includes("Formatador")) {
      checkFormatter(data.name, `${rel}.name`);
      checkFormatter(data.description, `${rel}.description`);
    }
  } else if (ext === ".css") {
    const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const open = (css.match(/\{/g) || []).length, close = (css.match(/\}/g) || []).length;
    if (open !== close) fail(rel, `chaves desbalanceadas (${open} abertas, ${close} fechadas)`);
    if (rel === "css/AiostreamsApp-Netflix-Global-TV-v8.css") {
      // Trailer do Hero toca embaixo da página e aparece pelo buraco
      // recortado no page-background; fundo opaco no shell (que envolve
      // toda a interface) tampa o buraco e o trailer toca sem imagem.
      for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!sel.includes('[data-ui="shell"]')) continue;
        const bg = body.match(/background(?:-color)?:\s*([^;]+);/);
        if (bg && !/transparent/.test(bg[1]))
          fail(rel, `shell com fundo opaco tampa o trailer do Hero: ${bg[1].trim()}`);
      }
      if (/\[data-ui="page-background"\][^{}]*\{[^}]*mask-image:\s*none/.test(css))
        fail(rel, "mask-image: none no page-background apaga o buraco do trailer");
      // Painel de versões: release em cache não volta a tingir a lista
      // de vermelho; vermelho é foco/reprodução atual/ação principal.
      const cached = css.match(/\[data-ui="version"\]\[data-cached\]\s*\{([^}]*)\}/);
      if (!cached || /229 9 20|#e50914/i.test(cached[1]))
        fail(rel, "versão em cache tingida de vermelho no painel");
      // Menus leves: transição só de cor, sem transform/sombra/filtro,
      // e superfícies sólidas sem blur de vidro para repintar.
      for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!/menu-option|versions-quick-filter|player-menu-item/.test(sel)) continue;
        const tr = body.match(/transition:\s*([^;]+);/);
        if (tr && /transform|box-shadow|filter|all/.test(tr[1]))
          fail(rel, `transição pesada em menu/opção: ${sel.trim()}`);
      }
      if (/backdrop-filter:(?!\s*none)/.test(css))
        fail(rel, "blur de vidro reintroduzido nos menus/painel");
      // Selos em destaque no topo do cartão de stream: order -1 no
      // contêiner e placa também nos selos Prokyo/fusão.
      if (!/\[data-ui="version-badges"\]\s*\{[^}]*order:\s*-1/.test(css))
        fail(rel, "selos fora do topo do cartão de stream");
      if (!css.includes('img[src*="aiostreams-selos"]'))
        fail(rel, "selos Prokyo/fusão sem placa de destaque");
      // Sem o vão entre selos e informações: margens dos filhos da
      // coluna zeradas e espaçador decorativo (aria-hidden) oculto.
      if (!/\[data-ui="version-play"\] > span:last-child > \* \{[^}]*margin-top:\s*0/.test(css) ||
          !/span:last-child > \[aria-hidden="true"\] \{[^}]*display:\s*none/.test(css))
        fail(rel, "vão entre selos e informações do stream reintroduzido");
      // Cartões estreitos: painel lateral do player com largura
      // contida e mobile sem padding dobrado no cartão.
      if (!/\[data-side="right"\] \{[^}]*width:\s*min\(32rem/.test(css))
        fail(rel, "painel lateral de versões sem largura contida");
      if (/\[data-ui="version"\] \{\s*padding:\s*\.65rem/.test(css))
        fail(rel, "padding dobrado no cartão de versão mobile");
      // Mobile/tablet do painel como no AiostreamsApp.css: até 1024px,
      // safe-area, toque de 2.75rem e painel lateral data-side="right".
      const mobile = css.slice(css.indexOf("@media (max-width: 1024px)"));
      if (!mobile.includes('[data-ui="dialog"][data-name="versions"]') ||
          !mobile.includes("env(safe-area-inset-top)") ||
          !mobile.includes("env(safe-area-inset-bottom)") ||
          !/\[data-ui="versions-quick-filter"\]\s*\{[^}]*min-height:\s*2\.75rem/.test(mobile) ||
          !css.includes('[data-name="versions"][data-side="right"]'))
        fail(rel, "visual mobile/tablet do painel de versões removido");
    }
    if (rel === "AiostreamsApp.css") {
      // Filtro rápido selecionado nunca com fundo 100% sólido (na TV o
      // bloco [data-tv] ainda sobrescrevia o fundo mantendo texto escuro).
      const selected = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter(([, sel]) => sel.includes("versions-quick-filter") && sel.includes('aria-selected="true"') && !sel.includes(":not("));
      if (!selected.some(([, sel]) => sel.includes("[data-tv]")))
        fail(rel, "falta regra [data-tv] do filtro rápido selecionado");
      // Tema Maré (feito do zero): placa dos selos Prokyo/fusão
      // (aiostreams-selos) presente nos streams (Cinema Lite).
      if (!css.includes('img[src*="aiostreams-selos"]'))
        fail(rel, "selos aiostreams-selos sem placa/contorno de destaque");
      // Sem relação com o tema anterior e sem liquid glass.
      if (css.includes("--nf-") || css.includes("#e50914"))
        fail(rel, "resíduo do tema anterior no CSS");
      if (/backdrop-filter:(?!\s*none)/.test(css))
        fail(rel, "liquid glass/blur reintroduzido no tema");
      // Layout intocado: nada de padding/margem nas fileiras/banner
      // (a rail lateral não pode alargar nem cobrir o contorno) e nada
      // de escala no foco (o card não cresce em direção à rail).
      if (/\[data-ui="(home-rows|hero-rows|hero-content)"\][^{}]*\{[^}]*(padding|margin)/.test(css))
        fail(rel, "tema deslocando banner/fileiras em direção à rail");
      if (/scale\(/.test(css))
        fail(rel, "escala no tema empurra o card para trás da rail");
      // Contorno único e interno, na cor de seleção (Accent): anel
      // inset no card inteiro, frame interno neutralizado.
      if (!css.includes("--mare-focus: rgb(var(--color-brand-400"))
        fail(rel, "contorno de foco sem seguir a cor de seleção (Accent)");
      if (!/\[data-ui="wide-card"\]:focus-within \{[^}]*box-shadow: inset 0 0 0 3px var\(--mare-focus\)/.test(css))
        fail(rel, "card focado sem anel interno único na cor de seleção");
      if (!/:is\(\[data-ui="poster-card"\], \[data-ui="wide-card"\]\) \[data-focus-frame\][\s\S]*?outline: none !important/.test(css))
        fail(rel, "frame interno do card sem neutralização do contorno extra");
      if (!css.includes("--mare-radius: 1rem"))
        fail(rel, "cantos arredondados fora do raio do tema");
      for (const [, sel, body] of selected) {
        const bg = body.match(/background:\s*([^;]+);/);
        const alpha = bg && bg[1].match(/rgba\([^)]*,\s*([\d.]+)\s*\)/);
        if (!bg || !alpha || Number(alpha[1]) >= 1)
          fail(rel, `filtro rápido selecionado com fundo sólido: ${sel.trim()}`);
      }
    }
  } else if (rel === "Formatador/Nuvio/name.txt" || rel === "Formatador/Nuvio/description.txt") {
    // Templates de preenchimento manual do formatador integrado do
    // Nuvio (Android TV e mobile): não há importação de arquivo, o
    // conteúdo é colado nos campos Name/Description template.
    const textoNuvio = readFileSync(file, "utf8").trim();
    checkFormatterNuvio(textoNuvio, rel);
    // Layout espelhado do reduzido do AIOStreams: nome com addon e
    // 🇧🇷/💬, descrição com tamanho e filename (selo lê esse texto).
    const marcas = rel.endsWith("name.txt")
      ? ["addon.name", "🇧🇷", "💬"] : ["stream.size", "stream.filename"];
    for (const marca of marcas)
      if (!textoNuvio.includes(marca))
        fail(rel, `formatter Nuvio sem ${marca} (layout do reduzido)`);
  } else if (rel === "StreamNZB/streamnzb-defines.txt") {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/matches "([^"]+)"/g)) checkRegex(m[1], "", rel);
  }
  if (statSync(file).size === 0) fail(rel, "arquivo vazio");
}

// Nomes citados em regexMatched()/rseMatched() precisam existir.
for (const { expr, where } of expressions) {
  for (const args of callArgs("regexMatched", expr))
    for (const n of topQuoted(args))
      if (!patternNames.has(n)) fail(where, `regexMatched cita padrão inexistente: '${n}'`);
  for (const args of callArgs("rseMatched", expr))
    for (const n of topQuoted(args))
      if (!expressionNames.has(n)) fail(where, `rseMatched cita expressão inexistente: '${n}'`);
}

// Conjunto mesclado Preferred/: os nomes citados precisam existir no
// próprio conjunto (não só em Prokio/), para o import ser autossuficiente.
{
  const dir = join(root, "StreamExpression/Preferred");
  const load = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
  const prefNames = new Set(load("ranked-stream-expressions.json")
    .map((e) => e.expression.match(/^\/\*\s*(.+?)\s*\*\//)?.[1]).filter(Boolean));
  const prefPatterns = new Set(load("ranked-regex-patterns.json").map((e) => e.name));
  for (const e of load("preferred-stream-expressions.json"))
    for (const args of callArgs("rseMatched", e.expression))
      for (const n of topQuoted(args))
        if (!prefNames.has(n)) fail("Preferred/preferred-stream-expressions.json", `rseMatched cita categoria fora do conjunto: '${n}'`);
  for (const e of load("ranked-stream-expressions.json"))
    for (const args of callArgs("regexMatched", e.expression))
      for (const n of topQuoted(args))
        if (!prefPatterns.has(n)) fail("Preferred/ranked-stream-expressions.json", `regexMatched cita padrão fora do conjunto: '${n}'`);
  // Limites oficiais do AIOStreams (user-limits.ts/config.ts upstream,
  // consulta 2026-12-21): expressão única ≤ MAX_SEL_LENGTH (default
  // 3.000), total SEL ≤ MAX_STREAM_EXPRESSIONS_TOTAL_CHARACTERS
  // (default 50.000), contagem ≤ MAX_STREAM_EXPRESSIONS (default 200,
  // ranked fora da contagem no código atual). Estourar faz
  // validateConfig rejeitar a config inteira ao salvar: o conjunto
  // novo não entra, seScore fica 0 e a ordem vira bitrate (print
  // 2026-12-21 08:38). Política com folga para instâncias com teto
  // menor: expressão única ≤ 1.500, total ranked+preferred ≤ 20.000.
  // Formatter: categorias citadas em stream.rseMatched::in(...) precisam
  // existir no ranked vigente — renomear/dividir categoria (ex.: provavel
  // em 3, PR #14) sem atualizar o formatter apaga a tag 🇧🇷/💬 em silêncio.
  // O formatter também cita categorias do conjunto Prokyo (Audio PT
  // confirmado/indicado, Legenda PT indicada) e os tiers Dublado/
  // Legendado PT: com o conjunto Prokyo importado, é essa evidência
  // que acende 🇧🇷/💬 — sem ela o selo dublado some em release
  // confirmado só pelo probe (2026-12-28).
  const prokyoNames = new Set(JSON.parse(readFileSync(
    join(root, "StreamExpression/Prokyo/ranked-stream-expressions.json"), "utf8"))
    .map((e) => e.expression.match(/^\/\*\s*(.+?)\s*\*\//)?.[1]).filter(Boolean));
  for (const f of ["formatador-reduzido-aiosapp.json", "formatador-diagnostico.json"]) {
    const fmt = JSON.parse(readFileSync(join(root, "Formatador/Teste", f), "utf8"));
    for (const m of fmt.name.matchAll(/stream\.rseMatched::in\(((?:'[^']*',?)+)\)/g))
      for (const n of [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]))
        if (!prefNames.has(n) && !prokyoNames.has(n))
          fail(`Formatador/Teste/${f}`, `rseMatched::in cita categoria fora dos ranked: '${n}'`);
    for (const tier of ["Dublado PT", "Dublado PT - em cache", "Dublado PT - sem cache",
                        "Legendado PT", "Legendado PT - em cache", "Legendado PT - sem cache"])
      if (!fmt.name.includes(`stream.seMatched::in(`) || !fmt.name.includes(`'${tier}'`))
        fail(`Formatador/Teste/${f}`, `sem tier Prokyo '${tier}' no trecho de idioma`);
  }
  const rankedPref = load("ranked-stream-expressions.json");
  const prefPref = load("preferred-stream-expressions.json");
  for (const e of [...rankedPref, ...prefPref])
    if (e.expression.length > 1500)
      fail("Preferred", `expressão com ${e.expression.length} caracteres (> 1.500, folga sob o MAX_SEL_LENGTH default 3.000): ${e.expression.slice(0, 60)}...`);
  const totalChars = [...rankedPref, ...prefPref]
    .reduce((sum, e) => sum + e.expression.length, 0);
  if (totalChars > 20000)
    fail("Preferred", `total SEL ${totalChars} caracteres (> 20.000, folga sob o default 50.000)`);
  // Faixas de bitrate relativas à resolução (balizador contra DV/
  // certeza de bitrate baixo): 4 categorias exclusivas em ordem
  // decrescente, cada uma negando as acima (um bônus só), negativas
  // com piso '1kbps' na muito baixa (desconhecido neutro) e anime
  // isento. Amplitude 4.800 não pode crescer a ponto de inverter
  // FHD Remux x UHD WEB-DL (28.000-2.400 > 20.000+2.400+1.575) nem
  // o degrau de idioma de 100.000 (amplitude de qualidade ~70.125).
  const bandasBitrate = [["Bitrate alto para a resolucao", 2400],
    ["Bitrate bom para a resolucao", 1200],
    ["Bitrate baixo para a resolucao", -1200],
    ["Bitrate muito baixo para a resolucao", -2400]];
  const posRanked = new Map(rankedPref.map((e, i) =>
    [e.expression.match(/^\/\*\s*(.+?)\s*\*\//)?.[1], i]));
  bandasBitrate.forEach(([nome, score], i) => {
    const e = rankedPref.find((x) => x.expression.startsWith(`/* ${nome} */`));
    if (!e) { fail("Preferred", `faixa de bitrate ausente: ${nome}`); return; }
    if (e.score !== score)
      fail("Preferred", `faixa '${nome}' com score ${e.score} (esperado ${score})`);
    if (i > 0 && posRanked.get(bandasBitrate[i - 1][0]) > posRanked.get(nome))
      fail("Preferred", `faixa '${nome}' fora de ordem (negate só enxerga acima)`);
    for (const [acima] of bandasBitrate.slice(0, i))
      if (!e.expression.includes(`'${acima}'`))
        fail("Preferred", `faixa '${nome}' não nega '${acima}' (empilharia bônus)`);
    if (score < 0 && !e.expression.includes("isAnime ? []"))
      fail("Preferred", `faixa negativa '${nome}' sem isenção de anime`);
  });
  const muitoBaixo = rankedPref.find((x) =>
    x.expression.startsWith("/* Bitrate muito baixo para a resolucao */"));
  if (muitoBaixo && !muitoBaixo.expression.includes("'1kbps'"))
    fail("Preferred", "faixa muito baixa sem piso '1kbps' (penalizaria bitrate desconhecido)");
}


// Conjunto Prokyo/: alternativa autossuficiente aos três arquivos
// exportados da instância (2026-12-28), adaptada às regras do Ethan:
// Preferred em 3 tiers grossos sem divisão cache/sem cache (cache não
// separa dublados entre si), Ben The Men/BTM dual/multi e anime
// Multi-ToonsHub/Varyg como áudio PT indicado, legenda só abaixo.
// Limites oficiais AIOStreams: expressão única <= 3.000, total SEL
// <= 50.000 (ranked fora da contagem de 200). O total fica perto do
// teto: qualquer categoria nova precisa compensar caracteres.
{
  const dir = join(root, "StreamExpression/Prokyo");
  const load = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
  const ranked = load("ranked-stream-expressions.json");
  const preferred = load("preferred-stream-expressions.json");
  const patterns = load("ranked-regex-patterns.json");
  const names = new Set(ranked.map((e) =>
    e.expression.match(/^\/\*\s*(.+?)\s*\*\//)?.[1]).filter(Boolean));
  const patternNames = new Set(patterns.map((e) => e.name));
  if (preferred.length !== 3)
    fail("Prokyo", `preferred com ${preferred.length} tiers (esperados 3 grossos, sem cache)`);
  for (const e of preferred)
    if (/\bcached\s*\(/.test(e.expression))
      fail("Prokyo", "preferred com divisão cached/uncached separa dublados entre si");
  for (const e of [...ranked, ...preferred]) {
    if (e.expression.length > 3000)
      fail("Prokyo", `expressão com ${e.expression.length} caracteres (> 3.000): ${e.expression.slice(0, 60)}...`);
    for (const args of callArgs("rseMatched", e.expression))
      for (const n of topQuoted(args))
        if (!names.has(n)) fail("Prokyo", `rseMatched cita categoria fora do conjunto: '${n}'`);
    for (const args of callArgs("regexMatched", e.expression))
      for (const n of topQuoted(args))
        if (!patternNames.has(n)) fail("Prokyo", `regexMatched cita padrão fora do conjunto: '${n}'`);
  }
  const total = [...ranked, ...preferred].reduce((sum, e) => sum + e.expression.length, 0);
  if (total > 50000)
    fail("Prokyo", `total SEL ${total} caracteres (> 50.000, teto default do AIOStreams)`);
  const audioNome = ranked.find((e) => e.expression.startsWith("/* Audio PT pelo nome */"));
  for (const kw of ["dual ben the men", "multi ben the men", "dual btm", "multi btm",
                    "multi toonshub", "multi varyg", "dual jxf", "multi jxf",
                    "dual luanharper", "multi luanharper", "dual lup1n", "multi lup1n"])
    if (!audioNome?.expression.includes(`'${kw}'`))
      fail("Prokyo", `Audio PT pelo nome sem keyword '${kw}' (regra Ben/BTM/anime)`);
  // Selo dublado com formatter Prokyo: o selo é regex sobre texto e não
  // enxerga rseMatched/faixas; o trecho de formatter emite 🔊 PT pelos
  // tiers Preferred (adaptado e original com cache) e pelas categorias
  // ranked de áudio PT (print GoT 2026-12-28: Remux LOC/RMX com áudio
  // PT confirmado pelo probe, filename sem DUAL, sem selo; no reduzido
  // original dos selos a tag de áudio não aparecia porque o name
  // (tamanho/bitrate/probe/score) não traz marcador e o pattern Fusion
  // não lia evidência do filename).
  const trecho = readFileSync(join(root, "Formatador/Prokyo/name-selo.txt"), "utf8");
  for (const cat of ["Audio PT confirmado", "Audio PT indicado",
                     "Legenda PT confirmada", "Legenda PT indicada"])
    if (!trecho.includes(`'${cat}'`) || !names.has(cat))
      fail("Prokyo", `trecho de formatter sem categoria válida '${cat}'`);
  for (const tier of ["Dublado PT", "Dublado PT - em cache", "Dublado PT - sem cache",
                      "Legendado PT", "Legendado PT - em cache", "Legendado PT - sem cache"])
    if (!trecho.includes(`'${tier}'`))
      fail("Prokyo", `trecho de formatter sem tier Preferred '${tier}'`);
  if (!trecho.includes("🔊 PT") || !trecho.includes("SUB PT"))
    fail("Prokyo", "trecho de formatter sem marcador 🔊 PT/SUB PT");
  const seloPack = JSON.parse(readFileSync(join(root, "Selos/selo_dublado.json"), "utf8"));
  // Fundo do selo como o Prokyo Fusion: tagColor transparente, texto
  // e borda visíveis (pill clara lavava a arte no Nuvio).
  for (const f of seloPack.filters)
    if (f.tagColor !== "#00000000" || f.textColor === "#00000000" ||
        f.borderColor === "#00000000")
      fail("Selos/selo_dublado.json",
        `selo '${f.name}' fora do fundo transparente/texto visível`);
  const selo = seloPack.filters.find((f) => f.id === "lang-pt");
  const seloRe = new RegExp(selo.pattern.replace(/^\(\?i\)/, ""), "i");
  const casosSelo = [
    ["Remux probe sem marcador (print, limitação)", "4K · BluRay REMUX · DV · PACK Torz / TheRARBG → TorBox 34.25 GB · 74.1 Mbps · LOC · 101450 PTS Game.of.Thrones.S01E01.2160p.DoVi.HDR.BluRay.REMUX.HEVC.DTS-HD.MA.TrueHD.7.1.Atmos-PB69.mkv", false],
    ["Remux probe com bandeira do trecho", "4K · BluRay REMUX · DV · PACK 🇧🇷 Torz / TheRARBG → TorBox 34.25 GB · LOC · 101450 PTS Game.of.Thrones.S01E01.2160p.DoVi.HDR.BluRay.REMUX.HEVC.DTS-HD.MA.TrueHD.7.1.Atmos-PB69.mkv", true],
    ["DUAL do print", "4K · BluRay · DV · PACK DD+ · Zilean → TorBox 14.82 GB · ST · 93950 PTS Game.of.Thrones.S01E01.2160p.UHD.BluRay.TrueHD.7.1.Atmos.DV.HDR.x265-j3rico.DUAL-FRNcR.mkv", true],
    ["só-legendado com balão", "4K · BluRay REMUX · PACK 💬 Torz → TorBox Game.of.Thrones.S01E01.2160p.BluRay.REMUX.mkv Legenda PT confirmada", false],
    ["DUAL-JXF (grupo novo)", "Filme.2026.2160p.WEB-DL.DUAL-JXF.mkv", true],
    ["MULTI-LuanHarper (grupo novo)", "Filme.2026.2160p.WEB-DL.MULTI-LuanHarper.mkv", true],
    ["DUAL-LUP1N (grupo novo)", "Filme.2026.2160p.WEB-DL.DUAL-LUP1N.mkv", true],
    ["JXF sozinho não acende", "Filme.2026.2160p.WEB-DL-JXF.mkv", false],
  ];
  for (const [nome, texto, esperado] of casosSelo)
    if (seloRe.test(texto) !== esperado)
      fail("Prokyo", `selo dublado caso '${nome}': esperado ${esperado}`);
  // Formatter reduzido original dos selos (JSON enviado pelo Ethan
  // 2026-12-28): name é tamanho/bitrate/seeders/idade/failovers/probe
  // LOC/RMX/ST/score e description é só {stream.filename} — o inverso
  // do que o PR #33 assumiu. A versão adaptada preserva esse layout e
  // só prefixa o trecho 🔊 PT/SUB PT no name; description intacta.
  // reduzido-selos.json é o JSON completo p/ importar/colar, e os
  // .txt são os mesmos campos separados.
  const trechoReduzido = readFileSync(
    join(root, "Formatador/Prokyo/description-reduzido-selo.txt"), "utf8");
  if (trechoReduzido !== trecho)
    fail("Prokyo", "trecho do formatter reduzido diverge do name-selo.txt");
  const reduzido = JSON.parse(readFileSync(
    join(root, "Formatador/Prokyo/reduzido-selos.json"), "utf8"));
  if (Object.keys(reduzido).sort().join(",") !== "description,name" ||
      !reduzido.name?.startsWith(trecho.trim()) ||
      !reduzido.name.includes("{stream.seasonPack::istrue[\"PACK · \"||\"\"]}") ||
      !reduzido.name.includes("{stream.size::bytes}") ||
      !reduzido.name.includes("{stream.seScore}") ||
      !reduzido.name.includes("{stream.videoWidth}") ||
      !reduzido.name.includes("🖼️{stream.videoWidth}×{stream.videoHeight}") ||
      reduzido.name.includes("{stream.aspectRatio}") ||
      reduzido.name.includes("stream.duplicates") ||
      !reduzido.description.startsWith("{stream.filename}") ||
      !reduzido.description.includes("{addon.name}") ||
      !reduzido.description.includes("{stream.indexer}") ||
      !reduzido.description.includes("{service.name}") ||
      !reduzido.description.includes("{service.id}"))
    fail("Prokyo", "reduzido-selos.json fora do layout original dos selos");
  const reduzidoName = readFileSync(
    join(root, "Formatador/Prokyo/reduzido-name.txt"), "utf8");
  if (reduzidoName.trim() !== reduzido.name)
    fail("Prokyo", "reduzido-name.txt diverge do name do reduzido-selos.json");
  const reduzidoDescription = readFileSync(
    join(root, "Formatador/Prokyo/reduzido-description.txt"), "utf8");
  if (reduzidoDescription.trim() !== reduzido.description)
    fail("Prokyo", "reduzido-description.txt diverge da description do reduzido-selos.json");
  // Badges Prokyo modificados (Selos/Prokyo/badges.json): os badges de
  // português leem seMatched/rseMatched/name/description e precisam
  // acender com tier adaptado, categoria ranked (Ben/BTM/anime entram
  // por Audio PT indicado) e marcadores dos formatters, nunca com
  // só-legenda, SUB PT ou probe sem marcador (formatter reduzido).
  const badgesPack = JSON.parse(readFileSync(
    join(root, "Selos/Prokyo/badges.json"), "utf8"));
  const badges = badgesPack.badges;
  // Dual-schema: o mesmo arquivo importa no AIOStreams (badges) e no
  // Nuvio Fusion (groups/filters com name/pattern; doc oficial
  // nuvio.tv/docs/import-formats — pack sem filtro utilizável é
  // rejeitado). Cada badge tem um filter equivalente na mesma ordem.
  const fusionFilters = badgesPack.filters;
  const fusionGroupIds = new Set((badgesPack.groups || []).map((g) => g.id));
  if (!Array.isArray(fusionFilters) || fusionFilters.length !== 250)
    fail("Prokyo", `filters Fusion com ${fusionFilters?.length} itens (esperados 250)`);
  const fusionIds = new Set();
  for (const f of fusionFilters || []) {
    if (!f.name || !f.pattern)
      fail("Prokyo", `filter Fusion sem name/pattern: ${f.id}`);
    if (!fusionGroupIds.has(f.groupId))
      fail("Prokyo", `filter Fusion '${f.name}' com groupId fora dos groups: ${f.groupId}`);
    if (fusionIds.has(f.id)) fail("Prokyo", `filter Fusion com id duplicado: ${f.id}`);
    fusionIds.add(f.id);
    // Contraste no Nuvio: a cor pastel do original é cor do rótulo
    // (color no AIOStreams), não fundo. Como tagColor preenchido ela
    // virava pill clara atrás da imagem e lavava a arte clara dos
    // selos (print GoT 2026-12-28). Fundo transparente, cor original
    // em textColor e borda translúcida da mesma cor.
    if (f.tagColor !== "#00000000")
      fail("Prokyo", `filter Fusion '${f.name}' com fundo não transparente: ${f.tagColor}`);
    if (!/^#FF[0-9A-F]{6}$/.test(f.textColor || "") ||
        f.borderColor !== `#66${(f.textColor || "").slice(3)}`)
      fail("Prokyo", `filter Fusion '${f.name}' sem textColor/borda da cor original`);
    try { new RegExp(f.pattern.replace(/^\(\?i\)/, ""), "i"); }
    catch { fail("Prokyo", `filter Fusion '${f.name}' com regex inválida`); }
  }
  const fusionPt = (fusionFilters || []).find((f) => f.name === "Áudio em português");
  const fusionLeg = (fusionFilters || []).find((f) => f.name === "Legendas em português");
  const fusionHit = (f, texto) =>
    !!f && new RegExp(f.pattern.replace(/^\(\?i\)/, ""), "i").test(texto);
  const casosFusion = [
    [fusionPt, "🔊 PT · 4K · BluRay REMUX Torz → TorBox", true],
    [fusionPt, "♪ PT · 4K", true], [fusionPt, "🇧🇷 34.25 GB · LOC", true],
    // Reduzido do print GoT: name sem marcador, tag pelo filename.
    [fusionPt, "14.82 GB · 32 Mbps · ST · 93950 PTS Game.of.Thrones.S01E01.2160p.UHD.BluRay.TrueHD.7.1.Atmos.DV.HDR.x265-j3rico.DUAL-FRNcR.mkv", true],
    [fusionPt, "4.47 GB · 9.6 Mbps · ST · 52400 PTS Game of Thrones - S01-E01 - Winter Is Coming - Dual Audio - BR-RMZ 1080p x264 AAC+DTS.mkv", true],
    [fusionPt, "Filme.2026.2160p.WEB-DL.DUBLADO.mkv", true],
    [fusionPt, "Anime.S01E01.MULTI-ToonsHub.mkv", true],
    [fusionPt, "Anime.S01E01.MULTI-Varyg.mkv", true],
    [fusionPt, "Filme.2026.MULTI-BTM.mkv", true],
    [fusionPt, "Filme.2026.DUAL-JXF.mkv", true],
    [fusionPt, "Filme.2026.MULTI-LuanHarper.mkv", true],
    [fusionPt, "Filme.2026.DUAL-LUP1N.mkv", true],
    [fusionPt, "Anime.2026.[LEG].DUAL-JXF.mkv", false],
    [fusionPt, "Filme.2026.DUAL-Ben.The.Men.mkv", true],
    [fusionPt, "🔊 PT · 23.73 GB · LOC · Filme.2026.MULTI[Ben The Men].mkv", true],
    [fusionPt, "Filme.2026.NAO.DUBLADO.PT-BR.mkv", false],
    [fusionPt, "Anime.S01E01.[LEG].DUAL-SiGLA.mkv", false],
    [fusionPt, "SUB PT · 4K · BluRay REMUX", false],
    // Remux do topo do print: só probe, sem marcador nem filename —
    // quem acende é o trecho 🔊 PT prefixado no name do reduzido adaptado.
    [fusionPt, "34.25 GB · 74.1 Mbps · LOC · 101450 PTS Game.of.Thrones.S01E01.2160p.DoVi.HDR.BluRay.REMUX.HEVC.DTS-HD.MA.TrueHD.7.1.Atmos-PB69.mkv", false],
    [fusionPt, "🔊 PT · 34.25 GB · 74.1 Mbps · LOC · 101450 PTS Game.of.Thrones.S01E01.2160p.DoVi.HDR.BluRay.REMUX.HEVC.DTS-HD.MA.TrueHD.7.1.Atmos-PB69.mkv", true],
    [fusionLeg, "SUB PT · 4K", true], [fusionLeg, "🔊 PT · 4K", false],
  ];
  // Addon/serviço/indexador: o reduzido emite a linha de fonte na
  // description (addon / indexador → serviço); patterns precisam
  // reconhecer nome real e sigla (service.name/id), incl. ProwJack.
  const fusionById = (id) => (fusionFilters || []).find((f) => f.id === id);
  const casosFonte = [
    ["prowjack", "Filme.mkv\nProwJack → TorBox", true],
    ["torbox", "Filme.mkv\nProwJack → TorBox", true],
    ["torrentio", "Filme.mkv\nTorrentio → Real-Debrid", true],
    ["real-debrid", "Filme.mkv\nTorrentio → Real-Debrid", true],
    ["nzbgeek", "Filme.mkv\nStreamNZB / NZBgeek → NNTP", true],
    ["nntp", "Filme.mkv\nStreamNZB / NZBgeek → NNTP", true],
    ["drunkenslug", "Filme.mkv\nCrawler / DrunkenSlug → NzbDAV", true],
    ["nzbdav", "Filme.mkv\nCrawler / DrunkenSlug → NzbDAV", true],
    ["offcloud", "Filme.mkv\nComet → Offcloud", true],
    ["aiostreams", "Filme.mkv\nAIOStreams → TorBox", true],
    ["torbox", "Filme.mkv\nProwJack → Real-Debrid", false],
    ["prowjack", "Filme.mkv\nTorrentio → TorBox", false],
  ];
  for (const [id, texto, esperado] of casosFonte)
    if (fusionHit(fusionById(id), texto) !== esperado)
      fail("Prokyo", `filter Fusion '${id}' caso fonte '${texto}': esperado ${esperado}`);
  for (const [f, texto, esperado] of casosFusion)
    if (fusionHit(f, texto) !== esperado)
      fail("Prokyo", `filter Fusion '${f?.name}' caso '${texto}': esperado ${esperado}`);
  const fusionPackFilter = fusionById("pack");
  const casosPack = [
    ["Show.S01.1080p.WEB-DL.mkv", true],
    ["Show.[S01-08].2160p.mkv", true],
    ["Show Seasons 1-8 1080p", true],
    ["Show Temporada Completa 1080p", true],
    ["Show.S01E01-E02.1080p.mkv", true],
    ["Show.S01E01-02.1080p.mkv", true],
    ["4K · PACK Torz / TheRARBG → TorBox Show.S01E01.mkv", true],
    ["Show S01 Show.S01E01.mkv", true],
    ["Show.S01E01.1080p.mkv", false],
    ["Show.S01-E01.mkv", false],
    ["Show Season 1 Episode 1", false],
    ["Movie.2026.Complete.BluRay.1080p.mkv", false],
    ["Movie.Complete.2026.1080p.mkv", false],
    ["Movie.2026.REPACK.1080p.mkv", false],
    ["The Pack 2026 1080p", false],
    ["Show.S01E01-1080p.WEB-DL.mkv", false],
  ];
  for (const [texto, esperado] of casosPack)
    if (fusionHit(fusionPackFilter, texto) !== esperado)
      fail("Prokyo", `filter Fusion PACK caso '${texto}': esperado ${esperado}`);
  // Arquivo Fusion separado (URL própria p/ Nuvio, sem o schema
  // AIOStreams e sem cache velho do badges.json): só groups/filters,
  // idênticos aos do dual-schema, e o parser do Nuvio (name/pattern
  // não vazios) precisa enxergar os 249 filtros utilizáveis.
  const fusionPack = JSON.parse(readFileSync(
    join(root, "Selos/Prokyo/fusion.json"), "utf8"));
  if (Object.keys(fusionPack).sort().join(",") !== "filters,groups")
    fail("Prokyo", "fusion.json com chaves além de groups/filters");
  if (JSON.stringify(fusionPack.groups) !== JSON.stringify(badgesPack.groups) ||
      JSON.stringify(fusionPack.filters) !== JSON.stringify(fusionFilters))
    fail("Prokyo", "fusion.json diverge dos groups/filters do badges.json");
  const utilizaveis = (fusionPack.filters || []).filter(
    (f) => f.name?.trim() && f.pattern?.trim());
  if (utilizaveis.length !== 250)
    fail("Prokyo", `fusion.json com ${utilizaveis.length} filtros utilizáveis (esperados 250)`);
  if (!Array.isArray(badges) || badges.length !== 250)
    fail("Prokyo", `badges modificados com ${badges?.length} itens (esperados 250)`);
  for (const b of badges) {
    if (!b.label || !b.match) fail("Prokyo", `badge sem label/match: ${b.label}`);
    try { new RegExp(b.match, "i"); }
    catch { fail("Prokyo", `badge '${b.label}' com regex inválida`); }
  }
  const badgePt = badges.find((b) => b.label === "Áudio em português");
  const badgeLeg = badges.find((b) => b.label === "Legendas em português");
  const badgePack = badges.find((b) => b.label === "PACK");
  if (JSON.stringify(badgePack?.fields) !== JSON.stringify(["name", "description", "filename", "folderName"]))
    fail("Prokyo", "badge PACK sem fields name/description/filename/folderName");
  const hit = (b, valores) => valores.some((v) => new RegExp(b.match, "i").test(v));
  const casosBadge = [
    [badgePt, ["Dublado PT"], true], [badgePt, ["Dublado PT - em cache"], true],
    [badgePt, ["Audio PT confirmado"], true], [badgePt, ["Audio PT indicado"], true],
    [badgePt, ["🔊 PT · 4K · BluRay REMUX"], true], [badgePt, ["♪ PT · PT"], true],
    [badgePt, ["🇧🇷 34.25 GB · LOC"], true],
    [badgePt, ["34.25 GB · 74.1 Mbps · LOC · 101450 PTS"], false],
    [badgePt, ["Legendado PT"], false], [badgePt, ["SUB PT · 4K"], false],
    [badgePt, ["Dublado EN - em cache", "Legendado PT - em cache"], false],
    [badgeLeg, ["Legendado PT"], true], [badgeLeg, ["SUB PT · 4K"], true],
    [badgeLeg, ["Legenda PT confirmada"], true], [badgeLeg, ["Dublado PT"], false],
    [badgePack, ["Show.S01.1080p.WEB-DL.mkv"], true],
    [badgePack, ["4K · PACK Torz / TheRARBG → TorBox"], true],
    [badgePack, ["Show.S01E01.1080p.mkv"], false],
    [badgePack, ["Movie.2026.REPACK.1080p.mkv"], false],
  ];
  for (const [b, valores, esperado] of casosBadge)
    if (!b || hit(b, valores) !== esperado)
      fail("Prokyo", `badge '${b?.label}' caso '${valores.join(" | ")}': esperado ${esperado}`);
}

// --- Selos fusão Ethan + Prokyo (Selos/fusao*.json) ---
// Um conjunto só para importar no lugar dos dois packs: dual-schema
// (badges AIOStreams + groups/filters Nuvio) e arquivo só Nuvio com
// os mesmos groups/filters. Sem duplicar selo equivalente: o PT usa
// a imagem/pattern do selo dublado, os cinco selos que só o pack do
// Ethan tinha entram uma vez, e addon/indexador/serviço do Prokyo
// leem também a linha de fonte dos formatters (name/description).
{
  const fusao = JSON.parse(readFileSync(join(root, "Selos/fusao.json"), "utf8"));
  const fusaoNuvio = JSON.parse(readFileSync(
    join(root, "Selos/fusao-nuvio.json"), "utf8"));
  if (Object.keys(fusaoNuvio).sort().join(",") !== "filters,groups")
    fail("Selos/fusao-nuvio.json", "chaves além de groups/filters");
  if (JSON.stringify(fusaoNuvio.groups) !== JSON.stringify(fusao.groups) ||
      JSON.stringify(fusaoNuvio.filters) !== JSON.stringify(fusao.filters))
    fail("Selos/fusao-nuvio.json", "diverge dos groups/filters do fusao.json");
  if (fusao.groups?.length !== 12 || fusao.filters?.length !== 255 ||
      fusao.badges?.length !== 255)
    fail("Selos/fusao.json",
      `contagens ${fusao.groups?.length}/${fusao.filters?.length}/${fusao.badges?.length} (esperadas 12/255/255)`);
  const groupIds = new Set((fusao.groups || []).map((g) => g.id));
  const ids = new Set();
  for (const f of fusao.filters || []) {
    if (!f.name?.trim() || !f.pattern?.trim())
      fail("Selos/fusao.json", `filter sem name/pattern: ${f.id}`);
    if (!groupIds.has(f.groupId))
      fail("Selos/fusao.json", `filter '${f.name}' com groupId fora dos groups`);
    if (ids.has(f.id)) fail("Selos/fusao.json", `filter com id duplicado: ${f.id}`);
    ids.add(f.id);
    if (f.tagColor !== "#00000000")
      fail("Selos/fusao.json", `filter '${f.name}' com fundo não transparente`);
    try {
      const src = f.pattern.startsWith("(?i)") ? f.pattern.slice(4) : f.pattern;
      new RegExp(src, "i");
    } catch { fail("Selos/fusao.json", `filter '${f.name}' com regex inválida`); }
  }
  for (const b of fusao.badges || []) {
    if (!b.label || !b.match || !Array.isArray(b.fields) || !b.fields.length)
      fail("Selos/fusao.json", `badge sem label/match/fields: ${b.label}`);
    try { new RegExp(b.match, "i"); }
    catch { fail("Selos/fusao.json", `badge '${b.label}' com regex inválida`); }
  }
  const nomes = (fusao.filters || []).map((f) => f.name);
  for (const unico of ["IMAX Enhanced", "8Bit", "Dolby Digital", "DTS-HD", "DTS",
                       "Áudio em português", "PACK", "ProwJack", "NZBgeek", "TorBox"])
    if (nomes.filter((n) => n === unico).length !== 1)
      fail("Selos/fusao.json", `selo '${unico}' ausente ou duplicado`);
  const addon = (fusao.filters || []).filter((f) => f.groupId === "addon");
  const servico = (fusao.filters || []).filter((f) => f.groupId === "service");
  if (addon.length !== 71 || servico.length !== 19)
    fail("Selos/fusao.json",
      `addon/indexador ${addon.length} e serviço ${servico.length} (esperados 71/19)`);
  const hitF = (nome, texto) => {
    const f = (fusao.filters || []).find((x) => x.name === nome);
    if (!f) return false;
    const src = f.pattern.startsWith("(?i)") ? f.pattern.slice(4) : f.pattern;
    return new RegExp(src, "i").test(texto);
  };
  const hitB = (label, valores) => {
    const b = (fusao.badges || []).find((x) => x.label === label);
    return !!b && valores.some((v) => new RegExp(b.match, "i").test(v));
  };
  const casosFusao = [
    ["Áudio em português", "🔊 PT · Filme.2026.DUAL-JXF.mkv", true],
    ["Áudio em português", "SUB PT · Filme.2026.PT-BR.Legendado.mkv", false],
    ["Áudio em português", "Filme.2026.NAO.DUBLADO.PT-BR.mkv", false],
    ["PACK", "Show.S01.1080p.WEB-DL.mkv", true],
    ["PACK", "Show.S01E01.1080p.mkv", false],
    ["ProwJack", "Filme.mkv\nProwJack / NZBgeek → TorBox", true],
    ["NZBgeek", "Filme.mkv\nProwJack / NZBgeek → TorBox", true],
    ["TorBox", "Filme.mkv\nProwJack / NZBgeek → TorBox", true],
    ["IMAX Enhanced", "Filme.2026.IMAX.Enhanced.2160p.mkv", true],
    ["IMAX", "Filme.2026.IMAX.Enhanced.2160p.mkv", false],
    ["8Bit", "Filme.2026.8bit.1080p.mkv", true],
    ["Dolby Digital", "Filme.2026.AC3.5.1.mkv", true],
    ["DTS-HD", "Filme.2026.DTS-HD.5.1.mkv", true],
    ["DTS", "Filme.2026.DTS-HD.MA.5.1.mkv", false],
  ];
  for (const [nome, texto, esperado] of casosFusao)
    if (hitF(nome, texto) !== esperado)
      fail("Selos/fusao.json", `filter '${nome}' caso '${texto}': esperado ${esperado}`);
  if (!hitB("ProwJack", ["ProwJack / NZBgeek → TorBox"]) ||
      !hitB("NZBgeek", ["ProwJack / NZBgeek → TorBox"]) ||
      !hitB("Áudio em português", ["Filme.2026.DUAL-LUP1N.mkv"]) ||
      hitB("Áudio em português", ["SUB PT"]))
    fail("Selos/fusao.json", "badge addon/indexador/PT fora do esperado");
}

// --- Nuvio nativo: selos, quick filters e perfis de ordenação ---
// Selos (badge pack): pattern é regex sobre o texto do stream (nome,
// título, descrição, filename, addon e detalhes parseados), com (?i)
// para case-insensitive; a doc oficial pede evitar lookbehind.
// Quick filters: query /regex/ aplicada por field. Perfis
// nuvio.stream-ranking: regras BOOST somam score; as evidências de
// áudio PT ficam numa regra só (6000), legenda declarada (1000) e
// marcador/indício (500) em bandas abaixo. Resolução/fonte entram no
// score em degraus de 40 (máx. 360) e bônus pequenos somam ≤28, sem
// cruzar degrau nem banda; penalidades contidas (−120/−80/−60) para
// não derrubar dublado abaixo de legendado e sem EXCLUDE de
// upscale/comprimido (penalizar não exclui). Ben The Men/BTM não
// estão em nenhuma regra de penalidade de grupo. topPerBucket=0,
// senão o limite de diversidade empurra dublado para depois de
// legendado; sort SCORE>TIER>SIZE>RESOLUTION>QUALITY>LANGUAGE>
// INDEXER>AGE (sem campo de bitrate/cache no perfil, SIZE é o
// desempate aproximado). Tiers na hierarquia trash-guides e
// preferredLanguages só ["pt"] (multi/dual genéricos não promovem).
{
  const loadJson = (rel) => JSON.parse(readFileSync(join(root, rel), "utf8"));
  const selos = loadJson("Selos/selo_dublado.json");
  const groupIds = new Set((selos.groups || []).map((g) => g.id));
  const seloIds = new Set();
  for (const f of selos.filters || []) {
    if (!f.name || !f.pattern) fail("Selos/selo_dublado.json", `selo sem name/pattern: ${f.id}`);
    if (f.groupId && !groupIds.has(f.groupId))
      fail("Selos/selo_dublado.json", `selo ${f.id} cita grupo inexistente: ${f.groupId}`);
    if (seloIds.has(f.id)) fail("Selos/selo_dublado.json", `id de selo duplicado: ${f.id}`);
    seloIds.add(f.id);
    if (/\(\?<[=!]/.test(f.pattern || ""))
      fail("Selos/selo_dublado.json", `selo ${f.id} usa lookbehind (doc do Nuvio pede evitar)`);
  }
  // Prints TV 2026-12-28: lista MULTI de idiomas sem PT não acende o
  // selo (o ramo multi-<grupo> sem fronteira final casava o grupo BR
  // "c" em MULTI.CZECH); MULTI.PORTUGUESE e DUAL-<grupo BR> acendem.
  {
    const langPt = (selos.filters || []).find((f) => f.id === "lang-pt");
    if (!langPt) fail("Selos/selo_dublado.json", "selo lang-pt ausente");
    else {
      const src = langPt.pattern.startsWith("(?i)") ? langPt.pattern.slice(4) : langPt.pattern;
      const rx = new RegExp(src, "i");
      const casos = [
        ["En.Nombre.De.Otro.2026.MULTi.CZECH.SPANiSH.2160p.DV.HDR10.x265.DDP.5.1", false],
        ["Em.Nome.De.Outro.2026.MULTi.PORTUGUESE.SPANiSH.1080p.WEB-DL.x264.AAC.5.1", true],
        ["Proxies.2026.2160p.NF.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265.DUAL-C76", true],
        ["Proxies.2026.720p.NF.WEB-DL.DUAL.DDP5.1.Atmos.H.264-FLUX", false],
      ];
      for (const [texto, esperado] of casos)
        if (rx.test(texto) !== esperado)
          fail("Selos/selo_dublado.json", `selo lang-pt ${esperado ? "não acende" : "acende"} em "${texto}"`);
    }
  }
  // PACK nos selos do Ethan: mesmo pattern do Prokyo (AIOStreams app lê
  // pack Fusion como está; Nuvio lê groups/filters). Temporada/faixa/
  // completo e marcador PACK do formatter acendem; episódio solto,
  // Complete BluRay de filme, REPACK e título "Pack" não.
  {
    const pack = (selos.filters || []).find((f) => f.id === "pack");
    if (!pack) fail("Selos/selo_dublado.json", "selo pack ausente");
    else {
      const rx = new RegExp(pack.pattern.replace(/^\(\?i\)/, ""), "i");
      const casos = [
        ["Show.S01.1080p.WEB-DL.mkv", true],
        ["Show.[S01-08].2160p.mkv", true],
        ["Show.S01E01-E02.1080p.mkv", true],
        ["⛓️ [TB] ⚡ • Torz • 🇧🇷 🟣 4K REMUX • PACK", true],
        ["Show.S01E01.1080p.mkv", false],
        ["Movie.2026.Complete.BluRay.1080p.mkv", false],
        ["Movie.2026.REPACK.1080p.mkv", false],
        ["The Pack 2026 1080p", false],
      ];
      for (const [texto, esperado] of casos)
        if (rx.test(texto) !== esperado)
          fail("Selos/selo_dublado.json", `selo pack ${esperado ? "não acende" : "acende"} em "${texto}"`);
    }
  }
  const filtros = loadJson("Selos/filtros.json");
  const nomesFiltro = new Set();
  for (const f of filtros.quickFilters || []) {
    if (nomesFiltro.has(f.name)) fail("Selos/filtros.json", `quick filter duplicado: ${f.name}`);
    nomesFiltro.add(f.name);
    if (!Array.isArray(f.fields) || !f.fields.length)
      fail("Selos/filtros.json", `quick filter ${f.name} sem fields`);
  }
  const filtroPack = (filtros.quickFilters || []).find((f) => f.name === "[Pack]");
  if (!filtroPack || JSON.stringify(filtroPack.fields) !==
      JSON.stringify(["name", "description", "filename", "folderName"]))
    fail("Selos/filtros.json", "quick filter [Pack] ausente ou sem fields name/description/filename/folderName");
  const tiersEsperados = ["4K remux", "1080p remux", "4K Blu-ray encode", "1080p Blu-ray encode",
    "4K WEB-DL", "4K WEBRip", "1080p WEB-DL", "1080p WEBRip", "720p and HD", "Other known HD"];
  // Limites de importação do player (StreamRanking.kt, NuvioTV e
  // NuvioMobile): nome do perfil/regra/tier até 80, até 24 tiers, até
  // 80 regras, 1–8 condições por regra, score -10000..10000, value até
  // 512 caracteres, regex MATCHES até 256 em RE2 (sem lookaround nem
  // backreference), preferredLanguages com códigos [a-z]{2,8}.
  for (const rel of ["Nuvio/ordenacao_usenet_nativo.json"]) {
    const data = loadJson(rel);
    if (data.format !== "nuvio.stream-ranking" || !data.profile)
      { fail(rel, "formato esperado: {format: 'nuvio.stream-ranking', profile: {...}}"); continue; }
    const p = data.profile;
    if (!p.name || p.name.length > 80) fail(rel, `nome do perfil fora de 1–80 caracteres: ${p.name}`);
    if ((p.tiers || []).length > 24) fail(rel, `tiers ${(p.tiers || []).length} (> 24)`);
    for (const t of p.tiers || [])
      if (!t.name || t.name.length > 80) fail(rel, `tier sem nome curto: ${t.name}`);
    if (JSON.stringify((p.tiers || []).map((t) => t.name)) !== JSON.stringify(tiersEsperados))
      fail(rel, "tiers fora da hierarquia de vídeo (FHD Remux acima de UHD BluRay/WEB)");
    if (JSON.stringify(p.preferredLanguages) !== JSON.stringify(["pt"]))
      fail(rel, 'preferredLanguages deveria ser só ["pt"] (multi/dual genéricos não promovem)');
    for (const l of p.preferredLanguages || [])
      if (!/^[a-z]{2,8}$/.test(l)) fail(rel, `preferredLanguage inválida: ${l}`);
    if ((p.rules || []).length > 80) fail(rel, `regras ${(p.rules || []).length} (> 80)`);
    const porNome = new Map((p.rules || []).map((r) => [r.name, r]));
    const banda = (prefixo, esperado) => {
      const r = [...porNome.values()].find((x) => x.name.startsWith(prefixo));
      if (!r) fail(rel, `regra de idioma ausente: ${prefixo}*`);
      else if (r.score !== esperado)
        fail(rel, `regra '${r.name}' com score ${r.score} (banda esperada ${esperado})`);
    };
    banda("Audio PT (evidencia", 6000);
    banda("Legenda PT", 1000);
    banda("Marcador PT", 500);
    banda("Negacao de dublagem", -8000);
    const sortEsperado = ["SCORE", "TIER", "SIZE", "RESOLUTION", "QUALITY", "LANGUAGE", "INDEXER", "AGE"];
    if (JSON.stringify((p.sort || []).map((x) => x.key)) !== JSON.stringify(sortEsperado) ||
        (p.sort || []).some((x) => x.descending !== true))
      fail(rel, "sort fora de SCORE>TIER>SIZE>RESOLUTION>QUALITY>LANGUAGE>INDEXER>AGE");
    if (p.topPerBucket !== 0)
      fail(rel, "topPerBucket deveria ser 0 (diversidade empurra dublado para depois de legendado)");
    const qualidadeEsperada = [["Qualidade 2160p Remux", 360], ["Qualidade 1080p Remux", 320],
      ["Qualidade 2160p BluRay", 280], ["Qualidade 1080p BluRay", 240],
      ["Qualidade 2160p WEB-DL", 200], ["Qualidade 2160p WEBRip", 160],
      ["Qualidade 1080p WEB-DL", 120], ["Qualidade 1080p WEBRip", 80], ["Qualidade 720p", 40]];
    for (const [nome, score] of qualidadeEsperada) banda(nome, score);
    for (const r of p.rules || []) {
      if (r.action === "EXCLUDE" && /upscale|compressed/i.test(r.name))
        fail(rel, `regra '${r.name}' exclui por qualidade (penalizar não exclui)`);
      if (r.score < 0 && !/negacao|legenda|marcador/i.test(r.name) &&
          (r.conditions || []).some((c) => /ben|btm/i.test(c.value)))
        fail(rel, `regra de penalidade '${r.name}' cita Ben/BTM (sem penalidade de grupo com PT)`);
    }
    for (const r of p.rules || []) {
      if (!r.name || r.name.length > 80) fail(rel, `regra sem nome de até 80 caracteres: ${r.name}`);
      if (!["BOOST", "EXCLUDE", "REQUIRE"].includes(r.action))
        fail(rel, `regra '${r.name}' com action desconhecida: ${r.action}`);
      if (!(r.score >= -10000 && r.score <= 10000))
        fail(rel, `regra '${r.name}' com score ${r.score} fora de -10000..10000`);
      const conds = r.conditions || [];
      if (conds.length < 1 || conds.length > 8)
        fail(rel, `regra '${r.name}' com ${conds.length} condições (player aceita 1–8)`);
      for (const c of conds) {
        if (!c.value || c.value.length > 512)
          fail(rel, `regra '${r.name}': value com ${(c.value || "").length} caracteres (> 512, limite de importação)`);
        if (c.operator === "MATCHES") {
          if (c.value.length > 256)
            fail(rel, `regra '${r.name}': regex MATCHES com ${c.value.length} caracteres (> 256, limite de importação)`);
          if (/\(\?<?[=!]/.test(c.value) || /\\[1-9]/.test(c.value))
            fail(rel, `regra '${r.name}' usa lookaround/backreference (RE2 do player rejeita)`);
          checkRegex(c.value, "", `${rel} regra '${r.name}'`);
        }
      }
    }
  }
}

console.log(`JSON: ${jsonCount} arquivos | regex verificadas: ${regexCount} | erros: ${errors}`);
process.exit(errors ? 1 : 0);
