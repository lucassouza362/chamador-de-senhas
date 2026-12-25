// Slides do projetor: imagens, PDF e zoom.

/* ---- Slides: imagens e PDF ---- */
/* ---- Armazenamento dos slides (IndexedDB: aguenta arquivos grandes) ---- */
function abrirBanco(){
  return new Promise((res, rej) => {
    const req = indexedDB.open('chamadorSlides', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('cfg');
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
async function salvarSlides(lista){
  try{
    const db = await abrirBanco();
    await new Promise((res, rej) => {
      const tx = db.transaction('cfg', 'readwrite');
      tx.objectStore('cfg').put(lista, 'slides');
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  }catch(e){ /* sem espaço ou modo privado: segue sem persistir */ }
}
async function lerSlidesSalvos(){
  const db = await abrirBanco();
  return new Promise((res, rej) => {
    const rq = db.transaction('cfg', 'readonly').objectStore('cfg').get('slides');
    rq.onsuccess = () => res(rq.result || []);
    rq.onerror = () => rej(rq.error);
  });
}
async function carregarSlidesSalvos(apenasContar){
  try{
    const lista = await lerSlidesSalvos();
    if (lista.length){
      slides = lista; idxSlide = 0;
      atualizarRotuloSlides();
      if (!apenasContar && localStorage.getItem('slidesAuto') === '1') alternarSlides();
    } else atualizarRotuloSlides();
  }catch(e){}
}
function atualizarRotuloSlides(){
  const b = document.getElementById('btnSlides');
  if (b && !slidesAtivos) b.textContent = slides.length ? `Iniciar slides (${slides.length})` : 'Iniciar slides';
  const inf = document.getElementById('infoSlidesSalvos');
  if (inf) inf.textContent = slides.length ? `${slides.length} slides salvos` : 'nenhum slide salvo';
  desenharPrevia();   // mantém a prévia do zoom em dia
}
async function limparSlides(){
  if (!confirm('Remover os slides salvos deste computador?')) return;
  slides = []; idxSlide = 0;
  if (slidesAtivos) alternarSlides();
  await salvarSlides([]);
  localStorage.removeItem('slidesAuto');
  document.getElementById('chkAuto').checked = false;
  atualizarRotuloSlides();
  pintarOcioso();
}

// só o projetor usa PDF: o leitor é baixado na hora em que um arquivo é escolhido
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let leitorPdf = null;
function carregarLeitorPdf(){
  leitorPdf ??= new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = PDFJS + 'pdf.min.js';
    s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(); };
    s.onerror = () => { s.remove(); leitorPdf = null; erro(new Error('leitor de PDF')); };   // falha não fica guardada
    document.head.appendChild(s);
  });
  return leitorPdf;
}

document.getElementById('arqSlides').addEventListener('change', async ev => {
  const arquivos = [...ev.target.files];
  if (arquivos.some(f => f.type === 'application/pdf')){
    try{ await carregarLeitorPdf(); }
    catch(e){
      alert('Não foi possível baixar o leitor de PDF. Confira a internet e escolha o arquivo de novo.');
      ev.target.value = '';
      return;                           // os slides que já estavam salvos continuam
    }
  }
  slides = []; idxSlide = 0;
  for (const f of arquivos){
    if (f.type === 'application/pdf'){
      try{
        const buf = await f.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
        for (let p = 1; p <= pdf.numPages; p++){
          const pag = await pdf.getPage(p);
          const vp = pag.getViewport({ scale: 1.6 });
          const cv = document.createElement('canvas');
          cv.width = vp.width; cv.height = vp.height;
          await pag.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
          slides.push(cv.toDataURL('image/jpeg', 0.85));
        }
      }catch(e){ /* PDF inválido: ignora */ }
    } else if (f.type.startsWith('image/')){
      slides.push(await new Promise(res => {
        const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f);
      }));
    }
  }
  await salvarSlides(slides);          // ficam gravados para os próximos dias
  atualizarRotuloSlides();
  ev.target.value = '';                 // permite recarregar o mesmo arquivo depois
});

function alternarSlides(){
  if (slidesAtivos){
    slidesAtivos = false; clearInterval(timerSlides);
    document.getElementById('btnSlides').textContent = 'Iniciar slides' + (slides.length ? ` (${slides.length})` : '');
    pintarOcioso();
    return;
  }
  if (!slides.length) return;
  slidesAtivos = true;
  document.getElementById('btnSlides').textContent = 'Parar slides';
  mostrarSlide();
  timerSlides = setInterval(() => { idxSlide = (idxSlide + 1) % slides.length; mostrarSlide(); },
    Number(document.getElementById('selIntervalo').value) * 1000);
}
function zoomAtual(){
  return Number(localStorage.getItem('zoomSlides')) || 100;
}
function aplicarZoom(){
  const esc = zoomAtual() / 100;
  const img = document.querySelector('#areaSlides img');
  if (img) img.style.transform = `scale(${esc})`;
  const prev = document.querySelector('#previaZoom img');
  if (prev) prev.style.transform = `scale(${esc})`;
}
function desenharPrevia(){
  const cx = document.getElementById('previaZoom');
  if (!slides.length){
    cx.innerHTML = '<span class="dica" style="padding:12px;text-align:center">Sem prévia neste aparelho —<br>' +
                   'os slides estão no computador do projetor.<br>' +
                   'Arraste o zoom e olhe direto para a tela projetada.</span>';
    return;
  }
  cx.innerHTML = `<img src="${slides[idxSlide] || slides[0]}" alt="" style="transform:scale(${zoomAtual()/100})">`;
}
async function zoomPadrao(){
  localStorage.setItem('zoomSlides', 100);
  document.getElementById('rngZoom').value = 100;
  document.getElementById('valZoom').textContent = '100%';
  aplicarZoom();
  try{ await api('POST', { acao: 'config', zoom: 100 }); zoomRemoto = 100; }catch(e){}
}

function mostrarSlide(){
  document.getElementById('areaSlides').innerHTML =
    `<img src="${slides[idxSlide]}" alt="" style="transform:scale(${zoomAtual()/100})">`;
}
