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
const errosConsole = [];
p.on('pageerror', e => errosConsole.push(e.message));

// --- escolha de guichê -----------------------------------------------------
await p.goto(URL + '/#guiche');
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
await p.waitForTimeout(400);
await p.fill('#urlForm', URL + '/form-teste');
await p.click('#btnAbrirForm');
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
