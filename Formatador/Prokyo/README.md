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
conteúdo de `name-selo.txt` no fim do campo **name** do formatter em
uso (Formatter → editar o formatter atual). Ele emite:

- `🇧🇷` quando a categoria ranked `Audio PT confirmado`/`Audio PT
  indicado` casou ou `stream.uLanguages` tem português — o selo
  dublado e o [Dub] reconhecem a bandeira;
- `💬` só sem áudio PT, quando `Legenda PT confirmada`/`Legenda PT
  indicada` casou ou `stream.uSubtitles` tem português — só-legendado
  continua sem selo.

Não cole nos dois conjuntos ao mesmo tempo: os nomes de categoria são
os do conjunto Prokyo (`StreamExpression/Prokyo/`). Com o conjunto
Preferred, o formatter de `Formatador/Teste/` já emite a bandeira
pelas categorias dele.
