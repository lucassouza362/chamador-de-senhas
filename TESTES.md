# Como testar antes de publicar

Não há CI. O projeto vai direto para produção no commit, e é usado por uma equipe em
atendimento ao público — então rode isto antes de publicar qualquer mudança no
`index.html` ou na API.

## Teste de fluxo (celular)

Em dois terminais, ou com `&`:

```bash
npm install playwright && npx playwright install chromium   # só na primeira vez
node testes/servidor-simulado.mjs &
node testes/fluxo.mjs
node testes/api-sites.mjs      # cadastro de sites na API; não precisa do servidor
```

Saída esperada: todas as linhas começando com `✓`. Qualquer `✗` interrompe a publicação.

O `servidor-simulado.mjs` substitui a Vercel e o Redis: guarda o estado em memória, serve
o `index.html` e oferece um formulário falso em `/form-teste` para o modo atendimento.
O endpoint de voz responde 503 de propósito — o frontend deve cair para a voz do
navegador sem quebrar, e isso faz parte do que o teste cobre.

Se o Chromium do Playwright não estiver instalado mas houver outro na máquina:

```bash
CHROMIUM_PATH=/caminho/para/chromium node testes/fluxo.mjs
```

## O que o teste cobre

Cadastro e teste dos sites em Preparar a missão · escolha e troca de site pelo atendente ·
escolha de guichê · numeração correta da primeira senha · formulário embutido no modo
atendimento · barra de chamada dentro da área visível · formulário preservado ao chamar ·
opções sem sair do site · trava contra toque duplo · barra recolhível · barra visível com o teclado aberto · anúncios no projetor (com e sem guichê, intervalo) ·
ausência de erros de JavaScript.

## O que o teste NÃO cobre (verifique à mão)

- **Voz e som.** Precisam de áudio real. Teste em Som, voz e slides → Testar (som + voz).
- **Concorrência de verdade.** O servidor simulado é sequencial. A atomicidade da
  numeração vem do `INCR` do Redis e só se comprova em produção.
- **Slides em PDF.** Dependem do pdf.js via CDN.
- **Sites reais.** Alguns recusam abrir dentro do sistema. Use o botão Testar em Preparar a missão.
- **Projetor.** Tela cheia, zoom e legibilidade à distância.

## Testar a API isoladamente

A lógica de `api/estado.js` roda contra um Redis falso em memória, sem rede: substitua o
`import { Redis }` por um objeto com `get`, `set`, `incr`, `lpush`, `ltrim`, `lrange` e
`del`, e chame o handler com `{method, body}`. Esse método já pegou bugs reais — faixas de
senha zeradas por engano, numeração duplicada sob concorrência, log apagado pelo reset.

## Regra

Nunca diga que está funcionando sem ter rodado. Vários bugs desta base pareciam corretos
na leitura do código e só apareceram na execução.
