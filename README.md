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
- **Modo atendimento** — o formulário do atendimento abre dentro da ferramenta, com a barra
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
index.html      todas as telas
api/estado.js   fila, histórico, configuração, relatório
api/voz.js      geração de voz
CLAUDE.md       contexto de arquitetura e armadilhas conhecidas
TESTES.md       como testar antes de publicar
```

## Antes de contribuir

Leia o `CLAUDE.md`. Ele documenta decisões que parecem arbitrárias no código e armadilhas
que já custaram depuração — endpoint de voz que muda sem aviso, cache de build da Vercel,
caixa Bluetooth cortando o áudio, barra fixa e teclado virtual.

## Operação

O procedimento de uso pela equipe (preparação, atendimento, encerramento e problemas
comuns) está no documento **SOP — Chamador de Senhas**, mantido à parte.
