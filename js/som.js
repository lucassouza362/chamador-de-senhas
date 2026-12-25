// Sons de aviso, volume e caixa Bluetooth.

/* ================================================================
   Caixa Bluetooth: mantém o canal de áudio aberto
   Sem isso, a caixa "dorme" e engole o início do anúncio.
================================================================ */
let manterAcordado = null;

function ligarKeepAlive(){
  if (localStorage.getItem('keepAlive') === '0') return;
  if (!ctxAudio) ctxAudio = new (window.AudioContext || window.webkitAudioContext)();
  if (ctxAudio.state === 'suspended') ctxAudio.resume();
  if (manterAcordado) return;
  // tom grave em volume praticamente nulo: a caixa entende que há sinal e não desliga
  const o = ctxAudio.createOscillator(), g = ctxAudio.createGain();
  o.type = 'sine'; o.frequency.value = 200;
  g.gain.value = 0.0015;                    // inaudível na prática
  o.connect(g); g.connect(ctxAudio.destination);
  o.start();
  manterAcordado = { o, g };
}
function desligarKeepAlive(){
  if (!manterAcordado) return;
  try{ manterAcordado.o.stop(); }catch(e){}
  manterAcordado = null;
}

// pequeno silêncio antes de qualquer áudio, para dar tempo de a caixa engatar
function esperaBluetooth(){
  const salvo = localStorage.getItem('atrasoBt');
  const ms = Number(salvo);
  return salvo !== null && Number.isFinite(ms) ? ms : 400;   // Number(null) seria 0
}
function pausa(ms){ return new Promise(r => setTimeout(r, ms)); }

/* ---- Sons (WebAudio, sem arquivos externos) ---- */
function tocarSom(){
  if (!ctxAudio) ctxAudio = new (window.AudioContext || window.webkitAudioContext)();
  if (ctxAudio.state === 'suspended') ctxAudio.resume();
  ligarKeepAlive();
  const tipo = document.getElementById('selSom').value;
  const espera = esperaBluetooth() / 1000;   // atraso em segundos para a caixa engatar

  // som próprio enviado pelo usuário
  if (tipo === 'proprio'){
    if (somProprio){
      setTimeout(() => {
        const a = new Audio(somProprio);
        a.volume = volumeSom();
        a.play().catch(()=>{});
      }, esperaBluetooth());
    }
    return;
  }

  const t0 = ctxAudio.currentTime + espera;
  const volGeral = volumeSom();
  // nota simples; tipoOnda muda o timbre (sine = suave, square/sawtooth = mais presente)
  const nota = (freq, ini, dur, vol = 0.35, tipoOnda = 'sine') => {
    const o = ctxAudio.createOscillator(), g = ctxAudio.createGain();
    o.type = tipoOnda; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0 + ini);
    g.gain.linearRampToValueAtTime(vol * volGeral, t0 + ini + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + ini + dur);
    o.connect(g); g.connect(ctxAudio.destination);
    o.start(t0 + ini); o.stop(t0 + ini + dur + 0.05);
  };
  // nota que desliza de uma frequência a outra (sirene, sweep)
  const desliza = (f1, f2, ini, dur, vol = 0.3, tipoOnda = 'sine') => {
    const o = ctxAudio.createOscillator(), g = ctxAudio.createGain();
    o.type = tipoOnda;
    o.frequency.setValueAtTime(f1, t0 + ini);
    o.frequency.linearRampToValueAtTime(f2, t0 + ini + dur);
    g.gain.setValueAtTime(0, t0 + ini);
    g.gain.linearRampToValueAtTime(vol * volGeral, t0 + ini + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + ini + dur);
    o.connect(g); g.connect(ctxAudio.destination);
    o.start(t0 + ini); o.stop(t0 + ini + dur + 0.05);
  };

  switch (tipo){
    case 'dingdong':                                  // campainha clássica
      nota(830, 0, 0.7); nota(660, 0.45, 0.9); break;
    case 'sino':                                      // sino puro com harmônico
      nota(1050, 0, 1.4, 0.4); nota(2100, 0, 0.5, 0.12); break;
    case 'trinado':                                   // três notas subindo
      nota(600, 0, 0.25); nota(800, 0.22, 0.25); nota(1000, 0.44, 0.5); break;
    case 'aeroporto':                                 // dois tons de aviso público
      nota(880, 0, 0.5, 0.4); nota(1174, 0.35, 0.8, 0.4); break;
    case 'supermercado':                              // "plim-plom" descendente
      nota(1046, 0, 0.45, 0.4); nota(784, 0.3, 0.45, 0.4); nota(523, 0.6, 0.9, 0.4); break;
    case 'gongo':                                     // grave e longo, corta ruído
      nota(196, 0, 2.2, 0.5); nota(294, 0, 1.6, 0.25); nota(440, 0, 0.9, 0.12); break;
    case 'xilofone':                                  // quatro notas rápidas e claras
      nota(1046, 0, 0.3, 0.3, 'triangle'); nota(1318, 0.12, 0.3, 0.3, 'triangle');
      nota(1568, 0.24, 0.3, 0.3, 'triangle'); nota(2093, 0.36, 0.6, 0.3, 'triangle'); break;
    case 'bipe':                                      // eletrônico, bem audível
      nota(1200, 0, 0.12, 0.3, 'square'); nota(1200, 0.2, 0.12, 0.3, 'square');
      nota(1200, 0.4, 0.2, 0.3, 'square'); break;
    case 'sirene':                                    // chama muita atenção
      desliza(600, 1200, 0, 0.4, 0.28, 'triangle');
      desliza(1200, 600, 0.4, 0.4, 0.28, 'triangle'); break;
    case 'harpa':                                     // arpejo suave
      [523, 659, 784, 1046, 1318].forEach((f, i) =>
        nota(f, i * 0.09, 1.2 - i * 0.1, 0.22, 'triangle')); break;
    default:
      nota(830, 0, 0.7); nota(660, 0.45, 0.9);
  }
}

function volumeSom(){
  const v = Number(localStorage.getItem('volumeSom'));
  return Number.isFinite(v) && v > 0 ? v / 100 : 1;
}

/* ---- Som personalizado enviado pelo usuário ---- */
let somProprio = null;

async function salvarSomProprio(dados){
  try{
    const db = await abrirBanco();
    await new Promise((res, rej) => {
      const tx = db.transaction('cfg', 'readwrite');
      tx.objectStore('cfg').put(dados, 'somProprio');
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  }catch(e){}
}
async function carregarSomProprio(){
  try{
    const db = await abrirBanco();
    somProprio = await new Promise((res, rej) => {
      const tx = db.transaction('cfg', 'readonly');
      const rq = tx.objectStore('cfg').get('somProprio');
      rq.onsuccess = () => res(rq.result || null);
      rq.onerror = () => rej(rq.error);
    });
  }catch(e){ somProprio = null; }
  const inf = document.getElementById('infoSom');
  if (inf) inf.textContent = somProprio ? 'arquivo salvo ✓' : 'nenhum arquivo';
}

document.getElementById('arqSom').addEventListener('change', async ev => {
  const f = ev.target.files[0];
  if (!f) return;
  if (f.size > 3 * 1024 * 1024){
    alert('Escolha um arquivo de até 3 MB (som curto, de 2 a 4 segundos).');
    ev.target.value = ''; return;
  }
  document.getElementById('infoSom').textContent = 'carregando…';
  somProprio = await new Promise(res => {
    const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f);
  });
  await salvarSomProprio(somProprio);
  document.getElementById('infoSom').textContent = 'arquivo salvo ✓';
  document.getElementById('selSom').value = 'proprio';
  localStorage.setItem('somPainel', 'proprio');
  tocarSom();                        // toca na hora para conferir
  ev.target.value = '';
});

function mostrarLinhaSomProprio(){
  document.getElementById('linhaSomProprio').style.display =
    document.getElementById('selSom').value === 'proprio' ? 'flex' : 'none';
}

/* ---- Ajustes para caixa Bluetooth ---- */
document.getElementById('chkKeep').addEventListener('change', ev => {
  localStorage.setItem('keepAlive', ev.target.checked ? '1' : '0');
  if (ev.target.checked) ligarKeepAlive(); else desligarKeepAlive();
});
document.getElementById('rngBt').addEventListener('input', ev => {
  localStorage.setItem('atrasoBt', ev.target.value);
  document.getElementById('valBt').textContent = ev.target.value + 'ms';
});

// reproduz exatamente o que acontece numa chamada real
function testarBluetooth(){
  tocarSom();
  setTimeout(() => dizer(['Senha prioritária 42.', 'Guichê 3.']), 700 + esperaBluetooth());
}
