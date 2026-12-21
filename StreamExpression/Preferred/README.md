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
lista de **142 keywords `dual-<grupo BR>`** (dual de grupo brasileiro é
áudio PT provável mesmo sem marcador PT no nome) e grupos BR soltos
como indício fraco.

## O que a mescla contém

| Arquivo | Conteúdo |
| --- | --- |
| `preferred-stream-expressions.json` | 9 tiers, sem divisão em cache/sem cache: verificado → confirmado → `Possivel ou provavel audio PT` (as duas categorias de evidência por filename no mesmo tier, antes de qualquer legenda) → legenda confirmada → forçada → possível legenda → indício sem trilha → indício de grupo → outras opções. |
| `ranked-stream-expressions.json` | As 61 do Prokio + 3 categorias novas: `Audio PT provavel (Included)` (score 0) = keyword `dual-<grupo>` (142) ou padrão `Dublagem sem idioma explicito` (`DUBLADO` sem `NAO/SEM` antes); `Indicio PT (grupos Included)` (score 0) = 22 keywords de grupo/marcador BR soltos (`brstream`, `eck`, `ptbr`, `ita-por` etc.); `Em cache - desempate` (+500) = `cached(streams)`, bônus pequeno para cache desempatar sem vencer resolução/qualidade. |
| `ranked-regex-patterns.json` | Os 42 padrões do Prokio, sem alteração (as categorias dependem deles). |
| `testar.mjs` | Simulação determinística da ordenação (ver abaixo). |

Ordem de prioridade resultante: áudio PT verificado na faixa →
confirmado pela fonte → possível/provável (evidência de dublagem no
nome: marcador de áudio PT, grupo PT + `DUAL`, dual de grupo BR,
`DUBLADO`) → legenda PT confirmada → forçada → possível legenda →
indício sem trilha → indício de grupo → outras opções. Dentro do tier,
quem decide é o score ranked (resolução/qualidade/DV/áudio, com +500
de desempate para em cache) — não há mais divisão de tier por cache,
que fazia um 1080p em cache vencer um 2160p sem cache mesmo com score
menor.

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

O Included pode continuar importado como inclusão se você quer proteger
esses streams de exclusão — ele não ordena, só protege.

## Ordem no Sorting e o caso do score que não decidia

Ordem recomendada em Results → Sort order (Global e, se usar override,
igual em Movies/Series Primary): **Stream Expressions → Stream
Expression Score (descendente, maior primeiro) → Bitrate (Estimate) →
Seeders**. Os chips no topo da tela só mostram os campos selecionados;
a ordem real é a lista abaixo deles.

Caso real (2026-12-21, S01E07, cinco releases DUAL com selo DUBLADO,
fonte usenet, Sorting já nessa ordem): a lista vinha 1080p, 1080p,
2160p DV HDR, 2160p, 1080p. O score estava certo — 2160p DV = 86.550,
2160p = 85.550, 1080p = 65.550 (as estrelas do formatter são o
`nSeScore` normalizado) — mas **o critério Stream Expressions decide
antes do score**, e os tiers antigos dividiam cada categoria em
"em cache / sem cache" e separavam `Possivel audio PT` de
`Audio PT provavel (Included)`. Qualquer uma dessas divisões colocava
os 1080p num tier acima dos 2160p, e o score virava só desempate
dentro do tier. Duplicados/failovers (`+6`, `+4`...) não reordenam: a
deduplicação roda antes do sort e o failover monta a cadeia depois
(doc oficial, Configure Options).

Correção aplicada neste conjunto: 9 tiers sem divisão de cache,
`Possivel` + `Provavel` no mesmo tier, e cache como bônus de score
(+500). Com isso, dentro dos dublados quem manda é o score:
2160p DV → 2160p → 1080p. Para conferir na sua instância, adicione
temporariamente `{stream.seMatched}` e `{stream.seScore}` ao
formatter: tier e score de cada release ficam visíveis.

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
Inclui também o caso real do screenshot acima: os 5 releases DUAL no
mesmo tier, com o score lido das categorias ranked reais ordenando
2160p DV (86.550) > 2160p (85.550) > 1080p em cache (66.050, já com o bônus).
Limitação: é simulação da lógica das categorias, não o motor SEL do
AIOStreams; a validação real é importar e conferir a lista.
