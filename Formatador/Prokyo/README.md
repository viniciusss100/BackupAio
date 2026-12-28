# Selo dublado com o formatter do Prokyo

O selo do Nuvio é regex sobre o texto do stream (nome/descrição/
filename); ele não enxerga `stream.rseMatched` nem a lista de faixas
do probe. Release com áudio PT confirmado só pela faixa (filename sem
DUAL/Multi, ex.: Remux com probe LOC/RMX no formatter do Prokyo) não
acende o selo se o formatter não expuser essa evidência no texto.

Com o formatter original do Prokyo não precisa deste trecho: o name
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

## Formatter reduzido do Prokyo

A description reduzida (tamanho/bitrate/probe `LOC`/`RMX`/`ST`/score/
filename) não traz marcador de áudio, e probe sozinho não é evidência
de idioma. Sem marcador, a tag de áudio PT do Nuvio só acende pela
evidência do filename (`DUBLADO`, `DUAL AUDIO`, `DUAL-<grupo BR>`,
`MULTI-ToonsHub/Varyg` etc. — já no pattern Fusion); release com
áudio PT confirmado só pela faixa (Remux do topo, filename sem DUAL)
continua sem tag. Para fechar, use os arquivos completos, sem emenda
manual:

1. Formatter → editar o formatter atual.
2. Campo **name**: cole o conteúdo inteiro de `reduzido-name.txt`
   (se o name já tiver conteúdo seu, cole o trecho no início dele).
3. Campo **description**: substitua pelo conteúdo inteiro de
   `reduzido-description.txt` — é a description reduzida com o trecho
   `🔊 PT ·`/`SUB PT ·` já no início, antes do tamanho.
4. Salve e pesquise de novo (ex.: GoT S01E01): Remux com áudio PT
   mostra `🔊 PT ·` na description e a tag de áudio PT; só-legendado
   mostra `SUB PT ·` e não ganha a tag de áudio.

Quem já colou o trecho antigo (`🇧🇷`/`💬`) pode só trocar pelos
arquivos acima: o marcador novo é o mesmo do formatter original.
