# BackupAio

Configurações de **AIOStreams**, **Nuvio** e **StreamNZB** voltadas a
releases com áudio em português (PT-BR/PT-PT): expressões de stream,
regex, selos (badges), filtros rápidos, grupos brasileiros, formatter e
perfis de ordenação por qualidade.

A regra central, aplicada em todos os apps até onde cada formato
permite:

- **Dublado é áudio em português.** Release só com legenda PT não conta
  como dublado, e `NAO/SEM DUBLADO` nunca casa como dublagem.
- **Dublado fica acima de legendado** nos resultados.
- **Dentro dos dublados, quem ordena é a qualidade** (hierarquia de
  vídeo abaixo), não o tipo de evidência de idioma: faixa verificada,
  marcador no nome do arquivo e grupo brasileiro conhecido valem
  praticamente o mesmo, com a certeza servindo só de desempate.
- **Hierarquia de vídeo** (dentro do mesmo nível de idioma):
  UHD Remux > FHD Remux > UHD BluRay > FHD BluRay > UHD WEB-DL >
  UHD WEBRip > FHD WEB-DL > FHD WEBRip > HD BluRay/Remux > HD WEB-DL >
  HD WEBRip.

## Como aplicar

Vários arquivos são importados por URL *raw* do GitHub. A base é:

```
https://raw.githubusercontent.com/viniciusss100/BackupAio/main/<caminho>
```

Use sempre a URL raw (começando com `raw.githubusercontent.com`), não a
página do GitHub, que devolve HTML em vez do arquivo. Ao atualizar,
**substitua** o conjunto importado pelo novo em vez de mesclar: nomes de
categorias/padrões duplicados quebram a ordenação silenciosamente.
Depois de importar, salve a configuração no app.

### AIOStreams

O conjunto principal é `StreamExpression/Preferred/` (detalhes e
justificativas no [README da pasta](StreamExpression/Preferred/README.md)).
Importe nesta ordem, substituindo os conjuntos equivalentes:

1. `StreamExpression/Preferred/ranked-regex-patterns.json` em
   **Ranked Regex Patterns** (42 padrões nomeados; sozinhos não ordenam
   nada, são a biblioteca que as expressões usam via `regexMatched(...)`).
2. `StreamExpression/Preferred/ranked-stream-expressions.json` em
   **Ranked Stream Expressions** (72 categorias; a prioridade de idioma
   está codificada no score: áudio PT ≈ 600 mil, legenda PT ≈ 500 mil,
   indício abaixo disso, qualidade decidindo dentro de cada nível;
   dentro do nível, faixas de bitrate relativas à resolução fazem
   release de bitrate muito baixo perder mesmo com DV/certeza).
3. `StreamExpression/Preferred/preferred-stream-expressions.json` em
   **Preferred Stream Expressions** (3 tiers grossos: áudio PT, legenda
   PT ou indício, demais).

No **Sorting** (Global e overrides de Movies/Series, se existirem),
deixe:

```
Stream Expression Score (descendente) → Bitrate (Estimate) → Seeders
```

Sem o critério *Stream Expressions* acima do score: a prioridade de
idioma já está no score, e um tier acima dele anula a ordenação por
qualidade dentro dos dublados.

Opcionais, conforme o uso:

- **Selos/badges:** importe `Selos/fusao.json` substituindo o conjunto
  equivalente. É a fusão dos selos deste backup com os do Prokyo: 255
  badges em 12 grupos, sem duplicar equivalentes, incluindo idioma,
  PACK, resolução, fonte, vídeo, edições, áudio, canais, codec, bit
  depth, 71 selos de addon/indexador e 19 de serviço. Não some com
  `Selos/selo_dublado.json` nem com `Selos/Prokyo/badges.json`.
- **Formatter:** `Formatador/Teste/formatador-reduzido-aiosapp.json`
  (campos `name` e `description`). Mostra 🇧🇷 quando há áudio PT
  (metadado de faixa, categoria ranked de áudio PT do conjunto
  Preferred ou tier/categoria do conjunto Prokyo — `Dublado PT` em
  cache/sem cache, `Audio PT confirmado/indicado`) e 💬 só quando há
  legenda PT sem áudio PT. O selo do Nuvio e o filtro `[Dub]` dependem
  dessa tag quando o nome do arquivo não traz marcador de áudio.
- **Inclusão/exclusão/obrigatórias:**
  `StreamExpression/Included/`, `StreamExpression/Excluded/` e
  `StreamExpression/Required/` — conjuntos de backup, ajuste ao seu
  uso antes de importar (ex.: a exclusão atual remove TorBox sem cache).
- **Regex de exclusão:** `Regex/excluded-regex.json` (extensões como
  iso, zip, rar, exe).
- **Release groups:** `ReleaseGroups/release-groups.json` (481 grupos
  brasileiros).
- **CSS:** `AiostreamsApp.css`, tema Maré (TV/desktop/mobile), feito do
  zero: azul-petróleo sólido, sem liquid glass/blur, foco com anel
  interno na cor de seleção (Accent) e sem alterar o layout nativo
  (barra lateral/fileiras intactas), com o tema Cinema Lite da lista de
  versões/streams ao final — incluindo a placa/contorno de destaque dos
  selos — se a sua instância suportar CSS customizado. Só apresentação.

`StreamExpression/Prokio/` guarda os conjuntos originais que deram
origem à mescla de `Preferred/`; não importe os dois ao mesmo tempo.

### Nuvio

- **Selos/badges:** importe `Selos/fusao-nuvio.json` pela URL raw no campo de
  badge URLs (Fusion badge URLs), substituindo o pack ativo. É a fusão
  dos 31 selos deste backup com os 250 do Prokyo adaptado, deduplicada
  para 255 selos em 12 grupos, incluindo PACK, 71 selos de
  addon/indexador e 19 de serviço, todos com fundo transparente. Não
  some com `Selos/selo_dublado.json` nem com `Selos/Prokyo/fusion.json`,
  ou os equivalentes duplicam. O
  selo de idioma só aparece com evidência de **áudio** PT: a tag 🇧🇷 do
  formatter ou marcador de áudio no nome do arquivo (`DUBLADO`,
  `DUAL-<grupo BR>`, `BRASIL.DUB`, `[audio-[EN+PT]]`, lista de códigos
  como `pt-BR.ENG`, `[Latino-Inglés-Portugués]`, entre outros). Grupo
  brasileiro sozinho, sem contexto de áudio, não acende o selo. O
  Nuvio mantém até 3 packs de selos, um ativo por vez; importar a mesma
  URL de novo substitui a cópia.
- **Ordenação nativa:** importe **um** dos perfis
  `nuvio.stream-ranking`:
  - `Nuvio/ordenacao_usenet_nativo.json` — "BR Best Quality (Vex)",
    voltado a fontes usenet nativas.
  - `nuvio-sorting-Sterzeck-prioridade.json` — "BR Best Quality
    (Sterzeck)", variante com os tiers de grupos Sterzeck separados.
  
  No perfil Vex, as bandas de score são áudio PT 6000, legenda PT declarada 1000 e
  marcador PT sem contexto (indício) 500. Dentro da banda, a
  hierarquia resolução/fonte entra no score (2160p Remux 360 até
  720p 40, degraus de 40) e bônus de grupo/DV/áudio somam no máximo
  28, sem cruzar o degrau vizinho; penalidades contidas para falso
  BluRay/Remux de tracker público (−120), upscale/AI (−80) e grupo
  muito comprimido (−60), sem excluir por qualidade. Ben The Men e
  BTM, com áudio PT, não têm penalidade de grupo. Em anime, Multi
  ToonsHub/Varyg é dublado e os demais só com áudio PT confirmado;
  `[LEG]`/`{Tags:A=...}` sem PT derruba a inferência de grupo para a
  banda de legenda. A ordem é score → tier → tamanho → resolução →
  fonte → idioma → indexador → idade, com o limite de diversidade
  por categoria desligado (`topPerBucket: 0`), para nenhum dublado
  ficar atrás de legendado. `preferredLanguages` é só `["pt"]`:
  `multi`/`dual` genéricos, sem evidência de português, não promovem
  o release. Para aplicar a versão atual, reimporte
  `Nuvio/ordenacao_usenet_nativo.json` substituindo o perfil e
  selecione **BR Best Quality (Vex)**. Importar não basta: em
  **Settings → Usenet → Search results → Sort priority → Sorting
  profile**, escolha o perfil customizado importado (instalações
  existentes começam em **Current sorting**, que mantém a ordem
  anterior) e salve; critérios de **Sort priority** habilitados são
  comparados antes do perfil, então desabilite-os para o perfil
  mandar na ordem. O perfil só ordena o usenet embutido (provedores
  NNTP e indexadores Newznab); resultados de addons/debrid mantêm a
  ordem própria. Se a lista mostrar o cabeçalho **"Na ordem dos
  seus addons"** com 1080p dublado antes de 4K dublado e MULTI sem
  PT misturado entre dublados, o perfil não está aplicado — é a
  ordem de chegada do addon/indexador.
- **Formatter nativo (debrid/usenet integrado):** não há importação
  de arquivo; são dois textos para preencher manualmente em
  **Settings → Integrations → Connected Services → Formatting** —
  cole `Formatador/Nuvio/name.txt` em **Name template** e
  `Formatador/Nuvio/description.txt` em **Description template**.
  Para o usenet embutido usar os mesmos templates, ative **Use
  Debrid formatting** nas configurações dele. Mesma leitura do
  formatter do AIOStreams: 🇧🇷 com áudio PT, 💬 só com legenda PT,
  serviço, cache, resolução, qualidade, DV/HDR, tamanho, bitrate e
  idade onde a fonte fornece. Detalhes e limitações em
  [Formatador/Nuvio/README.md](Formatador/Nuvio/README.md).
- **Filtros rápidos:** `Selos/filtros.json` traz `[Dub]`, `[TB]`,
  `[NNTP]`, `[QB]`, `[AIO]`, `[EN]`, `4K`, `FHD`, `HDR`, `SDR`, `IMAX`
  e `Extended`. O `[Dub]` segue a mesma regra do selo de idioma: casa
  com áudio PT identificado (campo de idiomas de áudio, 🇧🇷 do
  formatter ou marcador de áudio no nome do arquivo), não só com
  legenda PT.

### StreamNZB

- `StreamNZB/streamnzb-defines.txt` — defines de detecção de áudio e
  legenda PT, exclusão de não-dublado e listas de grupos brasileiros.
  Cole/importe os defines no StreamNZB.
- `StreamNZB/Dublado-PT-BR-AIOStreams-.txt` — perfil exportado
  (`SNZBP1:`) "Dublado PT-BR (AIOStreams)", preset 4K. Importe o perfil
  no StreamNZB.

## Estrutura do repositório

| Caminho | Conteúdo |
| --- | --- |
| `StreamExpression/Preferred/` | Conjunto principal do AIOStreams (patterns + ranked + preferred) e seu README/testes. |
| `StreamExpression/Prokio/`, `StreamExpression/Included/` | Conjuntos de origem da mescla, mantidos como backup. |
| `StreamExpression/Excluded/`, `StreamExpression/Required/` | Expressões de exclusão e obrigatórias. |
| `Formatador/Teste/` | Formatter de referência, casos de teste e script que valida a tag 🇧🇷/💬, o selo, o filtro `[Dub]` e os perfis de ordenação do Nuvio. |
| `Formatador/Nuvio/` | Templates `name.txt`/`description.txt` para preencher manualmente no formatador de debrid/usenet integrado do Nuvio, e seu README. |
| `Selos/fusao.json` | Fusão dos selos deste backup com os do Prokyo, dual-schema: badges do AIOStreams + groups/filters do Nuvio (255 selos, fundo transparente). |
| `Selos/fusao-nuvio.json` | Mesma fusão só com groups/filters, para a URL Fusion do Nuvio. |
| `Selos/selo_dublado.json` | Pack original de 31 selos do Nuvio, mantido como backup; não importar junto com a fusão. |
| `Selos/Prokyo/` | Conjunto Prokyo adaptado (250 badges/filtros), mantido como backup; não importar junto com a fusão. |
| `Selos/filtros.json` | Filtros rápidos. |
| `Selos/imagens/`, `Selos/imagens2/` | Imagens de selos hospedadas neste repo. |
| `Nuvio/ordenacao_usenet_nativo.json` | Perfil de ordenação nativa do Nuvio (usenet). |
| `nuvio-sorting-Sterzeck-prioridade.json` | Perfil de ordenação nativa do Nuvio. |
| `StreamNZB/` | Defines e perfil do StreamNZB. |
| `ReleaseGroups/release-groups.json` | Lista de release groups brasileiros. |
| `Regex/excluded-regex.json` | Regex de exclusão por extensão. |
| `AiostreamsApp.css` | Tema Maré, sem liquid glass, + Cinema Lite da lista de versões do AIOStreams. |
| `scripts/validate.mjs` | Validador das configurações (ver abaixo). |

Não renomeie nem mova arquivos existentes sem atualizar quem importa:
os links raw quebram. Organização nova deve ser aditiva.

## Limitações conhecidas

- **Evidência de nome de arquivo é heurística.** Sem metadado de faixa,
  a detecção depende de marcadores no nome (`DUBLADO`, `DUAL-<grupo>`,
  lista de códigos etc.). Um release dublado sem nenhum marcador pode
  ficar abaixo dos legendados, e um marcador mentiroso pode promover
  um release sem áudio PT.
- **Metadado varia por fonte.** Indexadores usenet costumam trazer a
  faixa de áudio identificada; fontes de debrid geralmente só o nome
  do arquivo. As bandas de score tratam os dois casos como equivalentes
  para a qualidade decidir, mas a tag 🇧🇷 pode aparecer só onde há
  metadado ou categoria correspondente.
- **Nuvio nativo não tem condição de bitrate nem de cache.** Os
  perfis somam regras simples: não há como reproduzir o score fino do
  AIOStreams nem as faixas de bitrate por resolução, e o falso BluRay
  só é penalizado pelo grupo com alerta (tracker público), sem
  conferir o bitrate real. O tamanho entra como desempate aproximado
  de bitrate dentro do mesmo score/tier, sem duração para normalizar
  (pack e filme longo pesam mais). Cache não é campo do perfil; a
  confiabilidade da fonte que o motor já aplica vem antes da ordem
  do perfil. O campo de idioma pode não distinguir faixa de áudio de
  legenda em todas as fontes, por isso as bandas leem o título.
- **Selos dependem de texto.** O pattern do selo é testado contra nome,
  título, descrição e nome do arquivo; sem a tag 🇧🇷 do formatter e sem
  marcador no nome, o selo de idioma não aparece. A maioria das imagens
  dos selos vem do repositório externo
  [leonevz/Elite-Badges](https://github.com/leonevz/Elite-Badges); se ele
  sair do ar, esses selos somem (o selo de idioma usa imagem deste
  repo).
- **`Selos/imagens2/`** soma cerca de 85 MB e nenhum arquivo do repo a
  referencia hoje; pode haver import externo por URL raw, por isso ela
  é mantida.

## Validação

Antes de alterar JSON/regex/CSS, rode:

```bash
node scripts/validate.mjs
node Formatador/Teste/testar.mjs
node StreamExpression/Preferred/testar.mjs
```

O validador confere JSON parseável, regex compiláveis, contrato de
importação dos ranked regex patterns, limites de tamanho das
expressões, nomes referenciados existentes, variáveis do formatter e a
estrutura/bandas dos selos, filtros rápidos e perfis do Nuvio. Os
scripts de teste simulam casos reais de nome de arquivo contra o
formatter, o selo, o filtro `[Dub]`, a ordenação do AIOStreams e os
perfis do Nuvio.

## Fontes e atribuições

- Detecção PT-BR, grupos brasileiros e hierarquia de vídeo adaptados de
  [marcosviniciusi/trash-guides-ptbr](https://github.com/marcosviniciusi/trash-guides-ptbr)
  (Custom Formats PT-BR para Radarr/Sonarr).
- Expressões base do AIOStreams: conjuntos **Prokio** e **Included**
  (`StreamExpression/Prokio/` e `StreamExpression/Included/`), mesclados
  em `StreamExpression/Preferred/`.
- Perfis de ordenação do Nuvio: base **Sterzeck**, com regras de idioma
  no estilo Prokio.
- Imagens de selos: [leonevz/Elite-Badges](https://github.com/leonevz/Elite-Badges),
  conjunto Prokyo da comunidade do AIOStreams e selo de idioma
  hospedado neste repo.
