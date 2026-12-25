# Como testar antes de publicar

Os testes abaixo rodam sozinhos em cada pull request (`.github/workflows/testes.yml`). Um commit
direto na `main` vai para produção sem esperar por eles, então, nesse caso, rode antes à mão.

## Teste de fluxo (celular)

Em dois terminais, ou com `&`:

```bash
npm install playwright && npx playwright install chromium   # só na primeira vez
node testes/servidor-simulado.mjs &
node testes/fluxo.mjs
node testes/api-sites.mjs      # cadastro de sites na API; não precisa do servidor
```

Com o `redis-server` instalado (`apt install redis-server` ou `brew install redis`) e depois de
`npm install`, rode também, um de cada vez:

```bash
node testes/api-fila.mjs       # numeração, concorrência, falha do banco
node testes/correcoes.mjs      # queda de rede, voz lenta, som bloqueado, sem guichê
```

Esses dois usam a API, a biblioteca do Upstash e o Redis de verdade (`servidor-real.mjs`).
Mexeu em `api/estado.js`? Eles são obrigatórios: o servidor simulado não executa esse arquivo.

Saída esperada: todas as linhas começando com `✓`. Qualquer `✗` interrompe a publicação.

O `servidor-simulado.mjs` substitui a Vercel e o Redis: guarda o estado em memória, serve
os arquivos do site e oferece um formulário falso em `/form-teste` para o modo atendimento.
O endpoint de voz responde 503 de propósito — o frontend deve cair para a voz do
navegador sem quebrar, e isso faz parte do que o teste cobre.

Se o Chromium do Playwright não estiver instalado mas houver outro na máquina:

```bash
CHROMIUM_PATH=/caminho/para/chromium node testes/fluxo.mjs
```

## O que o teste cobre

Cadastro e teste dos sites em Preparar a missão · escolha e troca de site pelo atendente · alternância com e sem formulário ·
escolha de guichê · numeração correta da primeira senha · formulário embutido no modo
atendimento · barra de chamada dentro da área visível · formulário preservado ao chamar ·
opções sem sair do site · trava contra toque duplo · barra recolhível · barra visível com o teclado aberto · anúncios no projetor (com e sem guichê, intervalo) ·
ausência de erros de JavaScript.

`correcoes.mjs` cobre também a conferência antes de abrir: tudo certo, voz fora, sem internet, slide
estragado, som próprio ausente e senha chamada no meio do teste. Para rodar só um grupo:
`node testes/correcoes.mjs conferencia`. Com `PORTA=8110` na frente, dois grupos rodam ao mesmo tempo.

## O que o teste NÃO cobre (verifique à mão)

- **Voz e som.** Precisam de áudio real. No computador do projetor, use Conferir antes de abrir.
- **O Upstash em si.** `api-fila.mjs` testa a concorrência num Redis local, não no serviço.
- **Slides em PDF.** Dependem do pdf.js via CDN.
- **Sites reais.** Alguns recusam abrir dentro do sistema. Use o botão Testar em Preparar a missão.
- **Projetor.** Tela cheia, zoom e legibilidade à distância.

## Testar a API isoladamente

A lógica de `api/estado.js` roda contra um Redis falso em memória, sem rede: substitua o
`import { Redis }` por um objeto com `get`, `mget`, `set`, `lrange` e `del`, e chame o handler com `{method, body}` (veja `api-sites.mjs`). Chamar senhas usa um script do Redis: para
isso, use `api-fila.mjs`. Esse método já pegou bugs reais — faixas de
senha zeradas por engano, numeração duplicada sob concorrência, log apagado pelo reset.

## Regra

Nunca diga que está funcionando sem ter rodado. Vários bugs desta base pareciam corretos
na leitura do código e só apareceram na execução.
