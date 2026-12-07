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

// As mensagens escritas por nós (throw new Error('...')) vão para a tela. Erros
// internos (do Parse, do banco ou bugs como TypeError) podem revelar detalhes
// do servidor: vão só para o log, e o usuário recebe uma mensagem genérica com
// o traceId para localizar o erro.
const INTERNAL_ERRORS = [TypeError, ReferenceError, SyntaxError, RangeError];
function publicMessage(error, traceId) {
  if (typeof error === 'string') return error;
  if (!error) return 'Erro inesperado.';
  const isParse = typeof Parse !== 'undefined' && error instanceof Parse.Error;
  const isInternal = isParse || INTERNAL_ERRORS.some((T) => error instanceof T) || /mongo|E11000|ECONN|ETIMEDOUT/i.test(error.message || '');
  if (!isInternal) return error.message || 'Erro inesperado.';
  console.error('[' + traceId + ']', error && (error.stack || error.message));
  if (isParse && error.code === 101) return 'Item não encontrado. Ele pode ter sido excluído.';
  if (isParse && error.code === 209) return 'Sessão expirada. Entre novamente.';
  return 'Não foi possível concluir agora. Tente de novo em instantes. (código ' + traceId + ')';
}

function fail(traceId, error) {
  return {
    success: false,
    response: null,
    error: publicMessage(error, traceId),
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
