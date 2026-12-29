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
lista de **152 keywords `dual/multi-<grupo BR>`** (dual de grupo brasileiro é
áudio PT provável mesmo sem marcador PT no nome) e grupos BR soltos
como indício fraco.

## O que a mescla contém

| Arquivo | Conteúdo |
| --- | --- |
| `preferred-stream-expressions.json` | Só **3 tiers grossos**: `Audio PT` (verificado/confirmado/possível/provável) → `Legenda PT ou indicio` → outras opções. A prioridade fina mora no score (abaixo), não no tier. |
| `ranked-stream-expressions.json` | As 61 do Prokio + 3 categorias novas: `Audio PT provavel (Included)` = keyword `dual-<grupo>` (152, incl. `dual-btm`/`multi-btm`, `multi-toonshub`/`multi-varyg` e `dual/multi-jxf`, `dual/multi-luanharper`, `dual/multi-lup1n`) ou padrão `Dublagem sem idioma explicito` (`DUBLADO` sem `NAO/SEM` antes); `Indicio PT (grupos Included)` = 22 keywords de grupo/marcador BR soltos (`brstream`, `eck`, `ptbr`, `ita-por` etc.); `Em cache - desempate` (+125). As categorias de idioma, que tinham score 0, agora carregam a prioridade de idioma em bônus escalonados (tabela abaixo). |
| `ranked-regex-patterns.json` | Os 42 padrões do Prokio + 2 de anime (`Anime Tags audio sem PT`, `Anime legenda declarada`); `PT Audio declarado` também lê `{Tags:A=...pt...}`. |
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
| Audio PT verificado na faixa | +602.000 |
| Audio PT confirmado pela fonte | +601.000 |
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
áudio PT num platô só (~600 mil, certeza da evidência como desempate
de +1.000/+2.000 — ver print 09:33 abaixo), legenda/indício em
degraus de 100.000 abaixo, e **qualidade na hierarquia de vídeo do
trash-guides-ptbr** (tabela na seção da atualização abaixo; degraus de
8.000–30.000 espaçados de 2.000). A amplitude total da qualidade fica
≈ -36.150 (HD BluRay 12.000 + falso BluRay -16.000 + grupo com alerta
-6.000 + LQ -12.500 + upscale -11.250 + faixa de bitrate -2.400) a
+33.975 (UHD Remux 30.000 + T1/DV/lossless/Atmos/cache/SeaDex +
faixa de bitrate +2.400), ou seja ~70.125 — menor que a distância
áudio→legenda (100.000), então nenhum salto de qualidade faz legenda
passar áudio PT (margem > 29.000 no pior caso). Score individual
máximo 602.000 e total teórico máximo ≈ 635.975, ambos abaixo do teto. Resultado: qualquer
áudio PT, mesmo 720p, vence qualquer não-PT 2160p Remux; legenda PT
fica acima de sem-PT e abaixo de qualquer áudio PT; **dentro dos
dublados quem decide é a hierarquia de vídeo** (FHD Remux acima de
UHD BluRay/WEB), com a certeza da evidência (verificado/confirmado)
valendo só desempate de +2.000/+1.000 e cache +125.
`scripts/validate.mjs` reprova qualquer score individual fora de
±1.000.000.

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
— acima do teto de 1.000.000 e dos verificados em score bruto.
Pós-fix, esses itens ficam em ≈ 627 mil (um bônus só). `testar.mjs` reprova ordem errada e qualquer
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
  HDR10 200 → 175, Atmos 38 → 75, grupo premium 25 → 100.
- **Hierarquia de vídeo dele, adotada** (decisão de Ethan em
  2026-12-21; antes era proposta não aplicada). Scores dele no perfil
  4K/HDR × degraus daqui, dentro do mesmo nível de idioma:

  | Degrau | trash-guides-ptbr | aqui |
  | --- | ---: | ---: |
  | UHD Remux | +7.000 | 30.000 |
  | FHD Remux | +6.750 | 28.000 |
  | UHD BluRay (encode) | +4.000 | 24.000 |
  | FHD BluRay (encode) | +3.500 | 22.000 |
  | UHD WEB-DL (UHD Web) | +3.000 | 20.000 |
  | UHD WEBRip | (Web) | 18.000 |
  | FHD WEB-DL (FHD Web) | +2.500 | 16.000 |
  | FHD WEBRip | (Web) | 14.000 |
  | HD BluRay ou Remux | +2.250/+2.000 | 12.000 |
  | HD WEB-DL (HD Web) | +1.750 | 10.000 |
  | HD WEBRip | (Web) | 8.000 |

  Ou seja: **FHD Remux acima de UHD BluRay e de UHD WEB** dentro do
  mesmo nível de idioma. WEBRip fica logo abaixo do WEB-DL da mesma
  resolução (ele não separa os dois no score de Web) e HD BluRay/Remux
  seguem numa categoria só, como antes. Espaçamento de 2.000 entre
  degraus: os bônus secundários somam no máximo 1.575 (T1 750 + DV
  250 + lossless 200 + Atmos 75 + SeaDex 75 + premium 100 + cache
  125), então nenhum bônus secundário inverte um degrau adjacente
  (a faixa de bitrate abaixo pode, só no extremo — é o objetivo dela). Fonte não
  classificada empata com o WEB-DL da resolução abaixo (UHD sem fonte
  = FHD WEB-DL 16.000; QHD = 12.000; FHD sem fonte = HD WEB-DL
  10.000; HD sem fonte 6.000; SD 4.000; desconhecida 2.000): bônus
  reais desempatam sem promover acima do degrau seguinte. Penalidades
  seguem rebaixando de verdade: LQ -12.500 sem bitrate alto medido
  (com bitrate alto para a resolução, só -250 de desempate — prints
  Tenzing/Clayface 2026-12-28: grupo suspeito perde para release
  equivalente, mas qualidade medida decide). Exceção (regra do Ethan,
  2026-12-28): **Ben The Men/BTM** (mesmo grupo) com evidência de
  áudio PT — categoria de áudio do ranked, legenda só não isenta —
  não leva nenhuma penalidade de grupo (nem LQ, nem LQ alto, nem
  BluRay de grupo com alerta); sem áudio PT, regra geral intacta.
  Penalidades de qualidade medida (faixa de bitrate, falso BluRay
  por bitrate) continuam para todos. E
  upscale/AI -11.250 (ajustado de -8.750 para o
  UHD Remux upscale continuar caindo abaixo do UHD WEB-DL). Amplitude
  da qualidade ≈ -36.150..+33.975 (~70.125, já com as penalidades
  anti-falso-BluRay e as faixas de bitrate abaixo), menor que o
  degrau de distância áudio→legenda de 100.000; total teórico
  máximo ≈ 635.975 < 1.000.000. As
  categorias de qualidade perderam o prefixo `V*` (a numeração antiga
  não refletia mais a ordem) — reimporte o ranked substituindo.

- **Anime** (regras do prowjack, pedido do Ethan em 2026-12-28):
  `MULTI-ToonsHub`/`MULTI-VARYG` é dublado (keywords provavel); os
  demais só com áudio PT confirmado — faixa verificada (602 mil),
  fonte declarada (601 mil) ou evidência explícita no nome
  (`PT Audio declarado`, incl. `{Tags:A=...ptbr...}`). Dual/multi
  solto em anime indica `A=ja,en`, não PT: marcador/grupo/contexto
  não promovem (`isAnime` fecha essas rotas do `Possivel audio PT`;
  `DUAL-<grupo BR>` e `DUBLADO` continuam provavel). `{Tags:A=...}`
  sem PT veta a evidência de filename (metadado de faixa manda) e
  `S=ptbr`/`[LEG]`/`LEGENDADO` é legenda declarada (300 mil, abaixo
  de todo dublado; legenda PT confirmada 500 mil). Selo dublado2,
  [Dub] e o perfil nativo do Nuvio seguem a mesma regra; filme/série
  intactos. Reimportar ranked + padrões (44) substituindo.

- **Anti-falso-BluRay de tracker público** (print de Ethan em
  2026-12-21 08:27, The Odyssey): um `1080p.BluRay...DUAL-WWW.BLUDV.COM`
  de 3,44 GB / 3,08 Mbps ganhava o degrau FHD BluRay (22.000) e ficava
  acima dos WEB-DL 1080p reais (10,8 GB / 8,17 Mbps). Nem o LQ pegava:
  o padrão de grupos com alerta não casa BLUDV depois de `DUAL-`. Duas
  categorias ranked negativas novas, sem tocar no bloco de idioma:
  1. `Falso BluRay/Remux (bitrate incompativel)` **-16.000** — usa
     `bitrate(streams, min, max)` da SEL (aceita `'5Mbps'`/`'5000kbps'`/
     bps; no código oficial, stream sem bitrate conta como 0, por isso
     o piso `'1kbps'`: bitrate desconhecido nunca é penalizado).
     Limiares (≤ penaliza): UHD Remux 20, UHD BluRay 10, FHD Remux 12,
     FHD BluRay 6, HD BluRay/Remux 3,5 Mbps — bem abaixo do legítimo
     (Remux FHD real do print: 33,6 Mbps; encode BluRay FHD típico
     8–25). Bitrate é taxa, não depende da duração, então filme longo
     × episódio curto não muda o limiar. Anime isento (`isAnime ? []`):
     encode BD x265 de anime vive abaixo de 6 Mbps legitimamente.
  2. `BluRay/Remux de grupo com alerta (tracker publico)` **-6.000** —
     grupo dos padrões `TRASH grupos com alerta`/`Curupira grupos com
     alerta` (a lista "bad" do trash) ou keyword `bludv` (cobre a
     posição `DUAL-WWW.BLUDV.COM`), **só** com `quality()` BluRay/
     BluRay REMUX declarado. WEB-DL do mesmo grupo não é penalizado e
     o bônus de idioma fica intacto — BLUDV continua fonte de dublado,
     só não ganha degrau de vídeo que não entregou.
  Resultado no print (áudio PT verificado, +602.000; já com as
  faixas de bitrate abaixo): falso BLUDV **599.725**, abaixo dos
  WEB-DL reais (618.125) e até do FHD WEBRip; FHD Remux legítimo
  632.525; BluRay 1080p de 14 Mbps 626.525 sem penalidade; BLUDV
  BluRay com bitrate alto perde só os -6.000 do grupo (620.525).
  Falso UHD BluRay (8 Mbps) 608.925 e falso UHD Remux (15 Mbps)
  617.325, abaixo do UHD WEB-DL verificado (~622–624 mil conforme a
  faixa). Amplitude pior caso com tudo empilhado:
  ≈ -36.150..+33.975 (~70.125) < distância áudio→legenda (100.000).

- **Bitrate como balizador** (print Tulsa King T4E10, 2026-12-22):
  três 2160p WEB-DL DV DUAL no topo, mas o 1º era um PMTP de
  994 MB / 3,15 Mbps sem Atmos, acima de DUAL-BiOMA DV Atmos de
  17,9 e 28,4 Mbps. Causa: o PMTP (usenet com metadado de faixa) é
  áudio PT **verificado** (+2.000 sobre possível) e não havia score
  de bitrate — DV (+250) era igual nos três e a penalidade de falso
  BluRay não alcança WEB-DL. Correção: 4 faixas exclusivas relativas
  à resolução (uma por stream, cada uma negando as acima via
  `rseMatched`), com a faixa do meio valendo 0 (sem categoria):

  | Faixa | 2160p | 1080p | 720p | Score |
  | --- | ---: | ---: | ---: | ---: |
  | Bitrate alto para a resolucao | ≥ 25 | ≥ 14 | ≥ 8 | +2.400 |
  | Bitrate bom para a resolucao | 15–25 | 9–14 | 5–8 | +1.200 |
  | (meio, sem categoria) | 8–15 | 5,5–9 | 3–5 | 0 |
  | Bitrate baixo para a resolucao | 5–8 | 3,5–5,5 | 2–3 | -1.200 |
  | Bitrate muito baixo para a resolucao | ≤ 5 | ≤ 3,5 | ≤ 2 | -2.400 |

  (Mbps.) Amplitude 4.800: vence certeza + DV + Atmos (2.325)
  quando a diferença de bitrate é grande — no print, ATV 28,4 Mbps
  **622.950** > AMZN 17,9 **621.750** > PMTP 3,15 verificado
  **620.075** (antes PMTP 622.475 no topo) — e DV de bitrate baixo
  perde para HDR de bitrate alto no mesmo degrau, mas com bitrate
  comparável o DV continua vencendo (+250 × +150 do HDR). Não
  inverte a hierarquia canônica: FHD Remux no pior caso
  (28.000 - 2.400) segue acima de UHD WEB-DL no melhor
  (20.000 + 2.400 + 1.575 de bônus), e o degrau de idioma de
  100.000 segue intocado (amplitude de qualidade ~70.125). Só cruza
  degrau **adjacente** no extremo, de propósito: 1080p de 16 Mbps
  passa 2160p DV de 4 Mbps. Bitrate desconhecido e resolução
  desconhecida/SD são neutros (0 — piso `'1kbps'` na faixa muito
  baixa), nem topo nem fundo. Anime isento das faixas negativas
  (encode eficiente legítimo, como no falso BluRay). Limitação: sem
  função de codec verificada na SEL em uso, os limiares são
  calibrados para WEB-DL H.265; H.264 tende a bitrate maior (ganha
  faixa, não é punido) e AV1 eficiente pode cair uma faixa.

Descartado (não aplicado): penalidade dura para DV sem fallback HDR e HDR dinâmico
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
DUAL ordenando 2160p DV (620.425) > 2160p (620.175) > 1080p em
cache (616.300), o DUAL-BiOMA no topo acima de playWEB/CAKES
2160p sem PT mesmo com bitrate menor, o filme Homem-Aranha
(Remux DUAL-Rick.SD 630.325 no topo, FHD Remux Dual-ByJames 628.075
em 2º pela hierarquia de vídeo, MULTI-Ben.The.Men abaixo de todos os
DUAL) e os casos da hierarquia trash (FHD Remux dublado 628.000 >
UHD BluRay dublado 624.000 > UHD WEB-DL dublado 620.000; dublado FHD
Remux acima de legendado UHD Remux 530.000 pelo degrau de idioma).
Limitação: é simulação da lógica das categorias, não o motor SEL do
AIOStreams; a validação real é importar e conferir a lista.

## Diagnóstico com dado real (se a ordem não fechar)

Simulação não enxerga metadado de faixa do indexador nem a config da
instância. Para fechar a causa com dado real, use temporariamente o
formatter de diagnóstico `Formatador/Teste/formatador-diagnostico.json`
(é o formatter reduzido + uma linha `DIAG` na descrição e `SE <score>`
no nome). Ele mostra por stream:

- `{stream.seScore}` — score total. Dublado possível/provável ≈
  **620 mil** (UHD WEB-DL) a 628 mil (FHD Remux); verificado ≈ 830
  mil; legenda confirmada ≈ 520 mil; sem evidência PT ≤ ~32 mil. Score na casa das dezenas de milhar num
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

Leitura: se o `seScore` dos DUAL estiver ~620 mil e mesmo assim a ordem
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
   ~620 mil, não em 85–102 mil. Causa confirmada: o AIOStreams limita
   o score de cada expressão ranked a **±1.000.000**
   (`schemas.ts`: `z.number().min(-1_000_000).max(1_000_000)`), e os
   bônus da primeira escala (1.250.000–2.000.000) eram
   rejeitados/zerados na importação. A escala foi reescalada (degraus
   de 100.000 — ver tabela acima); reimporte o conjunto novo
   substituindo o atual.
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
   | Audio PT verificado na faixa | 602000 |
   | Audio PT confirmado pela fonte | 601000 |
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

Depois disso, o mesmo filme deve mostrar dublados em ~620–630 mil e ordem
estritamente decrescente de score.

## Ordem por bitrate com dublado fora do topo = ranked não atuando (print 08:38)

Print de 2026-12-21 08:38: prologue/extras sem PT no topo, ordem
estritamente por bitrate (1,02 Gbps → 226 → 106 → 82,6 Mbps...). Isso é
`seScore = 0` para todos: empate no critério de score, Bitrate decide.
Auditoria feita com o parser oficial do AIOStreams
(`StreamSelector.testSelect` do upstream) nas 69 expressões do conjunto
e nos 42 padrões: todas avaliam/compilam; limites padrão ok. Causas
possíveis desse sintoma, nesta ordem de conferência:

1. **Conjunto ranked ausente naquele perfil/instância** (ex.: aba de
   outra instância, como "AIO VPS" no print, sem o ranked importado
   nela) ou **Sorting sem o critério Stream Expression Score** naquele
   perfil (Global/Movies/Series).
2. **Synced URL bloqueada**: com `SEL_SYNC_ACCESS=trusted` (default) e
   usuário não confiável, URL de sincronização fora da whitelist é
   negada silenciosamente em runtime e o conjunto some inteiro
   (`sel-access.ts` upstream). Correção: importar o **conteúdo** dos
   JSON (colar/substituir), não sincronizar por URL, ou whitelistar a
   URL na instância.
3. **Save rejeitado por limite da instância**: expressão única acima de
   `MAX_SEL_LENGTH` (default 3.000) ou total acima de
   `MAX_STREAM_EXPRESSIONS_TOTAL_CHARACTERS` (default 50.000) faz
   `validateConfig` rejeitar a config inteira. A categoria
   `Audio PT provavel (Included)` tinha 2.357 caracteres (143 keywords
   `dual-<grupo>`); foi dividida em 3 categorias de mesmo score
   (600.000, cada uma negando as anteriores — um bônus só), maior
   expressão do conjunto agora 1.341 caracteres, total ranked+preferred
   ~16,3 mil. `scripts/validate.mjs` e `testar.mjs` travam esses tetos
   com folga (1.500 / 20.000).

Com o conjunto atuando, o cenário do print ordena: dublados
~616–632 mil no topo, prologue/extras/UHD sem PT ≤ ~32 mil abaixo,
apesar do bitrate. Conferência rápida: Filters → Stream Expression →
Ranked tem que listar **73 categorias** e `Possivel audio PT` = 600000.

## Dublado com 🇧🇷 entre legendados (print 09:11)

Print de 2026-12-21 09:11 (How to Rob a Bank): dois dublados com 🇧🇷
no formatter misturados entre legendados 💬 nos últimos resultados —
`Como Roubar um Banco...DUAL.5.1.mkv` (DUAL sem grupo, título em
português) e `[Latino-Inglés-Portugués] vip.hdlatino.us.mkv`. A tag
vinha do `uLanguages` do formatter, mas nenhuma categoria de áudio
casava o filename; com legenda PT no metadado, caíam em
`Legenda PT confirmada` (~510–516 mil) e ordenavam entre legendados.

Correção em duas vias, sem promover só-legendado:

1. **Ramo `language(PT)` + contexto de áudio no `Possivel audio PT`**:
   `language()` da SEL lê `parsedFile.languages`, a mesma fonte do
   `uLanguages` do formatter (sem media info, idiomas parseados do
   filename — inclusive de legenda, por isso sozinho ele não promove).
   Combinado com contexto de áudio (`DUAL`/`DUBLADO`/`MULTI`...) e
   **sem** contexto de legenda nem `PT Legenda declarada`, vira
   evidência de áudio PT: o DUAL sem grupo sobe para ~616 mil.
   `PT-BR.Legendado` continua legenda; DUAL alemão não tem PT
   parseado e não sobe.
2. **Lista de áudios entre colchetes** no padrão `PT Audio declarado`:
   `[Latino-Inglés-Portugués]` (Portugués junto de Latino/Inglés/
   English/Español, sem `subs` no colchete) e `hdlatino` combinado
   com Portugués — sobe para ~610 mil. `[Latino-Inglés]` sem
   Portugués não casa. Mesma alternativa no selo dublado2, no [Dub]
   e nos defines do StreamNZB.

DUAL isolado sem PT parseado **não** é promovido de propósito:
promoveria DUAL alemão/francês junto, e título traduzido não é
detectável genericamente — quem cobre o caso é o idioma parseado.

## Usenet verificado vencendo 2160p possivel (print 09:33)

Print de 2026-12-21 09:33 (Dexter Resurrection S02E08, Nuvio): o 1º
era `Dexter.Ressurreicao.S02E08.PMTP.WEB-DL.DDP5.1.DV.HDR.H.265.DUAL-PiA`
(2,17 GB, sem resolução no filename), acima de dois 2160p WEB-DL
Atmos `DUAL-BiOMA`. Motivo: o release usenet traz metadado de faixa
PT no Newznab e caía em **Audio PT verificado na faixa** (+800.000 na
escala antiga); os BiOMA só têm evidência de filename e caem em
**Possivel audio PT** (+600.000). O degrau de certeza (200.000)
engolia qualquer diferença de qualidade (máx. ~30.000): ~804 mil
contra ~620 mil. Em debrid ninguém tem metadado de faixa, todos
caem em possivel/provavel e a qualidade decide — por isso lá
funcionava bem.

Correção: dentro do áudio PT, a certeza da evidência vira só
desempate — verificado **602.000**, confirmado **601.000**,
possivel/provavel **600.000** — e quem ordena os dublados é a
hierarquia de vídeo. Legenda confirmada continua um degrau cheio
abaixo (500.000), então nenhum salto de qualidade faz legendado
passar dublado. No print: 2160p ATV DUAL-BiOMA 620.550 > 2160p AMZN
620.300 > 1080p DUAL 616.225 > PMTP verificado sem resolução
606.475; verificado 2160p venceria o possivel 2160p por +2.000.
Trade-off assumido: um possivel falso (filename mentindo) pode
passar um verificado de qualidade menor — mitigado porque possivel
exige evidência forte (grupo PT + contexto DUAL, marcador
declarado, `language(PT)` + contexto de áudio).

## Lista de códigos de áudio pt-BR.ENG (print 09:42)

Print de 2026-12-21 09:42 (Dexter Resurrection S02E08, pós-correção
do print 09:33): o 4º item, 1080p AMZN WEB-DL
`...H.264.pt-BR.ENG-LCD` com selo DUBLADO + 🇧🇷, ficou abaixo de
dois 2160p legendados 💬 (playWEB/NORViNE). `pt-BR.ENG` é lista de
faixas de áudio (pt-BR + ENG), mas nenhum padrão casava: `pt-BR`
sozinho deliberadamente não promove (pode ser legenda), não há
DUAL/DUBLADO/MULTI para o ramo `language(PT)` + contexto, e LCD só
está nas listas de grupo (que exigem contexto de áudio). Só casava
"PT Marcador sem trilha" e, com legenda PT no metadado, caía em
**Legenda PT confirmada** (516.225), abaixo dos 2160p legendados
(520.225/520.125). A 🇧🇷 vinha do `uLanguages` (idioma parseado).

Correção: lista de códigos de idioma contendo PT no padrão
`PT Audio declarado` — código PT (`pt-BR`/`pt-PT`/`ptBR`/`POR`/`PT`)
adjacente a outro código (`ENG`/`EN`/`SPA`/`LAT`/`ITA`/...) com
separador `.` `-` `_` `+` ou espaço, em qualquer ordem
(`pt-BR.ENG`, `ENG.pt-BR`, `pt-BR-ENG`, `POR.ENG`, `ptBR.eng`,
`EN+PT`). Não promove: `pt-BR` sozinho, `PT-BR.Legendado`, lista de
legendas (`SUBS.pt-BR.ENG`, `[subs pt-BR eng]`, `pt-BR.ENG.SUB`),
`ENG` sozinho, `NAO DUBLADO` antes da lista. Mesma evidência no
selo dublado2, no [Dub] e nos defines do StreamNZB (define
`PT Lista Codigos Audio`, RE2 sem lookbehind). No print, o LCD vira
**Possivel audio PT** (616.225): acima dos legendados e também do
PMTP verificado sem resolução (606.475) — dentro dos dublados manda
a qualidade, e FHD WEB-DL > WEB-DL sem resolução declarada.
