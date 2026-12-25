// Tela de atendimento: site aberto e barra de chamada.

/* ================================================================
   MODO ATENDIMENTO — formulário embutido + barra de chamada fixa
   Picture-in-Picture com botões não existe em navegador de celular,
   então o caminho é o inverso: o formulário vem para dentro daqui.
================================================================ */
// Os sites são cadastrados em Preparar a missão e chegam junto com o estado.
let sites = null;            // null = o servidor ainda não respondeu
let siteAberto = null;       // site carregado no iframe
let escolhendo = false;      // o atendente pediu para trocar
// 'nenhum' é como a versão anterior guardava a preferência por só chamar
let semSite = localStorage.getItem('semFormulario') === '1' || localStorage.getItem('siteAtendimento') === 'nenhum';
localStorage.removeItem('urlFormulario');   // versão antiga: endereço digitado no aparelho

function iniciarTrabalho(){
  document.getElementById('rotGuiche').textContent = temGuiche(guiche) ? 'Guichê ' + guiche : 'Sem guichê';
  recolherBarra(localStorage.getItem('barraRecolhida') === '1');
  avisar('');
  pintarTrabalho();
  // mantém a barra em dia com a fila, como na tela de atendente
  atualizarAtendente();
  clearInterval(pollAtend);
  // com o celular bloqueado ou em outra aba não há o que atualizar
  pollAtend = setInterval(() => { if (!document.hidden) atualizarAtendente(); }, 4000);
}

function receberSites(lista){
  if (!Array.isArray(lista)) return;        // API de uma versão anterior
  const mudou = JSON.stringify(lista) !== JSON.stringify(sites);
  sites = lista;
  if (!mudou) return;                       // não redesenha botões enquanto alguém toca neles
  localStorage.setItem('sitesAtendimento', JSON.stringify(lista));
  pintarTrabalho();
}

// sem conexão: vale a última lista que este aparelho recebeu
function sitesSemConexao(){
  if (sites) return;
  try{ sites = JSON.parse(localStorage.getItem('sitesAtendimento')); }catch(e){}
  pintarTrabalho();
}

/* Um site já aberto só muda por ação do atendente: mexer na lista durante o
   atendimento não pode apagar o que ele está preenchendo. */
function pintarTrabalho(){
  const visivel = !document.getElementById('telaTrabalho').classList.contains('oculto');
  if (visivel && !siteAberto && !escolhendo && !semSite && sites){
    const ultimo = localStorage.getItem('siteAtendimento');
    const s = sites.find(x => x.url === ultimo) || (sites.length === 1 ? sites[0] : null);
    if (s) return abrirSite(s);
  }
  // lista vazia não prende ninguém: a tela vira só a chamada de senhas
  const nadaCadastrado = Boolean(sites) && !sites.length && !siteAberto;
  const soChamar = !escolhendo && (semSite || nadaCadastrado);
  const mostra = (id, sim) => document.getElementById(id).classList.toggle('oculto', !sim);
  mostra('alternaForm', !nadaCadastrado);       // sem site cadastrado não há o que alternar
  document.getElementById('btnComForm').setAttribute('aria-pressed', !soChamar);
  document.getElementById('btnSemForm').setAttribute('aria-pressed', soChamar);
  mostra('soChamar', soChamar);
  mostra('escolhaSite', !soChamar && (escolhendo || !siteAberto));
  mostra('btnVoltarSite', escolhendo && (siteAberto || semSite));
  mostra('btnRecarregarForm', siteAberto && !semSite);
  // só oferece a troca se houver para onde trocar
  mostra('btnTrocarSite', siteAberto || (sites || []).length);
  // o site aberto continua carregado por trás: o aviso dele não cabe aqui
  if (soChamar || escolhendo) mostra('avisoFrame', false);

  document.getElementById('nomeSite').textContent =
    soChamar ? 'Chamar senhas' : siteAberto ? siteAberto.nome : 'Atendimento';
  document.getElementById('dicaSo').textContent = nadaCadastrado
    ? 'Nenhum site cadastrado. Quem coordena pode incluir em Preparar a missão.' : '';
  document.getElementById('dicaSites').textContent =
    !sites ? (online ? 'Carregando…' : 'Sem conexão. A lista aparece quando a internet voltar.')
    : siteAberto ? `Abrir outro site apaga o que não foi enviado em "${siteAberto.nome}".`
    : 'Ele abre junto com os botões de chamar.';

  const alvo = document.getElementById('listaSites');
  alvo.textContent = '';
  for (const s of sites || []){
    const b = document.createElement('button');
    b.textContent = s.nome;
    b.classList.toggle('atual', Boolean(siteAberto) && siteAberto.url === s.url);
    b.onclick = () => abrirSite(s);
    alvo.appendChild(b);
  }
}

function abrirSite(s){
  escolhendo = false;
  semSite = false;
  localStorage.removeItem('semFormulario');
  localStorage.setItem('siteAtendimento', s.url);
  if (!siteAberto || siteAberto.url !== s.url){     // tocar no site já aberto só volta a ele
    siteAberto = s;
    document.getElementById('frameForm').src = s.url;
    vigiarFrame();
  }
  pintarTrabalho();
}

function mostrarEscolha(sim){
  escolhendo = sim;
  pintarTrabalho();
}

// volta ao site que estava aberto; se não houver, ao último usado neste aparelho ou à escolha
function comFormulario(){
  escolhendo = false;
  semSite = false;
  localStorage.removeItem('semFormulario');
  pintarTrabalho();
}

// não descarrega o site aberto: voltar a ele traz o que já estava preenchido
function soChamarSenhas(){
  escolhendo = false;
  semSite = true;
  localStorage.setItem('semFormulario', '1');     // o último site continua guardado à parte
  pintarTrabalho();
}

function recarregarFormulario(){
  if (!siteAberto) return;
  if (!confirm('Recarregar apaga o que foi preenchido e não enviado. Continuar?')) return;
  fecharFolha();
  // se o site saiu da lista, recarregar leva à escolha em vez de reabri-lo
  if (sites && !sites.some(x => x.url === siteAberto.url)) return mostrarEscolha(true);
  const frame = document.getElementById('frameForm');
  const url = siteAberto.url;
  frame.src = 'about:blank';
  setTimeout(() => { frame.src = url; vigiarFrame(); }, 50);   // volta ao formulário em branco
}

/* Sites que recusam ser embutidos ficam em branco e não avisam.
   Depois de alguns segundos, oferecemos ajuda em vez de deixar a tela vazia. */
let timerFrame = null, timerFrameFim = null;
function vigiarFrame(){
  clearTimeout(timerFrame); clearTimeout(timerFrameFim);
  const aviso = document.getElementById('avisoFrame');
  aviso.classList.add('oculto');
  // não há como saber de fora se o site recusou ser embutido; então o aviso
  // aparece discreto por alguns segundos e some sozinho se estiver tudo bem
  timerFrame = setTimeout(() => {
    if (semSite || escolhendo) return;
    aviso.classList.remove('oculto');
    timerFrameFim = setTimeout(() => aviso.classList.add('oculto'), 9000);
  }, 3500);
}

function ajudaFrame(){
  if (!siteAberto) return;
  if (confirm(
    'Se a página ficou em branco, esse site provavelmente não permite ser aberto dentro de outra página.\n\n' +
    'Você pode abri-lo em outra aba e usar a tela dividida do celular.\n\n' +
    'Abrir em uma nova aba agora?')) window.open(siteAberto.url, '_blank', 'noopener');
}

/* Barra recolhida vira bolha, para não atrapalhar campos no rodapé do formulário */
function recolherBarra(recolher){
  document.getElementById('barraChamada').classList.toggle('oculto', recolher);
  document.getElementById('bolhaChamada').classList.toggle('oculto', !recolher);
  localStorage.setItem('barraRecolhida', recolher ? '1' : '0');
}

/* Mostra a última senha deste guichê na barra, na bolha e na tela sem site */
function pintarSenhaBarra(c){
  const tipo = !c ? 'vazia' : c.tipo === 'prioridade' ? 'pri' : 'com';
  const senha = c ? String(c.senha) : '—';
  const barra = document.getElementById('senhaBarra');
  barra.textContent = senha;
  barra.className = tipo;
  const bolha = document.getElementById('bolhaChamada');
  bolha.textContent = senha;
  bolha.classList.toggle('pri', tipo === 'pri');
  bolha.classList.toggle('com', tipo !== 'pri');
  const rotulo = c ? 'Você chamou' : 'Nenhuma senha chamada';
  document.getElementById('rotBarra').textContent = rotulo;
  document.getElementById('rotSo').textContent = rotulo;
  const so = document.getElementById('senhaSo');
  so.textContent = c ? senha : '';
  so.classList.toggle('longa', senha.length > 3);
  const area = document.getElementById('soChamar');
  for (const x of ['vazia', 'pri', 'com']) area.classList.toggle(x, x === tipo);
}
