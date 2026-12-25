// Servidor local que simula /api/estado e serve o index.html, para testar
// o fluxo sem Vercel e sem Redis.  Uso:  node testes/servidor-simulado.mjs
import http from 'http';
import fs from 'fs';
import path from 'path';

const RAIZ = path.resolve(import.meta.dirname, '..');
const PORTA = 8099;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

// estado em memória, no mesmo formato que a API real devolve
let pri = 0, comum = 20, hist = [], seq = 0, sites = [];
const LIM = { maxPrioridade: 20, baseComum: 20, maxComum: 150 };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://local');

  if (u.pathname === '/api/estado') {
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'POST') {
      let corpo = '';
      req.on('data', d => corpo += d);
      req.on('end', () => {
        const j = JSON.parse(corpo || '{}');
        if (j.acao === 'chamar') {
          const n = j.tipo === 'prioridade' ? ++pri : ++comum;
          const c = { id: ++seq, senha: n, tipo: j.tipo, guiche: j.guiche, ts: Date.now() };
          hist.unshift(c);
          return res.end(JSON.stringify({ ok: true, chamada: c }));
        }
        if (j.acao === 'especifica') {
          const tipo = j.senha <= LIM.maxPrioridade ? 'prioridade' : 'comum';
          if (j.mover) { if (tipo === 'prioridade') pri = j.senha; else comum = j.senha; }
          const c = { id: ++seq, senha: j.senha, tipo, guiche: j.guiche, ts: Date.now(), avulsa: !j.mover };
          hist.unshift(c);
          return res.end(JSON.stringify({ ok: true, chamada: c, proxima: j.mover ? j.senha + 1 : null }));
        }
        if (j.acao === 'intervalo') {
          const c = { id: ++seq, intervalo: true, de: j.de, ate: j.ate, msg: j.msg, guiche: j.guiche, ts: Date.now() };
          hist.unshift(c);
          return res.end(JSON.stringify({ ok: true, chamada: c }));
        }
        if (j.acao === 'repetir') {
          const ultima = hist.find(c => String(c.guiche) === String(j.guiche));
          if (!ultima) return res.end(JSON.stringify({ ok: false, erro: 'Nenhuma chamada para repetir' }));
          const c = { ...ultima, id: ++seq, ts: Date.now() };
          hist.unshift(c);
          return res.end(JSON.stringify({ ok: true, chamada: c }));
        }
        if (j.acao === 'sites') sites = j.sites;   // a validação real é testada em api-sites.mjs
        if (j.acao === 'reset') { pri = 0; comum = 20; hist = []; }
        return res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    return res.end(JSON.stringify({
      prioridade: pri, comum, historico: hist,
      config: { zoom: 100, prioridadeAtiva: true, qtdPrioridade: 20, totalSenhas: 150, sites },
      pinNecessario: false, limites: LIM,
    }));
  }

  // voz desligada no teste: o front cai para a voz do navegador sozinho
  if (u.pathname === '/api/voz') { res.statusCode = 503; return res.end('{"erro":"offline no teste"}'); }

  // formulário falso, para testar o modo atendimento
  if (u.pathname.startsWith('/form-teste')) {
    res.setHeader('Content-Type', 'text/html');
    return res.end('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">'
      + '<body style="font-family:system-ui;padding:16px"><h2>Formulário de teste</h2>'
      + '<input placeholder="Nome" style="width:100%;padding:12px;font-size:16px">'
      + '<textarea rows=10 style="width:100%"></textarea><button>Enviar</button></body>');
  }

  const arquivo = u.pathname === '/' ? '/index.html' : u.pathname;
  const destino = path.join(RAIZ, arquivo);
  if (!destino.startsWith(RAIZ)) { res.statusCode = 403; return res.end('fora da raiz'); }
  try {
    const conteudo = fs.readFileSync(destino);
    res.setHeader('Content-Type', TIPOS[path.extname(destino)] || 'application/octet-stream');
    res.end(conteudo);
  }
  catch { res.statusCode = 404; res.end('nao encontrado'); }
}).listen(PORTA, () => console.log('servidor simulado em http://localhost:' + PORTA));
