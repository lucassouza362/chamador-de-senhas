// Navegação entre telas, guichê e conversa com o servidor.

/* ================================================================
   NAVEGAÇÃO
================================================================ */
const telas = ['home','guiche','trabalho','painel','config','admin'];
let guiche = localStorage.getItem('guiche') || '';
let pinNecessario = false;
let telaAtual = 'home';

// identifica este aparelho entre os atendentes que trabalham sem guichê numerado
let aparelho = localStorage.getItem('aparelho');
if (!aparelho){
  aparelho = Math.random().toString(36).slice(2, 12);
  localStorage.setItem('aparelho', aparelho);
}

function irPara(t){
  if (t === 'atendente') t = 'trabalho';   // links antigos: hoje é uma tela só
  if (t === 'trabalho' && !guiche){
    // troca o endereço em vez de empilhar: senão o botão voltar cairia aqui de novo
    history.replaceState(null, '', '#guiche');
    t = 'guiche';
  }
  telaAtual = t;
  fecharFolha();
  fecharConferencia();
  clearInterval(pollAtend); pollAtend = null;
  telas.forEach(x => document.getElementById('tela' + x[0].toUpperCase() + x.slice(1)).classList.add('oculto'));
  document.getElementById('tela' + t[0].toUpperCase() + t.slice(1)).classList.remove('oculto');
  if (telaDoEndereco() !== t) location.hash = t === 'home' ? '' : t;
  if (t === 'trabalho') iniciarTrabalho();
  if (t === 'painel') iniciarPainel();
  // ao ir para configurações o painel continua rodando por trás (não perde as chamadas)
  else if (t !== 'config') pararPainel();
  if (t === 'config') abrirConfig();
  if (t === 'admin') atualizarAdmin();
}

// o botão voltar do celular muda só o endereço: a tela precisa acompanhar
const telaDoEndereco = () => location.hash.replace('#', '') || 'home';
window.addEventListener('hashchange', () => {
  const t = telaDoEndereco();
  if (t !== telaAtual && telas.includes(t)) irPara(t);
});

// valor reservado para atendimento que não é feito em guichê numerado
const SEM_GUICHE = 'sem';
let trocandoGuiche = false;   // veio de um atendimento em curso: Voltar retorna a ele
// só um número conta como guichê: 'sem', '', '?', '-' e afins viram "sem guichê"
const numGuiche = g => String(g ?? '').trim();
const temGuiche = g => /^\d+$/.test(numGuiche(g));

(function montarGuiches(){
  const g = document.getElementById('gradeGuiches');
  const escolher = valor => {
    guiche = String(valor);
    localStorage.setItem('guiche', guiche);
    trocandoGuiche = false;
    pintarSenhaBarra(null);              // a senha mostrada era do guichê anterior
    irPara('trabalho');
  };
  for (let i = 1; i <= 20; i++){
    const b = document.createElement('button');
    b.textContent = i;
    b.onclick = () => escolher(i);
    g.appendChild(b);
  }
  const b = document.createElement('button');
  b.textContent = 'Atender sem guichê';
  b.id = 'btnSemGuiche'; b.className = 'vazado';
  b.onclick = () => escolher(SEM_GUICHE);
  g.appendChild(b);
})();

// pelo início, o atendente sempre confirma o guichê: o aparelho pode ter mudado de mesa
function comecarAtendimento(){ trocandoGuiche = false; irPara('guiche'); }
function trocarGuiche(){ trocandoGuiche = true; irPara('guiche'); }
function voltarDoGuiche(){ irPara(trocandoGuiche ? 'trabalho' : 'home'); }

/* ================================================================
   API
================================================================ */
async function api(metodo, corpo){
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 8000);   // não trava esperando rede morta
  try{
    const r = await fetch('/api/estado', {
      method: metodo,
      headers: { 'Content-Type': 'application/json' },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: ctrl.signal,
    });
    // erro do servidor é tratado como falha de conexão: nada foi confirmado
    if (r.status >= 500) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(timeout); }
}

/* ---- Plano B: estado guardado no próprio navegador ---- */
function guardarLocal(chamada){
  if (!chamada) return;
  try{
    const prev = JSON.parse(localStorage.getItem('ultimasChamadas') || '[]');
    prev.unshift(chamada);
    localStorage.setItem('ultimasChamadas', JSON.stringify(prev.slice(0, 30)));
  }catch(e){}
}
function lerLocal(){
  try{ return JSON.parse(localStorage.getItem('ultimasChamadas') || '[]'); }catch(e){ return []; }
}

let online = true;
function marcarConexao(ok){
  if (ok === online) return;
  online = ok;
  document.querySelectorAll('.avisoOffline').forEach(el => el.classList.toggle('oculto', ok));
}
