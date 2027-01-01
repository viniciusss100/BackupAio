# Selos Prokyo (versão modificada)

> Para uso atual, prefira a fusão deduplicada em `Selos/fusao.json`
> (AIOStreams) ou `Selos/fusao-nuvio.json` (Nuvio): ela junta este
> conjunto aos selos próprios deste backup sem duplicar equivalentes.
> Não importe a fusão junto com este conjunto.

`badges.json` é a versão modificada do conjunto de selos do Prokyo
publicado na comunidade do AIOStreams
(<https://community.aiostreams.org/s/byefpf2tvs>, 250 badges, imagens
hospedadas no repositório `Prokyro/aiostreams-selos`). Importe o arquivo
substituindo o conjunto de badges equivalente; não some os dois, ou o
mesmo selo aparece duplicado.

Para as **URLs de emblemas Fusion do Nuvio**, importe
[`fusion.json`](https://raw.githubusercontent.com/viniciusss100/BackupAio/refs/heads/main/Selos/Prokyo/fusion.json)
— só `groups`/`filters` (250 filtros com `name`/`pattern`/`imageURL`),
o schema exato do parser do Nuvio. O `badges.json` continua dual-schema
(`badges` para o AIOStreams + os mesmos `groups`/`filters`), mas a URL
separada evita servir a versão anterior do arquivo pelo cache do raw do
GitHub logo após um merge, que foi o que manteve o erro
`Badge import did not contain any usable filters` na reimportação
imediata. No
Nuvio o pattern roda sobre o texto do stream (nome, descrição,
filename, addon e detalhes parseados), então os filtros leem os
marcadores dos formatters (`🔊 PT` original e do reduzido adaptado,
`♪ PT` deste backup, `🇧🇷`, `SUB PT` só legenda), a evidência de
áudio PT do filename (`DUBLADO`, `DUAL AUDIO`, `DUAL-<grupo BR>`,
`MULTI-ToonsHub/Varyg`, `{Tags:A=...pt...}`; `NAO/SEM DUBLADO` e
`[LEG]` vetados) e os tokens do filename (resolução, fonte, HDR,
codec, áudio, addon/serviço no texto).

## O que muda em relação ao original

Os dois badges de português, os aliases de serviço por nome real
(`NNTP`, `NzbDAV`, `AltMount`, `Offcloud`, `put.io`, `EasyDebrid`,
`Debrider`, `PikPak`, `StremThru Newz`, `AIOStreams` — o original só
aceitava a sigla do `rseMatched`, ex.: `SNNTP`/`OC`/`AIO`) e um selo
de texto do ProwJack (sem imagem no conjunto original). No original eles leem apenas
`seMatched` com os nomes dos tiers da exportação original
(`Dublado PT - em cache` / `Legendado PT - sem cache` etc.), que não
existem no conjunto adaptado deste backup (tiers grossos `Dublado PT` /
`Legendado PT`, sem divisão de cache) nem no conjunto Preferred.

- **Áudio em português** lê `seMatched`, `rseMatched`, `name` e
  `description` e acende com qualquer evidência estruturada de áudio
  PT: tier `Dublado PT` (adaptado ou original, com/sem cache),
  categoria ranked `Audio PT confirmado`/`Audio PT indicado` (é aqui
  que entram Ben The Men/BTM dual/multi e anime Multi-ToonsHub/Varyg,
  já classificados como áudio PT indicado), categorias do conjunto
  Preferred (`Audio PT verificado na faixa`, `Possivel audio PT` etc.)
  ou marcador de formatter no texto: `🔊 PT` (formatter original do
  Prokyo e reduzido adaptado), `♪ PT` (formatter deste backup) ou
  `🇧🇷` (trecho de selo). Só-legenda (`Legendado PT`,
  `SUB PT`, `💬`) e áudio em outro idioma com legenda PT não acendem.
- **Legendas em português** idem para legenda: tier/categoria de
  legenda PT, `SUB PT` ou `💬`.

Como badge do AIOStreams lê campos estruturados (`seMatched`/
`rseMatched`), ele funciona mesmo com o **formatter reduzido
original dos selos** do Prokyo (name = tamanho/bitrate/probe
`LOC`/`RMX`/`ST`/score, description = só filename), que não traz
marcador de áudio — probe sozinho não é evidência de idioma e nunca
acende selo. No **Nuvio** (regex sobre texto) a tag de áudio PT
acende pela evidência do filename, mas release confirmado só pela
faixa continua precisando do marcador: aplique o formatter adaptado
`Formatador/Prokyo/reduzido-selos.json` (mesmo layout original, com
`🔊 PT ·`/`SUB PT ·` prefixado no name e a linha de fonte
`addon / indexador → serviço` no fim da description — é ela que faz
os selos de addon/serviço/indexador acenderem no Nuvio); ver
`Formatador/Prokyo/README.md`. Pós-merge reimporte o `fusion.json`
e reaplique o formatter.

Os badges dos demais idiomas e os de resolução/fonte/HDR/áudio/addon/
serviço ficam como no original. Os de idioma além do PT leem os tiers
`Dublado <idioma> - em/sem cache` da exportação original: com o
conjunto adaptado deste backup (só tiers PT) eles simplesmente não
acendem.

Contraste no Nuvio: nos filters Fusion o fundo é transparente
(`tagColor: #00000000`, como no `Selos/selo_dublado.json`) e a cor
pastel do conjunto original fica em `textColor`, com borda
translúcida da mesma cor. No original essa cor é a do rótulo
(`color`, sem fundo no AIOStreams); como fundo preenchido atrás da
imagem ela virava uma pill clara que lavava a arte dos selos sobre
o tema escuro do Nuvio.
