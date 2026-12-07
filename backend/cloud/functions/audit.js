const response = require('../utilities/response');
const validators = require('../utilities/validators');
const authUtils = require('../utilities/auth');
const { AuditLog } = require('../utilities/audit');
const { PERMISSIONS } = require('../utilities/permissions');

// Histórico de ações do painel (só para quem tem audit.read).
response.defineCloudFunction('painel-audit-list', async (req) => {
  await authUtils.requirePermission(req, PERMISSIONS.AUDIT_READ);
  const params = req.params || {};
  const page = validators.assertPage(params.page);
  const size = 50;
  const query = new Parse.Query(AuditLog).descending('createdAt');
  if (params.entryId) {
    query.equalTo('entryId', validators.assertObjectId(params.entryId, 'registro'));
  }
  const [total, logs] = await Promise.all([
    query.count({ useMasterKey: true }),
    query.skip((page - 1) * size).limit(size).find({ useMasterKey: true }),
  ]);

  // Nome de quem fez cada ação, a partir do perfil.
  const userIds = Array.from(new Set(logs.map((l) => l.get('user') && l.get('user').id).filter(Boolean)));
  const names = {};
  if (userIds.length) {
    const users = userIds.map((id) => { const u = new Parse.User(); u.id = id; return u; });
    const profiles = await new Parse.Query(authUtils.UserProfile).containedIn('user', users).limit(200).find({ useMasterKey: true });
    profiles.forEach((p) => { names[p.get('user').id] = p.get('displayName'); });
  }

  return {
    items: logs.map((log) => ({
      id: log.id,
      action: log.get('action') || '',
      info: log.get('info') || '',
      who: names[log.get('user') && log.get('user').id] || '',
      entryId: log.get('entryId') || '',
      createdAt: log.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize: size,
  };
});
