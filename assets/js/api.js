// Cliente mínimo das cloud functions. Toda função responde no envelope
// { success, response, error }; aqui ele é desembrulhado: devolve `response`
// ou lança um Error com a mensagem pronta para mostrar.
(() => {
    const cfg = window.SITE_BACKEND || {};

    const isConfigured = () => Boolean(cfg.serverURL && cfg.appId && cfg.javascriptKey);

    async function call(name, params, options) {
        if (!isConfigured()) {
            const err = new Error("O blog ainda não foi conectado ao servidor.");
            err.code = "not_configured";
            throw err;
        }
        const headers = {
            "Content-Type": "application/json",
            "X-Parse-Application-Id": cfg.appId,
            "X-Parse-Javascript-Key": cfg.javascriptKey,
        };
        const token = options && options.sessionToken;
        if (token) headers["X-Parse-Session-Token"] = token;

        let res;
        try {
            res = await fetch(`${cfg.serverURL}/functions/${encodeURIComponent(name)}`, {
                method: "POST",
                headers,
                body: JSON.stringify(params || {}),
                signal: options && options.signal,
            });
        } catch (e) {
            if (e.name === "AbortError") throw e;
            const err = new Error("Sem conexão com o servidor. Confira a internet e tente de novo.");
            err.code = "network";
            throw err;
        }

        let body = null;
        try { body = await res.json(); } catch (e) { /* resposta vazia */ }

        // Sessão inválida no nível do Parse (token apagado ou vencido).
        if (body && body.code === 209) {
            const err = new Error("Sessão expirada. Entre novamente.");
            err.code = "session";
            throw err;
        }
        const result = body && body.result;
        if (!result) {
            const err = new Error((body && body.error) || "Não foi possível concluir. Tente de novo em instantes.");
            err.code = "server";
            throw err;
        }
        if (!result.success) {
            const err = new Error(result.error || "Não foi possível concluir.");
            err.code = /Sessão expirada/.test(result.error || "") ? "session" : "rule";
            throw err;
        }
        return result.response;
    }

    window.SiteApi = { call, isConfigured };
})();
