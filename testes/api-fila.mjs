// Testa a fila de senhas com a API, a biblioteca do Upstash e o Redis de verdade.
//   node testes/api-fila.mjs      (precisa do redis-server instalado)
import { acao, estado, zerar, comando, ctl, fechar } from './servidor-real.mjs';
const ok = (c, l) => { console.log((c ? '✓' : '✗') + ' ' + l); if (!c) process.exitCode = 1; };
const chamar = (tipo, x) => acao('chamar', { tipo, guiche: '3', ...x });

await zerar();
ok((await chamar('comum')).chamada.senha === 21, 'Primeira comum é 21');
ok((await chamar('prioridade')).chamada.senha === 1, 'Primeira prioritária é 1');

await zerar();
const juntas = await Promise.all(Array.from({ length: 40 }, () => chamar('comum')));
const nums = juntas.map(r => r.chamada.senha).sort((a, b) => a - b);
ok(nums.every((n, i) => n === 21 + i), '40 chamadas simultâneas: nenhum número repetido nem pulado');
const ids = (await estado()).historico.map(c => c.id);
ok(ids.length === 30 && ids.every((n, i) => n === 40 - i), 'Histórico sempre na ordem das chamadas');

await zerar();
ctl.falhar = c => String(c[0]).toLowerCase() === 'eval';
const falha = await chamar('comum');
ctl.falhar = null;
ok(falha.http === 500 && (await chamar('comum')).chamada.senha === 21, 'Falha do banco não pula senha');

await zerar();
await acao('configSenhas', { prioridadeAtiva: true, qtdPrioridade: 2, totalSenhas: 4 });
const seis = []; for (let i = 0; i < 3; i++) seis.push(await chamar('prioridade'), await chamar('comum'));
ok(seis[4].esgotado && seis[5].esgotado && seis[3].chamada.senha === 4, 'Respeita o fim de cada faixa');
ok((await estado()).comum === 4, 'Faixa esgotada não avança o contador');
await acao('configSenhas', { prioridadeAtiva: true, qtdPrioridade: 2, totalSenhas: 6 });
await acao('reset');
ok((await chamar('comum')).chamada.senha === 3, 'Reset volta ao começo das faixas');

await zerar();
const m = await acao('especifica', { senha: 45, guiche: '3', mover: true });
ok(m.proxima === 46 && (await chamar('comum')).chamada.senha === 46, 'Específica com "seguir a fila" reposiciona');
await acao('especifica', { senha: 30, guiche: '3', mover: false });
ok((await chamar('comum')).chamada.senha === 47, 'Específica avulsa não mexe na fila');
const txt = 'Sala "B" — ação\\1';
ok((await acao('intervalo', { de: 50, ate: 60, guiche: '3', msg: txt })).chamada.msg === txt
   && (await estado()).historico[0].msg === txt, 'Mensagem do intervalo preserva acentos e aspas');

await zerar();
await chamar('comum', { guiche: 'sem', aparelho: 'a' });
await chamar('comum', { guiche: 'sem', aparelho: 'b' });
ok((await acao('repetir', { guiche: 'sem', aparelho: 'a' })).chamada.senha === 21, 'Sem guichê: cada aparelho repete a sua');
ok((await acao('repetir', { guiche: 'sem' })).chamada.senha === 21, 'Tela antiga, sem identificação, continua funcionando');
const log = (await acao('relatorio')).log;
ok(log.length === 2, 'Repetição não conta no relatório');

await zerar(); await estado();
ok(ctl.comandos === 2, 'Consulta de estado usa 2 comandos do banco');
fechar();
