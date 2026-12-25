# Chamador de Senhas

Chamada de senhas para atendimento presencial: o projetor da sala de espera mostra e
anuncia a senha em voz alta, e os atendentes chamam pelo celular ou computador.

Em uso no Programa Aqui é Brasil (OIM).

## O que faz

- **Duas filas** — prioritária e comum — com faixas configuráveis (padrão: 1–20 e 21–150).
- **Anúncio por voz** com vozes neurais em português, geradas no servidor (não dependem do
  computador), e som de aviso com 10 opções.
- **Slides em PDF ou imagem** rodando em loop no projetor, interrompidos na chamada e
  retomados depois.
- **Atender** — com ou sem o formulário (um toque alterna). Com ele, o formulário abre dentro da ferramenta, com a barra
  de chamada sempre visível. Feito para celular.
- **Relatório em CSV** com data, hora, senha, tipo e guichê, acumulado entre os dias.

## Como rodar

Não há build. Para desenvolvimento, qualquer servidor estático serve para o frontend, mas
as funções em `api/` precisam da Vercel (ou do `vercel dev`) e de um Redis.

```bash
npm install
npx vercel dev
```

Para testar o fluxo sem Vercel nem Redis, use o servidor simulado: veja `TESTES.md`.

## Deploy

GitHub → Vercel, deploy automático no commit. O banco é um Upstash Redis criado pela aba
Storage do projeto na Vercel, que preenche sozinha as variáveis de ambiente.

Variável opcional: `ADMIN_PIN` exige um PIN para reiniciar o ciclo e alterar as faixas.

Depois de mudar dependências, faça Redeploy **sem** o build cache.

## Estrutura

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
api/estado.js     fila, histórico, configuração, relatório
api/voz.js        geração de voz
CLAUDE.md         contexto de arquitetura e armadilhas conhecidas
TESTES.md         como testar antes de publicar
```

Para editar pelo site do GitHub: um arquivo só, use o lápis. Vários de uma vez, use **Add file →
Upload files** e arraste as pastas `js` e `css` junto com o que mudou, para tudo ir no mesmo commit.

## Antes de contribuir

Leia o `CLAUDE.md`. Ele documenta decisões que parecem arbitrárias no código e armadilhas
que já custaram depuração — endpoint de voz que muda sem aviso, cache de build da Vercel,
caixa Bluetooth cortando o áudio, barra fixa e teclado virtual.

## Operação

O procedimento de uso pela equipe (preparação, atendimento, encerramento e problemas
comuns) está no documento **SOP — Chamador de Senhas**, mantido à parte.
