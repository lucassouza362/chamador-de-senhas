// Voz da internet, com queda para a voz do computador.

function vozEscolhida(){
  const nome = document.getElementById('selVoz').value;
  const vozes = speechSynthesis.getVoices();
  if (nome){
    const v = vozes.find(x => x.name === nome);
    if (v) return v;
  }
  return vozes.find(v => v.lang && v.lang.startsWith('pt')) || null;
}

function montarVozes(){
  const sel = document.getElementById('selVoz');
  const salva = localStorage.getItem('vozPainel') || '';
  const vozes = speechSynthesis.getVoices();
  const pt = vozes.filter(v => v.lang && v.lang.toLowerCase().startsWith('pt'));
  const todas = document.getElementById('chkTodasVozes') && document.getElementById('chkTodasVozes').checked;
  const lista = todas ? [...pt, ...vozes.filter(v => !pt.includes(v))] : pt;

  const opcao = v => `<option value="${v.name.replace(/"/g,'&quot;')}">${v.name} (${v.lang})</option>`;
  sel.innerHTML = '<option value="">Voz automática (pt)</option>' +
    (pt.length ? `<optgroup label="Português (${pt.length})">${pt.map(opcao).join('')}</optgroup>` : '') +
    (todas && lista.length > pt.length
      ? `<optgroup label="Outros idiomas">${lista.slice(pt.length).map(opcao).join('')}</optgroup>` : '');

  if (salva && [...sel.querySelectorAll('option')].some(o => o.value === salva)) sel.value = salva;
  const inf = document.getElementById('infoVozes');
  if (inf) inf.textContent = pt.length
    ? `${pt.length} voz(es) em português neste computador`
    : 'Nenhuma voz em português encontrada — marque "outros idiomas".';
}
if ('speechSynthesis' in window){
  montarVozes();
  speechSynthesis.onvoiceschanged = montarVozes;  // as vozes carregam com atraso
  document.getElementById('selVoz').addEventListener('change', ev => {
    localStorage.setItem('vozPainel', ev.target.value);
  });
}

function velocidadeVoz(){
  const v = Number(localStorage.getItem('velVoz'));
  return Number.isFinite(v) && v > 0 ? v / 100 : 0.95;
}
function tomVoz(){
  const v = Number(localStorage.getItem('tomVoz'));
  return Number.isFinite(v) && v > 0 ? v / 100 : 1;
}

async function testarVoz(){
  const st = document.getElementById('statusVoz');
  if (vozInternetAtiva()){
    const nome = document.getElementById('selVozNet').selectedOptions[0];
    st.textContent = 'gerando áudio…'; st.style.color = 'var(--suave)';
    try{
      await falarPelaInternet(['Senha prioritária 42.', 'Guichê 3.']);
      st.textContent = `✓ ${nome ? nome.textContent : 'voz'} funcionando`;
      st.style.color = 'var(--verde)';
      return;
    }catch(e){
      st.textContent = `a voz "${nome ? nome.textContent : ''}" não respondeu — escolha outra. ` +
                       'Por ora será usada a voz do computador.';
      st.style.color = 'var(--ambar)';
    }
  } else st.textContent = '';
  falarPeloNavegador('Senha prioritária 42. Guichê 3.');
}

/* ================================================================
   VOZ: internet (alta qualidade) com queda para a do navegador
================================================================ */
const vozInternetAtiva = () => localStorage.getItem('fonteVoz') !== 'navegador';
const vozInternetId    = () => localStorage.getItem('vozInternet') || 'francisca';

// cada frase gerada fica guardada; a mesma senha nunca é baixada duas vezes
const cacheVoz = new Map();

function urlVoz(texto){
  const vel = Math.round((velocidadeVoz() - 1) * 100);   // 0,95 → -5%
  const tom = Math.round((tomVoz() - 1) * 50);           // 1,10 → +5Hz
  return `/api/voz?texto=${encodeURIComponent(texto)}&voz=${vozInternetId()}` +
         `&vel=${vel}&tom=${tom}`;
}

// baixa um trecho, ou reaproveita o que já foi baixado; desiste depois do limite
// novo = true gera de novo, sem usar nada guardado: é o que prova que o serviço está de pé
async function baixarVoz(texto, limite, novo){
  const chave = texto + '|' + vozInternetId() + '|' + velocidadeVoz() + '|' + tomVoz();
  if (!novo && cacheVoz.has(chave)) return cacheVoz.get(chave);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), limite);
  try{
    const r = await fetch(urlVoz(texto) + (novo ? '&novo=' + Date.now() : ''), { signal: ctrl.signal });
    if (!r.ok){
      let det = 'serviço indisponível';
      try{ const j = await r.json(); if (j.erro) det = j.erro; }catch(e2){}
      throw new Error(det);
    }
    const blob = await r.blob();
    if (!blob.size) throw new Error('áudio vazio');
    if (cacheVoz.size > 300) cacheVoz.clear();
    const url = URL.createObjectURL(blob);
    cacheVoz.set(chave, url);
    return url;
  }catch(e){
    throw ctrl.signal.aborted ? new Error('o serviço demorou demais para responder') : e;
  }finally{ clearTimeout(timer); }
}

// interrompe a fala em curso (a conferência para quando chega uma senha de verdade)
let turnoFala = 0, audioVoz = null;
function calarVoz(){
  turnoFala++;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  if (audioVoz){ audioVoz.pause(); audioVoz.onerror(); }
}

async function falarPelaInternet(partes, limite = 20000){
  const turno = turnoFala;
  const lista = Array.isArray(partes) ? partes : [partes];
  // baixa (ou reaproveita) cada trecho antes de tocar, para não haver corte no meio
  const urls = await Promise.all(lista.map(t => baixarVoz(t, limite)));
  // toca em sequência: "Senha 42." → "Guichê 3."
  ligarKeepAlive();                 // garante o canal aberto
  for (let i = 0; i < urls.length; i++){
    if (i === 0) await pausa(esperaBluetooth());   // deixa a caixa engatar antes da 1ª palavra
    if (turno !== turnoFala) return;
    await new Promise((resolve, reject) => {
      const a = audioVoz = new Audio(urls[i]);
      a.volume = volumeSom();
      a.onended = resolve;
      a.onerror = () => reject(new Error('falha ao tocar'));
      a.play().catch(reject);
    }).finally(() => { audioVoz = null; });
  }
}

// termina quando a fala acaba; o prazo cobre navegadores que não avisam o fim
async function falarPeloNavegador(partes){
  if (!('speechSynthesis' in window)) return;
  const texto = Array.isArray(partes) ? partes.join(' ') : partes;
  const turno = turnoFala;
  ligarKeepAlive();
  await pausa(esperaBluetooth());
  if (turno !== turnoFala) return;
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = 'pt-BR'; u.rate = velocidadeVoz(); u.pitch = tomVoz(); u.volume = volumeSom();
  const voz = vozEscolhida();
  if (voz) u.voice = voz;
  const fim = new Promise(res => { u.onend = u.onerror = res; });
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  await Promise.race([fim, pausa(2000 + texto.length * 90)]);
}

const LIMITE_VOZ = 6000;   // num anúncio, passou disso sai com a voz do computador
async function dizer(partes){
  if (vozInternetAtiva()){
    try{
      // num anúncio não dá para esperar muito; menos ainda se o serviço já vinha falhando
      await falarPelaInternet(partes, estadoVoz.fonte === 'reserva' ? 2500 : LIMITE_VOZ);
      if (estadoVoz.fonte !== 'ok') marcarFonteVoz('ok');   // voltou sozinha
      return;
    }catch(e){
      if (e.name === 'NotAllowedError') return;             // som bloqueado: o painel já avisa
      marcarFonteVoz('reserva', String(e.message || e));    // caiu para a voz local
      agendarReconexao();
    }
  }
  await falarPeloNavegador(partes);
}

/* Enquanto estiver fora do ar, tenta reconectar em segundo plano a cada minuto */
let timerReconexao = null;
function agendarReconexao(){
  const auto = localStorage.getItem('autoReconVoz') !== '0';
  if (!auto || timerReconexao || !vozInternetAtiva()) return;
  timerReconexao = setInterval(async () => {
    if (!vozInternetAtiva() || estadoVoz.fonte === 'ok'){
      clearInterval(timerReconexao); timerReconexao = null; return;
    }
    try{
      const r = await fetch('/api/voz?listar&recarregar');
      const d = await r.json();
      if (r.ok && d.fonte !== 'reserva'){
        cacheVoz.clear();
        marcarFonteVoz('ok');
        clearInterval(timerReconexao); timerReconexao = null;
      }
    }catch(e){ /* segue tentando */ }
  }, 60000);
}

/* Estado da voz, compartilhado entre o painel e as configurações */
const estadoVoz = { fonte: null, erro: null, desde: null, falhas: 0, versao: null };

function marcarFonteVoz(estado, detalhe){
  if (estado === 'reserva' && estadoVoz.fonte !== 'reserva'){
    estadoVoz.desde = Date.now();
    estadoVoz.falhas++;
  }
  if (estado === 'ok') estadoVoz.falhas = 0;
  estadoVoz.fonte = estado || null;
  estadoVoz.erro = detalhe || null;
  pintarStatusVoz();
}

function pintarStatusVoz(){
  // texto detalhado na tela de configurações
  const el = document.getElementById('statusVoz');
  if (el){
    if (estadoVoz.fonte === 'reserva'){
      const h = estadoVoz.desde
        ? new Date(estadoVoz.desde).toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'})
        : '';
      el.innerHTML = `<b>Voz da internet fora do ar</b>${h ? ` desde ${h}` : ''} — ` +
        'o anúncio está saindo com a voz do computador, que ignora a escolha acima.' +
        (estadoVoz.erro ? `<br><span style="opacity:.75">Motivo: ${estadoVoz.erro}</span>` : '') +
        (estadoVoz.versao ? `<br><span style="opacity:.6">serviço de voz v${estadoVoz.versao}</span>` : '');
      el.style.color = 'var(--ambar)';
    } else if (estadoVoz.fonte === 'ok'){
      el.textContent = '✓ voz da internet funcionando';
      el.style.color = 'var(--verde)';
    } else if (estadoVoz.fonte === 'navegador'){
      el.textContent = 'Usando a voz do computador (escolha sua).';
      el.style.color = 'var(--suave)';
    }
  }
  // aviso discreto no projetor, só quando há problema
  const badge = document.getElementById('avisoVozPainel');
  if (badge) badge.classList.toggle('oculto', estadoVoz.fonte !== 'reserva' || !vozInternetAtiva());
}

/* Tenta restabelecer a voz da internet: recarrega a lista e faz um teste real */
async function reconectarVoz(silencioso){
  const st = document.getElementById('statusVoz');
  const btn = document.getElementById('btnReconectar');
  if (btn){ btn.disabled = true; btn.textContent = 'Reconectando…'; }
  if (st && !silencioso){ st.textContent = 'reconectando ao serviço de voz…'; st.style.color = 'var(--suave)'; }

  cacheVoz.clear();                                   // descarta áudios gerados na queda
  let voltou = false, motivo = null;
  try{
    const r = await fetch('/api/voz?listar&recarregar' + (localStorage.getItem('vozMulti') === '1' ? '&multi' : ''));
    const d = await r.json();
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (d.fonte === 'reserva') throw new Error(d.erro || 'serviço não respondeu');

    // remonta o seletor com a lista nova e confirma gerando um áudio de verdade
    document.getElementById('selVozNet').innerHTML = '';
    await montarVozesInternet(true);
    await falarPelaInternet(['Voz reconectada.']);
    voltou = true;
  }catch(e){ motivo = String(e.message || e); }

  if (btn){ btn.disabled = false; btn.textContent = 'Reconectar voz'; }
  marcarFonteVoz(voltou ? 'ok' : 'reserva', motivo);
  return voltou;
}

// devolve a promessa da fala, para a fila de anúncios saber quando ela terminou
async function falar(c){
  if (!document.getElementById('chkVoz').checked) return;
  if (c.intervalo){
    await dizer(`Atenção: senhas ${c.de} a ${c.ate}. ${c.msg || 'Dirijam-se à sala de atendimento.'}`);
    return;
  }
  const pri = c.tipo === 'prioridade';
  // duas partes: cada trecho fica em cache separado e serve para qualquer combinação
  const partes = [`Senha ${pri ? 'prioritária ' : ''}${c.senha}.`];
  if (temGuiche(c.guiche)) partes.push(`Guichê ${numGuiche(c.guiche)}.`);   // sem guichê: fala só o número
  await dizer(partes);
}

/* Baixa antecipadamente os áudios das próximas senhas, para o anúncio sair sem espera */
let preparandoVozes = false, prepararSoApos = 0;
async function prepararVozes(estado){
  if (!vozInternetAtiva() || !estado || !estado.limites) return;
  // o painel chama isto a cada ciclo: uma rodada por vez, e uma pausa se o serviço falhar
  if (preparandoVozes || Date.now() < prepararSoApos) return;
  const L = estado.limites;
  const alvos = [];
  // as próximas cinco de cada fila
  for (let i = 1; i <= 5; i++){
    const p = estado.prioridade + i;
    if (estado.config.prioridadeAtiva && p <= L.maxPrioridade) alvos.push(`Senha prioritária ${p}.`);
    const c = estado.comum + i;
    if (c <= L.maxComum) alvos.push(`Senha ${c}.`);
  }
  // os guichês são poucos e servem para qualquer senha: valem o pré-carregamento
  for (let g = 1; g <= 20; g++) alvos.push(`Guichê ${g}.`);

  preparandoVozes = true;
  try{
    for (const t of alvos) await baixarVoz(t, 20000);
  }catch(e){ prepararSoApos = Date.now() + 60000; }
  finally{ preparandoVozes = false; }
}

/* ---- Escolha da fonte de voz ---- */
// reserva mínima, usada só se o servidor não responder
const VOZES_RESERVA = [
  { id:'francisca', nome:'Francisca', regiao:'Brasil', feminina:true },
  { id:'antonio',   nome:'Antonio',   regiao:'Brasil', feminina:false },
];

async function montarVozesInternet(forcar){
  const sel = document.getElementById('selVozNet');
  const st = document.getElementById('statusVoz');
  if (sel.options.length && !forcar) return;

  const multi = localStorage.getItem('vozMulti') === '1';
  document.getElementById('chkMulti').checked = multi;

  if (st){ st.textContent = 'consultando vozes disponíveis…'; st.style.color = 'var(--suave)'; }
  let vozes = VOZES_RESERVA, doServico = false, motivo = null;
  try{
    const r = await fetch('/api/voz?listar' + (multi ? '&multi' : '') + (forcar ? '&recarregar' : ''));
    if (r.ok){
      const d = await r.json();
      if (d.vozes && d.vozes.length){
        vozes = d.vozes;
        doServico = d.fonte !== 'reserva';      // reserva = o serviço não respondeu
        motivo = d.erro || null;
        estadoVoz.versao = d.versao || null;
      }
    } else motivo = 'HTTP ' + r.status;
  }catch(e){ motivo = String(e.message || e); }

  // português primeiro; depois as multilíngues, agrupadas por país
  const grupo = v => v.portugues === false
    ? `Multilíngue · ${v.regiao}`
    : `${v.regiao || 'Brasil'} · ${v.feminina === false ? 'masculinas' : 'femininas'}`;
  const grupos = [...new Set(vozes.map(grupo))]
    .sort((a, b) => (a.startsWith('Multilíngue') - b.startsWith('Multilíngue')) || a.localeCompare(b));

  sel.innerHTML = grupos.map(g =>
    `<optgroup label="${g}">` +
    vozes.filter(v => grupo(v) === g)
      .map(v => `<option value="${v.id}">${v.nome}${v.multilingue && v.portugues ? ' (multilíngue)' : ''}</option>`)
      .join('') + '</optgroup>').join('');
  sel.value = vozInternetId();
  if (!sel.value && sel.options.length) sel.selectedIndex = 0;

  if (doServico){
    const pt = vozes.filter(v => v.portugues !== false).length;
    if (st){
      st.innerHTML = (multi
        ? `✓ ${vozes.length} vozes (${pt} em português + ${vozes.length - pt} multilíngues)`
        : `✓ ${vozes.length} vozes em português disponíveis`)
        + (estadoVoz.versao ? `<br><span style="opacity:.6">serviço de voz v${estadoVoz.versao}</span>` : '');
      st.style.color = 'var(--verde)';
    }
  } else {
    // sem lista real: o serviço está fora. Registra para o indicador e o botão de reconectar.
    marcarFonteVoz('reserva', motivo);
  }
  return doServico;
}

function recarregarVozesNet(){
  localStorage.setItem('vozMulti', document.getElementById('chkMulti').checked ? '1' : '0');
  document.getElementById('selVozNet').innerHTML = '';   // força remontar
  montarVozesInternet();
}

function aplicarFonteVoz(){
  const net = document.getElementById('fonteNet').checked;
  localStorage.setItem('fonteVoz', net ? 'internet' : 'navegador');
  document.getElementById('linhaVozNet').style.display = net ? 'flex' : 'none';
  document.getElementById('linhaVozLocal').style.display = net ? 'none' : 'flex';
  document.getElementById('chkTodasVozes').closest('.linhaCfg').style.display = net ? 'none' : 'flex';
  document.getElementById('infoVozes').style.display = net ? 'none' : 'block';
  // o botão de reconectar só faz sentido com a voz da internet
  document.getElementById('btnReconectar').closest('.linhaCfg').style.display = net ? 'flex' : 'none';
  if (net){ marcarFonteVoz(estadoVoz.fonte === 'reserva' ? 'reserva' : null, estadoVoz.erro); montarVozesInternet(); }
  else marcarFonteVoz('navegador');
}
document.getElementById('fonteNet').addEventListener('change', aplicarFonteVoz);
document.getElementById('fonteLocal').addEventListener('change', aplicarFonteVoz);
document.getElementById('chkAutoRecon').addEventListener('change', ev => {
  localStorage.setItem('autoReconVoz', ev.target.checked ? '1' : '0');
  if (ev.target.checked && estadoVoz.fonte === 'reserva') agendarReconexao();
});
document.getElementById('selVozNet').addEventListener('change', ev => {
  localStorage.setItem('vozInternet', ev.target.value);
  cacheVoz.clear();          // voz nova: recomeça o cache
  testarVoz();
});
