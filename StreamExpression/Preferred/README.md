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
3. **Preferred stream expressions** (16): tiers em ordem — áudio PT
   verificado → confirmado → possível → legenda → indício → resto,
   cada um com variante em cache antes da sem cache. Pela doc oficial,
   em Preferred o stream casa só a **primeira** expressão da lista, e é
   esse índice que ordena: a ordem da lista é a prioridade.

O que o Included tinha de útil e o Prokio não cobria por completo: a
lista de **142 keywords `dual-<grupo BR>`** (dual de grupo brasileiro é
áudio PT provável mesmo sem marcador PT no nome) e grupos BR soltos
como indício fraco.

## O que a mescla contém

| Arquivo | Conteúdo |
| --- | --- |
| `preferred-stream-expressions.json` | 20 tiers: os 16 do Prokio + `Audio PT provavel (Included)` (em cache/sem cache) logo após `Possivel audio PT` e antes de qualquer legenda, + `Indicio PT (grupos Included)` após `Indicio PT sem trilha`. |
| `ranked-stream-expressions.json` | As 61 do Prokio + 2 categorias novas (score 0): `Audio PT provavel (Included)` = keyword `dual-<grupo>` (142) ou padrão `Dublagem sem idioma explicito` (`DUBLADO` sem `NAO/SEM` antes), fora das categorias superiores; `Indicio PT (grupos Included)` = 22 keywords de grupo/marcador BR soltos (`brstream`, `eck`, `ptbr`, `ita-por` etc.), fora de tudo acima. |
| `ranked-regex-patterns.json` | Os 42 padrões do Prokio, sem alteração (as categorias dependem deles). |
| `testar.mjs` | Simulação determinística da ordenação (ver abaixo). |

Ordem de prioridade resultante: áudio PT verificado na faixa →
confirmado pela fonte → possível (marcador de áudio PT no nome) →
provável (dual de grupo BR / `DUBLADO`) → legenda PT confirmada →
forçada → possível legenda → indício sem trilha → indício de grupo →
outras opções. Dentro de cada categoria, em cache antes de sem cache;
o desempate fino (resolução, qualidade) continua nos scores ranked e
nos seus critérios de Sorting.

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

## Como importar

Importe os três JSON **substituindo** os conjuntos Prokio equivalentes
(não some os dois: nomes de categoria/padrão duplicariam e os scores
ranked contariam em dobro):

1. `ranked-regex-patterns.json` → Filters → Regex → Ranked.
2. `ranked-stream-expressions.json` → Filters → Stream Expression → Ranked.
3. `preferred-stream-expressions.json` → Filters → Stream Expression → Preferred.

Em Sorting, o critério das expressões preferenciais precisa estar
acima dos critérios que você quer que o dublado vença (resolução,
qualidade); `Stream Expression Score` (descendente) como desempate
mantém a ordem fina de qualidade dentro do tier. O Included pode
continuar importado como inclusão se você quer proteger esses streams
de exclusão — ele não ordena, só protege.

## Teste

```bash
node StreamExpression/Preferred/testar.mjs
node scripts/validate.mjs
```

`testar.mjs` classifica 9 streams fictícios (dual 1080p, só-legendado
PT-BR 2160p, original 2160p, multi-audio sem PT, `NAO DUBLADO`, grupo
BR dual 720p, áudio PT-PT verificado, `DUBLADO` sem marcador, grupo BR
solto) usando a ordem real dos tiers, os padrões reais e as listas de
keywords reais, e confere que dublado fica acima do só-legendado.
Limitação: é simulação da lógica das categorias, não o motor SEL do
AIOStreams; a validação real é importar e conferir a lista.
