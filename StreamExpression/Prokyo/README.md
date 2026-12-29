# Configuração Prokyo

Conjunto alternativo exportado da instância em 2026-12-28 e adaptado às
regras deste backup. Não substitui `StreamExpression/Preferred/`: importe
um conjunto ou outro, substituindo, nunca os dois somados (categorias e
padrões duplicariam e o score contaria em dobro).

| Arquivo | Conteúdo |
| --- | --- |
| `ranked-regex-patterns.json` | 51 padrões (PT áudio/legenda, formato, pasta, distribuição e grupos PT). |
| `ranked-stream-expressions.json` | 202 categorias: qualidade/bitrate por resolução e codec, marcadores de idioma/faixa com score 0. |
| `preferred-stream-expressions.json` | 3 tiers grossos: `Dublado PT` → `Legendado PT` → outras opções. |

## Adaptações às regras do backup

- A exportação tinha 6 tiers Preferred dividindo cached/sem cache em cada
  nível; aqui são 3 tiers grossos, para cache não separar dublados entre
  si. Dentro de cada tier quem ordena é o score de qualidade.
- Como as categorias de idioma têm score 0, a prioridade dublado >
  legendado mora no tier Preferred. Sorting para este conjunto:
  **Stream Expressions → Stream Expression Score (descendente) →
  Bitrate (Estimate) → Seeders** (diferente do conjunto Preferred, onde
  o idioma já está codificado no score e o critério Stream Expressions
  sai).
- `dual/multi Ben The Men`, `dual/multi BTM`, `dual/multi JXF`,
  `dual/multi LuanHarper`, `dual/multi LUP1N` e anime
  `multi ToonsHub`/`multi VARYG` entram em `Audio PT pelo nome` (logo,
  `Audio PT indicado`): dublado, sem penalidade de grupo. Os ramos que
  classificavam Ben The Men como legenda por distribuição/arquivo
  saíram; legenda PT continua abaixo de todo dublado, e só-legendado
  não acende o selo.
- Selo dublado (`Selos/selo_dublado.json`) e quick filter [Dub]
  (`Selos/filtros.json`) reconhecem o texto `Audio PT confirmado` /
  `Audio PT indicado`, além das evidências que já reconheciam (🇧🇷,
  linha `♪ PT` do formatter deste backup, filename). Com o formatter
  original do Prokyo, o name já expõe a evidência como `🔊 PT ·`
  (categoria Preferred `Dublado PT` em cache/sem cache) e a legenda
  como `SUB PT ·`: selo e [Dub] reconhecem `🔊 PT/PT-BR`, nunca
  `SUB PT` sozinho nem `🔊 EN`. O trecho opcional
  `Formatador/Prokyo/name-selo.txt` continua disponível para formatter
  que não exponha marcador de áudio no texto, emitindo 🇧🇷/💬 pelas
  categorias. `Legenda PT confirmada/indicada` não acende selo nem
  passa no [Dub].

## Limites

Total SEL de 48.804 caracteres, perto do teto default do AIOStreams
(50.000); maior expressão com 2.993 caracteres (teto 3.000). Instância
com teto menor que o default rejeita o conjunto inteiro ao salvar.
`scripts/validate.mjs` trava contagens, referências internas e tetos.

## Como importar

Substituindo os conjuntos equivalentes, nesta ordem:

1. `ranked-regex-patterns.json` → Filters → Regex → Ranked (51 padrões).
2. `ranked-stream-expressions.json` → Filters → Stream Expression →
   Ranked (202 categorias).
3. `preferred-stream-expressions.json` → Filters → Stream Expression →
   Preferred (3 tiers).
4. `Selos/selo_dublado.json` e `Selos/filtros.json` nos selos/quick
   filters do Nuvio.
5. Opcional, só para formatter sem marcador de áudio no name:
   `Formatador/Prokyo/name-selo.txt` no fim do campo name. Com o
   formatter original do Prokyo (`🔊 PT ·`) ou o deste backup
   (`♪ PT`/`🇧🇷`), não precisa. Com o formatter **reduzido** do
   Prokyo (description sem marcador), cole
   `Formatador/Prokyo/description-reduzido-selo.txt` na description
   para o selo do Nuvio; os badges do AIOStreams da versão modificada
   em `Selos/Prokyo/badges.json` leem `seMatched`/`rseMatched` e
   acendem sem trecho nenhum (ver `Selos/Prokyo/README.md`).
