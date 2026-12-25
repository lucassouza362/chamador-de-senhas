// Tela "Preparar a missão": sites, faixas e relatório.

/* ================================================================
   ADMIN
================================================================ */
async function atualizarAdmin(){
  document.getElementById('msgAdmin').textContent = '';
  try{
    const e = await api('GET');
    pinNecessario = e.pinNecessario;
    const L = e.limites;
    const temPri = e.config.prioridadeAtiva;

    // andamento
    document.getElementById('stPri').textContent = temPri
      ? `${e.prioridade} de ${L.maxPrioridade} chamadas`
      : 'desativada';
    document.getElementById('stCom').textContent =
      `${Math.max(e.comum - L.baseComum, 0)} de ${L.maxComum - L.baseComum} chamadas`;
    document.getElementById('rotPri').textContent =
      temPri ? `Prioridade (1–${L.maxPrioridade})` : 'Prioridade';
    document.getElementById('rotComum').textContent =
      `Comum (${L.baseComum + 1}–${L.maxComum})`;

    // formulário de faixas com os valores em vigor
    document.getElementById('chkPri').checked = temPri;
    document.getElementById('numQtdPri').value = temPri ? L.maxPrioridade : 20;
    document.getElementById('numTotal').value = L.maxComum;
    alternarPri();

    document.getElementById('caixaPin').classList.toggle('oculto', !pinNecessario);
    if (!sitesEditados) montarEditorSites(e.config.sites || []);   // não descarta edição em andamento
    carregarRelatorio();
  }catch(err){
    document.getElementById('msgAdmin').textContent = 'Falha ao carregar o estado.';
  }
}

/* ---- Sites do modo atendimento ---- */
let sitesEditados = false;

function montarEditorSites(lista){
  document.getElementById('editorSites').textContent = '';
  (lista.length ? lista : [{}]).forEach(linhaSite);
}

function linhaSite(s){
  const campo = (tipo, classe, rotulo, valor) => {
    const i = document.createElement('input');
    i.type = tipo; i.className = classe; i.placeholder = rotulo; i.autocomplete = 'off';
    i.setAttribute('aria-label', rotulo);
    i.value = valor || '';
    i.oninput = editouSites;
    return i;
  };
  const botao = (texto, acao) => {
    const b = document.createElement('button');
    b.textContent = texto; b.onclick = acao;
    return b;
  };
  const linha = document.createElement('div');
  linha.className = 'siteCfg';
  const nome = campo('text', 'siteNome', 'Nome que o atendente vê', s.nome);
  nome.maxLength = 40;
  const url = campo('url', 'siteUrl', 'https://...', s.url);
  url.setAttribute('aria-label', 'Endereço do site');
  const acoes = document.createElement('div');
  acoes.append(
    botao('Testar', () => testarSite(nome.value.trim(), url)),
    botao('Remover', () => { linha.remove(); editouSites(); }));
  linha.append(nome, url, acoes);
  document.getElementById('editorSites').appendChild(linha);
  return nome;
}

function editouSites(){
  sitesEditados = true;
  avisoSites('Alterações ainda não salvas.', 'var(--ambar)');
}
function avisoSites(texto, cor){
  const msg = document.getElementById('msgSites');
  msg.style.color = cor;
  msg.textContent = texto;
}
function novoSite(){ linhaSite({}).focus(); }

// aceita colar sem o https; devolve '' se o endereço não servir
function normalizarUrl(texto){
  let url = texto.trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
  try{
    const u = new URL(url);
    // http só passa no teste local, em que o próprio sistema roda em http
    return u.protocol === 'https:' || (u.protocol === 'http:' && location.protocol === 'http:') ? url : '';
  }catch(e){ return ''; }
}

function testarSite(nome, campo){
  const url = normalizarUrl(campo.value);
  if (!url){ avisoSites('Confira o endereço: ele precisa começar com https://', 'var(--vermelho)'); campo.focus(); return; }
  document.getElementById('nomeTeste').textContent = nome || 'este site';
  document.getElementById('frameTeste').src = url;
  const caixa = document.getElementById('testeSite');
  caixa.classList.remove('oculto');
  caixa.scrollIntoView({ block: 'nearest' });
}
function fecharTeste(){
  document.getElementById('testeSite').classList.add('oculto');
  document.getElementById('frameTeste').src = 'about:blank';
}

async function salvarSites(){
  const lista = [];
  for (const linha of document.querySelectorAll('.siteCfg')){
    const nome = linha.querySelector('.siteNome').value.trim();
    const campo = linha.querySelector('.siteUrl');
    if (!nome && !campo.value.trim()) continue;       // linha em branco não conta
    const url = normalizarUrl(campo.value);
    if (!nome || !url){
      avisoSites(!nome ? 'Dê um nome a cada site.' : `Confira o endereço de "${nome}": ele precisa começar com https://`, 'var(--vermelho)');
      (nome ? campo : linha.querySelector('.siteNome')).focus();
      return;
    }
    lista.push({ nome, url });
  }
  const pin = pinNecessario ? document.getElementById('pinCampo').value : undefined;
  try{
    const r = await api('POST', { acao: 'sites', sites: lista, pin });
    if (r.erro || r.ok === false){
      avisoSites((r.erro || 'Não foi possível salvar.') + (r.erro === 'PIN incorreto' ? '. Digite o PIN no alto desta página.' : ''), 'var(--vermelho)');
      return;
    }
    sitesEditados = false;
    montarEditorSites(lista);
    avisoSites(lista.length ? 'Sites salvos. Já valem para todos os aparelhos.' : 'Lista esvaziada.', 'var(--verde)');
  }catch(err){ avisoSites('Falha de conexão. Nada foi confirmado, tente salvar de novo.', 'var(--vermelho)'); }
}

/* ---- Relatório e exportação ---- */
let logCache = [];

async function carregarRelatorio(){
  const alvo = document.getElementById('resumoRel');
  try{
    const r = await api('POST', { acao: 'relatorio' });
    logCache = (r.log || []).filter(c => !c.intervalo);
    if (!logCache.length){ alvo.textContent = 'Nenhuma chamada registrada ainda.'; return; }

    const porGuiche = {};
    let pri = 0, com = 0;
    const dias = {};
    for (const c of logCache){
      porGuiche[c.guiche] = (porGuiche[c.guiche] || 0) + 1;
      if (c.tipo === 'prioridade') pri++; else com++;
      const d = dias[new Date(c.ts).toDateString()] ??= { ini: c.ts, fim: c.ts, n: 0 };
      d.ini = Math.min(d.ini, c.ts); d.fim = Math.max(d.fim, c.ts); d.n++;
    }
    // soma só o período trabalhado de cada dia: a noite entre dois dias não conta
    let horas = 0, contadas = 0;
    for (const d of Object.values(dias)){
      const h = (d.fim - d.ini) / 3600000;
      if (h > 0.05){ horas += h; contadas += d.n; }
    }
    const ritmo = horas ? (contadas / horas).toFixed(1).replace('.', ',') : '—';
    const guiches = Object.entries(porGuiche)
      .sort((a,b) => b[1] - a[1])
      .map(([g,n]) => `${temGuiche(g) ? 'guichê ' + g : 'sem guichê'}: ${n}`).join(' · ');

    alvo.innerHTML =
      `<b>${logCache.length}</b> chamadas registradas<br>` +
      `${pri} prioritárias · ${com} comuns<br>` +
      `Ritmo médio: ${ritmo} por hora<br>` +
      `Por atendente: ${guiches}`;
  }catch(err){ alvo.textContent = 'Não foi possível carregar o relatório.'; }
}

function baixarCsv(){
  if (!logCache.length){ alert('Não há chamadas registradas para exportar.'); return; }
  const linhas = [['data','hora','senha','tipo','guiche','avulsa']];
  // do mais antigo para o mais recente
  for (const c of [...logCache].sort((a,b) => a.ts - b.ts)){
    const d = new Date(c.ts);
    linhas.push([
      d.toLocaleDateString('pt-BR'),
      d.toLocaleTimeString('pt-BR'),
      c.senha,
      c.tipo === 'prioridade' ? 'Prioridade' : 'Comum',
      temGuiche(c.guiche) ? c.guiche : '',
      c.avulsa ? 'sim' : 'nao',
    ]);
  }
  const csv = '\uFEFF' + linhas.map(l => l.join(';')).join('\r\n');  // ; e BOM: abre certo no Excel pt-BR
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `chamadas-${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

async function limparRelatorio(){
  if (!confirm('Apagar TODO o registro de chamadas? O relatório não poderá ser recuperado.')) return;
  const pin = pinNecessario ? document.getElementById('pinCampo').value : undefined;
  try{
    const r = await api('POST', { acao: 'limparLog', pin });
    if (r.erro) alert(r.erro);
    else carregarRelatorio();
  }catch(err){ alert('Falha de conexão.'); }
}

/* ---- Configuração das faixas de senha ---- */
function alternarPri(){
  const ativa = document.getElementById('chkPri').checked;
  document.getElementById('linhaQtdPri').style.display = ativa ? 'flex' : 'none';
  previewFaixas();
}
function previewFaixas(){
  const ativa = document.getElementById('chkPri').checked;
  const qtd = Number(document.getElementById('numQtdPri').value) || 0;
  const total = Number(document.getElementById('numTotal').value) || 0;
  const alvo = document.getElementById('resumoFaixas');
  if (!total){ alvo.innerHTML = '<span class="erro">Informe o total de senhas.</span>'; return; }
  if (ativa && (qtd < 1 || qtd >= total)){
    alvo.innerHTML = '<span class="erro">A quantidade de prioritárias precisa ser menor que o total.</span>';
    return;
  }
  // a largura mostra a proporção, com um mínimo para o texto caber
  alvo.innerHTML = ativa
    ? `<span class="pri" style="flex:0 0 ${Math.min(65, qtd / total * 100)}%;min-width:max-content">1 a ${qtd}</span>` +
      `<span class="com">${qtd + 1} a ${total}</span>`
    : `<span class="com">1 a ${total}</span>`;
}
['numQtdPri','numTotal'].forEach(id =>
  document.getElementById(id).addEventListener('input', previewFaixas));

async function salvarFaixas(){
  const ativa = document.getElementById('chkPri').checked;
  const qtd = Number(document.getElementById('numQtdPri').value);
  const total = Number(document.getElementById('numTotal').value);
  const msg = document.getElementById('msgFaixas');
  msg.style.color = '';

  const aviso = ativa
    ? `Prioritárias de 1 a ${qtd} e comuns de ${qtd + 1} a ${total}.`
    : `Sem prioritárias: todas as senhas de 1 a ${total}.`;
  if (!confirm(`${aviso}\n\nIsso reinicia a contagem das senhas. Confirmar?`)) return;

  try{
    const pin = pinNecessario ? document.getElementById('pinCampo').value : undefined;
    const r = await api('POST', {
      acao: 'configSenhas', prioridadeAtiva: ativa, qtdPrioridade: qtd, totalSenhas: total, pin,
    });
    if (r.erro || r.ok === false){
      msg.style.color = 'var(--vermelho)';
      msg.textContent = r.erro || 'Não foi possível salvar.';
    } else {
      msg.style.color = 'var(--verde)';
      msg.textContent = 'Faixas salvas e contagem reiniciada.';
      atualizarAdmin();
    }
  }catch(err){
    msg.style.color = 'var(--vermelho)';
    msg.textContent = 'Falha de conexão.';
  }
}

async function resetar(){
  if (!confirm('Recomeçar a contagem? As duas filas voltam à primeira senha.')) return;
  const msg = document.getElementById('msgAdmin');
  msg.style.color = '';
  try{
    const pin = pinNecessario ? document.getElementById('pinCampo').value : undefined;
    const r = await api('POST', { acao: 'reset', pin });
    if (r.erro){ msg.style.color = 'var(--vermelho)'; msg.textContent = r.erro; }
    else { msg.style.color = 'var(--verde)'; msg.textContent = 'Contagem recomeçada.'; atualizarAdmin(); }
  }catch(err){ msg.style.color = 'var(--vermelho)'; msg.textContent = 'Falha de conexão.'; }
}
