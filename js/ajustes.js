// Tela "Som, voz e slides": preferências deste computador.

async function abrirConfig(){
  // reflete o que já está salvo neste computador
  const somSalvo = localStorage.getItem('somPainel');
  if (somSalvo) document.getElementById('selSom').value = somSalvo;
  const intSalvo = localStorage.getItem('intervaloSlides');
  if (intSalvo) document.getElementById('selIntervalo').value = intSalvo;
  document.getElementById('chkAuto').checked = localStorage.getItem('slidesAuto') === '1';
  document.getElementById('chkVoz').checked = localStorage.getItem('vozAtiva') !== '0';

  // volume, velocidade e tom
  const vol = Number(localStorage.getItem('volumeSom')) || 100;
  document.getElementById('rngVol').value = vol;
  document.getElementById('valVol').textContent = vol + '%';
  const vel = Number(localStorage.getItem('velVoz')) || 95;
  document.getElementById('rngVel').value = vel;
  document.getElementById('valVel').textContent = (vel / 100).toFixed(2).replace('.', ',');
  const tom = Number(localStorage.getItem('tomVoz')) || 100;
  document.getElementById('rngTom').value = tom;
  document.getElementById('valTom').textContent = (tom / 100).toFixed(2).replace('.', ',');
  mostrarLinhaSomProprio();
  carregarSomProprio();

  // ajustes da caixa Bluetooth
  document.getElementById('chkKeep').checked = localStorage.getItem('keepAlive') !== '0';
  const bt = esperaBluetooth();
  document.getElementById('rngBt').value = bt;
  document.getElementById('valBt').textContent = bt + 'ms';

  // fonte da voz
  const usaNet = vozInternetAtiva();
  document.getElementById('fonteNet').checked = usaNet;
  document.getElementById('fonteLocal').checked = !usaNet;
  document.getElementById('chkAutoRecon').checked = localStorage.getItem('autoReconVoz') !== '0';
  aplicarFonteVoz();
  pintarStatusVoz();

  // o zoom é compartilhado: busca o valor que está valendo no projetor
  let z = zoomAtual();
  try{
    const e = await api('GET');
    if (e.config && e.config.zoom){ z = e.config.zoom; zoomRemoto = z; localStorage.setItem('zoomSlides', z); }
  }catch(err){}
  document.getElementById('rngZoom').value = z;
  document.getElementById('valZoom').textContent = z + '%';

  if (!slides.length) carregarSlidesSalvos(true);   // true = só conta, não inicia
  else atualizarRotuloSlides();
  desenharPrevia();
  montarVozes();
}

/* ---- Volume, velocidade e tom ---- */
document.getElementById('rngVol').addEventListener('input', ev => {
  localStorage.setItem('volumeSom', ev.target.value);
  document.getElementById('valVol').textContent = ev.target.value + '%';
});
document.getElementById('rngVol').addEventListener('change', () => tocarSom());

document.getElementById('rngVel').addEventListener('input', ev => {
  localStorage.setItem('velVoz', ev.target.value);
  document.getElementById('valVel').textContent = (ev.target.value / 100).toFixed(2).replace('.', ',');
});
document.getElementById('rngVel').addEventListener('change', () => testarVoz());

document.getElementById('rngTom').addEventListener('input', ev => {
  localStorage.setItem('tomVoz', ev.target.value);
  document.getElementById('valTom').textContent = (ev.target.value / 100).toFixed(2).replace('.', ',');
});
document.getElementById('rngTom').addEventListener('change', () => testarVoz());

/* ---- Preferências do painel gravadas neste computador ---- */
document.getElementById('chkAuto').addEventListener('change', ev => {
  localStorage.setItem('slidesAuto', ev.target.checked ? '1' : '0');
});
document.getElementById('selIntervalo').addEventListener('change', ev => {
  localStorage.setItem('intervaloSlides', ev.target.value);
  if (slidesAtivos){ alternarSlides(); alternarSlides(); }  // reinicia com o novo tempo
});
document.getElementById('selSom').addEventListener('change', ev => {
  localStorage.setItem('somPainel', ev.target.value);
  mostrarLinhaSomProprio();
  tocarSom();                        // ouve a mudança na hora
});
document.getElementById('chkVoz').addEventListener('change', ev => {
  localStorage.setItem('vozAtiva', ev.target.checked ? '1' : '0');
});
const rngZoom = document.getElementById('rngZoom');
// arrastar: resposta imediata na prévia deste aparelho
rngZoom.addEventListener('input', ev => {
  localStorage.setItem('zoomSlides', ev.target.value);
  document.getElementById('valZoom').textContent = ev.target.value + '%';
  aplicarZoom();
});
// soltar: manda para o servidor e o projetor obedece em poucos segundos
rngZoom.addEventListener('change', async ev => {
  const z = Number(ev.target.value);
  const st = document.getElementById('statusZoom');
  st.textContent = 'enviando…';
  try{
    const r = await api('POST', { acao: 'config', zoom: z });
    if (r.ok){ zoomRemoto = z; st.textContent = 'aplicado no projetor ✓'; }
    else st.textContent = r.erro || 'não foi possível aplicar';
  }catch(err){ st.textContent = 'sem conexão — vale só neste aparelho'; }
  setTimeout(() => { st.textContent = ''; }, 4000);
});
