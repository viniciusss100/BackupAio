# Formatador nativo do Nuvio (debrid/usenet integrado)

Templates para o formatador integrado do Nuvio — o que formata os
resultados das fontes nativas (debrid conectado no app e usenet
embutido) no Android TV e no mobile. **Não há importação de
arquivo**: são dois textos para preencher manualmente nos campos do
app.

- `name.txt` — conteúdo do campo **Name template**.
- `description.txt` — conteúdo do campo **Description template**.

## Como aplicar

1. No Nuvio, abra **Settings → Integrations → Connected Services →
   Formatting** (no Android TV o editor também pode ser aberto pela
   página web que o app oferece nessa seção).
2. Cole o conteúdo de `name.txt` em **Name template** e o de
   `description.txt` em **Description template**.
3. Para os resultados do usenet embutido usarem os mesmos templates,
   ative **Use Debrid formatting** nas configurações do usenet
   integrado (vem desligado).
4. Deixar um campo em branco volta ao texto padrão do app.

## O que cada template mostra

Layout o mais próximo possível do formatter reduzido do AIOStreams
(`Formatador/Teste/formatador-reduzido-aiosapp.json`), dentro das
variáveis que o integrado fornece:

- **Nome:** 📚 biblioteca, ícone do tipo (📰 usenet, 🧲 p2p,
  ⛓️‍💥 debrid, 💻 servidor), serviço entre colchetes, ⚡ em cache
  (⏳ sem cache, exceto usenet), `• addon`, `• 🇧🇷` com áudio PT
  ou `• 💬` só com legenda PT, resolução colorida (🟣 4K, 🟡 2K,
  🔵 FHD, 🟢 HD, ⚫ SD), qualidade e tags visuais (DV/HDR).
  Ex.: `⛓️‍💥 [TB] ⚡ • Torz • 🇧🇷 🟣 4K REMUX`.
- **Descrição:** `📦 tamanho / pasta • 📊 bitrate • 📅 idade •
  ⏱️ duração • 🔎 indexador` e, na linha seguinte, o nome do
  arquivo. Trechos sem dados somem.

## Como a tag de idioma funciona

- 🇧🇷 quando um selo de áudio PT casa o release — `Portuguese` do
  pack `Selos/selo_dublado.json` ou `Áudio em português` do Fusion
  do Prokyo (resultados de debrid: o Nuvio expõe os selos casados
  em `stream.rseMatched`) —, quando `stream.languages` contém
  português sem marcador de legenda no nome, ou quando o nome traz
  evidência de áudio PT (`DUBLADO`, `BRASIL.DUB`, lista de códigos
  como `pt-BR.ENG`, `DUAL/MULTI-<grupo BR>` conhecido).
  `NAO/SEM DUBLADO` nunca ganha 🇧🇷.
- 💬 só sem áudio PT pelas vias acima e com marcador de legenda no
  nome (`legendado`, `legenda`, `subtitles`) ou português apenas
  como idioma declarado.

## Compatibilidade e limitações

Os templates usam só variáveis e modificadores que os dois players
fornecem (Android TV e mobile têm o mesmo motor de templates).
Diferenças em relação ao formatter do AIOStreams:

- Não existem `tools.newLine`, `::sbitrate` nem `::smallcaps` no
  Nuvio; variável ou modificador desconhecido renderiza vazio ou
  sem efeito, sem erro. O bitrate usa `::replace` para a unidade em
  letras pequenas, e o nome é sempre uma linha só (o app junta as
  linhas do template de nome).
- `stream.bitrate`, `stream.age` e `stream.tier` só existem nos
  resultados de usenet nativo (e bitrate em servidor de mídia); em
  debrid esses trechos somem. Não há seeders, score/estrelas nem
  failovers.
- Nos resultados de usenet nativo, `stream.rseMatched` vem vazio —
  a via do selo vale para debrid; no usenet o 🇧🇷 vem do idioma
  declarado ou da evidência no nome, incluindo `DUAL/MULTI-` dos
  grupos BR conhecidos listados no template.
- Não há score/estrelas, failovers nem seeders no integrado: o
  nome não mostra as estrelas do reduzido do AIOStreams, e o
  bitrate/idade só aparecem no usenet (e bitrate em servidor).
- `stream.library` existe nos dois players, mas as fontes nativas
  atuais o fornecem sempre como falso; o 📚 só aparece se alguma
  fonte passar a informá-lo.
- Não há variável de legenda estruturada: o 💬 depende de marcador
  no nome do arquivo.

`scripts/validate.mjs` confere os templates contra a lista de
variáveis/modificadores dos players, e `Formatador/Teste/testar.mjs`
simula a renderização (debrid cacheado dublado, usenet legendado,
biblioteca, sem bitrate, `NAO DUBLADO`).
