# BackupAio

Backup das minhas configurações de **AIOStreams**, **Nuvio** e **StreamNZB**,
com foco em releases dublados/PT-BR: expressões de stream, regex, selos
(badges), filtros, grupos brasileiros e ordenação por qualidade.

> **Aviso sobre os caminhos:** vários arquivos são importados por URL *raw*
> do GitHub. Não renomeie nem mova arquivos existentes sem atualizar quem
> importa — o link quebra. Organização nova deve ser aditiva. Exceção:
> os arquivos do StreamNZB foram movidos para `StreamNZB/` em dez/2026;
> imports raw dos caminhos antigos na raiz precisam ser atualizados.

URL base raw (branch `main`):

```
https://raw.githubusercontent.com/viniciusss100/BackupAio/main/<caminho>
```

## Índice

### AIOStreams

| Arquivo | O que é |
| --- | --- |
| `AiostreamsApp.css` | Tema "Cinema Lite" da lista de versões (TV/desktop/mobile): cores sólidas, foco instantâneo, selos desenhados na própria imagem. Só apresentação. |
| `Regex/excluded-regex.json` | Regex de exclusão por extensão (iso, zip, rar, exe etc.). |
| `ReleaseGroups/release-groups.json` | Lista de release groups brasileiros (478 grupos; união com os 448 do trash-guides-ptbr, branch stable, consulta em 2026-12-21). |

### StreamExpression (AIOStreams)

| Arquivo | O que é |
| --- | --- |
| `StreamExpression/Included/included-stream-expressions.json` | Inclusão: keywords PT/dublado/dual-\<grupo\> + idioma Portuguese. |
| `StreamExpression/Included/Filtrar_Portugues.json` | Inclusão alternativa por idioma/faixa de áudio PT. |
| `StreamExpression/Excluded/excluded.json` | Exclusão atual: TorBox sem cache, CAM/legendado/FR, qualidade CAM. |
| `StreamExpression/Excluded/excluded-stream-expressions-2026-11-04.20-54.json` | Export datado anterior (sem a regra TorBox sem cache). |
| `StreamExpression/Required/required-stream-expressions.json` | Obrigatórias: TorBox em cache ou Newznab (idioma PT e usenet estão desativadas). |
| `StreamExpression/Prokio/ranked-stream-expressions-2026-11-08.18-06.json` | Expressões ranqueadas com score (61). |
| `StreamExpression/Prokio/ranked-regex-patterns-2026-11-08.18-07.json` | Padrões regex ranqueados (42) — áudio PT verificado etc. |
| `StreamExpression/Prokio/preferred-stream-expressions-2026-11-08.18-05.json` | Expressões preferidas (16), ligadas aos padrões acima via `rseMatched`. |
| `StreamExpression/Preferred/` | **Mescla Prokio + Included para as expressões preferenciais** (dublado no topo): 3 tiers preferenciais grossos + 64 ranked (idioma codificado no score) + 42 padrões, README com a comparação e `testar.mjs` de ordenação. Importar substituindo os conjuntos Prokio equivalentes. |

### StreamNZB

| Arquivo | O que é |
| --- | --- |
| `StreamNZB/Dublado-PT-BR-AIOStreams-.txt` | Perfil StreamNZB exportado (`SNZBP1:`, gzip+base64) "Dublado PT-BR (AIOStreams)", preset 4K, 66 regras. Importar no StreamNZB. |
| `StreamNZB/streamnzb-defines.txt` | Defines do StreamNZB: detecção de áudio/legenda PT, exclusão de não-dublado e listas de grupos BR. |

### Nuvio

| Arquivo | O que é |
| --- | --- |
| `nuvio-sorting-Sterzeck-prioridade.json` | Perfil de ordenação "BR Best Quality" (10 tiers: 4K remux → …). |
| `Nuvio/ordenacao_usenet_nativo.json` | Variante "BR Best Quality (Prokyo + Sterzeck)", voltada a usenet nativo. |
| `Selos/nuvio.json` | Selos/badges do Nuvio (30 filtros em 7 grupos). Só o selo Dublado usa imagem deste repo (`Selos/imagens/dublado2.png`); os demais apontam para o repo externo `leonevz/Elite-Badges`. O selo Dublado aparece com áudio PT identificado (🇧🇷 do formatter ou marcador de áudio no filename), não só com legenda PT. |
| `Formatador/Teste/` | Formatter AIOStreams de referência + casos e script para testar o marcador 🇧🇷/💬, a regra do selo Dublado e o quick filter [Dub] (`node Formatador/Teste/testar.mjs`). |
| `Selos/filtros.json` | Quick filters: [Dub], [TB], [NNTP], [QB], [AIO], [EN], 4K/FHD, HDR/SDR, IMAX, Extended. O [Dub] segue a mesma regra do selo Dublado: casa com áudio PT identificado (field `languages`, 🇧🇷 do formatter no `name` ou marcador de áudio no filename), não só com legenda PT. |
| `Selos/imagens/` | 50 badges PNG pequenos (~13–66 KB; 3 arquivos de ~4 MB com nome numérico). |
| `Selos/imagens2/` | 21 badges PNG grandes (~3,7–5,7 MB cada, ~85 MB no total) + arquivo `info`. Nenhum arquivo do repo referencia esta pasta hoje. |

## Como usar

1. **AIOStreams:** importe as expressões de `StreamExpression/` (Included →
   Excluded → Required; `Preferred/` para dublado no topo — ver o README
   da pasta) e a regex de `Regex/`.
   No Sorting (Global/Movies/Series), a ordem é Stream Expression
   Score (desc) → Bitrate (Estimate) → Seeders, sem o critério Stream
   Expressions: a prioridade de idioma está codificada no score da
   mescla Preferred (ver README da pasta).
   O CSS vai no campo de CSS customizado, se a sua instância suportar.
2. **StreamNZB:** importe `StreamNZB/Dublado-PT-BR-AIOStreams-.txt` ou cole
   os defines de `StreamNZB/streamnzb-defines.txt`.
3. **Nuvio:** importe um dos perfis de ordenação, `Selos/nuvio.json` e
   `Selos/filtros.json` pela URL raw ou pelo arquivo.

## Validação

Antes de commitar alterações nos JSON/regex/CSS:

```bash
node scripts/validate.mjs
```

Verifica: JSON parseável, regex compiláveis (traduz o `(?i)` do dialeto
Nuvio/StreamNZB), chaves do CSS balanceadas, valores duplicados em listas,
`merge(...)` bem formado, funções/serviços SEL existentes, keywords sem
duplicar, nomes citados em `regexMatched`/`rseMatched` existentes e
variáveis/modificadores do formatter conhecidos.

## Pendências conhecidas (decisão do dono)

- `Selos/imagens2/` soma ~85 MB sem referência interna: otimizar/redimensionar
  os PNG ou remover reduziria muito o repo — mas pode haver import externo
  por URL raw; confirmar antes.
- Nomes para padronizar um dia (quebra link raw, exige atualizar imports):
  `StreamNZB/Dublado-PT-BR-AIOStreams-.txt` (hífen sobrando no fim),
  `StreamExpression/Prokio/` (o perfil se chama "Prokyo"),
  exports datados de novembro/2026.
- `Selos/nuvio.json` depende das imagens do repo `leonevz/Elite-Badges`;
  se ele sair do ar, os selos somem. As cópias locais em `Selos/imagens/`
  cobrem parte disso.
