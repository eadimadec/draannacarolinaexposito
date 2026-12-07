const response = require('../utilities/response');
const validators = require('../utilities/validators');
const authUtils = require('../utilities/auth');
const auditUtils = require('../utilities/audit');
const loginThrottle = require('../utilities/login_throttle');

// Login do painel. Erros de senha contam para o limite de tentativas (por
// e-mail e por origem); a mensagem é a mesma exista ou não o e-mail.
response.defineCloudFunction('painel-auth-signin', async (req, traceId) => {
  const params = req.params || {};
  validators.requireFields(params, ['email', 'password']);
  const email = validators.assertValidEmail(params.email, 'e-mail');
  await loginThrottle.assertAllowed(email, req.ip);

  let user;
  try {
    user = await Parse.User.logIn(email, params.password.toString());
  } catch (error) {
    await loginThrottle.recordFailure(email, req.ip);
    throw new Error('E-mail ou senha incorretos.');
  }

  const profile = await authUtils.getUserProfile(user);
  if (!profile || profile.get('isActive') === false) {
    await authUtils.revokeSessions(user);
    throw new Error(profile ? 'Acesso bloqueado. Fale com a administradora do painel.' : 'Esta conta não tem acesso ao painel.');
  }
  await loginThrottle.clearFailures(email);
  await authUtils.limitSession(user.getSessionToken());

  await auditUtils.setAudit(user, 'signin', 'Entrou no painel', traceId);
  return authUtils.toSessionPayload(user, profile, user.getSessionToken());
});

response.defineCloudFunction('painel-auth-me', async (req) => {
  const context = await authUtils.requireMember(req, { allowPasswordChange: true });
  return authUtils.toSessionPayload(context.user, context.profile, req.user.getSessionToken());
});

response.defineCloudFunction('painel-auth-signout', async (req, traceId) => {
  const user = authUtils.requireUser(req);
  const token = req.user.getSessionToken();
  if (token) {
    const session = await new Parse.Query(Parse.Session)
      .equalTo('sessionToken', token)
      .first({ useMasterKey: true });
    if (session) {
      await session.destroy({ useMasterKey: true });
    }
  }
  await auditUtils.setAudit(user, 'signout', 'Saiu do painel', traceId);
  return { signedOut: true };
});

// Troca a própria senha. Confere a atual, grava a nova, derruba as outras
// sessões e devolve uma sessão nova para o painel continuar aberto.
response.defineCloudFunction('painel-auth-change-password', async (req, traceId) => {
  const context = await authUtils.requireMember(req, { allowPasswordChange: true });
  const params = req.params || {};
  const currentPassword = (params.currentPassword || '').toString();
  const newPassword = validators.assertPasswordStrength(params.newPassword);
  const email = context.user.get('email') || context.user.get('username');

  await loginThrottle.assertAllowed(email, req.ip);
  try {
    await Parse.User.logIn(email, currentPassword);
  } catch (error) {
    await loginThrottle.recordFailure(email, req.ip);
    throw new Error('A senha atual está incorreta.');
  }
  if (newPassword === currentPassword) {
    throw new Error('A nova senha precisa ser diferente da atual.');
  }
  if (newPassword.toLowerCase().includes(email.split('@')[0].toLowerCase())) {
    throw new Error('A senha não pode conter o seu e-mail.');
  }

  const user = await new Parse.Query(Parse.User).get(context.user.id, { useMasterKey: true });
  user.set('password', newPassword);
  await user.save(null, { useMasterKey: true });
  context.profile.set('mustChangePassword', false);
  await context.profile.save(null, { useMasterKey: true });

  const fresh = await Parse.User.logIn(email, newPassword);
  await authUtils.revokeSessions(user, fresh.getSessionToken());
  await authUtils.limitSession(fresh.getSessionToken());

  await auditUtils.setAudit(context.user, 'password_change', 'Senha alterada', traceId);
  return authUtils.toSessionPayload(user, context.profile, fresh.getSessionToken());
});

// "Esqueci a senha": pede à Back4App o e-mail de redefinição. Responde
// sempre igual, para não revelar quais e-mails têm acesso.
response.defineCloudFunction('painel-auth-forgot-password', async (req) => {
  const email = validators.assertValidEmail(req.params && req.params.email, 'e-mail');
  try {
    await loginThrottle.assertAllowed(email, req.ip);
    const user = await new Parse.Query(Parse.User).equalTo('email', email).first({ useMasterKey: true });
    const profile = user ? await authUtils.getUserProfile(user) : null;
    if (profile && profile.get('isActive') !== false) {
      await Parse.User.requestPasswordReset(email);
    }
    // Conta como tentativa, para o pedido não virar uma forma de bombardear a caixa de e-mail.
    await loginThrottle.recordFailure(email, req.ip);
  } catch (error) {
    console.error('painel-auth-forgot-password: ' + (error && error.message));
  }
  return { requested: true };
});

// Dados da própria conta exibidos como autora nos posts.
response.defineCloudFunction('painel-auth-profile', async (req, traceId) => {
  const context = await authUtils.requireMember(req);
  const params = req.params || {};
  if (params.displayName !== undefined) {
    context.profile.set('displayName', validators.assertText(params.displayName, 'o nome', { required: true, min: 2, max: 80 }));
  }
  if (params.bio !== undefined) {
    context.profile.set('bio', validators.assertText(params.bio, 'a apresentação', { max: 280 }));
  }
  await context.profile.save(null, { useMasterKey: true });
  await auditUtils.setAudit(context.user, 'profile_update', 'Perfil atualizado', traceId);
  return authUtils.toSessionPayload(context.user, context.profile, req.user.getSessionToken());
});
