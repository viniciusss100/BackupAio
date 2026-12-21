# Teste do formatador + selo Dublado

Pasta de teste do formatter do AIOStreams e da regra do selo **dublado2**
(`Selos/nuvio.json`, filtro `lang-pt`, imagem `Selos/imagens/dublado2.png`).

## A lógica

No formatter (`formatador-reduzido-aiosapp.json`), o trecho de idioma do
nome é:

```
{stream.ulanguageEmojis::exists[" • 🇧🇷"||""]}{stream.ulanguageEmojis::exists::isfalse::and::stream.usubtitleEmojis::exists[" • 💬"||""]}
```

- `stream.ulanguageEmojis`: idiomas de **áudio** do stream filtrados pelas
  preferências do usuário (doc oficial do AIOStreams: `languages` vem do
  filename ou das faixas de áudio; `uLanguages` filtra pelos configurados).
  Com português configurado, existir = há áudio PT → nome ganha **🇧🇷**.
- `stream.usubtitleEmojis`: idem para **legendas** embutidas. Só aparece
  **💬** quando não há áudio no idioma do usuário, mas há legenda.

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

## Arquivos

| Arquivo | O que é |
| --- | --- |
| `formatador-reduzido-aiosapp.json` | Formatter AIOStreams (`name`/`description`) usado como referência. |
| `casos.json` | Casos de teste: áudio PT, só legenda PT, sem PT, dual, grupo BR, não-dublado etc. |
| `testar.mjs` | Simula o marcador do formatter e testa o `pattern` do selo contra os casos. |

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
   **não** mostra o selo.
