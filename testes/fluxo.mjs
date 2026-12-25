// Teste de fluxo em viewport de celular.  Exige o servidor simulado rodando.
//   node testes/servidor-simulado.mjs &
//   node testes/fluxo.mjs
import { chromium } from 'playwright';

const URL = 'http://localhost:8099';
const ok = (c, l) => { console.log((c ? '✓' : '✗') + ' ' + l); if (!c) process.exitCode = 1; };

// CHROMIUM_PATH permite apontar um Chromium já instalado, se o do Playwright faltar
const navegador = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
p.setDefaultTimeout(8000);
const errosConsole = [];
p.on('pageerror', e => errosConsole.push(e.message));

// --- cadastro dos sites em Preparar a missão -----------------------------------
for (const corpo of [{ acao: 'reset' }, { acao: 'sites', sites: [] }])   // parte sempre do zero
  await fetch(URL + '/api/estado', { method: 'POST', body: JSON.stringify(corpo) });
await p.goto(URL + '/#admin');
await p.waitForSelector('.siteCfg');
await p.fill('.siteNome', 'Cadastro');
await p.fill('.siteUrl', 'javascript:alert(1)');
await p.click('#btnSalvarSites');
ok((await p.textContent('#msgSites')).includes('https://'), 'Endereço perigoso não é aceito');
await p.fill('.siteUrl', URL + '/form-teste');
await p.click('.siteCfg button >> text="Testar"');
ok(await p.frameLocator('#frameTeste').locator('input').waitFor({ timeout: 3000 }).then(() => true, () => false),
   'Testar mostra o site como o atendente verá');
await p.click('#btnNovoSite');
await p.locator('.siteNome').nth(1).fill('<b>Pesquisa</b>');
await p.locator('.siteUrl').nth(1).fill(URL + '/form-teste-2');
await p.click('#btnSalvarSites');
await p.waitForFunction(() => document.getElementById('msgSites').textContent.includes('salvos'));
await p.reload();
await p.waitForFunction(() => document.querySelectorAll('.siteCfg').length === 2);
ok(await p.locator('.siteNome').nth(1).inputValue() === '<b>Pesquisa</b>', 'Sites cadastrados continuam lá ao reabrir');

// --- escolha de guichê -----------------------------------------------------
await p.goto(URL + '/#guiche');
await p.reload();                     // mudar só o hash não recarrega a página
await p.waitForTimeout(500);
await p.click('#gradeGuiches button >> text="3"');
await p.waitForTimeout(500);
ok(await p.isVisible('#telaTrabalho'), 'Escolher o guichê abre a tela de atender');

// --- escolha do site -------------------------------------------------------
await p.waitForSelector('#listaSites button');
ok(await p.locator('#listaSites button').count() === 2, 'Atendente vê os dois sites cadastrados');
ok(await p.locator('#telaTrabalho input[type=url]').count() === 0, 'Não há campo de endereço para o atendente');

// --- só chamar, sem site ---------------------------------------------------
const liberar = () => p.waitForFunction(() => !chamadaEmCurso, null, { timeout: 8000 });
await p.click('#btnSoChamar');
await p.click('#barraCom');
await p.waitForFunction(() => document.getElementById('senhaSo').textContent === '21', null, { timeout: 8000 }).catch(() => {});
ok((await p.textContent('#senhaSo')) === '21' && await p.isVisible('#soChamar'), 'Sem site, a primeira senha comum (21) ocupa a tela');
ok(await p.isDisabled('#barraCom') && await p.isDisabled('#barraPri') && await p.isDisabled('#btnRepetir'),
   'Depois de chamar, os botões travam contra toque duplo');
await liberar();

// --- site aberto -----------------------------------------------------------
await p.click('#btnMais');
await p.click('#btnTrocarSite');
await p.click('#listaSites button >> text="Cadastro"');
await p.waitForTimeout(1200);
ok(await p.isVisible('#frameForm') && await p.isHidden('#soChamar'), 'O site abre junto com os botões de chamar');

const barra = await p.evaluate(() => {
  const r = document.getElementById('barraChamada').getBoundingClientRect();
  return { base: Math.round(r.bottom), janela: window.innerHeight };
});
ok(barra.base <= barra.janela + 1, 'Barra de chamada fica dentro da tela');

await p.click('#barraCom');
await p.waitForTimeout(1000);
ok((await p.evaluate(() => document.getElementById('frameForm').src)).includes('form-teste'),
   'Chamar não recarrega o formulário');

// --- trocar de site ---------------------------------------------------------
const nome = p.frameLocator('#frameForm').locator('input');
await nome.fill('Maria');
await p.click('#btnMais');
await p.click('#btnTrocarSite');
await p.click('#btnVoltarSite');
ok(await nome.inputValue() === 'Maria', 'Desistir da troca preserva o que foi preenchido');

// --- alternar com e sem formulário ------------------------------------------
const marcado = id => p.getAttribute(id, 'aria-pressed');
await p.click('#btnSemForm');
ok(await p.isVisible('#soChamar') && await marcado('#btnSemForm') === 'true' && await marcado('#btnComForm') === 'false',
   'Um toque em Sem formulário deixa só a chamada');
await p.click('#btnComForm');
ok(await p.isHidden('#soChamar') && await nome.inputValue() === 'Maria', 'Voltar com formulário traz o que estava preenchido');
await p.click('#btnSemForm');
const p2 = await ctx.newPage();           // o mesmo aparelho, em outra aba
await p2.goto(URL + '/#trabalho');
await p2.waitForFunction(() => sites);
ok(await p2.isVisible('#soChamar') && await p2.evaluate(() => !document.getElementById('frameForm').getAttribute('src')),
   'O aparelho lembra a escolha e não carrega o formulário');
await p2.click('#btnComForm');
await p2.waitForTimeout(300);
ok(await p2.isHidden('#escolhaSite') && (await p2.evaluate(() => document.getElementById('frameForm').src)).endsWith('/form-teste'),
   'Com formulário reabre o último site, sem perguntar de novo');
await p2.setViewportSize({ width: 360, height: 740 });
await p2.evaluate(() => { document.getElementById('rotGuiche').textContent = 'Sem guichê'; });
ok(await p2.evaluate(() => { const t = document.getElementById('topoTrabalho');
  return t.scrollWidth <= innerWidth && document.getElementById('rotGuiche').getBoundingClientRect().right <= innerWidth; }),
   'A alternância e o guichê cabem num celular estreito');
await p2.close();
await p.click('#btnComForm');

// --- mais opções, sem sair do site -----------------------------------------
await liberar();
await p.click('#btnMais');
await p.click('#btnEspecifica');
ok((await p.textContent('#avisoFolha')).includes('Digite'), 'Erro na folha de opções aparece na própria folha');
await p.fill('#espNum', '60');
await p.click('#btnEspecifica');
await p.waitForFunction(() => document.getElementById('senhaBarra').textContent === '60', null, { timeout: 8000 }).catch(() => {});
ok((await p.textContent('#senhaBarra')) === '60' && (await p.textContent('#avisoAtend')).includes('61'),
   'Senha específica chama e avisa qual será a próxima');
await liberar();
await p.click('#btnMais');
await p.fill('#intDe', '21'); await p.fill('#intAte', '40');
await p.click('#btnIntervalo');
await p.waitForFunction(() => document.getElementById('avisoAtend').textContent.includes('anunciadas'), null, { timeout: 8000 }).catch(() => {});
ok((await p.textContent('#senhaBarra')) === '60', 'Anunciar intervalo não muda a senha do atendente');
await liberar();
await p.click('#btnRepetir');
await p.waitForFunction(() => document.getElementById('avisoAtend').textContent.includes('Repetindo'), null, { timeout: 8000 }).catch(() => {});
const ids = (await (await fetch(URL + '/api/estado')).json()).historico.map(c => c.senha || c.de + '-' + c.ate);
ok(ids.slice(0, 2).join() === '21-40,21-40' && (await p.textContent('#avisoAtend')).includes('21 a 40'),
   'Repetir reanuncia a última chamada do guichê e diz qual foi');
await p.click('#btnMais');
await p.click('#btnTrocarGuiche');
await p.click('#gradeGuiches button >> text="7"');
ok(await nome.inputValue() === 'Maria', 'Nada disso apaga o que foi preenchido, nem trocar de guichê');
ok((await p.textContent('#rotGuiche')) === 'Guichê 7', 'O novo guichê aparece no alto');

const mudarLista = sites => fetch(URL + '/api/estado', { method: 'POST', body: JSON.stringify({ acao: 'sites', sites }) });
const PESQUISA = { nome: 'Pesquisa', url: URL + '/form-teste-2' };
await mudarLista([PESQUISA]);
await p.waitForFunction(() => sites.length === 1, null, { timeout: 8000 });
ok(await nome.inputValue() === 'Maria', 'Mudar a lista em Preparar a missão não apaga o atendimento em curso');
await p.click('#btnMais');
await p.click('#btnTrocarSite');
await p.click('#listaSites button >> text="Pesquisa"');
await p.waitForTimeout(500);
ok((await p.evaluate(() => document.getElementById('frameForm').src)).endsWith('form-teste-2'), 'Escolher outro site abre o outro');
await mudarLista([{ nome: 'Cadastro', url: URL + '/form-teste' }, PESQUISA]);
await p.reload();
await p.waitForFunction(() => document.getElementById('frameForm').src.endsWith('form-teste-2'), null, { timeout: 8000 }).catch(() => {});
ok(await p.isHidden('#escolhaSite'), 'Reabrir a página volta ao último site escolhido');

// --- barra recolhível ------------------------------------------------------
await p.click('#btnMais');
await p.click('#btnEsconderBarra');
await p.waitForTimeout(300);
ok(await p.isVisible('#bolhaChamada'), 'Recolher a barra mostra a bolha');
await p.click('#bolhaChamada');
await p.waitForTimeout(300);
ok(await p.isVisible('#barraChamada'), 'Tocar na bolha traz a barra de volta');

// --- teclado aberto --------------------------------------------------------
await p.frameLocator('#frameForm').locator('input').click();
await p.waitForTimeout(400);
ok(await p.isVisible('#barraChamada'), 'Barra segue visível com o teclado aberto');

// o emulador não abre teclado: encolher a janela equivale ao que o Android faz
await p.setViewportSize({ width: 390, height: 420 });
const area = await p.evaluate(() => {
  const r = id => document.getElementById(id).getBoundingClientRect();
  return { form: r('areaForm').height, base: r('barraChamada').bottom, janela: innerHeight };
});
ok(area.form >= 300 && area.base <= area.janela + 1, 'Com pouca altura, o site ainda tem espaço e a barra não sai da tela');
await p.setViewportSize({ width: 390, height: 844 });

// --- links antigos ---------------------------------------------------------
await p.goto(URL + '/#atendente');
await p.reload();
ok(await p.isVisible('#telaTrabalho'), 'Link antigo #atendente continua funcionando');

// --- projetor --------------------------------------------------------------
await fetch(URL + '/api/estado', { method: 'POST', body: '{"acao":"reset"}' });
const chamarNaApi = corpo => fetch(URL + '/api/estado', { method: 'POST', body: JSON.stringify(corpo) });
const t = await (await navegador.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
t.on('pageerror', e => errosConsole.push('projetor: ' + e.message));
await t.goto(URL + '/#painel');
ok(await t.waitForSelector('#marcaOcioso.inicio', { timeout: 5000 }).then(() => true, () => false), 'Projetor sem chamadas mostra a orientação');
await t.waitForFunction(() => ultimoId !== null);
await chamarNaApi({ acao: 'chamar', tipo: 'prioridade', guiche: '20' });
await chamarNaApi({ acao: 'especifica', senha: 148, guiche: 'sem', mover: false });
await chamarNaApi({ acao: 'intervalo', de: 100, ate: 140, guiche: '3' });
const cabe = () => t.evaluate(() => [...document.querySelectorAll('#overlayChamada div, #overlayChamada span')]
  .every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1); }));
const espera = txt => t.waitForFunction(x => !document.getElementById('overlayChamada').classList.contains('oculto')
  && document.getElementById('ovNum').textContent === x, txt, { timeout: 15000 }).then(() => true, () => false);
ok(await espera('1') && (await t.textContent('#ovRot')) === 'Senha prioritária' && (await t.textContent('#ovGui')) === '20' && await cabe(),
   'Projetor anuncia a prioritária com o guichê');
ok(await espera('148') && await t.isHidden('#ovGuiche') && await cabe(), 'Projetor anuncia a chamada sem guichê, sem pular nenhuma');
ok(await espera('100a140') && await t.isVisible('#ovMsg') && await cabe(), 'Projetor anuncia o intervalo com a mensagem');
ok(await t.locator('.itemHist').count() === 3, 'As últimas chamadas ficam listadas ao lado');

ok(errosConsole.length === 0, 'Sem erros de JavaScript' + (errosConsole.length ? ': ' + errosConsole[0] : ''));
await navegador.close();
