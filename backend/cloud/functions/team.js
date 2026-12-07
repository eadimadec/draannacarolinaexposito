const crypto = require('crypto');
const response = require('../utilities/response');
const validators = require('../utilities/validators');
const authUtils = require('../utilities/auth');
const auditUtils = require('../utilities/audit');
const permissions = require('../utilities/permissions');
const schema = require('../utilities/schema');

const { PERMISSIONS } = permissions;

function mapMember(profile) {
  const user = profile.get('user');
  const role = profile.get('role') || '';
  return {
    id: profile.id,
    userId: user ? user.id : '',
    email: user ? user.get('email') || user.get('username') || '' : '',
    displayName: profile.get('displayName') || '',
    bio: profile.get('bio') || '',
    role,
    roleLabel: permissions.ROLES[role] ? permissions.ROLES[role].label : role,
    isActive: profile.get('isActive') !== false,
    mustChangePassword: profile.get('mustChangePassword') === true,
    createdAt: profile.createdAt ? profile.createdAt.toISOString() : null,
  };
}

// Senha provisória legível: 4 grupos de 4 caracteres, sem letras ambíguas.
function temporaryPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(16);
  let out = '';
  for (let i = 0; i < 16; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
    if (i % 4 === 3 && i < 15) out += '-';
  }
  // Garante número e letra, exigidos pela validação.
  return out + '-7a';
}

// Cria o usuário e o perfil de acesso. A senha é sempre provisória: no
// primeiro login o painel pede uma senha nova.
async function createMember({ email, password, displayName, role }) {
  await schema.ensureLocked();
  const normalizedEmail = validators.assertValidEmail(email, 'e-mail');
  const name = validators.assertText(displayName, 'o nome', { required: true, min: 2, max: 80 });
  const normalizedRole = validators.assertEnum(role || 'AUTHOR', permissions.ROLE_KEYS, 'perfil');

  let user = await new Parse.Query(Parse.User).equalTo('email', normalizedEmail).first({ useMasterKey: true });
  if (user) {
    const existing = await authUtils.getUserProfile(user);
    if (existing) {
      throw new Error('Já existe um acesso com este e-mail.');
    }
  } else {
    user = new Parse.User();
    user.set('username', normalizedEmail);
    user.set('email', normalizedEmail);
    user.set('password', validators.assertPasswordStrength(password));
    user.setACL(new Parse.ACL());
    await user.signUp(null, { useMasterKey: true });
  }

  const profile = new authUtils.UserProfile();
  profile.set('user', user);
  profile.set('displayName', name);
  profile.set('role', normalizedRole);
  profile.set('isActive', true);
  profile.set('mustChangePassword', true);
  profile.setACL(new Parse.ACL());
  await profile.save(null, { useMasterKey: true });
  profile.set('user', user);
  return profile;
}

response.defineCloudFunction('painel-team-roles', async (req) => {
  await authUtils.requireMember(req);
  return { items: permissions.roleList() };
});

response.defineCloudFunction('painel-team-list', async (req) => {
  await authUtils.requirePermission(req, PERMISSIONS.TEAM_MANAGE);
  const profiles = await new Parse.Query(authUtils.UserProfile)
    .include('user')
    .ascending('displayName')
    .limit(200)
    .find({ useMasterKey: true });
  return { items: profiles.map(mapMember) };
});

// Cria um acesso e devolve a senha provisória UMA vez, para quem criou repassar.
response.defineCloudFunction('painel-team-create', async (req, traceId) => {
  const context = await authUtils.requirePermission(req, PERMISSIONS.TEAM_MANAGE);
  const params = req.params || {};
  const password = temporaryPassword();
  const profile = await createMember({
    email: params.email,
    displayName: params.displayName,
    role: params.role,
    password,
  });
  await auditUtils.setAudit(context.user, 'team_create', 'Acesso criado para ' + profile.get('displayName'), traceId, {
    entryId: profile.id,
    role: profile.get('role'),
  });
  return { item: mapMember(profile), temporaryPassword: password };
});

response.defineCloudFunction('painel-team-update', async (req, traceId) => {
  const context = await authUtils.requirePermission(req, PERMISSIONS.TEAM_MANAGE);
  const params = req.params || {};
  const id = validators.assertObjectId(params.id, 'id');
  const profile = await new Parse.Query(authUtils.UserProfile).include('user').get(id, { useMasterKey: true });
  const isSelf = profile.get('user') && profile.get('user').id === context.user.id;

  if (params.role !== undefined) {
    const role = validators.assertEnum(params.role, permissions.ROLE_KEYS, 'perfil');
    if (isSelf && role !== 'ADMIN') {
      throw new Error('Você não pode remover o seu próprio acesso de administradora.');
    }
    profile.set('role', role);
  }
  if (params.isActive !== undefined) {
    if (isSelf && params.isActive === false) {
      throw new Error('Você não pode bloquear o seu próprio acesso.');
    }
    profile.set('isActive', params.isActive === true);
  }
  if (params.displayName !== undefined) {
    profile.set('displayName', validators.assertText(params.displayName, 'o nome', { required: true, min: 2, max: 80 }));
  }
  await profile.save(null, { useMasterKey: true });

  // Bloqueio derruba as sessões abertas da pessoa na hora.
  if (profile.get('isActive') === false && profile.get('user')) {
    await authUtils.revokeSessions(profile.get('user'));
  }

  await auditUtils.setAudit(context.user, 'team_update', 'Acesso atualizado: ' + profile.get('displayName'), traceId, {
    entryId: profile.id,
  });
  return { item: mapMember(profile) };
});

// Define uma senha provisória nova (ex.: a pessoa esqueceu a senha e o e-mail
// de redefinição não chegou). Derruba as sessões abertas dela.
response.defineCloudFunction('painel-team-reset-password', async (req, traceId) => {
  const context = await authUtils.requirePermission(req, PERMISSIONS.TEAM_MANAGE);
  const id = validators.assertObjectId(req.params && req.params.id, 'id');
  const profile = await new Parse.Query(authUtils.UserProfile).include('user').get(id, { useMasterKey: true });
  const user = profile.get('user');
  if (!user) {
    throw new Error('Acesso sem usuário vinculado.');
  }
  if (user.id === context.user.id) {
    throw new Error('Para trocar a sua própria senha, use "Minha conta".');
  }
  const password = temporaryPassword();
  user.set('password', password);
  await user.save(null, { useMasterKey: true });
  profile.set('mustChangePassword', true);
  await profile.save(null, { useMasterKey: true });
  await authUtils.revokeSessions(user);

  await auditUtils.setAudit(context.user, 'team_reset_password', 'Senha provisória definida para ' + profile.get('displayName'), traceId, {
    entryId: profile.id,
  });
  return { item: mapMember(profile), temporaryPassword: password };
});

module.exports = { createMember, mapMember, temporaryPassword };
