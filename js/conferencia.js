// Conferência antes de abrir: testa internet, som, voz e slides no computador do projetor.

/* O computador não tem como saber se a caixa tocou: por isso o som só fica pronto
   quando alguém responde que ouviu. O resto é conferido sozinho. */
let conferindo = false;
let turnoConf = 0;       // muda a cada conferência; resultado de uma anterior é descartado
let resultadoConf = {};  // item → estado

const ESTADOS_CONF = { indo: 'Conferindo…', ok: 'Pronto', atencao: 'Atenção', falha: 'Não funciona', confirmar: 'Confirme' };

function anotarConf(turno, item, estado, texto){
  if (turno !== turnoConf) return;
  resultadoConf[item] = estado;
  const el = document.getElementById('conf-' + item);
  el.dataset.estado = estado;
  el.querySelector('b').textContent = ESTADOS_CONF[estado];
  el.querySelector('p').textContent = texto;
  resumirConf();
}

function resumirConf(){
  const v = Object.values(resultadoConf);
  const problemas = v.filter(e => e === 'atencao' || e === 'falha').length;
  document.getElementById('resumoConf').textContent =
    v.includes('indo') ? 'Conferindo. O aviso e a voz vão tocar na caixa de som.'
    : v.includes('confirmar') ? 'Falta você confirmar o som.'
    : !problemas ? 'Tudo pronto para abrir.'
    : problemas === 1 ? '1 item precisa de atenção.' : `${problemas} itens precisam de atenção.`;
  document.getElementById('btnConferir').disabled = v.includes('indo');
}

async function abrirConferencia(){
  if (conferindo) return;
  if (telaAtual !== 'painel') irPara('painel');
  // a senha anunciada tem prioridade: o teste não fala nem aparece por cima dela
  const b = document.getElementById('btnConferencia'), rotulo = b.textContent;
  if (anunciando){
    b.disabled = true; b.textContent = 'Esperando o anúncio…';
    while (anunciando && telaAtual === 'painel') await pausa(200);
    b.disabled = false; b.textContent = rotulo;
    if (telaAtual !== 'painel') return;
  }
  conferindo = true;
  document.getElementById('conferencia').showModal();
  conferir();
}

// também é chamada quando chega uma senha de verdade ou a tela muda
function fecharConferencia(){
  if (!conferindo) return;
  conferindo = false;
  turnoConf++;
  calarVoz();
  document.getElementById('conferencia').close();
}
document.getElementById('conferencia').addEventListener('close', fecharConferencia);   // tecla Esc

async function conferir(){
  const turno = ++turnoConf;
  const anotar = (...a) => anotarConf(turno, ...a);
  resultadoConf = { internet: 'indo', som: 'indo', voz: 'indo', slides: 'indo' };
  for (const item of Object.keys(resultadoConf)) anotar(item, 'indo', '');
  document.getElementById('perguntaSom').classList.add('oculto');

  conferirInternet(anotar);
  conferirSlides(anotar);
  // liberado dentro do toque no botão, antes de qualquer espera (armadilha 10)
  if (!ctxAudio) conferirSom();
  const liberado = Promise.race([ctxAudio.resume().catch(() => {}), pausa(2000)]);
  const falarTeste = await conferirVoz(anotar);
  await liberado;
  if (turno !== turnoConf) return;
  await conferirCaixa(anotar, falarTeste, turno);
}

/* ---- Internet: três consultas iguais às do painel ---- */
async function conferirInternet(anotar){
  const tempos = await Promise.all([1, 2, 3].map(async () => {
    const t0 = performance.now();
    try{ return (await api('GET')).limites ? performance.now() - t0 : null; }catch(e){ return null; }
  }));
  const boas = tempos.filter(t => t !== null), pior = Math.max(...boas);
  if (!boas.length) anotar('internet', 'falha', 'O sistema não respondeu. As senhas chamadas não vão aparecer aqui. Confira a internet deste computador.');
  else if (boas.length < 3) anotar('internet', 'atencao', 'A conexão está falhando: parte dos testes ficou sem resposta. As senhas podem demorar a aparecer.');
  else if (pior > 2500) anotar('internet', 'atencao', `A conexão está lenta: ${segundos(pior)} para responder. As senhas podem demorar a aparecer.`);
  else anotar('internet', 'ok', 'O sistema está respondendo bem.');
}
const segundos = ms => (ms / 1000).toFixed(1).replace('.', ',') + ' s';

/* ---- Slides: cada um é aberto de verdade ---- */
async function conferirSlides(anotar){
  let salvos = null;
  try{ salvos = await lerSlidesSalvos(); }catch(e){}
  const lista = slides.length ? slides : salvos || [];
  if (!lista.length){
    if (!salvos) anotar('slides', 'falha', 'Não foi possível ler os slides deste computador. Carregue de novo em Som, voz e slides.');
    else anotar('slides', 'atencao', 'Nenhum slide neste computador. Sem slides, o painel mostra a última senha.');
    return;
  }
  const ruins = [];
  for (let i = 0; i < lista.length; i++){
    const img = new Image(); img.src = lista[i];
    const abriu = await Promise.race([img.decode().then(() => true, () => false), pausa(5000)]);
    if (!abriu) ruins.push(i + 1);
  }
  const total = lista.length === 1 ? '1 slide' : `${lista.length} slides`;
  if (ruins.length) anotar('slides', 'falha', `${total}, mas ${ruins.length === 1 ? 'este não abre' : 'estes não abrem'}: ${ruins.join(', ')}. Carregue os arquivos de novo.`);
  else if (!salvos || salvos.length < lista.length) anotar('slides', 'atencao', `${total}, mas não ficaram gravados: somem se a página for recarregada.`);
  else if (!slidesAtivos && localStorage.getItem('slidesAuto') !== '1') anotar('slides', 'atencao', `${total}, mas não começam sozinhos. Toque em Iniciar slides no alto do painel.`);
  else anotar('slides', 'ok', `${total}, todos abrindo.`);
}

/* ---- Voz: gera um áudio novo, sem reaproveitar o que já foi baixado ----
   Devolve a função que fala a frase de teste, ou null se o anúncio por voz está desligado. */
const FRASE_CONF = ['Senha prioritária 42.', 'Guichê 3.'];

async function conferirVoz(anotar){
  if (!document.getElementById('chkVoz').checked){
    anotar('voz', 'atencao', 'O anúncio por voz está desligado: só o som de aviso vai tocar.');
    return null;
  }
  const local = () => falarPeloNavegador(FRASE_CONF);
  const temLocal = await temVozPortugues();
  if (!vozInternetAtiva()){
    if (temLocal) anotar('voz', 'ok', 'Usando a voz deste computador.');
    else anotar('voz', 'falha', 'Este computador não tem voz em português. Escolha a voz da internet em Som, voz e slides.');
    return local;
  }

  let demora = null, motivo = '';
  // a primeira pode ser lenta só porque o serviço estava parado: vale a segunda
  for (let i = 0; i < 2 && (demora === null || demora > LIMITE_VOZ); i++){
    const t0 = performance.now();
    try{
      await Promise.all(FRASE_CONF.map(t => baixarVoz(t, 12000, true)));
      demora = performance.now() - t0;
    }catch(e){ motivo = String(e.message || e); }
  }
  if (demora === null){
    marcarFonteVoz('reserva', motivo);
    agendarReconexao();
    if (temLocal) anotar('voz', 'atencao', `A voz da internet não respondeu. Os anúncios vão sair com a voz do computador. Motivo: ${motivo}.`);
    else anotar('voz', 'falha', `A voz da internet não respondeu e este computador não tem voz em português. Motivo: ${motivo}.`);
    return local;
  }
  marcarFonteVoz('ok');
  if (demora > LIMITE_VOZ) anotar('voz', 'atencao', `A voz da internet está lenta (${segundos(demora)}). Parte dos anúncios pode sair com a voz do computador.`);
  else if (!temLocal) anotar('voz', 'atencao', 'A voz da internet funciona, mas este computador não tem voz em português para usar se a internet cair.');
  else anotar('voz', 'ok', 'A voz da internet está funcionando, e a do computador fica de reserva.');
  return () => falarPelaInternet(FRASE_CONF);
}

// a lista de vozes do computador chega com atraso
async function temVozPortugues(){
  if (!('speechSynthesis' in window)) return false;
  for (let i = 0; i < 10 && !speechSynthesis.getVoices().length; i++) await pausa(200);
  return speechSynthesis.getVoices().some(v => v.lang && v.lang.toLowerCase().startsWith('pt'));
}

/* ---- Som: toca como numa chamada real e pergunta se alguém ouviu ---- */
async function conferirCaixa(anotar, falarTeste, turno){
  if (ctxAudio.state !== 'running')
    return anotar('som', 'falha', 'O navegador está bloqueando o som. Toque em Conferir de novo.');
  if (document.getElementById('selSom').value === 'proprio'){
    await carregarSomProprio();
    if (!somProprio || !await audioAbre(somProprio))
      return anotar('som', 'falha', 'O arquivo do som de aviso não abre neste computador. Carregue de novo ou escolha outro som.');
    if (turno !== turnoConf) return;
  }
  tocarSom();
  await pausa(700 + esperaBluetooth());
  if (turno !== turnoConf) return;
  let mudo = false;
  if (falarTeste) await Promise.race([falarTeste().catch(() => { mudo = true; }), pausa(15000)]);
  else await pausa(1500);
  if (turno !== turnoConf) return;
  if (mudo) return anotar('som', 'falha', 'O navegador não conseguiu tocar a voz. Toque em Conferir de novo.');
  anotar('som', 'confirmar', falarTeste ? 'Você ouviu o aviso e a voz na caixa de som?' : 'Você ouviu o aviso na caixa de som?');
  document.getElementById('perguntaSom').classList.remove('oculto');
}

function audioAbre(src){
  return Promise.race([pausa(5000), new Promise(res => {
    const a = new Audio();
    a.onloadedmetadata = () => res(true);
    a.onerror = () => res(false);
    a.src = src;
  })]);
}

function responderSom(resposta){
  document.getElementById('perguntaSom').classList.add('oculto');
  if (resposta === 'ouvi') anotarConf(turnoConf, 'som', 'ok', 'Você confirmou que o som sai na caixa.');
  else if (resposta === 'cortou') anotarConf(turnoConf, 'som', 'atencao',
    localStorage.getItem('keepAlive') === '0'
      ? 'Em Som, voz e slides, marque Manter a caixa acordada. Depois confira de novo.'
      : `Em Som, voz e slides, aumente a Espera antes de falar (agora ${esperaBluetooth()} ms). Depois confira de novo.`);
  else anotarConf(turnoConf, 'som', 'falha',
    'Veja se a caixa está ligada, com volume, e escolhida como saída de som deste computador. ' +
    'Se faltou só a voz, troque a voz em Som, voz e slides. Depois confira de novo.');
}
