// Situações que já deram problema em uso: rede caindo, voz lenta, som bloqueado,
// atendentes sem guichê.  Usa a API e o Redis de verdade.
//   node testes/correcoes.mjs            (precisa do redis-server e do Playwright)
//   node testes/correcoes.mjs projetor   só um grupo: atendente, projetor, conferencia, arquivos ou relatorio
import { chromium } from 'playwright';
import { acao, estado, zerar, ctl, pausa, URL_BASE as U, fechar } from './servidor-real.mjs';

const ok = (c, l) => { console.log((c ? '✓' : '✗') + ' ' + l); if (!c) process.exitCode = 1; };
const nav = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const erros = [], abertas = [];
async function pagina(antes){
  const c = await nav.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage();
  await p.route('**/cdnjs.cloudflare.com/**', r => r.abort());
  p.setDefaultTimeout(8000);
  p.on('pageerror', e => erros.push(e.message));
  p.on('dialog', d => { p.dialogo = d.message(); p.aceitar ? d.accept() : d.dismiss(); });
  if (antes) await p.addInitScript(antes);
  abertas.push(c); return p;
}
async function novo(){ for (const c of abertas.splice(0)) await c.close(); await zerar(); }
async function atender(p, g){
  await p.goto(U + '/#guiche');
  await p.click(g === 'sem' ? '#btnSemGuiche' : `#gradeGuiches button >> text="${g}"`);
  await p.waitForFunction(() => ultimoEstado);
}
// anota cada senha que aparece no projetor e quando a fala dela termina
const espiao = () => {
  window.notas = [];
  addEventListener('DOMContentLoaded', () => {
    const o = document.getElementById('overlayChamada');
    if (!o) return;                       // roda também dentro do iframe
    const num = () => document.getElementById('ovNum').textContent;
    new MutationObserver(() => { if (!o.classList.contains('oculto')) notas.push(['tela', num()]); })
      .observe(o, { attributes: true, attributeFilter: ['class'] });
  });
  const tocar = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function(){
    notas.push(['fala', document.getElementById('overlayChamada').classList.contains('oculto') ? 'sem senha' : document.getElementById('ovNum').textContent]);
    return tocar.call(this);
  };
  const falar = window.speechSynthesis && speechSynthesis.speak;
  if (falar) speechSynthesis.speak = u => { notas.push(['computador', u.text]); setTimeout(() => u.onend && u.onend(), 500); };
};
async function painel(p, toque = true){
  if (toque){
    await p.goto(U + '/');
    await p.click('h1');
    await p.evaluate(() => irPara('painel'));
  } else await p.goto(U + '/#painel');          // como num link salvo: ninguém tocou na página
  for (let i = 0; i < 50 && !ctl.consultas; i++) await pausa(100);
  await pausa(300);
}
const telas = async p => (await p.evaluate(() => notas.filter(n => n[0] === 'tela').map(n => n[1]))).filter((x, i, l) => x !== l[i - 1]);

let p;
const grupo = nome => !process.argv[2] || process.argv[2] === nome;

// --- atendente ---------------------------------------------------------------
if (grupo('atendente')){
await novo();
p = await pagina();
await atender(p, '3');
ctl.falhar = c => c[0] === 'eval';
await p.click('#barraCom');
await p.waitForFunction(() => document.getElementById('avisoAtend').textContent);
ok((await p.textContent('#avisoAtend')).includes('Falha de conexão'), 'Banco fora do ar: o atendente vê o aviso');
ctl.falhar = null;
ok((await acao('chamar', { tipo: 'comum', guiche: '3' })).chamada.senha === 21, 'e a senha 21 não se perde');

await p.waitForFunction(() => !chamadaEmCurso);
await acao('especifica', { senha: 45, guiche: '9', mover: true });
await p.evaluate(() => atualizarAtendente());
await p.click('#btnMais'); await p.fill('#espNum', '30'); await p.click('#btnEspecifica');
await pausa(300);
ok((p.dialogo || '').includes('A fila está na 45') && (await estado()).comum === 45, 'Voltar a fila pede confirmação, e cancelar não muda nada');
p.aceitar = true; await p.click('#btnEspecifica');
await p.waitForFunction(() => ultimoEstado.comum === 30);
ok(true, 'Confirmando, a fila volta para a senha pedida');

await p.goBack(); await pausa(300);
ok(await p.isVisible('#telaGuiche') && await p.isHidden('#telaTrabalho'), 'O botão voltar do celular troca de tela');
const q = await pagina();
await q.goto(U + '/'); await q.evaluate(() => irPara('trabalho')); await pausa(200);
await q.goBack().catch(() => {}); await pausa(300);
ok(!(await q.isVisible('#telaTrabalho')), 'Voltar da escolha de guichê não prende o atendente');

await novo();
const a = await pagina(), b = await pagina();
await atender(a, 'sem'); await atender(b, 'sem');
await a.click('#barraCom'); await a.waitForFunction(() => document.getElementById('senhaBarra').textContent === '21');
await b.evaluate(() => atualizarAtendente());
ok((await b.textContent('#senhaBarra')) === '—', 'Sem guichê: não aparece a senha chamada por outro atendente');
await b.click('#barraCom'); await a.waitForFunction(() => !chamadaEmCurso);
await a.click('#btnRepetir'); await a.waitForFunction(() => document.getElementById('avisoAtend').textContent.includes('Repetindo'));
ok((await estado()).historico[0].senha === 21, 'Sem guichê: Repetir anuncia a senha do próprio atendente');
}

// --- projetor ----------------------------------------------------------------
if (grupo('projetor')){
await novo();
p = await pagina(espiao);
await painel(p, false);
ok(await p.isVisible('#avisoSomPainel'), 'Som bloqueado pelo navegador: o painel pede um toque');
await p.click('#avisoSomPainel'); await pausa(300);
ok(await p.isHidden('#avisoSomPainel') && await p.evaluate(() => ctxAudio.state) === 'running', 'Um toque libera o som');
ok(await p.evaluate(() => esperaBluetooth()) === 400, 'Espera da caixa Bluetooth começa em 400 ms');
await p.evaluate(() => localStorage.setItem('atrasoBt', '0'));
ok(await p.evaluate(() => esperaBluetooth()) === 0, 'e zero continua valendo se for escolhido');

await novo();
p = await pagina(espiao);
ctl.atrasoVoz = 400;
await painel(p); await pausa(9000);
ok(ctl.vozes.length > 10 && ctl.vozes.length === new Set(ctl.vozes).size, 'Nenhum áudio é pedido duas vezes');

await novo();
p = await pagina(espiao);
ctl.vozFora = true;
await painel(p); await pausa(8000);
ok(ctl.vozes.length === 1, 'Voz fora do ar: o pré-carregamento espera em vez de insistir');

await novo();
p = await pagina(espiao);
ctl.atrasoVoz = 9000;
await painel(p);
await acao('especifica', { senha: 100, guiche: 'sem', mover: false });
await acao('especifica', { senha: 110, guiche: 'sem', mover: false });
await p.waitForFunction(() => notas.filter(n => n[0] === 'computador').length === 2, null, { timeout: 30000 }).catch(() => {});
const falas = await p.evaluate(() => { const r = []; let tela; for (const [t, x] of notas) t === 'tela' ? tela = x : r.push([tela, x]); return r; });
ok(falas.length === 2 && falas[0][0] === '100' && falas[0][1].includes('100') && falas[1][0] === '110' && falas[1][1].includes('110'),
   'Voz lenta: cada senha é falada enquanto está na tela, com a voz do computador');

await novo();
p = await pagina(espiao);
await painel(p);
await p.context().setOffline(true);
for (let i = 0; i < 20; i++) await acao('chamar', { tipo: 'comum', guiche: '1' });
await p.context().setOffline(false);
await p.waitForFunction(() => anunciando);
ok(await p.evaluate(() => filaAnuncios.length + 1) === 20, 'Depois de uma queda de rede, as 20 chamadas entram na fila de anúncio');
ok((await telas(p))[0] === '21', 'começando pela mais antiga');
await p.evaluate(() => { irPara('home'); irPara('painel'); });
await pausa(300);
ok(await p.isHidden('#overlayChamada'), 'Sair e voltar ao painel não deixa anúncio antigo na tela');
}

// --- conferência antes de abrir ------------------------------------------------
if (grupo('conferencia')){
const vozPt = () => { Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { set(){} }); speechSynthesis.getVoices = () => [{ name: 'Maria', lang: 'pt-BR' }]; };
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const item = async (p, nome) => p.evaluate(n => document.getElementById('conf-' + n).dataset.estado + ' ' + document.querySelector(`#conf-${n} p`).textContent, nome);
const terminar = p => p.waitForFunction(() => !Object.values(resultadoConf).includes('indo'), null, { timeout: 30000 });
const abrirConf = async p => { await p.mouse.move(200, 200); await p.mouse.move(210, 210); await p.click('#btnConferencia'); };
const guardar = (p, lista) => p.evaluate(async l => { await salvarSlides(l); slides = l; localStorage.setItem('slidesAuto', '1'); }, lista);
const nova = async (...antes) => { await novo(); const p = await pagina(espiao); for (const a of antes) await p.addInitScript(a); return p; };

p = await nova(vozPt);
await painel(p, false);                          // aberto pelo link: som ainda bloqueado
await guardar(p, [PIXEL, PIXEL]);
await p.waitForFunction(() => cacheVoz.has('Guichê 3.|francisca|0.95|1'));
ctl.vozes = [];
await abrirConf(p); await terminar(p);
ok((await item(p, 'internet')).startsWith('ok') && (await item(p, 'voz')).startsWith('ok') && (await item(p, 'slides')).startsWith('ok 2 slides'),
   'Conferência: internet, voz e slides prontos');
ok(ctl.vozes.includes('Guichê 3.'), 'A voz é testada no serviço, mesmo com o áudio já guardado');
ok((await item(p, 'som')).startsWith('confirmar') && (await p.textContent('#resumoConf')).includes('confirmar'),
   'O som só fica pronto depois que alguém confirma');
ok(await p.evaluate(() => notas.filter(n => n[0] === 'fala').length) === 2, 'O teste toca a frase completa, com senha e guichê');
await p.click('text="Cortou o começo"');
ok((await item(p, 'som')).includes('400 ms') && (await p.textContent('#resumoConf')).startsWith('1 item'), 'Começo cortado: indica a espera da caixa');
await p.click('#btnConferir'); await terminar(p);
await p.click('text="Ouvi tudo"');
ok((await p.textContent('#resumoConf')) === 'Tudo pronto para abrir.', 'Tudo certo: a tela diz que pode abrir');

await p.click('#btnConferir');
await p.waitForFunction(() => audioVoz);
await acao('chamar', { tipo: 'comum', guiche: '4' });
await p.waitForFunction(() => anunciando);
ok(await p.evaluate(() => !document.getElementById('conferencia').open && !audioVoz && conferindo === false) && await p.isVisible('#overlayChamada'),
   'Senha chamada durante a conferência: o teste se cala e a senha aparece');
await abrirConf(p); await pausa(500);
ok(await p.isHidden('#conferencia') && (await p.textContent('#btnConferencia')).includes('Esperando'), 'Durante um anúncio, a conferência espera');
await p.waitForFunction(() => conferindo, null, { timeout: 30000 });
ok(await p.evaluate(() => !anunciando && notas.filter(n => n[0] === 'fala' && n[1] === '21').length === 2), 'e abre depois que a senha foi falada');
await p.keyboard.press('Escape'); await pausa(300);
ok(await p.evaluate(() => !conferindo), 'Esc fecha a conferência');
await abrirConf(p); await p.evaluate(() => irPara('config')); await pausa(200);
await p.click('#telaConfig >> text="Conferir antes de abrir"');
ok(await p.isVisible('#conferencia') && await p.isVisible('#telaPainel'), 'Também abre pela tela de ajustes');

p = await nova();                                // sem voz em português no computador
ctl.vozFora = true;
await painel(p);
await guardar(p, [PIXEL, 'data:image/png;base64,AAAA']);
await abrirConf(p); await terminar(p);
ok((await item(p, 'voz')).startsWith('falha') && (await item(p, 'voz')).includes('fora'), 'Sem nenhuma voz: diz que não funciona e o motivo');
ok((await item(p, 'slides')).includes('este não abre: 2'), 'Slide estragado: diz qual é');
await p.evaluate(() => { document.getElementById('selSom').value = 'proprio'; });
await p.context().setOffline(true);
await p.click('#btnConferir'); await terminar(p);
ok((await item(p, 'internet')).startsWith('falha'), 'Sem internet: avisa que as senhas não vão aparecer');
ok((await item(p, 'som')).startsWith('falha O arquivo'), 'Som próprio sem arquivo: avisa em vez de ficar mudo');
await p.context().setOffline(false);

p = await nova(vozPt);
ctl.vozFora = true;
await painel(p);
await p.evaluate(() => { document.getElementById('chkAuto').checked = false; });
await abrirConf(p); await terminar(p);
ok((await item(p, 'voz')).startsWith('atencao') && await p.evaluate(() => notas.some(n => n[0] === 'computador')), 'Voz da internet fora: testa a voz do computador');
ok((await item(p, 'slides')).startsWith('atencao Nenhum slide'), 'Sem slides: avisa, sem tratar como defeito');
await p.click('text="Não ouvi"');
ok((await item(p, 'som')).startsWith('falha Veja se a caixa'), 'Não ouviu: explica o que olhar');
}

// --- arquivos que não chegam --------------------------------------------------
if (grupo('arquivos')){
await novo();
p = await pagina();
await p.goto(U + '/');
ok(await p.locator('#falhaCarga').count() === 0, 'Com tudo carregado, não há aviso');
await p.route('**/js/painel.js', r => r.abort());
await p.reload();
ok(await p.isVisible('#falhaCarga'), 'Se um arquivo do sistema não chegar, a tela avisa');
await p.unroute('**/js/painel.js');
await Promise.all([p.waitForEvent('load'), p.click('#falhaCarga')]);
ok(await p.locator('#falhaCarga').count() === 0, 'e tocar no aviso carrega de novo');
erros.length = 0;                       // os erros da carga incompleta eram esperados
await p.evaluate(() => { slides = ['data:,antigo']; irPara('config'); });
await p.setInputFiles('#arqSlides', { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
for (let i = 0; i < 30 && !p.dialogo; i++) await pausa(100);
ok((p.dialogo || '').includes('leitor de PDF') && await p.evaluate(() => slides.length) === 1,
   'Sem o leitor de PDF, avisa e mantém os slides que já existiam');
}

// --- relatório ---------------------------------------------------------------
if (grupo('relatorio')){
await novo();
p = await pagina();
await p.goto(U + '/');
const ritmo = await p.evaluate(async () => {
  const log = [], base = new Date(2026, 0, 5, 8).getTime();
  for (let d = 0; d < 3; d++) for (let i = 0; i <= 80; i++) log.push({ senha: i, tipo: 'comum', guiche: '1', ts: base + d * 864e5 + i * 360000 });
  api = async () => ({ log });
  await carregarRelatorio();
  return document.getElementById('resumoRel').textContent;
});
ok(ritmo.includes('10,1'), 'Ritmo médio não conta a noite entre um dia e outro');
}

ok(!erros.length, 'Sem erros de JavaScript' + (erros.length ? ': ' + erros[0] : ''));
await nav.close();
fechar();
