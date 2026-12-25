// Chamar, repetir, senha específica e intervalo.

/* ================================================================
   ATENDENTE
================================================================ */
let pollAtend = null;
let ultimoEstado = null;   // última resposta do servidor, para conferir antes de chamar

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && pollAtend) atualizarAtendente();
});

// "sem guichê" vale para vários atendentes: nesse caso quem identifica é o aparelho
const chamadaMinha = c => String(c.guiche) === String(guiche) &&
  (temGuiche(guiche) || c.aparelho === aparelho);

// recados do atendimento: na barra e, se estiver aberta, na folha de opções
let timerAviso = null;
function avisar(texto, cor){
  clearTimeout(timerAviso);
  for (const id of ['avisoAtend', 'avisoFolha']){
    const el = document.getElementById(id);
    el.style.color = `var(--${cor || 'vermelho'})`;
    el.textContent = texto;
  }
  if (texto && cor === 'verde') timerAviso = setTimeout(() => avisar(''), 6000);
}

function abrirFolha(){
  avisar('');
  dicaEspecifica();
  document.getElementById('folhaMais').showModal();
}
function fecharFolha(){
  const f = document.getElementById('folhaMais');
  if (f.open) f.close();
}
// tocar fora da folha também fecha
document.getElementById('folhaMais').addEventListener('click', ev => {
  if (ev.target !== ev.currentTarget) return;
  const c = ev.currentTarget.getBoundingClientRect();
  if (ev.clientY < c.top || ev.clientX < c.left || ev.clientX > c.right) fecharFolha();
});

let chamadaEmCurso = false;   // trava contra duplo clique

// bloqueia os botões de chamada por alguns instantes
function travarBotoes(travado){
  chamadaEmCurso = travado;
  ['barraPri','barraCom','btnEspecifica','btnRepetir','btnIntervalo'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.disabled = travado;
  });
  if (!travado) atualizarAtendente();  // devolve o estado real (faixa esgotada continua desativada)
}

async function atualizarAtendente(){
  try{
    const e = await api('GET');
    ultimoEstado = e;
    pinNecessario = e.pinNecessario;
    marcarConexao(true);
    receberSites(e.config && e.config.sites);
    const restPri = e.limites.maxPrioridade - e.prioridade;
    const restCom = e.limites.maxComum - e.comum;
    const temPri = e.config && e.config.prioridadeAtiva;

    // sem fila prioritária: o botão some e o comum vira "próxima"
    document.getElementById('barraPri').classList.toggle('oculto', !temPri);
    document.getElementById('rotCom').textContent = temPri ? 'Comum' : 'Próxima';
    const restam = n => n > 1 ? `restam ${n}` : n === 1 ? 'resta 1' : 'esgotadas';
    document.getElementById('restPri').textContent = restam(restPri);
    document.getElementById('restCom').textContent = restam(restCom);
    if (!chamadaEmCurso){
      document.getElementById('barraPri').disabled = restPri <= 0;
      document.getElementById('barraCom').disabled = restCom <= 0;
      // durante a trava a barra já mostra a senha recém-chamada: uma leitura atrasada não a desfaz
      pintarSenhaBarra((e.historico || []).find(c => chamadaMinha(c) && !c.intervalo));
    }

    // andamento geral
    const comuns = Math.max(e.comum - e.limites.baseComum, 0);
    document.getElementById('andamento').textContent = 'Já chamadas: ' +
      (temPri ? `${e.prioridade} de ${e.limites.maxPrioridade} prioritárias e ` : '') +
      `${comuns} de ${e.limites.maxComum - e.limites.baseComum} ${temPri ? 'comuns' : 'senhas'}.`;
  }catch(err){ marcarConexao(false); sitesSemConexao(); }
}

async function chamar(tipo){
  if (chamadaEmCurso) return;          // ignora o segundo clique
  travarBotoes(true);
  avisar('');
  try{
    const r = await api('POST', { acao: 'chamar', tipo, guiche, aparelho });
    if (r.esgotado){
      avisar(tipo === 'prioridade' ? 'Todas as senhas prioritárias já foram chamadas.' : 'Todas as senhas já foram chamadas.');
    } else if (r.chamada){
      guardarLocal(r.chamada);
      pintarSenhaBarra(r.chamada);
    } else avisar(r.erro || 'Não foi possível chamar.');
    marcarConexao(true);
  }catch(err){
    avisar('Falha de conexão. Confira se a senha foi chamada antes de chamar de novo.');
    marcarConexao(false);
  }
  setTimeout(() => travarBotoes(false), 2000);   // 2 s de trava
}

async function chamarEspecifica(){
  if (chamadaEmCurso) return;
  const campo = document.getElementById('espNum');
  const senha = Number(campo.value);
  avisar('');
  if (!senha){ avisar('Digite o número da senha.'); return; }
  const mover = document.getElementById('chkMover').checked;
  if (mover && ultimoEstado){
    const L = ultimoEstado.limites;
    const atual = senha <= L.maxPrioridade ? ultimoEstado.prioridade : ultimoEstado.comum;
    if (senha < atual && !confirm(
      `A fila está na ${atual}. Voltar para a ${senha}?\n\n` +
      `As senhas depois da ${senha} serão chamadas de novo.\n\n` +
      'Para só rechamar esta senha, cancele e desmarque "Continuar a fila a partir dela".')) return;
  }
  travarBotoes(true);
  try{
    const r = await api('POST', { acao: 'especifica', senha, guiche, aparelho, mover });
    if (r.erro || r.ok === false) avisar(r.erro || 'Não foi possível chamar.');
    else {
      campo.value = '';
      guardarLocal(r.chamada);
      pintarSenhaBarra(r.chamada);
      fecharFolha();
      // confirma o reposicionamento para o atendente não ficar na dúvida
      if (mover) avisar(r.proxima ? `A fila segue daqui: a próxima será a ${r.proxima}.`
                                  : 'Esta era a última senha da faixa.', 'verde');
    }
    marcarConexao(true);
  }catch(err){
    avisar('Falha de conexão. Confira se a senha foi chamada antes de chamar de novo.');
    marcarConexao(false);
  }
  setTimeout(() => travarBotoes(false), 2000);
}

// explica o que o botão vai fazer, conforme a opção marcada
function dicaEspecifica(){
  const mover = document.getElementById('chkMover').checked;
  const el = document.getElementById('dicaEspec');
  const n = Number(document.getElementById('espNum').value);
  el.textContent = mover
    ? (n ? `Chama a ${n} e a fila segue dela: a próxima será a ${n + 1}.`
         : 'A fila passa a seguir a partir da senha chamada.')
    : 'Só rechama a senha. A ordem da fila não muda.';
}

async function chamarIntervalo(){
  if (chamadaEmCurso) return;
  avisar('');
  const de = Number(document.getElementById('intDe').value);
  const ate = Number(document.getElementById('intAte').value);
  if (!de || !ate){ avisar('Preencha os dois números do intervalo.'); return; }
  const msg = document.getElementById('intMsg').value.trim();
  travarBotoes(true);
  try{
    const r = await api('POST', { acao: 'intervalo', de, ate, guiche, aparelho, msg });
    if (r.erro || r.ok === false) avisar(r.erro || 'Intervalo inválido.');
    else {
      document.getElementById('intDe').value = '';
      document.getElementById('intAte').value = '';
      fecharFolha();
      avisar(`Senhas ${de} a ${ate} anunciadas.`, 'verde');
    }
  }catch(err){ avisar('Falha de conexão. Tente novamente.'); }
  setTimeout(() => travarBotoes(false), 2000);
}

async function repetir(){
  if (chamadaEmCurso) return;
  avisar('');
  travarBotoes(true);
  try{
    const r = await api('POST', { acao: 'repetir', guiche, aparelho });
    if (r.erro || r.ok === false) avisar(r.erro || 'Nada para repetir.');
    else {
      // a API repete a última chamada deste guichê, que pode ter sido um intervalo
      const c = r.chamada || {};
      avisar(c.intervalo ? `Repetindo o intervalo ${c.de} a ${c.ate}.` : c.senha ? `Repetindo a senha ${c.senha}.` : 'Repetindo.', 'verde');
    }
  }catch(err){ avisar('Falha de conexão. Tente novamente.'); }
  setTimeout(() => travarBotoes(false), 2000);
}
