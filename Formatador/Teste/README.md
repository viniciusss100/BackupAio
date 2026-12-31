# Teste do formatador + selo Dublado + quick filter [Dub]

Pasta de teste do formatter do AIOStreams, da regra do selo **dublado2**
(`Selos/nuvio.json`, filtro `lang-pt`, imagem `Selos/imagens/dublado2.png`)
e do quick filter **[Dub]** (`Selos/filtros.json`), que segue a mesma regra.

## A lógica

No formatter (`formatador-reduzido-aiosapp.json`), a **🇧🇷** acende por
**duas vias** de evidência de áudio PT, e a **💬** só sem áudio PT:

1. **Metadado de faixa**: `stream.uLanguages` contém
   `Portuguese`/`Portuguese (Brazil)`/`Portuguese (Portugal)` (idem
   `uSubtitles` para legenda). O `::in('Portuguese',...)` garante que a
   🇧🇷 é português de fato — a versão anterior
   (`ulanguageEmojis::exists`) acendia para qualquer idioma configurado,
   e a preferência `Multi` não vira 🇧🇷 genérico.
2. **Categoria ranked** (`stream.rseMatched::in(...)`): as categorias de
   áudio PT do conjunto Preferred (`Audio PT verificado na faixa`,
   `Audio PT confirmado pela fonte`, `Possivel audio PT`,
   `Audio PT provavel (Included)` e as divisões `2`/`3`) — a mesma
   evidência de filename/fonte que ordena os resultados. Idem categorias
   de legenda para a 💬. Indício fraco (`Indicio PT ...`) não acende 🇧🇷.

A segunda via existe porque o metadado de faixa só vem em parte dos
releases (print 2026-12-21 08:52: `DUAL-Rick.SD`, `Dublado Português
Brasil 4K`, `WEBRip.Dublado` sem 🇧🇷, enquanto um `playHD` sem evidência
no filename tinha — tag seguindo só o metadado, não confirmado sem
cache). Com as duas vias, a tag fica consistente com a ordenação:
dublado no topo mostra 🇧🇷; só-legendado mostra 💬; `NAO/SEM DUBLADO`
não acende 🇧🇷 (as categorias já excluem). Se renomear/dividir uma
categoria ranked, atualize os nomes no formatter — `scripts/validate.mjs`
e `testar.mjs` reprovam nome fora do conjunto.

O selo dublado2 segue a mesma ideia: o `pattern` dele casa o **🇧🇷** do
nome formatado (áudio PT identificado) e marcadores explícitos de áudio no
filename (`DUBLADO`, `DUAL AUDIO PT-BR`, `AUDIO PT-PT`, grupos BR
`DUAL-<grupo>` etc.), mas **não** casa marcador só de legenda
(`PT-BR`/`Portuguese`/`Legendado` sozinhos, `💬`). Antes ele casava
`portuguese`, `português`, `[-.[]pt[-.]]`, `lang pt` etc. em qualquer
contexto — release só legendado também ganhava o selo de dublado.

Limitação: o formato de selos do Nuvio é só regex sobre o texto do stream
(nome/título/descrição/filename); não há campo estruturado de idioma de
áudio. Sem o formatter (outro addon), a detecção volta a depender dos
marcadores do filename — por isso eles foram mantidos. `MULTI AUDIO` sem
indicação de PT não mostra mais o selo.

O quick filter **[Dub]** de `Selos/filtros.json` corresponde da mesma
forma, adaptado aos fields dele: `languages` (idioma de áudio —
`Portuguese`/`Portuguese (Brazil)`/`Brazil` exatos), `name` já formatado
(🇧🇷), `filename`/`folderName` (mesmos marcadores de áudio do selo,
grupos BR e `dual-<grupo>`) e `regexMatched`. Não casa `PT`/`PT-BR`/
`Portuguese`/`MULTI-AUDIO` soltos no filename, nem `NÃO DUBLADO`/
`SEM DUBLAGEM`/`LEGENDADO APENAS`. Diferença intencional para o selo: a
lista de grupos do [Dub] é a curta que já estava no arquivo (inclui
`BLUDV`); a do selo é a lista longa.

## Arquivos

| Arquivo | O que é |
| --- | --- |
| `formatador-reduzido-aiosapp.json` | Formatter AIOStreams (`name`/`description`) usado como referência. |
| `formatador-diagnostico.json` | O mesmo formatter + linha `DIAG` (`seScore`/`seMatched`/`rseMatched`) para diagnosticar ordenação com dado real; uso temporário. |
| `casos.json` | Casos de teste: áudio PT, só legenda PT, sem PT, dual, grupo BR, não-dublado etc. |
| `testar.mjs` | Simula o marcador do formatter e testa o `pattern` do selo e a `query` do [Dub] contra os casos. |

## Como testar

Local (sem dependências, Node ≥ 18):

```bash
node Formatador/Teste/testar.mjs
node scripts/validate.mjs
```

No AIOStreams/Nuvio:

1. No AIOStreams, configure o formatter customizado com o `name` e a
   `description` de `formatador-reduzido-aiosapp.json` e português como
   idioma preferido/incluído.
2. No Nuvio, importe `Selos/nuvio.json` pela URL raw.
3. Abra um título com opções dubladas e legendadas: a dublada mostra
   **🇧🇷** no nome e o selo dublado2; a só legendada mostra **💬** e
   **não** mostra o selo. Importando `Selos/filtros.json`, o quick filter
   **[Dub]** deve deixar passar a dublada e esconder a só legendada.

## Variáveis recentes do AIOStreams

Revisão contra os commits upstream de 2026-12-31
(`75441d0` dimensões/aspecto e `0b3d70e` duplicatas; ainda fora da
estável 2.39.4, presentes nas nightlies de 2026-12-31):

- description do reduzido e do diagnóstico: `🖼️ 1920×800 (2.4:1)`
  via `stream.videoWidth`/`stream.videoHeight`/`stream.aspectRatio`,
  só quando o media info traz o frame codificado (barras pretas dentro
  de um frame 1920×1080 continuam reportando 1.78);
- name: `⧉ +N` via `stream.duplicates::length`, cópias que o
  deduplicator removeu em favor deste resultado (vazio com
  deduplicação desligada). Só a contagem no reduzido: nome de
  addon/serviço das cópias na description acenderia selo de fonte que
  não é a do stream. O diagnóstico mostra a lista completa
  (`dup=Addon (TB), ...`) e `dv=perfil/compatibilidade/nível`
  (`stream.dvProfile`/`stream.dvCompatibilityId`/`stream.dvLevel`).

Em instância sem esses commits (estável 2.39.4), variável desconhecida
degrada para texto literal — aplique esta versão do formatter só após
atualizar para uma build que contenha os commits. O formatter
integrado do Nuvio não ganha essas variáveis: o template nativo não
as fornece e o validador reprova variável fora da lista dele.
