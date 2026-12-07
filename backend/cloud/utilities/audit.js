const AuditLog = Parse.Object.extend('AuditLog');

// Registro simples de quem fez o quê. `details` é opcional e guarda os dados
// estruturados da ação; `entryId` sobe para o topo para dar para filtrar o
// histórico de um registro específico.
async function setAudit(user, action, info, traceId, details) {
  if (!user) {
    return;
  }

  const audit = new AuditLog();
  audit.set('user', user);
  audit.set('action', action);
  audit.set('info', info);
  audit.set('traceId', traceId);
  if (details && typeof details === 'object') {
    audit.set('details', details);
    if (details.entryId) {
      audit.set('entryId', details.entryId);
    }
  }
  audit.setACL(new Parse.ACL());
  await audit.save(null, { useMasterKey: true });
}

module.exports = {
  AuditLog,
  setAudit,
};
