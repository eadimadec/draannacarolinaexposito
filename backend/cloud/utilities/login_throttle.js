const crypto = require('crypto');

// Limite de tentativas de login, contra quem tenta adivinhar senhas.
// - MAX_PER_EMAIL senhas erradas para o mesmo e-mail em WINDOW_MINUTES
//   bloqueiam esse e-mail até a tentativa mais antiga sair da janela.
// - MAX_PER_IP erros vindos da mesma origem (vários e-mails) fazem o mesmo
//   com a origem.
// O e-mail e o IP são guardados só como hash. O bloqueio vale igual para
// e-mails que não existem, para não revelar quem tem conta.
const LoginAttempt = Parse.Object.extend('LoginAttempt');

const WINDOW_MINUTES = 15;
const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 20;

// O "sal" do hash vem, nesta ordem: da variável de ambiente LOGIN_HASH_SALT,
// do parâmetro loginHashSalt do Parse Config (só a master key lê; o job
// blog-setup cria um valor aleatório) ou, em último caso, de um valor fixo.
let saltPromise = null;

async function getSalt() {
  if (process.env.LOGIN_HASH_SALT) return process.env.LOGIN_HASH_SALT;
  if (!saltPromise) {
    saltPromise = Parse.Config.get({ useMasterKey: true })
      .then((config) => config.get('loginHashSalt') || 'draannacarolina-painel')
      .catch(() => { saltPromise = null; return 'draannacarolina-painel'; });
  }
  return saltPromise;
}

// Cria o sal no Parse Config se ainda não existir. Chamado pelo blog-setup.
async function ensureSalt() {
  if (process.env.LOGIN_HASH_SALT) return 'variável de ambiente';
  const config = await Parse.Config.get({ useMasterKey: true });
  if (config.get('loginHashSalt')) return 'já existia';
  await Parse.Config.save({ loginHashSalt: crypto.randomBytes(32).toString('hex') }, { loginHashSalt: true });
  saltPromise = null;
  return 'criado';
}

async function hash(kind, value) {
  const salt = await getSalt();
  return crypto.createHash('sha256').update(salt + ':' + kind + ':' + (value || 'desconhecido')).digest('hex');
}

function windowStart(now) {
  return new Date(now.getTime() - WINDOW_MINUTES * 60000);
}

// Minutos até a tentativa mais antiga da janela expirar.
async function minutesLeft(field, value, now) {
  const oldest = await new Parse.Query(LoginAttempt)
    .equalTo(field, value)
    .greaterThan('createdAt', windowStart(now))
    .ascending('createdAt')
    .first({ useMasterKey: true });
  if (!oldest) return 1;
  const freeAt = oldest.createdAt.getTime() + WINDOW_MINUTES * 60000;
  return Math.max(1, Math.ceil((freeAt - now.getTime()) / 60000));
}

async function countFailures(field, value, now) {
  return new Parse.Query(LoginAttempt)
    .equalTo(field, value)
    .greaterThan('createdAt', windowStart(now))
    .count({ useMasterKey: true });
}

// Chame antes de conferir a senha: recusa se o e-mail ou a origem já
// passaram do limite.
async function assertAllowed(email, ip) {
  const now = new Date();
  const emailHash = await hash('email', email);
  if ((await countFailures('emailHash', emailHash, now)) >= MAX_PER_EMAIL) {
    const minutes = await minutesLeft('emailHash', emailHash, now);
    throw new Error('Muitas tentativas de login para este e-mail. Tente de novo em ' + minutes + ' min ou use "Esqueci a senha".');
  }
  const ipHash = await hash('ip', ip);
  if ((await countFailures('ipHash', ipHash, now)) >= MAX_PER_IP) {
    const minutes = await minutesLeft('ipHash', ipHash, now);
    throw new Error('Muitas tentativas de login a partir desta rede. Tente de novo em ' + minutes + ' min.');
  }
}

async function recordFailure(email, ip) {
  const attempt = new LoginAttempt();
  attempt.set('emailHash', await hash('email', email));
  attempt.set('ipHash', await hash('ip', ip));
  attempt.setACL(new Parse.ACL());
  await attempt.save(null, { useMasterKey: true });
}

// Login certo zera os erros daquele e-mail.
async function clearFailures(email) {
  const found = await new Parse.Query(LoginAttempt)
    .equalTo('emailHash', await hash('email', email))
    .limit(1000)
    .find({ useMasterKey: true });
  if (found.length) {
    await Parse.Object.destroyAll(found, { useMasterKey: true });
  }
}

// Apaga tentativas antigas (chamado pelo job diário).
async function purgeOld() {
  const old = await new Parse.Query(LoginAttempt)
    .lessThan('createdAt', new Date(Date.now() - 24 * 3600e3))
    .limit(1000)
    .find({ useMasterKey: true });
  if (old.length) {
    await Parse.Object.destroyAll(old, { useMasterKey: true });
  }
  return old.length;
}

module.exports = {
  LoginAttempt,
  MAX_PER_EMAIL,
  WINDOW_MINUTES,
  assertAllowed,
  recordFailure,
  clearFailures,
  purgeOld,
  ensureSalt,
};
