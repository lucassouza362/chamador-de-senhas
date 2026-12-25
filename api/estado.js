import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
});

// Configuração padrão das senhas (ajustável pela tela de Administração)
const PADRAO = {
  prioridadeAtiva: true,
  qtdPrioridade: 20,   // senhas 1..20 são prioritárias
  totalSenhas: 150,    // última senha física distribuída
};

// Calcula as faixas válidas a partir da configuração salva
function faixas(config) {
  const total = Number(config.totalSenhas) || PADRAO.totalSenhas;
  const ativa = config.prioridadeAtiva !== false;
  // sem config salva ainda, vale o padrão (não zero)
  const qtdBruta = config.qtdPrioridade === undefined
    ? PADRAO.qtdPrioridade
    : Number(config.qtdPrioridade);
  const qtd = ativa ? Math.min(qtdBruta || 0, total) : 0;
  return {
    prioridadeAtiva: ativa && qtd > 0,
    maxPrioridade: qtd,   // prioridade vai de 1 a qtd
    baseComum: qtd,       // comum começa em qtd+1
    maxComum: total,      // até o total
  };
}

const K = {
  prioridade: 'chamador:prioridade', // última senha prioritária chamada (0 a 20)
  comum: 'chamador:comum',           // última senha comum chamada (20 a 150)
  historico: 'chamador:historico',   // lista de chamadas (mais recente primeiro)
  seq: 'chamador:seq',               // id incremental de cada chamada (fila de anúncios)
  log: 'chamador:log',               // registro permanente p/ relatório (não some no reset)
  config: 'chamador:config',         // ajustes do painel controláveis à distância
};

/* Número, id e registro são gravados numa operação só (script no Redis). Ou tudo
   acontece, ou nada: uma falha no meio não pula senha, e a ordem do histórico é
   sempre a ordem dos ids, da qual o painel depende para não perder chamada.
   Modos: 'proxima' = avança a fila · 'mover' = a fila segue da senha pedida ·
          'avulsa' = só anuncia · 'repetir' = só anuncia e não entra no relatório */
const SCRIPT_CHAMADA = `
local modo, base, teto = ARGV[1], tonumber(ARGV[2]), tonumber(ARGV[3])
local senha = ''
if modo == 'proxima' then
  local n = math.max(tonumber(redis.call('GET', KEYS[1]) or base), base)
  if n >= teto then return 'esgotado' end
  n = string.format('%d', n + 1)
  redis.call('SET', KEYS[1], n)
  senha = '"senha":' .. n .. ','
elseif modo == 'mover' then
  redis.call('SET', KEYS[1], ARGV[5])
end
local id = string.format('%d', redis.call('INCR', KEYS[2]))
local linha = '{"id":' .. id .. ',' .. senha .. ARGV[4]
redis.call('LPUSH', KEYS[3], linha)
redis.call('LTRIM', KEYS[3], 0, 29)
if modo ~= 'repetir' then
  redis.call('LPUSH', KEYS[4], linha)
  redis.call('LTRIM', KEYS[4], 0, 4999)
end
return linha`;

// Devolve a chamada gravada, ou null se a faixa acabou
async function registrar(modo, dados, { chave = K.comum, base = 0, teto = 0 } = {}) {
  const { id, ...resto } = dados;              // o id é sempre novo, dado pelo script
  const r = await redis.eval(SCRIPT_CHAMADA,
    [chave, K.seq, K.historico, K.log],
    [modo, base, teto, JSON.stringify({ ...resto, ts: Date.now() }).slice(1), dados.senha ?? '']);
  if (r === 'esgotado') return null;
  const chamada = parseItem(r);
  if (!chamada) throw new Error('resposta inesperada do banco');
  return chamada;
}

// Quem chamou. O aparelho distingue atendentes que trabalham sem guichê.
function autoria(body) {
  return {
    guiche: String(body.guiche || '?').slice(0, 20),
    aparelho: body.aparelho ? String(body.aparelho).slice(0, 40) : undefined,
  };
}

// Confere a lista de sites do modo atendimento. Devolve { sites } ou { erro }.
const MAX_SITES = 12;
function validarSites(lista) {
  if (!Array.isArray(lista)) return { erro: 'Lista de sites inválida.' };
  if (lista.length > MAX_SITES) return { erro: `Cadastre no máximo ${MAX_SITES} sites.` };
  const sites = [];
  for (const item of lista) {
    const nome = String((item && item.nome) || '').trim().slice(0, 40);
    const url = String((item && item.url) || '').trim();
    if (!nome) return { erro: 'Dê um nome a cada site.' };
    let u;
    try { u = new URL(url); } catch { return { erro: `O endereço de "${nome}" é inválido.` }; }
    // só https: o navegador bloqueia http dentro do sistema, e javascript: seria perigoso
    if (u.protocol !== 'https:' || u.username || u.password || url.length > 2000) {
      return { erro: `O endereço de "${nome}" precisa começar com https:// e não pode conter usuário e senha.` };
    }
    if (sites.some(s => s.url === url)) return { erro: `O endereço de "${nome}" está repetido.` };
    sites.push({ nome, url });
  }
  return { sites };
}

function parseItem(x) {
  if (typeof x === 'string') {
    try { return JSON.parse(x); } catch { return null; }
  }
  return x;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    if (req.method === 'GET') {
      // dois comandos por consulta: todo aparelho aberto repete isto a cada poucos segundos
      const [[pri, com, cfg], hist] = await Promise.all([
        redis.mget(K.prioridade, K.comum, K.config),
        redis.lrange(K.historico, 0, 29),
      ]);
      const config = (typeof cfg === 'string' ? parseItem(cfg) : cfg) || {};
      const L = faixas(config);
      const prioridade = Math.min(Number(pri) || 0, L.maxPrioridade);
      const comum = Math.min(Math.max(Number(com) || L.baseComum, L.baseComum), L.maxComum);
      return res.status(200).json({
        prioridade,
        comum,
        historico: (hist || []).map(parseItem).filter(Boolean),
        config: {
          zoom: Number(config.zoom) || 100,
          prioridadeAtiva: L.prioridadeAtiva,
          qtdPrioridade: L.maxPrioridade,
          totalSenhas: L.maxComum,
          sites: Array.isArray(config.sites) ? config.sites : [],
        },
        pinNecessario: Boolean(process.env.ADMIN_PIN),
        limites: { maxPrioridade: L.maxPrioridade, baseComum: L.baseComum, maxComum: L.maxComum },
      });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const { acao } = body;

      // ---- Chamar próxima senha ----
      if (acao === 'chamar') {
        const L = faixas(parseItem(await redis.get(K.config)) || {});
        const tipo = body.tipo === 'prioridade' ? 'prioridade' : 'comum';

        if (tipo === 'prioridade' && !L.prioridadeAtiva) {
          return res.status(200).json({ ok: false, erro: 'A fila prioritária está desativada.' });
        }

        const chamada = await registrar('proxima', { tipo, ...autoria(body) }, tipo === 'prioridade'
          ? { chave: K.prioridade, base: 0, teto: L.maxPrioridade }
          : { chave: K.comum, base: L.baseComum, teto: L.maxComum });
        if (!chamada) return res.status(200).json({ esgotado: true, tipo });
        return res.status(200).json({ ok: true, chamada });
      }

      // ---- Chamar uma senha específica (quem não estava na sala) ----
      if (acao === 'especifica') {
        const L = faixas(parseItem(await redis.get(K.config)) || {});
        const senha = Number(body.senha);
        if (!Number.isInteger(senha) || senha < 1 || senha > L.maxComum) {
          return res.status(200).json({ ok: false, erro: `Informe uma senha entre 1 e ${L.maxComum}.` });
        }
        const tipo = (L.prioridadeAtiva && senha <= L.maxPrioridade) ? 'prioridade' : 'comum';
        const mover = Boolean(body.mover);   // true = a fila passa a seguir desta senha

        // ao mover, a próxima chamada da faixa será senha + 1
        const chamada = await registrar(mover ? 'mover' : 'avulsa',
          { senha, tipo, ...autoria(body), avulsa: !mover },
          { chave: tipo === 'prioridade' ? K.prioridade : K.comum });
        return res.status(200).json({
          ok: true,
          chamada,
          // informa qual será a próxima, para a interface confirmar ao atendente
          proxima: mover ? (senha < (tipo === 'prioridade' ? L.maxPrioridade : L.maxComum) ? senha + 1 : null) : null,
        });
      }

      // ---- Chamar um intervalo de senhas (lote para a sala de atendimento) ----
      if (acao === 'intervalo') {
        const L = faixas(parseItem(await redis.get(K.config)) || {});
        const de = Number(body.de);
        const ate = Number(body.ate);
        if (!Number.isInteger(de) || !Number.isInteger(ate) ||
            de < 1 || ate > L.maxComum || de > ate) {
          return res.status(200).json({ ok: false, erro: `Intervalo inválido (use números de 1 a ${L.maxComum}, com início ≤ fim).` });
        }
        const msg = String(body.msg || '').slice(0, 120);
        const chamada = await registrar('avulsa', { intervalo: true, de, ate, ...autoria(body), msg });
        return res.status(200).json({ ok: true, chamada });
      }

      // ---- Repetir última chamada (do guichê, ou geral) ----
      if (acao === 'repetir') {
        const guiche = String(body.guiche || '');
        const hist = (await redis.lrange(K.historico, 0, 29)).map(parseItem).filter(Boolean);
        // sem guichê numerado, todos têm o mesmo valor: aí quem identifica é o aparelho
        const aparelho = /^\d+$/.test(guiche) ? '' : String(body.aparelho || '');
        const ultima = guiche
          ? hist.find(c => String(c.guiche) === guiche && (!aparelho || c.aparelho === aparelho))
          : hist[0];
        if (!ultima) return res.status(200).json({ ok: false, erro: 'Nenhuma chamada para repetir' });

        // repetição só reanuncia: não entra no log para não contar duas vezes no relatório
        const chamada = await registrar('repetir', { ...ultima, repetida: true });
        return res.status(200).json({ ok: true, chamada });
      }

      // ---- Ajustes do painel controláveis de qualquer aparelho ----
      if (acao === 'config') {
        const atual = parseItem(await redis.get(K.config)) || {};
        if (body.zoom !== undefined) {
          const z = Number(body.zoom);
          if (!Number.isFinite(z) || z < 100 || z > 200) {
            return res.status(200).json({ ok: false, erro: 'Zoom deve ficar entre 100 e 200.' });
          }
          atual.zoom = Math.round(z);
        }
        await redis.set(K.config, JSON.stringify(atual));
        return res.status(200).json({ ok: true, config: atual });
      }

      // ---- Configurar as faixas de senha (prioridade e total) ----
      if (acao === 'configSenhas') {
        const pinEnv = process.env.ADMIN_PIN;
        if (pinEnv && String(body.pin || '') !== String(pinEnv)) {
          return res.status(403).json({ erro: 'PIN incorreto' });
        }
        const atual = parseItem(await redis.get(K.config)) || {};
        const total = Number(body.totalSenhas);
        const ativa = Boolean(body.prioridadeAtiva);
        const qtd = ativa ? Number(body.qtdPrioridade) : 0;

        if (!Number.isInteger(total) || total < 1 || total > 9999) {
          return res.status(200).json({ ok: false, erro: 'O total de senhas deve ficar entre 1 e 9999.' });
        }
        if (ativa && (!Number.isInteger(qtd) || qtd < 1 || qtd >= total)) {
          return res.status(200).json({ ok: false, erro: 'A quantidade de prioritárias deve ser ao menos 1 e menor que o total.' });
        }

        atual.prioridadeAtiva = ativa;
        atual.qtdPrioridade = qtd;
        atual.totalSenhas = total;
        await redis.set(K.config, JSON.stringify(atual));

        // as faixas mudaram: os contadores precisam recomeçar para não gerar número fora da faixa
        const L = faixas(atual);
        await Promise.all([
          redis.set(K.prioridade, 0),
          redis.set(K.comum, L.baseComum),
          redis.del(K.historico),
        ]);
        return res.status(200).json({ ok: true, limites: L });
      }

      // ---- Sites do modo atendimento (o atendente só escolhe entre estes) ----
      if (acao === 'sites') {
        const pinEnv = process.env.ADMIN_PIN;
        if (pinEnv && String(body.pin || '') !== String(pinEnv)) {
          return res.status(403).json({ erro: 'PIN incorreto' });
        }
        const v = validarSites(body.sites);
        if (v.erro) return res.status(200).json({ ok: false, erro: v.erro });
        const atual = parseItem(await redis.get(K.config)) || {};
        atual.sites = v.sites;
        await redis.set(K.config, JSON.stringify(atual));
        return res.status(200).json({ ok: true, sites: v.sites });
      }

      // ---- Relatório: devolve o log completo para exportar em CSV ----
      if (acao === 'relatorio') {
        const log = (await redis.lrange(K.log, 0, 4999)).map(parseItem).filter(Boolean);
        return res.status(200).json({ ok: true, log });
      }

      // ---- Reset (admin): recomeça o ciclo de senhas ----
      if (acao === 'reset') {
        const pinEnv = process.env.ADMIN_PIN;
        if (pinEnv && String(body.pin || '') !== String(pinEnv)) {
          return res.status(403).json({ erro: 'PIN incorreto' });
        }
        const L = faixas(parseItem(await redis.get(K.config)) || {});
        await Promise.all([
          redis.set(K.prioridade, 0),
          redis.set(K.comum, L.baseComum),
          redis.del(K.historico),
        ]);
        // K.log é preservado de propósito: o relatório acumula todos os dias
        return res.status(200).json({ ok: true });
      }

      // ---- Apagar o registro do relatório (ação separada e explícita) ----
      if (acao === 'limparLog') {
        const pinEnv = process.env.ADMIN_PIN;
        if (pinEnv && String(body.pin || '') !== String(pinEnv)) {
          return res.status(403).json({ erro: 'PIN incorreto' });
        }
        await redis.del(K.log);
        return res.status(200).json({ ok: true });
      }

      return res.status(400).json({ erro: 'Ação inválida' });
    }

    return res.status(405).json({ erro: 'Método não permitido' });
  } catch (e) {
    return res.status(500).json({ erro: String((e && e.message) || e) });
  }
}
