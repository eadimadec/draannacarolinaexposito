// Ambiente local completo para testar o blog e o painel no navegador, sem
// tocar na Back4App: Parse Server com o Cloud Code + MongoDB em memória +
// o site estático, tudo em http://localhost:8080.
//
//   cd backend/test && npm install && npm run dev
//
// Cria uma administradora de teste (dados em backend/test/dev-credentials.json,
// fora do git) e algumas publicações de exemplo. Tudo some ao parar o processo.
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { ParseServer } = require('parse-server');
const { MongoMemoryServer } = require('mongodb-memory-server');

const PORT = 8080;
const ROOT = path.join(__dirname, '..', '..');
const APP_ID = 'dev-app';
const JS_KEY = 'dev-js';
const MASTER = 'dev-master-' + crypto.randomBytes(6).toString('hex');

(async () => {
  const mongo = await MongoMemoryServer.create();
  const server = new ParseServer({
    databaseURI: mongo.getUri('blog-dev'),
    cloud: path.join(ROOT, 'backend', 'cloud', 'main.js'),
    appId: APP_ID,
    masterKey: MASTER,
    javascriptKey: JS_KEY,
    serverURL: `http://localhost:${PORT}/parse`,
    publicServerURL: `http://localhost:${PORT}/parse`,
    masterKeyIps: ['127.0.0.1', '::1'],
    logLevel: 'error',
  });
  await server.start();

  const app = express();
  app.use('/parse', server.app);
  // Configuração apontando para o servidor local (no lugar de assets/js/config.js).
  app.get('/assets/js/config.js', (req, res) => {
    res.type('application/javascript').send(
      `window.SITE_BACKEND = ${JSON.stringify({ serverURL: `http://localhost:${PORT}/parse`, appId: APP_ID, javascriptKey: JS_KEY })};`,
    );
  });
  // Em produção a política de segurança só libera a Back4App; localmente, libera o próprio servidor.
  app.use((req, res, next) => {
    if (!/\.html?$|\/$/.test(req.path)) return next();
    const file = path.join(ROOT, req.path.endsWith('/') ? req.path + 'index.html' : req.path);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return next();
    const html = fs.readFileSync(file, 'utf8').replace(/https:\/\/parseapi\.back4app\.com/g, `http://localhost:${PORT}`);
    res.type('html').send(html);
  });
  // O código do backend e as credenciais de teste não são servidos.
  app.use('/backend', (req, res) => res.status(404).send('404'));
  app.use(express.static(ROOT, { dotfiles: 'deny', index: 'index.html' }));

  // Só aceita conexões desta máquina (não da rede local).
  app.listen(PORT, '127.0.0.1', async () => {
    const base = `http://localhost:${PORT}/parse`;
    const M = { 'X-Parse-Application-Id': APP_ID, 'X-Parse-Master-Key': MASTER, 'Content-Type': 'application/json' };
    const H = { 'X-Parse-Application-Id': APP_ID, 'X-Parse-Javascript-Key': JS_KEY, 'Content-Type': 'application/json' };
    const job = (name, params) => fetch(`${base}/jobs/${name}`, { method: 'POST', headers: M, body: JSON.stringify(params || {}) });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    const email = 'dra.teste@exemplo.test';
    const temp = 'Provisoria-' + crypto.randomBytes(4).toString('hex') + '-1';
    const finalPassword = 'Painel-local-' + crypto.randomBytes(4).toString('hex') + '-2026';
    await job('blog-setup');
    await wait(1500);
    await job('blog-create-admin', { email, password: temp, displayName: 'Dra. Anna Carolina' });
    await wait(1500);

    // Já troca a senha provisória e cria conteúdo de exemplo.
    const fn = async (name, params, token) => {
      const h = Object.assign({}, H, token ? { 'X-Parse-Session-Token': token } : {});
      const r = await (await fetch(`${base}/functions/${name}`, { method: 'POST', headers: h, body: JSON.stringify(params || {}) })).json();
      if (!r.result || !r.result.success) throw new Error(name + ': ' + JSON.stringify(r));
      return r.result.response;
    };
    let s = await fn('painel-auth-signin', { email, password: temp });
    s = await fn('painel-auth-change-password', { currentPassword: temp, newPassword: finalPassword }, s.sessionToken);
    const t = s.sessionToken;
    await fn('painel-auth-profile', { bio: 'Pediatra há 13 anos e geneticista formada pela UNIFESP. Atende em São Luís e por teleconsulta.' }, t);
    const ped = (await fn('painel-category-save', { name: 'Pediatria', order: 1 }, t)).item;
    const gen = (await fn('painel-category-save', { name: 'Genética', order: 2 }, t)).item;
    const img = fs.readFileSync(path.join(ROOT, 'images', 'carrousel_3.jpg')).toString('base64');
    const cover = (await fn('painel-media-upload', { data: img, alt: 'Médica em sala de atendimento infantil', width: 530, height: 352 }, t)).item;
    const text = [
      'A primeira consulta é o momento de conhecer a história da família e montar um plano de acompanhamento.',
      '',
      '## O que levar',
      '',
      '- Caderneta da criança',
      '- Exames e laudos anteriores',
      '- Relatórios de outros profissionais',
      '',
      '## Como é a avaliação',
      '',
      'Examinamos com calma e explicamos cada passo. **Perguntas são bem-vindas** durante toda a consulta.',
      '',
      '> [!importante]',
      '> Em caso de febre alta, falta de ar ou sonolência fora do comum, procure um pronto-atendimento.',
      '',
      '## Depois da consulta',
      '',
      'Você sai com orientações por escrito e, se for o caso, com os exames indicados. Veja também [os valores](/#valores).',
    ].join('\n');
    await fn('painel-post-save', { title: 'Primeira consulta com a pediatra: o que esperar', content: text, categoryId: ped.id, coverId: cover.id, coverAlt: cover.alt, tags: 'puericultura, primeira consulta', status: 'published', featured: true }, t);
    await fn('painel-post-save', { title: 'Quando procurar uma geneticista', content: 'Atraso no desenvolvimento, malformações e histórico familiar de doenças raras são alguns dos motivos para uma avaliação genética. '.repeat(4), categoryId: gen.id, tags: 'genética', status: 'published' }, t);
    await fn('painel-post-save', { title: 'Rascunho: vacinas do primeiro ano', content: 'Texto em andamento.', categoryId: ped.id }, t);

    fs.writeFileSync(path.join(__dirname, 'dev-credentials.json'), JSON.stringify({ email, password: finalPassword }, null, 2));
    console.log(`DEV_READY http://localhost:${PORT}/  painel: http://localhost:${PORT}/painel/  (login em backend/test/dev-credentials.json)`);
  });
})().catch((e) => { console.error('DEV_FAIL', e); process.exit(1); });
