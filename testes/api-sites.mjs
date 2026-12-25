// Testa a ação `sites` de api/estado.js com um Redis falso em memória, sem rede.
//   node testes/api-sites.mjs
import fs from 'fs';
import path from 'path';

const ok = (c, l) => { console.log((c ? '✓' : '✗') + ' ' + l); if (!c) process.exitCode = 1; };

// carrega a API real, trocando apenas o cliente do Redis
const fonte = fs.readFileSync(path.resolve(import.meta.dirname, '../api/estado.js'), 'utf8');
const falso = `class Redis {
  d = {};
  async get(k){ return this.d[k] ?? null; }
  async mget(...ks){ return ks.map(k => this.d[k] ?? null); }
  async set(k, v, o){ if (o && o.nx && k in this.d) return null; this.d[k] = v; return 'OK'; }
  async incr(k){ return this.d[k] = (Number(this.d[k]) || 0) + 1; }
  async lpush(k, v){ (this.d[k] ??= []).unshift(v); }
  async ltrim(k, a, b){ this.d[k] = (this.d[k] || []).slice(a, b + 1); }
  async lrange(k, a, b){ return (this.d[k] || []).slice(a, b + 1); }
  async del(k){ delete this.d[k]; }
}`;
const codigo = fonte.replace(/^import \{ Redis \}.*$/m, falso);
const { default: handler } = await import('data:text/javascript,' + encodeURIComponent(codigo));

async function chamar(method, body){
  const r = { status: 200 };
  const res = {
    setHeader(){}, end(){ return this; },
    status(s){ r.status = s; return this; },
    json(j){ r.corpo = j; return this; },
  };
  await handler({ method, body }, res);
  return r;
}
const salvar = (sites, pin) => chamar('POST', { acao: 'sites', sites, pin });
const lista = async () => (await chamar('GET')).corpo.config.sites;

delete process.env.ADMIN_PIN;
ok(JSON.stringify(await lista()) === '[]', 'Sem cadastro, a lista vem vazia');

const A = { nome: 'Cadastro', url: 'https://exemplo.org/cadastro?x=1' };
const B = { nome: 'Pesquisa', url: 'https://exemplo.org/pesquisa' };
await salvar([{ ...A, nome: '  Cadastro ' }, B]);
ok(JSON.stringify(await lista()) === JSON.stringify([A, B]), 'Salva nome e endereço, na ordem');

for (const [rotulo, sites] of [
  ['javascript:', [{ nome: 'x', url: 'javascript:alert(1)' }]],
  ['http sem segurança', [{ nome: 'x', url: 'http://exemplo.org' }]],
  ['endereço inválido', [{ nome: 'x', url: 'https://' }]],
  ['senha no endereço', [{ nome: 'x', url: 'https://a:b@exemplo.org' }]],
  ['nome vazio', [{ nome: ' ', url: 'https://exemplo.org' }]],
  ['endereço repetido', [A, { ...A, nome: 'Outro' }]],
  ['mais de 12 sites', Array.from({ length: 13 }, (_, i) => ({ nome: 's' + i, url: 'https://exemplo.org/' + i }))],
  ['item nulo', [null]],
  ['lista ausente', undefined],
]) {
  const r = await salvar(sites);
  ok(r.corpo.ok === false && r.corpo.erro, 'Recusa ' + rotulo);
}
ok(JSON.stringify(await lista()) === JSON.stringify([A, B]), 'Recusa não altera a lista salva');

await chamar('POST', { acao: 'config', zoom: 120 });
await chamar('POST', { acao: 'configSenhas', prioridadeAtiva: true, qtdPrioridade: 10, totalSenhas: 50 });
await chamar('POST', { acao: 'reset' });
ok((await lista()).length === 2, 'Zoom, faixas e reset preservam os sites');
await salvar([A]);
const g = (await chamar('GET')).corpo;
ok(g.config.zoom === 120 && g.limites.maxComum === 50, 'Salvar sites preserva zoom e faixas');

process.env.ADMIN_PIN = '1234';
ok((await salvar([B], '0')).status === 403, 'Com ADMIN_PIN, PIN errado é recusado');
ok((await lista())[0].nome === 'Cadastro', 'PIN errado não altera a lista');
ok((await salvar([], '1234')).corpo.ok === true && (await lista()).length === 0, 'PIN certo permite esvaziar a lista');
