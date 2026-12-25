# Chamador de Senhas

Sistema de chamada de senhas para atendimento presencial da OIM (Programa Aqui é Brasil).
Projetor numa sala de espera anuncia as senhas em voz alta; atendentes chamam pelo celular.
**Está em produção e é usado por uma equipe real em operações de campo.** Mudanças mal
testadas atrapalham atendimento ao público — veja "Antes de mudar qualquer coisa".

## Stack

- **Frontend:** HTML, CSS e JavaScript comuns, sem build, sem framework. A única dependência é o
  pdf.js (via CDN), baixado só quando alguém escolhe um PDF de slides.
- **Backend:** duas funções serverless em `api/`, ESM, na Vercel.
- **Estado:** Upstash Redis (integração da Vercel). Única fonte de verdade compartilhada.
- **Voz:** vozes neurais da Microsoft via `msedge-tts`, geradas no servidor.

```
index.html        só as telas
css/estilo.css    cores e aparência
js/base.js        navegação, guichê e conversa com o servidor
js/atendente.js   chamar, repetir, senha específica e intervalo
js/trabalho.js    tela de atendimento: site aberto e barra de chamada
js/painel.js      projetor: fila de anúncios e últimas senhas
js/som.js         sons de aviso, volume e caixa Bluetooth
js/voz.js         voz da internet e voz do computador
js/slides.js      imagens, PDF e zoom
js/ajustes.js     tela "Som, voz e slides"
js/admin.js       tela "Preparar a missão": sites, faixas e relatório
js/conferencia.js conferência antes de abrir: internet, voz, som e slides
js/inicio.js      abre a tela pedida no endereço
fontes/           Overpass (licença OFL), servida pelo próprio site
api/estado.js     fila de senhas, histórico, configuração, relatório
api/voz.js        geração de áudio (text-to-speech)
package.json      3 dependências
```

Os arquivos de `js/` são scripts comuns, não módulos: dividem as mesmas variáveis e funções, e os
`onclick` do HTML dependem disso. Não repita um nome global em dois arquivos. Arquivo novo entra
no fim do `index.html`, antes de `inicio.js`, que é sempre o último.

## Arquitetura em uma passada

Não há WebSocket. **O painel consulta `GET /api/estado` a cada 2,5 s** e compara os `id`
das chamadas com o último que anunciou. Toda chamada nova entra numa fila local de
anúncios e é locutada uma por vez — nunca pula uma chamada, mesmo com vários atendentes
clicando ao mesmo tempo.

A numeração é **atômica no servidor**: `SCRIPT_CHAMADA`, em `api/estado.js`, grava número, id e
registro numa operação só no Redis. Uma falha no meio não pula senha, e a ordem do histórico é
sempre a dos ids. Toda chamada nova deve passar por `registrar()`. Dois atendentes clicando no mesmo
milissegundo recebem números diferentes. Nunca mova essa lógica para o cliente.

### Chaves do Redis

| Chave | Conteúdo |
| --- | --- |
| `chamador:prioridade` | última senha prioritária chamada |
| `chamador:comum` | última senha comum chamada (começa na base da faixa) |
| `chamador:historico` | últimas 30 chamadas, mais recente primeiro (exibição) |
| `chamador:seq` | id incremental por chamada — é o que a fila de anúncios compara |
| `chamador:log` | registro permanente para o CSV; **sobrevive ao reset** |
| `chamador:config` | zoom dos slides, faixas de senha e sites do modo atendimento |

### Ações de `POST /api/estado`

`chamar` · `especifica` · `intervalo` · `repetir` · `configSenhas` · `relatorio` ·
`reset` · `limparLog` · `config` · `sites`

`GET /api/estado` devolve o estado inteiro (contadores, histórico, config, limites).

### Faixas de senha

As senhas são **físicas** (papel distribuído na recepção), de 1 ao total. Por padrão 1–20
são prioritárias e o resto comum, mas isso é configurável em Preparar a missão e muda as duas
faixas de uma vez. `faixas(config)` em `api/estado.js` é a única função que calcula isso —
nunca repita essa aritmética em outro lugar.

Salvar faixas **reinicia os contadores de propósito**: mudar a base da faixa comum com o
contador no meio geraria números fora do intervalo.

### Sites do modo atendimento

O atendente **não digita endereços**: escolhe entre os sites cadastrados em Preparar a missão
(ação `sites`, até 12, só `https://`, protegida por `ADMIN_PIN` se existir). A lista chega no
`GET /api/estado`, em `config.sites`. O aparelho guarda a última lista recebida
(`sitesAtendimento`, usada sem conexão) e o último site escolhido (`siteAtendimento`).
Os endereços são públicos para quem tem o link do sistema.

### Telas (hash routing)

`#guiche` → `#trabalho` (atender) · `#painel` · `#config` (som, voz e slides) · `#admin` (preparar a missão)

`irPara(t)` alterna classes `.oculto`. Entrar em `trabalho` sem guichê
definido leva à escolha de guichê. `#atendente` é um endereço antigo e abre `trabalho`.

O atendente tem uma tela só: guichê, site da lista e a barra de chamada. No alto, `#alternaForm` troca
entre "Com formulário" e "Sem formulário" (a equipe de operações, no segundo dia, só chama senhas e usa
uma planilha em outra aba). A escolha é de cada aparelho (`semFormulario`) e alternar nunca descarrega o site.
Senha específica, intervalo e trocas ficam em `#folhaMais`, um `<dialog>` por cima do site, para
nada do que foi preenchido se perder. Recados passam por `avisar(texto, cor)`.

### Conferência antes de abrir

`#conferencia` é um `<dialog>` dentro do painel (assim aparece em tela cheia). O navegador não sabe se a
caixa tocou: o item Som só fica pronto quando alguém responde que ouviu. A voz é testada com
`baixarVoz(texto, limite, true)`, que ignora o que já foi baixado. Senha de verdade tem prioridade:
`processarFila()` fecha a conferência e `calarVoz()` interrompe a fala de teste.

### Visual

Direção "Placa": **azul = senha comum, amarelo = prioridade** (classes `.com` e `.pri`). Use essas
cores só com esse sentido, ou no azul de ação principal. `--ambar`, `--verde` e `--vermelho` são
cores de texto de aviso. No painel, os tamanhos usam `--u` (1% da largura de uma tela 16:9) e o
número da senha usa `--n`, escolhido pela quantidade de algarismos: confira 1 a 4 algarismos,
com e sem guichê, e intervalo.

## Armadilhas já pagas caro

Cada item abaixo custou uma sessão de depuração. Leia antes de mexer na área.

**1. O endpoint do serviço de voz muda.** A Microsoft desativou o endereço antigo
(`speech.platform.bing.com`) sem aviso; `msedge-tts` < 2.1.0 falha com
`WebSocket error: Unexpected server response: 200`. Se a voz parar de funcionar, a
primeira hipótese é essa: comparar o `WSS_URL` da versão instalada com a mais recente no
npm. **Nunca fixe a versão sem necessidade.**

**2. Nunca guarde falha em cache.** A primeira versão de `listarVozes()` gravava a lista
de reserva no cache do módulo quando a consulta falhava — uma falha passageira deixava a
instância presa em 5 vozes para sempre, e a voz escolhida deixava de ser encontrada. Hoje
só sucesso é cacheado. O mesmo princípio vale para qualquer cache novo.

**3. Cache de build da Vercel.** Alterar `package.json` nem sempre reinstala a dependência.
Em mudança de dependência: Deployments → ⋯ → Redeploy **desmarcando "Use existing Build
Cache"**.

**4. Caixa Bluetooth corta o início da fala.** O amplificador dorme sem áudio. A solução é
um tom inaudível contínuo (`ligarKeepAlive`) mais um atraso configurável antes de falar.
Não remova o keep-alive achando que é código morto.

**5. Picture-in-Picture não existe em navegador de celular.** A API `documentPictureInPicture`
é só desktop. Foi por isso que o "modo atendimento" embute o formulário num iframe em vez
de flutuar sobre ele. Não tente reintroduzir PiP para o fluxo móvel.

**6. Barra fixa e teclado virtual.** No modo atendimento, a barra de chamada **não** usa
`position:fixed` — é um flex item num container `position:fixed; inset:0`. Com `fixed` o
teclado do celular empurra a barra para fora da tela.

**7. Chamar não pode recarregar o iframe.** Qualquer mudança no modo atendimento precisa
preservar o `src` do `#frameForm`: o atendente perde o formulário preenchido se recarregar.
Isso vale também quando a lista de sites muda no meio do atendimento: o site aberto só troca
por ação do atendente (`abrirSite`).

**8. Trava anti-duplo-clique.** `travarBotoes()` desabilita os botões por 2 s após cada
chamada. Botão de chamada novo precisa entrar nessa lista, ou volta a pular senhas.

**9. Guichê.** `temGuiche(g)` só aceita dígitos. O valor `'sem'` existe e significa
atendimento sem guichê numerado — nesse caso a voz fala só o número da senha. Ao mexer em
exibição ou fala de guichê, cubra os dois casos. Vários atendentes podem estar "sem guichê" ao
mesmo tempo: quem os distingue é `aparelho`, um código aleatório guardado em cada celular.

**10. Som só depois de um toque.** O navegador bloqueia áudio até alguém tocar na página. O
painel aberto direto pelo link mostra `#avisoSomPainel` até isso acontecer.

**11. O anúncio espera a fala.** `processarFila()` só passa à próxima senha quando a voz termina.
Por isso `falar()`, `dizer()` e `falarPeloNavegador()` devolvem promessas, e todo trecho novo
nesse caminho precisa ter prazo: sem prazo, uma voz travada para a fila.

**12. Cache do navegador no projetor.** Depois de publicar, o painel pode servir a versão
antiga. `Ctrl+Shift+R` resolve. Considere isso antes de concluir que a correção falhou.

## Convenções

- **Interface e comentários em português.** Nomes de variáveis em português
  (`chamar`, `faixas`, `temGuiche`). Mantenha — a equipe que opera lê o código eventualmente.
- **Sem framework e sem build.** Foi deliberado: a ferramenta precisa ser editável por
  quem não é desenvolvedor e implantável por upload de arquivo no GitHub. Mudou mais de um arquivo? Envie todos no mesmo
  commit, senão o site fica alguns minutos com partes de versões diferentes. Não introduza
  React, bundler ou TypeScript sem conversar.
- **Configuração por aparelho vs. compartilhada.** Som, voz, slides e Bluetooth ficam em
  `localStorage`/IndexedDB do aparelho. Faixas de senha, zoom e sites do
  modo atendimento ficam no Redis. Antes de
  adicionar um ajuste, decida em qual grupo ele entra.
- **Degradação graciosa.** Toda falha de rede tem caminho alternativo: voz da internet cai
  para a voz do navegador, o painel mantém o último histórico conhecido, o atendente vê
  aviso âmbar. Mantenha esse padrão.

## Antes de mudar qualquer coisa

1. **Rodar o teste local.** O padrão que funciona é um servidor Node simulando
   `/api/estado` + Playwright em viewport de celular (390×844). Esse método pegou bugs reais
   de layout e de fluxo. Veja `TESTES.md`.
2. **Testar em viewport de celular**, não só desktop: a maior parte do uso é em celular.
3. **Nunca concluir que está funcionando sem evidência de execução.** Vários bugs desta base
   pareciam corretos na leitura do código.
4. Mudou `api/`? Lembre que o frontend em produção pode ser de outra versão por alguns
   minutos — mantenha a API retrocompatível ou publique os dois juntos.

## Deploy

GitHub → Vercel (deploy automático no commit). Banco: Upstash Redis pela aba Storage.

Variáveis de ambiente:

| Variável | Papel |
| --- | --- |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | criadas pela integração Upstash da Vercel |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | nomes alternativos, também aceitos |
| `ADMIN_PIN` | opcional; se definida, exige PIN para reset, faixas, sites e apagar relatório |

Sem `ADMIN_PIN` o sistema funciona normalmente e o reset não pede PIN.

## Limitações conhecidas (aceitas, não são bugs)

- **Sem autenticação.** Qualquer pessoa com o link acessa qualquer modo, inclusive
  Administração. Mitigado por `ADMIN_PIN` e por não divulgar o link. Há uma ideia
  discutida de multi-escritório com login — nada implementado.
- **Atraso de até ~2,5 s** entre o clique e o anúncio, pelo polling.
- **Um escritório por deploy.** As chaves do Redis não têm prefixo por unidade.
- **Histórico de exibição limitado a 30** chamadas; o log do relatório guarda 5000.
