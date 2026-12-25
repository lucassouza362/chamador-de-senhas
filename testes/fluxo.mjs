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

// --- cadastro dos sites na Administração -----------------------------------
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
ok(await p.isVisible('#telaAtendente'), 'Escolher o guichê abre a tela do atendente');

// --- chamada normal --------------------------------------------------------
await p.click('#btnComum');
// a tela só reflete a chamada no ciclo seguinte: esperar o valor, não um tempo fixo
await p.waitForFunction(() => document.getElementById('numAtend').textContent.trim() !== '—',
                        null, { timeout: 8000 }).catch(() => {});
ok((await p.textContent('#numAtend')).trim() === '21', 'Primeira senha comum é 21');

// --- modo atendimento ------------------------------------------------------
await p.click('#btnAbrirTrabalho');
await p.waitForSelector('#listaSites button');
ok(await p.locator('#listaSites button').count() === 2, 'Atendente vê os dois sites cadastrados');
ok(await p.locator('#telaTrabalho input').count() === 0, 'Não há campo de endereço para o atendente');
await p.click('#listaSites button >> text="Cadastro"');
await p.waitForTimeout(1200);
ok(await p.isVisible('#frameForm'), 'Formulário carrega dentro do modo atendimento');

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
await p.click('#btnTrocarSite');
await p.click('#btnVoltarSite');
ok(await nome.inputValue() === 'Maria', 'Desistir da troca preserva o que foi preenchido');
const mudarLista = sites => fetch(URL + '/api/estado', { method: 'POST', body: JSON.stringify({ acao: 'sites', sites }) });
const PESQUISA = { nome: 'Pesquisa', url: URL + '/form-teste-2' };
await mudarLista([PESQUISA]);
await p.waitForFunction(() => sites.length === 1, null, { timeout: 8000 });
ok(await nome.inputValue() === 'Maria', 'Mudar a lista na Administração não apaga o atendimento em curso');
await p.click('#btnTrocarSite');
await p.click('#listaSites button >> text="Pesquisa"');
await p.waitForTimeout(500);
ok((await p.evaluate(() => document.getElementById('frameForm').src)).endsWith('form-teste-2'), 'Escolher outro site abre o outro');
await mudarLista([{ nome: 'Cadastro', url: URL + '/form-teste' }, PESQUISA]);
await p.reload();
await p.waitForFunction(() => document.getElementById('frameForm').src.endsWith('form-teste-2'), null, { timeout: 8000 }).catch(() => {});
ok(await p.isHidden('#escolhaSite'), 'Reabrir a página volta ao último site escolhido');

// --- barra recolhível ------------------------------------------------------
await p.click('.iconeBarra[title="Recolher"]');
await p.waitForTimeout(300);
ok(await p.isVisible('#bolhaChamada'), 'Recolher a barra mostra a bolha');
await p.click('#bolhaChamada');
await p.waitForTimeout(300);
ok(await p.isVisible('#barraChamada'), 'Tocar na bolha traz a barra de volta');

// --- teclado aberto --------------------------------------------------------
await p.frameLocator('#frameForm').locator('input').click();
await p.waitForTimeout(400);
ok(await p.isVisible('#barraChamada'), 'Barra segue visível com o teclado aberto');

ok(errosConsole.length === 0, 'Sem erros de JavaScript' + (errosConsole.length ? ': ' + errosConsole[0] : ''));
await navegador.close();
