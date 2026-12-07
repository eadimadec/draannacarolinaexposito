const validators = require('./validators');
const permissions = require('./permissions');

const UserProfile = Parse.Object.extend('UserProfile');

// Sessão do painel vale 7 dias; depois disso é preciso entrar de novo.
const SESSION_DAYS = 7;

function requireUser(req) {
  if (!req.user) {
    throw new Error('Sessão expirada. Entre novamente.');
  }
  return req.user;
}

async function findSession(token) {
  if (!token) return null;
  return new Parse.Query(Parse.Session).equalTo('sessionToken', token).first({ useMasterKey: true });
}

// Além da validade do próprio Parse (1 ano), a sessão do painel tem prazo
// próprio de SESSION_DAYS, gravado no login. Vencida, é apagada na hora.
async function requireFreshSession(req) {
  const user = requireUser(req);
  const session = await findSession(user.getSessionToken());
  const limit = session && session.get('painelExpiresAt');
  if (!session || !(limit instanceof Date) || limit.getTime() < Date.now()) {
    if (session) {
      await session.destroy({ useMasterKey: true });
    }
    throw new Error('Sessão expirada. Entre novamente.');
  }
  return user;
}

async function getUserProfile(user) {
  return new Parse.Query(UserProfile).equalTo('user', user).first({ useMasterKey: true });
}

// Só entra no painel quem tem um UserProfile ativo com perfil conhecido. Um
// usuário criado por fora (ex.: direto na API) não tem perfil e fica de fora.
async function requireMember(req, options) {
  const user = await requireFreshSession(req);
  const profile = await getUserProfile(user);
  if (!profile || permissions.ROLE_KEYS.indexOf(profile.get('role')) === -1) {
    throw new Error('Esta conta não tem acesso ao painel.');
  }
  if (profile.get('isActive') === false) {
    throw new Error('Acesso bloqueado. Fale com a administradora do painel.');
  }
  // Com senha provisória, só dá para trocar a senha (e sair).
  if (profile.get('mustChangePassword') === true && !(options && options.allowPasswordChange)) {
    throw new Error('Troque a senha provisória para continuar.');
  }
  return { user, profile, role: profile.get('role') };
}

async function requirePermission(req, permission) {
  const context = await requireMember(req);
  if (!permissions.can(context.role, permission)) {
    throw new Error('Seu perfil não tem permissão para isso.');
  }
  return context;
}

function can(context, permission) {
  return permissions.can(context.role, permission);
}

function actorName(context) {
  return validators.sanitizeString(
    context.profile.get('displayName'),
    validators.sanitizeString(context.user.get('email'), 'Usuário'),
  );
}

function toSessionPayload(user, profile, sessionToken) {
  const role = profile.get('role') || '';
  return {
    userId: user.id,
    profileId: profile.id,
    email: user.get('email') || user.get('username') || '',
    displayName: profile.get('displayName') || '',
    role,
    roleLabel: permissions.ROLES[role] ? permissions.ROLES[role].label : '',
    permissions: permissions.permissionsFor(role),
    mustChangePassword: profile.get('mustChangePassword') === true,
    sessionToken: sessionToken || '',
  };
}

// Marca a validade da sessão recém-criada do painel.
async function limitSession(sessionToken) {
  const session = await findSession(sessionToken);
  if (session) {
    session.set('painelExpiresAt', new Date(Date.now() + SESSION_DAYS * 864e5));
    await session.save(null, { useMasterKey: true });
  }
}

// Encerra as sessões da pessoa, menos a indicada.
async function revokeSessions(user, keepToken) {
  const query = new Parse.Query(Parse.Session).equalTo('user', user);
  if (keepToken) {
    query.notEqualTo('sessionToken', keepToken);
  }
  const sessions = await query.find({ useMasterKey: true });
  if (sessions.length) {
    await Parse.Object.destroyAll(sessions, { useMasterKey: true });
  }
}

module.exports = {
  UserProfile,
  SESSION_DAYS,
  requireUser,
  requireFreshSession,
  getUserProfile,
  requireMember,
  requirePermission,
  can,
  actorName,
  toSessionPayload,
  limitSession,
  revokeSessions,
};
