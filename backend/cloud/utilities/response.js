function createTraceId() {
  return 'trace-' + Date.now() + '-' + Math.random().toString(16).slice(2, 10);
}

function ok(traceId, payload) {
  return {
    success: true,
    response: payload,
    error: null,
    traceId: traceId,
  };
}

function fail(traceId, error) {
  return {
    success: false,
    response: null,
    error: typeof error === 'string' ? error : (error && error.message) || 'Erro inesperado.',
    traceId: traceId,
  };
}

// Toda cloud function responde no mesmo envelope { success, response, error },
// que o ApiService do CRM desembrulha. Erros viram `success: false` em vez de
// HTTP 400, para a mensagem chegar intacta ao usuário.
function defineCloudFunction(name, handler) {
  Parse.Cloud.define(name, async function (req) {
    const traceId = createTraceId();

    try {
      // Garante as classes fechadas antes de qualquer função (uma vez por processo).
      await require('./schema').ensureLocked();
      const payload = await handler(req, traceId);
      return ok(traceId, payload);
    } catch (error) {
      return fail(traceId, error);
    }
  });
}

module.exports = {
  createTraceId,
  ok,
  fail,
  defineCloudFunction,
};
