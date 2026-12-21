# Teste do formatador + selo Dublado + quick filter [Dub]

Pasta de teste do formatter do AIOStreams, da regra do selo **dublado2**
(`Selos/nuvio.json`, filtro `lang-pt`, imagem `Selos/imagens/dublado2.png`)
e do quick filter **[Dub]** (`Selos/filtros.json`), que segue a mesma regra.

## A lógica

No formatter (`formatador-reduzido-aiosapp.json`), o trecho de idioma do
nome é:

```
{stream.uLanguages::in('Portuguese','Portuguese (Brazil)','Portuguese (Portugal)')[" • 🇧🇷"||""]}{stream.uLanguages::in('Portuguese','Portuguese (Brazil)','Portuguese (Portugal)')::isfalse::and::stream.uSubtitles::in('Portuguese','Portuguese (Brazil)','Portuguese (Portugal)')[" • 💬"||""]}
```

- `stream.uLanguages`: idiomas de **áudio** do stream filtrados pelas
  preferências do usuário (doc oficial do AIOStreams: `languages` vem do
  filename ou das faixas de áudio; `uLanguages` filtra pelos configurados).
  O `::in('Portuguese',...)` garante que a **🇧🇷** é português de fato —
  a versão anterior (`ulanguageEmojis::exists`) acendia para qualquer
  idioma configurado.
- `stream.uSubtitles`: idem para **legendas** embutidas. Só aparece
  **💬** quando não há áudio PT, mas há legenda PT.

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
