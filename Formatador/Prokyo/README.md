# Selo dublado com o formatter do Prokyo

O selo do Nuvio é regex sobre o texto do stream (nome/descrição/
filename); ele não enxerga `stream.rseMatched` nem a lista de faixas
do probe. Release com áudio PT confirmado só pela faixa (filename sem
DUAL/Multi, ex.: Remux com probe LOC/RMX no formatter do Prokyo) não
acende o selo se o formatter não expuser essa evidência no texto.

Com o formatter completo do Prokyo não precisa deste trecho: o name
dele já emite `🔊 PT ·` para áudio PT (e `SUB PT ·` para legenda), e
o selo/[Dub] reconhecem `🔊 PT/PT-BR` sem acender para `SUB PT` ou
`🔊 EN`. O mesmo vale para o formatter deste backup (`♪ PT`/`🇧🇷`).

Para formatter que não exponha marcador de áudio no texto, cole o
conteúdo de `name-selo.txt` no **início** do campo **name** do
formatter em uso (Formatter → editar o formatter atual). Ele emite:

- `🔊 PT ·` quando o tier Preferred `Dublado PT` casou (adaptado ou
  original `Dublado PT - em/sem cache`), quando a categoria ranked
  `Audio PT confirmado`/`Audio PT indicado` casou ou quando
  `stream.uLanguages` tem português — selo dublado, [Dub] e a tag
  Fusion de áudio PT reconhecem o marcador;
- `SUB PT ·` só sem áudio PT, idem para legenda — só-legendado
  continua sem selo de áudio.

Não cole nos dois conjuntos ao mesmo tempo: os nomes de categoria são
os do conjunto Prokyo (`StreamExpression/Prokyo/`). Com o conjunto
Preferred, o formatter de `Formatador/Teste/` já emite a bandeira
pelas categorias dele.

## Formatter reduzido original dos selos (o que aplicar)

É este o formatter para usar com estes selos: o reduzido original do
Prokyo, em que o **name** é tamanho/bitrate/seeders/idade/failovers/
probe `LOC`/`RMX`/`ST`/score e a **description** é só
`{stream.filename}`. Ele não traz marcador de áudio, e probe sozinho
não é evidência de idioma — sem marcador, a tag de áudio PT do Nuvio
só acende pela evidência do filename (`DUBLADO`, `DUAL AUDIO`,
`DUAL-<grupo BR>`, `MULTI-ToonsHub/Varyg` etc., já no pattern
Fusion); release com áudio PT confirmado só pela faixa (Remux do
topo, filename sem DUAL) continua sem tag.

A versão adaptada preserva esse layout, prefixa o trecho
`🔊 PT ·`/`SUB PT ·` no início do name e acrescenta uma linha de
fonte no fim da description — `addon / indexador → serviço`
(`{addon.name}`, `{stream.indexer}`, `{service.name}`/`{service.id}`,
só os campos que existirem). Sem ela os selos de addon, serviço e
indexador não acendem no Nuvio: o pattern Fusion é regex sobre o
texto e o reduzido original não emite nenhum dos três (o badge do
AIOStreams lê os campos estruturados `addon`/`indexer`/`service`).
Aplique assim:

1. Importe/cole o JSON completo
   [`reduzido-selos.json`](https://raw.githubusercontent.com/viniciusss100/BackupAio/refs/heads/main/Formatador/Prokyo/reduzido-selos.json)
   como formatter; ou, editando manualmente (Formatter → editar):
2. Campo **name**: substitua pelo conteúdo inteiro de
   `reduzido-name.txt` (trecho de selo + name original).
3. Campo **description**: substitua pelo conteúdo de
   `reduzido-description.txt` (filename + linha de fonte).
4. Reimporte `Selos/Prokyo/fusion.json` (250 filtros; aliases de
   serviço por nome real e selo ProwJack) e salve o formatter.
5. Pesquise de novo (ex.: GoT S01E01): Remux com áudio PT mostra
   `🔊 PT · 34.25 GB · ...` no name e a tag de áudio PT; só-legendado
   mostra `SUB PT · ...` e não ganha a tag de áudio. A description
   ganha a linha `ProwJack → TorBox` (ou addon/indexador/serviço do
   stream) e os selos correspondentes acendem.

Ben The Men/BTM e anime Multi-ToonsHub/Varyg entram pela categoria
`Audio PT indicado` do conjunto Prokyo (e pela evidência do filename
no pattern Fusion); legenda PT nunca acende a tag de áudio. Quem já
aplicou os arquivos do PR #33 (name só com o trecho e métricas na
description) deve trocar por estes, que voltam ao layout original.

O name do reduzido também emite, quando o media info/deduplicator
fornece, dimensões/aspecto do frame codificado
(`3840×2160 (1.78:1)`, variáveis upstream de 2026-12-31 ainda fora da
estável 2.39.4) e `⧉ +N` com a contagem de cópias removidas pelo
deduplicator — só a contagem, sem nome de addon/serviço das cópias,
para não acender selo de fonte alheia. Em instância sem esses commits
o trecho degrada para texto literal; reaplique após atualizar.
