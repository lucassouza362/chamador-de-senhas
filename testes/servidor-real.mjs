// Servidor local com a API de verdade e um Redis de verdade, para testar o que o
// servidor simulado não alcança.  Precisa do redis-server instalado e de `npm install`.
// Uma ponte HTTP imita o Upstash, então a biblioteca @upstash/redis também é a real.
import http from 'http';
import net from 'net';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const RAIZ = path.resolve(import.meta.dirname, '..');
// PORTA permite rodar grupos de teste ao mesmo tempo, cada um com o seu Redis
const PORTA = Number(process.env.PORTA) || 8098, P_REDIS = PORTA + 1000, P_PONTE = PORTA + 2000;
export const URL_BASE = 'http://localhost:' + PORTA;
export const pausa = ms => new Promise(r => setTimeout(r, ms));

// o que os testes controlam: falha do banco, voz fora ou lenta, contagem de uso
export const ctl = { falhar: null, atrasoVoz: 0, vozFora: false, vozes: [], comandos: 0, consultas: 0 };

const redis = spawn('redis-server', ['--port', P_REDIS, '--save', '', '--appendonly', 'no'], { stdio: 'ignore' });
process.on('exit', () => redis.kill());
process.on('exit', () => redis.kill());
redis.on('error', () => { console.log('✗ redis-server não encontrado: instale o Redis para rodar este teste'); process.exit(1); });

// protocolo do Redis: um comando por conexão basta para teste
function ler(b, i = 0){
  const f = b.indexOf('\r\n', i); if (f < 0) return null;
  const t = String.fromCharCode(b[i]), v = b.toString('utf8', i + 1, f); let p = f + 2;
  if (t === '+') return [v, p];
  if (t === '-') return [new Error(v), p];
  if (t === ':') return [Number(v), p];
  if (t === '$'){ const n = Number(v); if (n < 0) return [null, p]; return b.length < p + n + 2 ? null : [b.toString('utf8', p, p + n), p + n + 2]; }
  const l = []; for (let k = 0; k < Number(v); k++){ const r = ler(b, p); if (!r) return null; l.push(r[0]); p = r[1]; }
  return [l, p];
}
export function comando(...a){
  return new Promise((ok, erro) => {
    const s = net.connect(P_REDIS, '127.0.0.1'); let b = Buffer.alloc(0);
    s.on('error', erro);
    s.on('data', d => { b = Buffer.concat([b, d]); const r = ler(b); if (r){ s.destroy(); r[0] instanceof Error ? erro(r[0]) : ok(r[0]); } });
    s.write(`*${a.length}\r\n` + a.map(x => `$${Buffer.byteLength(String(x))}\r\n${x}\r\n`).join(''));
  });
}
const corpoDe = async q => { let c = ''; for await (const d of q) c += d; return c; };

const ponte = http.createServer(async (q, r) => {
  const pedido = JSON.parse(await corpoDe(q)), lote = Array.isArray(pedido[0]);
  const resp = [];
  for (const c of lote ? pedido : [pedido]){
    ctl.comandos++;
    try{
      if (ctl.falhar && ctl.falhar(c)) throw new Error('banco fora do ar (teste)');
      resp.push({ result: await comando(...c) });
    }catch(e){ resp.push({ error: e.message }); }
  }
  if (!lote && resp[0].error) r.statusCode = 400;
  r.end(JSON.stringify(lote ? resp : resp[0]));
}).listen(P_PONTE);

for (let i = 0; i < 50; i++){ try{ await comando('PING'); break; }catch(e){ await pausa(100); } }
process.env.KV_REST_API_URL = 'http://localhost:' + P_PONTE;
process.env.KV_REST_API_TOKEN = 'teste';
delete process.env.ADMIN_PIN;
const { default: api } = await import('../api/estado.js');

// áudio mudo de 1,5 s no lugar da voz
const wav = Buffer.alloc(12044, 128);
wav.write('RIFF', 0); wav.writeUInt32LE(12036, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(12000, 40);

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const site = http.createServer(async (q, r) => {
  const u = new URL(q.url, URL_BASE);
  if (u.pathname === '/api/estado'){
    if (q.method === 'GET') ctl.consultas++;
    const body = await corpoDe(q);
    const res = {
      setHeader: (a, v) => r.setHeader(a, v), end: () => r.end(),
      status(s){ r.statusCode = s; return this; },
      json(o){ r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify(o)); },
    };
    return api({ method: q.method, body }, res);
  }
  if (u.pathname === '/api/voz'){
    if (u.searchParams.has('listar')) return r.end(JSON.stringify({ fonte: 'servico', vozes: [{ id: 'francisca', nome: 'Francisca', portugues: true }] }));
    ctl.vozes.push(u.searchParams.get('texto'));
    await pausa(ctl.atrasoVoz);
    if (ctl.vozFora){ r.statusCode = 503; return r.end('{"erro":"fora"}'); }
    r.setHeader('Content-Type', 'audio/wav'); return r.end(wav);
  }
  const arq = path.join(RAIZ, u.pathname === '/' ? '/index.html' : u.pathname);
  try{
    if (!arq.startsWith(RAIZ)) throw 0;
    const d = fs.readFileSync(arq);
    r.setHeader('Content-Type', TIPOS[path.extname(arq)] || 'application/octet-stream'); r.end(d);
  }catch(e){ r.statusCode = 404; r.end(); }
}).listen(PORTA);

export async function zerar(){
  await comando('FLUSHALL');
  Object.assign(ctl, { falhar: null, atrasoVoz: 0, vozFora: false, vozes: [], comandos: 0, consultas: 0 });
}
export const estado = () => fetch(URL_BASE + '/api/estado').then(r => r.json());
export const acao = (nome, dados = {}) => fetch(URL_BASE + '/api/estado',
  { method: 'POST', body: JSON.stringify({ acao: nome, ...dados }) }).then(async r => ({ http: r.status, ...await r.json() }));
export function fechar(){ redis.kill(); ponte.close(); site.close(); process.exit(process.exitCode || 0); }
