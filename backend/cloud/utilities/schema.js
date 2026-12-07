// Fechamento das classes. Nenhuma classe aceita leitura ou escrita direta
// pela API (nem com a JavaScript Key que fica no site): tudo passa pelas
// cloud functions, que conferem login, perfil e validam os dados.

const LOCKED_CLASSES = [
  'Post',
  'PostRevision',
  'Category',
  'Media',
  'UserProfile',
  'AuditLog',
  'LoginAttempt',
];

const NO_ACCESS = {
  find: {},
  count: {},
  get: {},
  create: {},
  update: {},
  delete: {},
  addField: {},
  protectedFields: { '*': [] },
};

async function lockClass(className) {
  const schema = new Parse.Schema(className);
  let exists = true;
  try {
    await schema.get();
  } catch (error) {
    exists = false;
  }
  schema.setCLP(NO_ACCESS);
  if (exists) {
    await schema.update();
  } else {
    await schema.save();
  }
}

// Cria as classes, fecha o acesso direto e também bloqueia o cadastro
// público de usuários (_User) e os papéis do Parse (_Role), que o painel não usa.
async function lockAllClasses(report) {
  const log = report || (() => {});
  for (const className of LOCKED_CLASSES) {
    log('Bloqueando ' + className + '...');
    await lockClass(className);
  }
  log('Bloqueando cadastro público de usuários...');
  await lockClass('_User');
  log('Bloqueando papéis (_Role)...');
  await lockClass('_Role');
  // O site não usa notificações push: ninguém precisa gravar instalações.
  log('Bloqueando instalações (_Installation)...');
  await lockClass('_Installation');
  const extras = await lockUnknownClasses(log);
  return LOCKED_CLASSES.concat('_User', '_Role', '_Installation', extras);
}

// Classes do sistema que o próprio Parse protege (sessões, jobs, config...).
const SYSTEM_CLASSES = ['_Session', '_PushStatus', '_JobStatus', '_JobSchedule', '_Audience', '_Hooks',
  '_GlobalConfig', '_GraphQLConfig', '_Idempotency', '_SCHEMA', '_Join'];

// Qualquer outra classe que exista no banco (ex.: a B4aVehicle de exemplo da
// Back4App, ou uma criada por alguém pela API) também é fechada: o blog não
// usa nada fora da lista acima.
async function lockUnknownClasses(log) {
  const known = new Set(LOCKED_CLASSES.concat('_User', '_Role', '_Installation', SYSTEM_CLASSES));
  const all = await Parse.Schema.all();
  const extras = all.map((c) => c.className).filter((name) => !known.has(name) && !name.startsWith('_'));
  for (const name of extras) {
    log('Bloqueando classe extra ' + name + '...');
    await lockClass(name);
  }
  return extras;
}

// Classes novas nascem com permissão pública no Parse. Antes do primeiro uso
// em cada processo, garantimos que estão fechadas, mesmo que o job de
// configuração não tenha rodado depois de uma classe nova.
// Fecha tudo uma vez por processo: as classes do blog, _User, _Role e
// _Installation, e cria o sal do limite de login. Roda ao subir o servidor e
// antes das funções, então a proteção não depende de alguém rodar o job.
let lockedOnce = null;
function ensureLocked() {
  if (!lockedOnce) {
    lockedOnce = lockAllClasses()
      .then(() => require('./login_throttle').ensureSalt())
      .catch((error) => {
      lockedOnce = null;
      throw error;
    });
  }
  return lockedOnce;
}

module.exports = {
  LOCKED_CLASSES,
  lockClass,
  lockAllClasses,
  ensureLocked,
};
