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
  return LOCKED_CLASSES.concat('_User', '_Role', '_Installation');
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
