// Projetor: fila de anúncios, últimas senhas e tela cheia.

/* ================================================================
   PAINEL — fila de anúncios, voz, som, slides
================================================================ */
let pollPainel = null, ultimoId = null, filaAnuncios = [], anunciando = false;
let slides = [], idxSlide = 0, timerSlides = null, slidesAtivos = false;
let ctxAudio = null;
let turnoPainel = 0;    // muda ao abrir ou fechar o painel; anúncio de um turno anterior se encerra
let wakeLock = null;
let zoomRemoto = 100;   // último zoom recebido do servidor

/* ---- O navegador só libera áudio depois de um toque na página ----
   Aberto direto pelo link, ou após reiniciar o computador, o painel ficaria mudo. */
function conferirSom(){
  if (!ctxAudio) ctxAudio = new (window.AudioContext || window.webkitAudioContext)();
  ctxAudio.onstatechange = pintarAvisoSom;
  pintarAvisoSom();
}
function pintarAvisoSom(){
  document.getElementById('avisoSomPainel').classList.toggle('oculto', ctxAudio.state === 'running');
}
document.getElementById('telaPainel').addEventListener('click', () => {
  if (ctxAudio && ctxAudio.state !== 'running') ctxAudio.resume().then(pintarAvisoSom).catch(() => {});
});

/* ---- Mantém a tela acesa enquanto o painel está aberto ---- */
async function pedirWakeLock(){
  if (!('wakeLock' in navigator)) return;   // navegador sem suporte: segue normal
  try{
    wakeLock = await navigator.wakeLock.request('screen');
  }catch(e){ /* sem permissão/energia crítica: segue normal */ }
}
function soltarWakeLock(){
  if (wakeLock){ wakeLock.release().catch(()=>{}); wakeLock = null; }
}
// o navegador solta o wake lock se a aba sair de foco; ao voltar, pedimos de novo
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && pollPainel) pedirWakeLock();
});

function iniciarPainel(){
  if (pollPainel) return;   // já estava rodando (ex.: voltando das configurações)
  clearInterval(pollPainel);
  turnoPainel++;
  ultimoId = null; filaAnuncios = []; anunciando = false;
  document.getElementById('overlayChamada').classList.add('oculto');
  cicloPainel();
  pollPainel = setInterval(cicloPainel, 2500);
  pedirWakeLock();
  ligarKeepAlive();   // mantém a caixa Bluetooth acordada durante todo o expediente
  conferirSom();

  // restaura preferências salvas deste computador
  document.getElementById('chkAuto').checked = localStorage.getItem('slidesAuto') === '1';
  const intSalvo = localStorage.getItem('intervaloSlides');
  if (intSalvo) document.getElementById('selIntervalo').value = intSalvo;
  const somSalvo = localStorage.getItem('somPainel');
  if (somSalvo) document.getElementById('selSom').value = somSalvo;
  document.getElementById('chkVoz').checked = localStorage.getItem('vozAtiva') !== '0';
  carregarSomProprio();   // o painel precisa do arquivo em memória para tocar
  if (!slidesAtivos) pintarOcioso();
  if (!slides.length) carregarSlidesSalvos();
  else if (!slidesAtivos && localStorage.getItem('slidesAuto') === '1') alternarSlides();
}
function pararPainel(){
  turnoPainel++; filaAnuncios = [];
  clearInterval(pollPainel); pollPainel = null;
  clearInterval(timerSlides); timerSlides = null; slidesAtivos = false;
  const b = document.getElementById('btnSlides'); if (b) b.textContent = 'Iniciar slides';
  soltarWakeLock();
  desligarKeepAlive();
}

async function cicloPainel(){
  try{
    const e = await api('GET');
    const hist = (e.historico || []).slice().sort((a,b) => a.id - b.id); // mais antigo → mais novo
    if (ultimoId === null){
      // primeira leitura: não anuncia o passado
      ultimoId = hist.length ? hist[hist.length - 1].id : 0;
    } else {
      for (const c of hist){
        if (c.id > ultimoId){ filaAnuncios.push(c); ultimoId = c.id; }
      }
    }
    // guarda para continuar exibindo caso a conexão caia
    try{ localStorage.setItem('histPainel', JSON.stringify(hist.slice(-10))); }catch(e2){}

    // zoom controlado à distância: se mudou no servidor, aplica aqui
    const zServidor = (e.config && e.config.zoom) || 100;
    if (zServidor !== zoomRemoto){
      zoomRemoto = zServidor;
      localStorage.setItem('zoomSlides', zServidor);   // guarda p/ funcionar offline também
      aplicarZoom();
      const rng = document.getElementById('rngZoom');
      if (rng){ rng.value = zServidor; document.getElementById('valZoom').textContent = zServidor + '%'; }
    }

    document.getElementById('legenda').classList.toggle('oculto', !(e.config && e.config.prioridadeAtiva));
    desenharHistorico(hist);
    processarFila();
    marcarConexao(true);
    prepararVozes(e);   // deixa os próximos áudios prontos em segundo plano
  }catch(err){
    marcarConexao(false);
    // sem rede: mantém na tela o último histórico conhecido
    if (!document.getElementById('faixaItens').innerHTML.trim()){
      try{
        const salvo = JSON.parse(localStorage.getItem('histPainel') || '[]');
        if (salvo.length) desenharHistorico(salvo);
      }catch(e2){}
    }
  }
}

let ultimaVista = null;   // chamada mais recente, para a tela sem slides

function desenharHistorico(histAsc){
  const vistos = new Set(); const itens = [];
  for (let i = histAsc.length - 1; i >= 0 && itens.length < 5; i--){
    const c = histAsc[i];
    const chave = (c.intervalo ? c.de + '-' + c.ate : c.senha) + '|' + c.guiche;
    if (!vistos.has(chave)){ vistos.add(chave); itens.push(c); }
  }
  // com chamadas: lista ao lado, sem cobrir o slide; sem chamadas: slide em tela cheia
  document.getElementById('telaPainel').classList.toggle('comFaixa', itens.length > 0);
  document.getElementById('faixaItens').innerHTML = itens.map(c => {
    if (c.intervalo) return `<div class="itemHist"><span class="n com larga intervalo">${c.de} a ${c.ate}</span></div>`;
    const comGuiche = temGuiche(c.guiche);
    const classes = ['n', c.tipo === 'prioridade' ? 'pri' : 'com',
                     String(c.senha).length > 3 ? 'longa' : '', comGuiche ? '' : 'larga'].join(' ');
    return `<div class="itemHist"><span class="${classes}">${c.senha}</span>` +
           (comGuiche ? `<span class="g">${numGuiche(c.guiche)}</span>` : '') + '</div>';
  }).join('');
  ultimaVista = itens.find(c => !c.intervalo) || null;
  if (!slidesAtivos) pintarOcioso();
}

/* Sem slides, a área mostra a última senha em vez de uma tela vazia */
function pintarOcioso(){
  const c = ultimaVista;
  const longa = c && String(c.senha).length > (temGuiche(c.guiche) ? 2 : 4) ? ' class="longa"' : '';
  document.getElementById('areaSlides').innerHTML = !c
    ? '<div id="marcaOcioso" class="inicio">Fique com sua senha na mão. O número será mostrado e falado aqui.</div>'
    : `<div id="marcaOcioso" class="${c.tipo === 'prioridade' ? 'pri' : 'com'}">` +
      `<div>Última senha<b${longa}>${c.senha}</b></div>` +
      (temGuiche(c.guiche) ? `<div>Guichê<b${longa}>${numGuiche(c.guiche)}</b></div>` : '') + '</div>';
}

/* Maior tamanho em que o número cabe, em centésimos da largura (ver --u no CSS) */
function tamanhoNumero(algarismos, comGuiche){
  return comGuiche ? (algarismos > 3 ? 26 : 34.4) : (algarismos > 3 ? 38 : 40);
}

async function processarFila(){
  if (anunciando || filaAnuncios.length === 0) return;
  fecharConferencia();   // senha de verdade tem prioridade sobre o teste
  anunciando = true;
  const turno = turnoPainel;
  const c = filaAnuncios.shift();

  const tela = document.getElementById('overlayChamada');
  const num = document.getElementById('ovNum');
  const rot = document.getElementById('ovRot');
  const comGuiche = !c.intervalo && temGuiche(c.guiche);
  const pri = !c.intervalo && c.tipo === 'prioridade';
  let duracao = 7000;

  tela.classList.toggle('comGuiche', comGuiche);
  tela.classList.toggle('comMsg', Boolean(c.intervalo));
  document.getElementById('ovSenha').className = pri ? 'pri' : 'com';
  document.getElementById('ovGuiche').classList.toggle('oculto', !comGuiche);
  document.getElementById('ovMsg').classList.toggle('oculto', !c.intervalo);

  if (c.intervalo){
    const algarismos = String(c.de).length + String(c.ate).length;
    rot.textContent = 'Senhas';
    num.innerHTML = '<span></span><small>a</small><span></span>';
    num.firstChild.textContent = c.de;
    num.lastChild.textContent = c.ate;
    tela.style.setProperty('--n', algarismos > 6 ? 16 : algarismos > 4 ? 21 : 26);
    const msg = document.getElementById('ovMsg');
    msg.textContent = c.msg || 'Dirijam-se à sala de atendimento';
    msg.classList.toggle('longa', msg.textContent.length > 38);
    duracao = 11000;                             // fica mais tempo na tela
  } else {
    rot.textContent = pri ? 'Senha prioritária' : 'Senha';
    num.textContent = c.senha;
    tela.style.setProperty('--n', tamanhoNumero(String(c.senha).length, comGuiche));
    document.getElementById('ovGui').textContent = comGuiche ? numGuiche(c.guiche) : '';
  }
  document.getElementById('overlayChamada').classList.remove('oculto');

  // a senha fica na tela até a fala terminar: sem isso, uma voz lenta sairia
  // com a senha seguinte já no projetor
  const minimo = pausa(duracao);
  tocarSom();
  await pausa(700 + esperaBluetooth());
  if (turno !== turnoPainel) return;
  await Promise.race([falar(c), pausa(25000)]);   // nada trava a fila
  await minimo;
  if (turno !== turnoPainel) return;

  document.getElementById('overlayChamada').classList.add('oculto');
  anunciando = false;
  processarFila(); // próxima da fila, se houver — nenhuma chamada é pulada
}

/* ---- Barra de controle escondida ---- */
let timerBarra = null;
// 'pointerdown' cobre tablet e tela de toque, que não têm mouse
for (const ev of ['mousemove', 'pointerdown']) document.getElementById('telaPainel').addEventListener(ev, () => {
  const b = document.getElementById('barraPainel');
  b.classList.add('visivel');
  clearTimeout(timerBarra);
  timerBarra = setTimeout(() => b.classList.remove('visivel'), 3000);
});

function telaCheia(){
  const el = document.getElementById('telaPainel');
  if (!document.fullscreenElement) el.requestFullscreen().catch(()=>{});
  else document.exitFullscreen();
}
