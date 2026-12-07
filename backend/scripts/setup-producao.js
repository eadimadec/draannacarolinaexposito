// Configura o backend de produção na Back4App de ponta a ponta.
//
//   node backend/scripts/setup-producao.js --preparar     (só grava .parse.local e config.js)
//   cd backend && b4a deploy                              (publica o Cloud Code)
//   node backend/scripts/setup-producao.js "email@da.medica" "Dra. Anna Carolina Expósito"
//
// Lê do .env.contas da raiz (fora do git):
//   B4A_APP_ID, B4A_MASTER_KEY   obrigatórias
//   B4A_JS_KEY                   opcional: se existir, preenche assets/js/config.js
//
// O que faz (pode rodar de novo sem estragar nada):
//   1. blog-setup: fecha as classes e cria o "sal" do limite de login
//   2. cria a conta da administradora (pula se o e-mail já existir)
//   3. blog-seed: categorias e rascunhos iniciais (não duplica)
//   4. agenda o job blog-daily para todo dia às 3h (horário de São Luís)
//   5. preenche assets/js/config.js e backend/.parse.local
//   6. confere se o blog responde com a chave pública
//
// A senha provisória NÃO aparece no terminal: vai para o final do .env.contas
// (PAINEL_SENHA_PROVISORIA). Entregue por canal seguro; no primeiro acesso o
// painel pede uma senha nova. Depois disso, apague essas linhas.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// As variáveis SETUP_* existem só para testar o script contra um servidor local.
const ROOT = process.env.SETUP_ROOT || path.join(__dirname, '..', '..');
const ENV_FILE = path.join(ROOT, '.env.contas');
const SERVER = process.env.SETUP_SERVER_URL || 'https://parseapi.back4app.com';

function readEnv() {
  if (!fs.existsSync(ENV_FILE)) throw new Error('Não encontrei ' + ENV_FILE);
  const env = {};
  fs.readFileSync(ENV_FILE, 'utf8').split('\n').forEach((line) => {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
  // Aceita também os nomes usados no painel da Back4App.
  env.B4A_APP_ID = env.B4A_APP_ID || env.B4A_APPLICATION_ID || env.APPLICATION_ID;
  env.B4A_MASTER_KEY = env.B4A_MASTER_KEY || env.MASTER_KEY;
  env.B4A_JS_KEY = env.B4A_JS_KEY || env.B4A_JS_API_KEY || env.JAVASCRIPT_KEY;
  return env;
}

function temporaryPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(16);
  let out = '';
  for (let i = 0; i < 16; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
    if (i % 4 === 3 && i < 15) out += '-';
  }
  return out + '-7a';
}

async function api(headers, method, route, body) {
  const r = await fetch(SERVER + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* resposta sem JSON */ }
  if (!r.ok) throw new Error(`${method} ${route}: HTTP ${r.status} ${text.slice(0, 300)}`);
  return { json, headers: r.headers };
}

async function runJob(headers, name, params) {
  const { headers: h } = await api(headers, 'POST', `/jobs/${name}`, params || {});
  const id = h.get('x-parse-job-status-id');
  for (let i = 0; i < 90; i += 1) {
    await new Promise((res) => setTimeout(res, 1000));
    const { json: s } = await api(headers, 'GET', `/classes/_JobStatus/${id}`);
    if (s.status === 'succeeded') return s.message;
    if (s.status === 'failed') throw new Error(`Job ${name} falhou: ${s.message}`);
  }
  throw new Error(`Job ${name} não terminou em 90 s. Confira em Cloud Code > Jobs na Back4App.`);
}

async function userExists(headers, email) {
  const where = encodeURIComponent(JSON.stringify({ username: email.trim().toLowerCase() }));
  const { json } = await api(headers, 'GET', `/classes/_User?where=${where}&limit=1&keys=username`);
  return Boolean(json.results && json.results.length);
}

// 03:00 em São Luís (UTC-3) = 06:00 UTC, a partir do próximo dia.
async function scheduleDaily(headers) {
  const { json } = await api(headers, 'GET', '/cloud_code/jobs');
  const list = Array.isArray(json) ? json : (json && json.results) || [];
  if (list.some((j) => j.jobName === 'blog-daily')) return 'já estava agendado';
  const start = new Date();
  start.setUTCDate(start.getUTCDate() + 1);
  start.setUTCHours(6, 0, 0, 0);
  await api(headers, 'POST', '/cloud_code/jobs', {
    job_schedule: {
      jobName: 'blog-daily',
      description: 'Limpeza diária do blog (tentativas de login antigas)',
      params: '{}',
      startAfter: start.toISOString(),
      repeatMinutes: 1440,
    },
  });
  return 'agendado para todo dia às 3h (horário de São Luís)';
}

function writeFrontendConfig(appId, jsKey) {
  const file = path.join(ROOT, 'assets', 'js', 'config.js');
  const src = fs.readFileSync(file, 'utf8')
    .replace(/appId: "[^"]*",/, `appId: ${JSON.stringify(appId)},`)
    .replace(/javascriptKey: "[^"]*",/, `javascriptKey: ${JSON.stringify(jsKey)},`);
  fs.writeFileSync(file, src);
}

function writeParseLocal(appId, appName) {
  const file = path.join(ROOT, 'backend', '.parse.local');
  const name = appName || 'draannacarolina';
  const data = { applications: { _default: { link: name }, [name]: { applicationId: appId } } };
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

(async () => {
  const args = process.argv.slice(2);
  const prepareOnly = args.includes('--preparar');
  const [email, displayName] = args.filter((a) => a !== '--preparar');
  const env = readEnv();
  if (!env.B4A_APP_ID || (!prepareOnly && !env.B4A_MASTER_KEY)) {
    console.error('Faltam no .env.contas: ' + [!env.B4A_APP_ID && 'APPLICATION_ID', !env.B4A_MASTER_KEY && 'MASTER_KEY'].filter(Boolean).join(', ') + '.');
    process.exit(1);
  }
  const M = {
    'X-Parse-Application-Id': env.B4A_APP_ID,
    'X-Parse-Master-Key': env.B4A_MASTER_KEY,
    'Content-Type': 'application/json',
  };

  writeParseLocal(env.B4A_APP_ID, env.B4A_APP_NAME);
  if (prepareOnly) {
    if (env.B4A_JS_KEY) writeFrontendConfig(env.B4A_APP_ID, env.B4A_JS_KEY);
    console.log('backend/.parse.local gravado' + (env.B4A_JS_KEY ? ' e assets/js/config.js preenchido.' : '. Falta B4A_JS_KEY para o config.js.'));
    console.log('Agora: cd backend && b4a deploy');
    return;
  }

  console.log('1/6 Fechando as classes (blog-setup)...');
  console.log('    ' + await runJob(M, 'blog-setup'));

  console.log('2/6 Conta da administradora...');
  if (!email || !displayName) {
    console.log('    pulado: informe e-mail e nome para criar a conta.');
  } else if (await userExists(M, email)) {
    console.log('    já existe uma conta com este e-mail; nada foi alterado.');
  } else {
    const password = temporaryPassword();
    console.log('    ' + await runJob(M, 'blog-create-admin', { email, password, displayName }));
    fs.appendFileSync(ENV_FILE, [
      '',
      '# --- Painel do blog: primeiro acesso da administradora ----------------------',
      '# Entregue por canal seguro. Vale só para o primeiro login (o painel pede',
      '# uma senha nova). Depois do primeiro acesso, APAGUE estas linhas.',
      `PAINEL_EMAIL=${email}`,
      `PAINEL_SENHA_PROVISORIA=${password}`,
      '',
    ].join('\n'), { mode: 0o600 });
    console.log('    e-mail e senha provisória gravados no final do .env.contas.');
  }

  console.log('3/6 Carga inicial (blog-seed)...');
  try {
    console.log('    ' + await runJob(M, 'blog-seed'));
  } catch (e) {
    console.log('    ' + e.message);
  }

  console.log('4/6 Agendando a limpeza diária...');
  try {
    console.log('    ' + await scheduleDaily(M));
  } catch (e) {
    console.log('    não consegui agendar (' + e.message + '). Agende blog-daily pelo painel da Back4App.');
  }

  console.log('5/6 Configuração do site...');
  if (env.B4A_JS_KEY) {
    writeFrontendConfig(env.B4A_APP_ID, env.B4A_JS_KEY);
    console.log('    assets/js/config.js preenchido (Application ID e JavaScript Key).');
  } else {
    console.log('    pulado: falta B4A_JS_KEY no .env.contas.');
  }

  console.log('6/6 Conferindo o blog com a chave pública...');
  if (env.B4A_JS_KEY) {
    const { json } = await api({
      'X-Parse-Application-Id': env.B4A_APP_ID,
      'X-Parse-Javascript-Key': env.B4A_JS_KEY,
      'Content-Type': 'application/json',
    }, 'POST', '/functions/blog-category-list', {});
    console.log('    ' + (json.result && json.result.success ? 'blog respondendo.' : 'resposta inesperada: ' + JSON.stringify(json).slice(0, 200)));
    const closed = await fetch(SERVER + '/classes/Post', { headers: { 'X-Parse-Application-Id': env.B4A_APP_ID, 'X-Parse-Javascript-Key': env.B4A_JS_KEY } });
    console.log('    leitura direta de Post: ' + (closed.ok ? 'ABERTA (rode o blog-setup de novo!)' : 'bloqueada, como deve ser.'));
  } else {
    console.log('    pulado: falta B4A_JS_KEY.');
  }
  console.log('Pronto.');
})().catch((e) => { console.error(e.message); process.exit(1); });
