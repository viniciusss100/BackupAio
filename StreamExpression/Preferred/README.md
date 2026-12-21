# Expressões preferenciais — mescla Prokio + Included

Conjunto importável para **priorizar áudio dublado (PT) no topo dos
resultados** no AIOStreams, mesclando as expressões/regex do Prokio
(`StreamExpression/Prokio/`) com a cobertura útil do Included
(`StreamExpression/Included/`), sem os falsos positivos dele.

## Prokio ou Included para dublado no topo?

**Prokio, de longe.** O Included é uma única expressão de *inclusão*
(protege streams de serem excluídos; não ordena nada): 170 keywords de
filename + `language(streams, 'Portuguese', ...)`. Entre as keywords há
`pt-br`, `portuguese`, `brazilian`, `port` e `multi-audio` soltos, que
casam release só legendado (`...PT-BR.Legendado...`,
`Portuguese.Subtitles`) e multi-áudio sem português — exatamente o que
não deve subir como dublado. E `regexMatched`/`rseMatched` nem funcionam
em Included (a regex é calculada depois da filtragem, doc oficial SEL).

O Prokio já é um sistema de ordenação completo em três camadas:

1. **Ranked regex patterns** (42): `PT Audio declarado` ×
   `PT Legenda declarada` separados, contexto áudio × legenda, grupos
   PT/premium, `NAO/SEM DUBLADO` não casa como dublagem.
2. **Ranked stream expressions** (61): score por qualidade/resolução e
   as categorias de idioma com `audioTrack(lang=...)` exato (inclui
   PT-PT, exclui comentário/audiodescrição), fonte declarada
   (Curupira/CapybaraBR), possível áudio, legenda, indício.
3. **Preferred stream expressions** (16 no Prokio): tiers em ordem —
   áudio PT verificado → confirmado → possível → legenda → indício →
   resto, cada um com variante em cache antes da sem cache. Pela doc oficial,
   em Preferred o stream casa só a **primeira** expressão da lista, e é
   esse índice que ordena: a ordem da lista é a prioridade.

O que o Included tinha de útil e o Prokio não cobria por completo: a
lista de **143 keywords `dual-<grupo BR>`** (dual de grupo brasileiro é
áudio PT provável mesmo sem marcador PT no nome) e grupos BR soltos
como indício fraco.

## O que a mescla contém

| Arquivo | Conteúdo |
| --- | --- |
| `preferred-stream-expressions.json` | Só **3 tiers grossos**: `Audio PT` (verificado/confirmado/possível/provável) → `Legenda PT ou indicio` → outras opções. A prioridade fina mora no score (abaixo), não no tier. |
| `ranked-stream-expressions.json` | As 61 do Prokio + 3 categorias novas: `Audio PT provavel (Included)` = keyword `dual-<grupo>` (143) ou padrão `Dublagem sem idioma explicito` (`DUBLADO` sem `NAO/SEM` antes); `Indicio PT (grupos Included)` = 22 keywords de grupo/marcador BR soltos (`brstream`, `eck`, `ptbr`, `ita-por` etc.); `Em cache - desempate` (+125). As categorias de idioma, que tinham score 0, agora carregam a prioridade de idioma em bônus escalonados (tabela abaixo). |
| `ranked-regex-patterns.json` | Os 42 padrões do Prokio, sem alteração (as categorias dependem deles). |
| `testar.mjs` | Simulação determinística da ordenação (ver abaixo). |

## O score manda (idioma codificado no score)

O critério **Stream Expressions** (tiers preferred) fica acima do
**Stream Expression Score** no Sorting, então qualquer divisão de tier
vencia o score — foi o que aconteceu nos prints de 2026-12-21 (1080p
acima de 2160p DV entre dublados; depois ordem por bitrate). A correção
é arquitetural: **a prioridade de idioma mora dentro do score ranked**,
em bônus grandes e escalonados, e as preferenciais viraram 3 tiers
grossos que não separam dublados entre si.

| Categoria de idioma | Bônus |
| --- | ---: |
| Audio PT verificado na faixa | +800.000 |
| Audio PT confirmado pela fonte | +700.000 |
| Possivel audio PT / Audio PT provavel (Included) | +600.000 |
| Legenda PT confirmada | +500.000 |
| Legenda PT forcada | +400.000 |
| Possivel legenda PT | +300.000 |
| Indicio PT sem trilha | +200.000 |
| Indicio PT (grupos Included) | +100.000 |
| Sem evidência PT | 0 |

**Teto de score do AIOStreams: ±1.000.000 por expressão ranked**
(`packages/core/src/db/schemas.ts` oficial:
`score: z.number().min(-1_000_000).max(1_000_000)`). A primeira versão
desta escala usava bônus de até 2.000.000 e eles eram rejeitados/zerados
na importação — foi o que o print de 2026-12-21 01:12 mostrou (scores só
de qualidade, 85–102 mil, nenhum bônus). A escala atual cabe com folga:
degraus de idioma de 100.000 e **qualidade reescalada ÷4** (V10–V100
viram 2.500–25.000; bônus/penalidades idem). A amplitude total da
qualidade fica ≈ -21.250 (LQ -12.500 + upscale -8.750) a +26.575
(V100 25.000 + T1/DV/lossless/Atmos/cache/SeaDex), ou seja ~47.825 —
menor que o degrau de 100.000, então nenhum salto de qualidade
atravessa um nível de idioma (margem > 52.000 entre níveis adjacentes
no pior caso). Score individual máximo 800.000 e total teórico máximo
≈ 826.575, ambos abaixo do teto. Resultado: qualquer áudio PT, mesmo
720p, vence qualquer não-PT 2160p Remux; legenda PT fica acima de
sem-PT e abaixo de qualquer áudio PT; dentro do mesmo nível de
evidência, quem decide é a qualidade (2160p DV > 2160p > 1080p, cache
+125 só desempata). `scripts/validate.mjs` reprova qualquer score
individual fora de ±1.000.000.

As categorias são **mutuamente exclusivas** (um bônus de idioma só por
stream, o de maior nível aplicável): cada uma nega todas as de
prioridade maior via `negate(rseMatched(...))` — legenda/indício
excluem as quatro de áudio PT, provável exclui possível, e assim por
diante (confirmado exclui verificado pela condição `audioTrack`).
**A ordem das categorias na lista ranked faz parte da exclusividade**:
`rseMatched` só enxerga categorias já avaliadas, ou seja, acima na
lista. Por isso o bloco de idioma está em prioridade decrescente
(verificado → confirmado → possível → provável → legenda confirmada →
forçada → possível legenda → indício sem trilha → indício grupos) e
não deve ser reordenado. Foi esse o bug do print de 2026-12-21 01:28
(A Odisseia): legenda confirmada/forçada estavam antes de
possível/provável, o `negate` delas nunca disparava, e streams
provável+legenda somavam 600.000 + 500.000 + qualidade = **1.123.025**
— acima do teto de 1.000.000 e dos verificados (~826 mil) em score
bruto. Pós-fix, esses itens ficam em ≈ 623 mil (um bônus só), abaixo
de qualquer verificado. `testar.mjs` reprova ordem errada e qualquer
`rseMatched` apontando para categoria abaixo na lista.

**Sorting recomendado** (Global e overrides Movies/Series):
**Stream Expression Score (descendente) → Bitrate (Estimate) →
Seeders**. Remova o critério Stream Expressions: com o idioma no
score ele é redundante, e qualquer tier acima do score volta a poder
anular a ordenação. Se preferir manter, os 3 tiers grossos não separam
dublados entre si, então dentro dos dublados o score continua mandando.

## O que foi descartado da mescla e por quê

- Keywords soltas `pt-br`, `portuguese`, `brazilian`, `port`,
  `multi-audio`: casam só-legendado e multi sem PT.
- Keyword `dublado` crua: casaria `NAO DUBLADO`; entrou via padrão
  `Dublagem sem idioma explicito`, que tem o lookbehind negativo.
- `Filtrar_Portugues.json` (`audioTrack(lang~...|pt)` com "contém"):
  impreciso perto do `lang=` exato do Prokio, que já cobre PT-BR/PT-PT.
- `language(streams, 'Portuguese', ...)` como promoção: idioma parseado
  do filename também acende em só-legendado; o Prokio já usa isso só
  nos tiers baixos (possível legenda/indício), e assim ficou.

`Prokio/` e `Included/` continuam intactos como fonte/backup.

## Atualização trash-guides-ptbr (2026-12-21)

Fonte: [marcosviniciusi/trash-guides-ptbr](https://github.com/marcosviniciusi/trash-guides-ptbr),
branch `stable` (commit `0131288`), Custom Formats PT-BR para
Radarr/Sonarr — consultado em 2026-12-21. O repo não tem arquivo de
licença; uso aqui é referência de listas/padrões, com atribuição.

O cruzamento mostrou que a base já estava alinhada: os 448 grupos BR
dos tiers dual/dubbed/subtitles dele são os mesmos dos padrões
`TRASH PT grupos 1–8` daqui, os 103 grupos "bad" já estavam cobertos
pela penalidade LQ (-12.500) e os grupos premium US pelos padrões
`TRASH premium grupos 1–2`. O que entrou de novo:

- **Variantes de detecção** que faltavam, nos padrões
  `PT Audio declarado`/`PT Legenda declarada` (e, em sincronia, no selo
  dublado2, no quick filter [Dub] e nos defines do StreamNZB):
  `BRASIL.DUB`, `BR.DUB`, `DUB.BRASIL`, `[audio-[EN+PT]]`,
  `LEGENDADO PORT-BR` e `[subs-[PT]]`. `NAO BRASIL DUB` continua sem
  casar como áudio (lookbehind/exclusão atualizados junto).
- **`ReleaseGroups/release-groups.json`**: 131 → 478 grupos (união da
  lista atual com os 448 grupos BR dele, em slug minúsculo).
- **Refino de qualidade** seguindo a hierarquia dele (DV > HDR10+ >
  HDR; Atmos e grupo premium US com peso maior que desempate puro):
  HDR10 200 → 175, Atmos 38 → 75, grupo premium 25 → 100. Amplitude
  da qualidade ≈ -21.250..+26.575 (~47.825), ainda menor que o degrau
  de idioma de 100.000; total teórico máximo ≈ 826.575 < 1.000.000.

Descartado/proposto (não aplicado): hierarquia de vídeo dele põe
FHD Remux acima de UHD BluRay/WEB — aqui 2160p continua acima de
1080p dentro do mesmo nível de idioma (decisão de gosto, fica como
proposta); penalidade dura para DV sem fallback HDR e HDR dinâmico
gerado (-100.000 lá) não tem detecção confiável via SEL/filename;
expandir as keywords `dual-<grupo>` de 143 para os 448 grupos
inflaria as expressões (há limite global de caracteres no
AIOStreams) e o `Possivel audio PT` já cobre DUAL + qualquer um dos
448 grupos via padrões; scores brutos dele (até ±10.000.000 nos
perfis) estouram o teto de ±1.000.000 por expressão daqui.

## Como importar

Importe os três JSON **substituindo** os conjuntos Prokio equivalentes
(não some os dois: nomes de categoria/padrão duplicariam e os scores
ranked contariam em dobro):

1. `ranked-regex-patterns.json` → Filters → Regex → Ranked.
2. `ranked-stream-expressions.json` → Filters → Stream Expression → Ranked.
3. `preferred-stream-expressions.json` → Filters → Stream Expression → Preferred.

O Included pode continuar importado como inclusão se você quer proteger
esses streams de exclusão — ele não ordena, só protege.

## Teste

```bash
node StreamExpression/Preferred/testar.mjs
node scripts/validate.mjs
```

`testar.mjs` ordena **só por score** (sem tier na conta): 9 casos base
(incl. dublado 720p acima de original 2160p Remux e só-legendado entre
dublado e sem-PT) e os screenshots reais de 2026-12-21 — os 5
DUAL ordenando 2160p DV (621.638) > 2160p (621.388) > 1080p em
cache (616.513), o DUAL-BiOMA no topo acima de playWEB/CAKES
2160p sem PT mesmo com bitrate menor, e o filme Homem-Aranha
(Remux DUAL-Rick.SD no topo; DUAL-Marotinhos e MULTI-Ben.The.Men,
que não casavam nenhuma categoria pelo filename, agora casam
provável/possível e o MULTI fica abaixo de todos os DUAL).
Limitação: é simulação da lógica das categorias, não o motor SEL do
AIOStreams; a validação real é importar e conferir a lista.

## Diagnóstico com dado real (se a ordem não fechar)

Simulação não enxerga metadado de faixa do indexador nem a config da
instância. Para fechar a causa com dado real, use temporariamente o
formatter de diagnóstico `Formatador/Teste/formatador-diagnostico.json`
(é o formatter reduzido + uma linha `DIAG` na descrição e `SE <score>`
no nome). Ele mostra por stream:

- `{stream.seScore}` — score total. Dublado possível/provável ≈
  **621 mil**; verificado ≈ 826 mil; legenda confirmada ≈ 521 mil;
  sem evidência PT ≤ ~27 mil. Score na casa das dezenas de milhar num
  DUAL = bônus de idioma não atuando (ranked antigo/não
  importado/desativado, ou bônus acima do teto de 1.000.000 rejeitado).
- `{stream.seMatched}` — tier preferred casado (`Audio PT`,
  `Legenda PT ou indicio` ou `Outras opcoes por qualidade`). Se ele
  mostrar nome de tier antigo (ex.: `Audio PT verificado na faixa -
  em cache`, com divisão cache/sem cache), o conjunto preferred
  antigo ainda está importado e/ou o critério **Stream Expressions**
  continua acima do score no Sorting — foi o que segurou os itens de
  1.123.025 abaixo dos verificados no print da Odisseia, apesar do
  score bruto maior. Para o score mandar sozinho: reimporte o
  preferred (3 tiers grossos) substituindo o atual e remova o
  critério Stream Expressions de **Global, Movies e Series**.
- `{stream.rseMatched}` — categorias ranked casadas; é aqui que aparece
  se o stream caiu em `Audio PT verificado na faixa` (metadado de faixa
  PT do indexador, invisível no filename) ou só em `Possivel audio PT`.

Leitura: se o `seScore` dos DUAL estiver ~621 mil e mesmo assim a ordem
não seguir o score, o critério acima dele no Sorting está decidindo —
confira **Global, Movies e Series** (filme usa o override Movies, que
pode ter ficado com Stream Expressions acima do score mesmo com o
Series corrigido). Se algum release sem marcador PT mostrar score
≥ 1,75 mi, ele tem faixa PT verificada/confirmada via metadado e está
acima dos possível/provável por evidência, não por erro.

## Verificação definitiva na instância (score em milhares = conjunto antigo)

Print de 2026-12-21 01:12 (Homem-Aranha, formatter com score em valores):
Rick.SD 101950, C76 86550, Highvoltage 86350, Marotinhos 86350, RiPER
85550, ByJames 80950, MULTI-Ben.The.Men 51000, DomLara **87550 em 8º**,
BiOMA 86550. Leitura definitiva, duas coisas ao mesmo tempo:

1. **Nenhum bônus de idioma atuando**: dublados deveriam estar em
   ~621 mil, não em 85–102 mil. Causa confirmada: o AIOStreams limita
   o score de cada expressão ranked a **±1.000.000**
   (`schemas.ts`: `z.number().min(-1_000_000).max(1_000_000)`), e os
   bônus da primeira escala (1.250.000–2.000.000) eram
   rejeitados/zerados na importação. A escala foi reescalada (degraus
   de 100.000, qualidade ÷4 — ver tabela acima); reimporte o conjunto
   novo substituindo o atual.
2. **Critério acima do score ainda ativo**: 87550 abaixo de 51000 não é
   ordenação por score; é tier (divisão cache/library dos tiers antigos)
   decidindo antes, no Sorting de **Movies** (filme não usa o override
   Series).

Passo de verificação, sem simulação:

1. Abra **Filters → Stream Expression → Ranked**, localize a categoria
   **`Possivel audio PT`** e confira o score exibido: tem que ser
   **600000**. Se mostrar **0** ou **1500000**, o conjunto é o antigo (o de 1500000 é rejeitado pelo teto).
2. Reimporte `ranked-stream-expressions.json` em modo
   **substituir/replace**, não mesclar/somar. Se a instância usa
   **synced URL**, confira se a URL aponta para este arquivo na `main`
   atual e force a atualização; URL antiga mantém os scores antigos
   mesmo após "reimportar".
3. Se a importação não substituir, edite os scores das 8 categorias de
   idioma na mão (fallback definitivo):

   | Categoria | Score |
   | --- | ---: |
   | Audio PT verificado na faixa | 800000 |
   | Audio PT confirmado pela fonte | 700000 |
   | Possivel audio PT | 600000 |
   | Audio PT provavel (Included) | 600000 |
   | Legenda PT confirmada | 500000 |
   | Legenda PT forcada | 400000 |
   | Possivel legenda PT | 300000 |
   | Indicio PT sem trilha | 200000 |
   | Indicio PT (grupos Included) | 100000 |

4. **Sorting**: remova o critério **Stream Expressions** de **Global,
   Movies e Series** (os três — corrigir só o Series não muda filme),
   deixando **Stream Expression Score (descendente) → Bitrate
   (Estimate) → Seeders**. Save.

Depois disso, o mesmo filme deve mostrar dublados em ~621 mil e ordem
estritamente decrescente de score.
