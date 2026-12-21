# Formatter nativo do Nuvio (debrid/usenet integrado)

`formatador-nuvio-nativo.json` traz os templates `name` e `description`
para o formatador integrado do Nuvio — o que formata os resultados das
fontes nativas (debrid conectado no app e usenet embutido), com a mesma
leitura do formatter do AIOStreams deste repositório:

- **Nome:** ícone da fonte (📰 usenet, 🔰 debrid), serviço entre
  colchetes, ⚡ em cache / ⏳ sem cache, 🇧🇷 com áudio em português,
  💬 só com legenda PT, resolução, qualidade e tags visuais (DV/HDR).
- **Descrição:** tamanho, bitrate, idade e duração; áudio (tags e
  canais) e codec; indexador e grupo; nome do arquivo.

## Como aplicar

1. No Nuvio, abra **Settings → Integrations → Connected Services** e
   role até a seção **Formatting**.
2. Cole o valor de `name` do JSON em **Name template** e o de
   `description` em **Description template**.
3. Salve. Os mesmos templates valem para os resultados de debrid e de
   usenet nativo; deixar um campo em branco volta ao texto padrão do
   app.

## Como a tag de idioma funciona

- 🇧🇷 quando `stream.languages` contém português (`pt`, `pt-br`,
  `pt-pt`, `por`, `portuguese`) **ou** quando o selo de idioma do pack
  `Selos/nuvio.json` casa o release — o Nuvio expõe os selos casados
  em `stream.rseMatched`, e o selo só casa com evidência de áudio PT
  no nome do arquivo. Importar o pack de selos é o que faz release
  dublado sem metadado de idioma (ex.: `DUAL-<grupo BR>`,
  `pt-BR.ENG`) ganhar a tag.
- 💬 só sem áudio PT pelas vias acima e com marcador de legenda no
  nome do arquivo (`legendado`, `legenda`, `subtitles`, `subs.`).
  `NAO/SEM DUBLADO` nunca ganha 🇧🇷: sem idioma PT e sem selo, cai no
  💬 quando há legenda declarada.

## Limitações em relação ao AIOStreams

O formatador nativo não tem variáveis de legenda estruturada
(`uSubtitles`), score (`seScore`/estrelas), seeders nem failovers —
por isso o 💬 depende de marcador no nome e não há estrelas nem
contagem de seeders. `stream.bitrate` e `stream.age` só existem nos
resultados de usenet nativo; em debrid esses trechos somem. Variável
desconhecida renderiza vazio sem erro no app: `scripts/validate.mjs`
confere os templates contra a lista de variáveis que o Nuvio fornece,
e `Formatador/Teste/testar.mjs` simula a renderização nos casos
dublado, legendado, sem PT, debrid sem cache e dublado via selo.
