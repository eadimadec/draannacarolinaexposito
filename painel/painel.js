// Painel do blog. Página única com rotas por hash (#/posts, #/posts/ID...).
// Segurança: todo texto vindo do servidor entra por textContent (função h);
// só a pré-visualização usa o conversor de Markdown, que escapa HTML.
// O backend confere login e permissão em toda chamada; o que o painel
// esconde por perfil é só conveniência visual.
(() => {
    // Não funciona dentro de iframe (proteção contra clickjacking).
    if (window.top !== window.self) {
        document.documentElement.textContent = "";
        return;
    }

    const api = window.SiteApi;

    // replaceChildren/append nativos escrevem "null" para itens vazios; aqui
    // eles são ignorados, para montar telas com condições (cond ? el : null).
    ["replaceChildren", "append", "prepend"].forEach((method) => {
        const native = Element.prototype[method];
        if (native.__clean) return;
        const clean = function (...kids) { return native.apply(this, kids.flat().filter((k) => k !== null && k !== undefined && k !== false)); };
        clean.__clean = true;
        Element.prototype[method] = clean;
    });

    const md = window.Markdown;
    const SESSION_KEY = "painel.session";
    const BACKUP_PREFIX = "painel.backup.";

    /* ================= Utilidades ================= */

    // Ícones da barra do editor (traço, 24×24), montados sem HTML embutido.
    const ICON_PATHS = {
        heading: "M5 5v14M15 5v14M5 12h10M19 10l2-1v10",
        bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z",
        italic: "M11 5h7M6 19h7M14 5l-4 14",
        list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
        olist: "M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M3.5 13.5a1.5 1.5 0 1 1 2.6 1L3.5 18h3",
        link: "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1",
        image: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01",
        callout: "M12 4l9 16H3zM12 10v4M12 17h.01",
        help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01",
    };
    function svgIcon(name) {
        const NS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("class", "ico-tool");
        const path = document.createElementNS(NS, "path");
        path.setAttribute("d", ICON_PATHS[name] || "");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "1.8");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        svg.appendChild(path);
        return svg;
    }

    function h(tag, attrs, ...children) {
        const el = document.createElement(tag);
        Object.entries(attrs || {}).forEach(([k, v]) => {
            if (v === null || v === undefined || v === false) return;
            if (k === "class") el.className = v;
            else if (k === "text") el.textContent = v;
            else if (k === "value") el.value = v;
            else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
            else el.setAttribute(k, v === true ? "" : v);
        });
        children.flat().forEach((c) => {
            if (c === null || c === undefined || c === false) return;
            el.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
        });
        return el;
    }
    const $ = (sel, root) => (root || document).querySelector(sel);
    const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];

    const fmtDateTime = (iso) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
    const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }) : "";
    const fmtSize = (bytes) => bytes > 1048576 ? (bytes / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";
    // <input type="datetime-local"> trabalha em horário local, sem fuso.
    const toLocalInput = (iso) => {
        if (!iso) return "";
        const d = new Date(iso);
        const pad = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };
    const fromLocalInput = (value) => value ? new Date(value).toISOString() : "";
    const initials = (name) => (name || "?").replace(/^(dra?\.?|dr\.?)\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
    const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
    const slugify = (text) => (text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
    const postPublicUrl = (slug) => `/blog/post.html?p=${encodeURIComponent(slug)}`;

    function busy(button, on) {
        if (!button) return;
        button.classList.toggle("is-busy", on);
        button.disabled = on;
    }

    function toast(message, kind) {
        const el = h("div", { class: "toast" + (kind === "error" ? " is-error" : ""), text: message });
        $("[data-toasts]").appendChild(el);
        setTimeout(() => el.remove(), kind === "error" ? 6500 : 3500);
    }

    // Diálogo genérico. Devolve uma Promise com o valor de quem fechou.
    // Cada diálogo é um <dialog> novo, para um poder abrir sobre o outro
    // (ex.: confirmar a restauração dentro da lista de versões).
    function openModal({ title, body, actions, wide, onOpen }) {
        const dialog = h("dialog", { class: "modal" + (wide ? " is-wide" : "") });
        document.body.appendChild(dialog);
        return new Promise((resolve) => {
            const close = (value) => { resolve(value); dialog.close(); };
            const foot = (actions || []).map((a) => h("button", {
                type: "button",
                class: "pbtn " + (a.class || "pbtn-ghost"),
                text: a.label,
                onclick: async (e) => {
                    if (a.handler) {
                        const btn = e.currentTarget;
                        busy(btn, true);
                        try {
                            const result = await a.handler();
                            if (result !== false) close(result === undefined ? a.value : result);
                        } catch (err) {
                            toast(err.message, "error");
                        } finally { busy(btn, false); }
                    } else {
                        close(a.value);
                    }
                },
            }));
            dialog.replaceChildren(
                h("div", { class: "modal-head" }, h("h2", { text: title }), h("button", { type: "button", class: "modal-close", "aria-label": "Fechar", onclick: () => close(undefined) }, "×")),
                h("div", { class: "modal-body" }, body),
                foot.length ? h("div", { class: "modal-foot" }, foot) : null,
            );
            dialog.addEventListener("close", () => { resolve(undefined); dialog.remove(); });
            dialog.showModal();
            if (onOpen) onOpen(dialog, close);
        });
    }

    async function confirmDialog(title, text, confirmLabel, danger) {
        const ok = await openModal({
            title,
            body: h("p", { text }),
            actions: [
                { label: "Cancelar", value: false, class: "pbtn-ghost" },
                { label: confirmLabel || "Confirmar", value: true, class: danger ? "pbtn-danger-solid" : "pbtn-primary" },
            ],
        });
        return ok === true;
    }

    function showSecret(title, intro, secret, after) {
        const copyBtn = h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", text: "Copiar" });
        copyBtn.addEventListener("click", async () => {
            try { await navigator.clipboard.writeText(secret); copyBtn.textContent = "Copiada"; } catch (e) { /* sem permissão */ }
        });
        return openModal({
            title,
            body: h("div", null,
                h("p", { text: intro }),
                h("div", { class: "secret" }, h("span", { text: secret }), copyBtn),
                h("p", { class: "hint", text: after }),
            ),
            actions: [{ label: "Já anotei", value: true, class: "pbtn-primary" }],
        });
    }

    /* ================= Sessão ================= */

    const state = { session: null, categories: null, leaveGuard: null };

    const loadSession = () => {
        try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; }
    };
    const saveSession = (s) => {
        state.session = s;
        if (s) localStorage.setItem(SESSION_KEY, JSON.stringify({ sessionToken: s.sessionToken }));
        else localStorage.removeItem(SESSION_KEY);
    };
    const can = (perm) => Boolean(state.session && state.session.permissions.includes(perm));

    async function call(name, params) {
        try {
            return await api.call(name, params, { sessionToken: state.session && state.session.sessionToken });
        } catch (err) {
            if (err.code === "session") {
                saveSession(null);
                state.leaveGuard = null;
                showView("login");
                setFormError("login", "Sua sessão expirou. Entre novamente.");
            }
            throw err;
        }
    }

    /* ================= Telas de acesso ================= */

    function showView(name) {
        $$("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });
        const first = $(`[data-view="${name}"] input`);
        if (first && name !== "app") setTimeout(() => first.focus(), 30);
    }
    function setFormError(form, message) {
        const el = $(`[data-form="${form}"] [data-error]`);
        if (el) el.textContent = message || "";
    }

    function bindAuthForms() {
        $$("[data-toggle-password]").forEach((btn) => btn.addEventListener("click", () => {
            const input = btn.parentElement.querySelector("input");
            const show = input.type === "password";
            input.type = show ? "text" : "password";
            btn.textContent = show ? "Ocultar" : "Mostrar";
            btn.setAttribute("aria-label", show ? "Ocultar senha" : "Mostrar senha");
        }));
        $$("[data-go]").forEach((btn) => btn.addEventListener("click", () => showView(btn.dataset.go)));
        $$("[data-action='signout']").forEach((btn) => btn.addEventListener("click", signOut));

        $("[data-form='login']").addEventListener("submit", async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const btn = $("button[type=submit]", form);
            setFormError("login", "");
            const email = form.email.value.trim();
            const password = form.password.value;
            if (!email || !password) { setFormError("login", "Informe e-mail e senha."); return; }
            busy(btn, true);
            try {
                const session = await api.call("painel-auth-signin", { email, password });
                form.password.value = "";
                saveSession(session);
                enter();
            } catch (err) {
                setFormError("login", err.message);
            } finally { busy(btn, false); }
        });

        $("[data-form='forgot']").addEventListener("submit", async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const btn = $("button[type=submit]", form);
            setFormError("forgot", "");
            $("[data-ok]", form).textContent = "";
            busy(btn, true);
            try {
                await api.call("painel-auth-forgot-password", { email: form.email.value.trim() });
                $("[data-ok]", form).textContent = "Pronto. Se o e-mail tiver acesso, o link chega em alguns minutos. Confira também a caixa de spam.";
            } catch (err) {
                setFormError("forgot", err.message);
            } finally { busy(btn, false); }
        });

        $("[data-form='force-password']").addEventListener("submit", async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const btn = $("button[type=submit]", form);
            setFormError("force-password", "");
            if (form.newPassword.value !== form.confirmPassword.value) {
                setFormError("force-password", "As duas senhas novas não são iguais.");
                return;
            }
            busy(btn, true);
            try {
                const session = await call("painel-auth-change-password", {
                    currentPassword: form.currentPassword.value,
                    newPassword: form.newPassword.value,
                });
                form.reset();
                saveSession(session);
                toast("Senha criada. Bem-vinda ao painel!");
                enter();
            } catch (err) {
                setFormError("force-password", err.message);
            } finally { busy(btn, false); }
        });
    }

    async function signOut() {
        if (state.leaveGuard && !(await state.leaveGuard())) return;
        state.leaveGuard = null;
        try { if (state.session) await api.call("painel-auth-signout", {}, { sessionToken: state.session.sessionToken }); } catch (e) { /* já expirada */ }
        saveSession(null);
        state.categories = null;
        location.hash = "";
        showView("login");
    }

    function enter() {
        const s = state.session;
        if (s.mustChangePassword) { showView("force-password"); return; }
        $("[data-me-name]").textContent = s.displayName;
        $("[data-me-role]").textContent = s.roleLabel;
        $("[data-me-initials]").textContent = initials(s.displayName);
        $$("[data-perm]").forEach((el) => { el.hidden = !can(el.dataset.perm); });
        showView("app");
        if (!location.hash || location.hash === "#") location.hash = "#/posts";
        else route();
    }

    /* ================= Rotas ================= */

    const routes = [
        [/^#\/posts\/?$/, () => pagePosts()],
        [/^#\/posts\/novo$/, () => pageEditor(null)],
        [/^#\/posts\/([A-Za-z0-9]+)$/, (m) => pageEditor(m[1])],
        [/^#\/categorias$/, () => pageCategories()],
        [/^#\/imagens$/, () => pageMedia()],
        [/^#\/equipe$/, () => pageTeam()],
        [/^#\/historico$/, () => pageAudit()],
        [/^#\/conta$/, () => pageAccount()],
    ];
    let lastHash = "";

    async function route() {
        if (!state.session || state.session.mustChangePassword) return;
        // Edição com alterações não salvas: confirma antes de sair.
        if (state.leaveGuard && location.hash !== lastHash) {
            const ok = await state.leaveGuard();
            if (!ok) { history.replaceState(null, "", lastHash); return; }
            state.leaveGuard = null;
        }
        lastHash = location.hash;
        window.onbeforeunload = null;
        closeSide();
        const outlet = $("[data-outlet]");
        const found = routes.map(([re, fn]) => [re.exec(location.hash), fn]).find(([m]) => m);
        const navKey = (location.hash.split("/")[1] || "posts");
        $$("[data-nav]").forEach((a) => {
            const key = a.dataset.nav;
            const active = (key === "new" && location.hash === "#/posts/novo") || (key === navKey && location.hash !== "#/posts/novo");
            if (active) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
        });
        outlet.replaceChildren(h("div", { class: "loading-row" }, h("span", { class: "spinner", "aria-hidden": "true" })));
        if (!found) { location.hash = "#/posts"; return; }
        try {
            await found[1](found[0]);
        } catch (err) {
            if (err.code === "session") return;
            outlet.replaceChildren(h("div", { class: "card empty" }, h("h2", { text: "Não foi possível abrir" }), h("p", { text: err.message }),
                h("a", { class: "pbtn pbtn-ghost", href: "#/posts", text: "Voltar às publicações" })));
        }
        outlet.focus({ preventScroll: true });
        window.scrollTo(0, 0);
    }

    function closeSide() {
        $("[data-side]").classList.remove("is-open");
        $("[data-toggle-side]").setAttribute("aria-expanded", "false");
    }

    async function getCategories(force) {
        if (!state.categories || force) state.categories = (await call("painel-category-list")).items;
        return state.categories;
    }

    function pageHead(title, subtitle, actions) {
        return h("div", { class: "page-head" },
            h("div", null, h("h1", { text: title }), subtitle ? h("p", { text: subtitle }) : null),
            actions ? h("div", { class: "page-actions" }, actions) : null);
    }

    function badge(post) {
        const key = post.effectiveStatus;
        return h("span", { class: "badge badge-" + key, text: post.statusLabel });
    }

    /* ================= Publicações ================= */

    async function pagePosts() {
        const outlet = $("[data-outlet]");
        const params = new URLSearchParams(location.hash.split("?")[1] || "");
        const filter = { status: "", q: "", categoryId: "", page: 1 };
        const categories = await getCategories();

        const list = h("div", { class: "post-rows" });
        const card = h("div", { class: "card" }, list);
        const pager = h("div", { class: "pager" });
        const tabs = h("div", { class: "tabs", role: "tablist", "aria-label": "Filtrar por situação" });
        const search = h("input", { type: "search", placeholder: "Buscar pelo título", "aria-label": "Buscar pelo título", maxlength: "80" });
        const catSelect = h("select", { "aria-label": "Filtrar por categoria" },
            h("option", { value: "", text: "Todas as categorias" }),
            categories.map((c) => h("option", { value: c.id, text: c.name })));

        const TABS = [["", "Todas", "all"], ["draft", "Rascunhos", "draft"], ["review", "Em revisão", "review"], ["scheduled", "Agendadas", "scheduled"], ["published", "Publicadas", "published"], ["archived", "Arquivadas", "archived"]];

        async function load() {
            list.replaceChildren(h("div", { class: "loading-row" }, h("span", { class: "spinner", "aria-hidden": "true" })));
            pager.replaceChildren();
            const data = await call("painel-post-list", filter);
            tabs.replaceChildren(...TABS.map(([value, label, key]) => h("button", {
                type: "button", class: "tab", role: "tab", "aria-selected": String(filter.status === value),
                onclick: () => { filter.status = value; filter.page = 1; load(); },
            }, label, " ", h("small", { text: String(data.counts[key] || 0) }))));

            if (!data.items.length) {
                const filtered = filter.status || filter.q || filter.categoryId;
                list.replaceChildren(h("div", { class: "empty" },
                    h("h2", { text: filtered ? "Nada por aqui" : "Nenhuma publicação ainda" }),
                    h("p", { text: filtered ? "Nenhuma publicação com esses filtros." : "Comece escrevendo a primeira. Ela fica como rascunho até você publicar." }),
                    filtered ? null : h("a", { class: "pbtn pbtn-primary", href: "#/posts/novo", text: "Escrever publicação" })));
                return;
            }
            list.replaceChildren(...data.items.map(postRow));
            const pages = Math.ceil(data.total / data.pageSize);
            if (pages > 1) {
                pager.replaceChildren(
                    h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", disabled: filter.page <= 1, text: "← Anteriores", onclick: () => { filter.page--; load(); } }),
                    h("span", { class: "hint", text: `Página ${filter.page} de ${pages}` }),
                    h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", disabled: filter.page >= pages, text: "Próximas →", onclick: () => { filter.page++; load(); } }),
                );
            }
        }

        function postRow(post) {
            const thumb = post.cover && post.cover.url
                ? h("img", { class: "post-thumb", src: post.cover.url, alt: "", loading: "lazy" })
                : h("div", { class: "post-thumb", "aria-hidden": "true" });
            const when = post.effectiveStatus === "scheduled"
                ? "Sai em " + fmtDateTime(post.publishedAt)
                : post.status === "published" ? "Publicada em " + fmtDate(post.publishedAt) : "Editada em " + fmtDate(post.updatedAt);
            const actions = [];
            if (post.status === "published" && post.effectiveStatus !== "scheduled") {
                actions.push(h("a", { class: "pbtn pbtn-quiet pbtn-sm", href: postPublicUrl(post.slug), target: "_blank", rel: "noopener", text: "Ver" }));
            }
            actions.push(h("a", { class: "pbtn pbtn-ghost pbtn-sm", href: "#/posts/" + post.id, text: post.canEdit ? "Editar" : "Abrir" }));
            return h("div", { class: "post-row" },
                thumb,
                h("div", null,
                    h("a", { class: "post-row-title", href: "#/posts/" + post.id, text: post.title || "(sem título)" }),
                    h("div", { class: "post-row-meta" },
                        badge(post),
                        post.featured ? h("span", { class: "badge badge-featured", text: "Destaque" }) : null,
                        post.category ? h("span", { text: post.category.name }) : null,
                        h("span", { text: when }),
                        can("posts.read.any") && post.authorName ? h("span", { text: "por " + post.authorName }) : null,
                    )),
                h("div", { class: "post-row-actions" }, actions));
        }

        search.addEventListener("input", debounce(() => { filter.q = search.value.trim(); filter.page = 1; load(); }, 350));
        catSelect.addEventListener("change", () => { filter.categoryId = catSelect.value; filter.page = 1; load(); });
        if (params.get("status")) filter.status = params.get("status");

        outlet.replaceChildren(
            pageHead("Publicações", can("posts.publish") ? "Escreva, revise e publique os textos do blog." : "Escreva os seus textos e envie para revisão.",
                h("a", { class: "pbtn pbtn-primary", href: "#/posts/novo", text: "+ Nova publicação" })),
            tabs,
            h("div", { class: "toolbar-row" }, search, categories.length ? catSelect : null),
            card,
            pager,
        );
        await load();
    }

    /* ================= Editor ================= */

    async function pageEditor(id) {
        const outlet = $("[data-outlet]");
        const [categories, loaded] = await Promise.all([
            getCategories(),
            id ? call("painel-post-get", { id }) : Promise.resolve(null),
        ]);
        let post = loaded ? loaded.item : {
            id: null, title: "", slug: "", excerpt: "", content: "", status: "draft", effectiveStatus: "draft", statusLabel: "Rascunho",
            publishedAt: null, category: null, tags: [], cover: null, coverAlt: "", featured: false, seoTitle: "", seoDescription: "",
            canEdit: true, allowedStatuses: can("posts.publish") ? ["draft", "review", "published", "archived"] : ["draft", "review"], updatedAt: null,
        };
        const readOnly = !post.canEdit;
        const backupKey = BACKUP_PREFIX + (post.id || "novo");
        let slugTouched = Boolean(post.id);
        let dirty = false;
        let cover = post.cover;

        // ----- Campos -----
        const title = h("textarea", { class: "title-input", id: "f-title", rows: "1", required: true, placeholder: "Digite o título da publicação", maxlength: "140", value: post.title, disabled: readOnly });
        const slugCode = h("code", { text: post.slug || "…" });
        const slugMsg = h("span", { "aria-live": "polite" });
        const slugInput = h("input", { type: "text", value: post.slug, maxlength: "80", "aria-label": "Endereço da publicação", spellcheck: "false" });
        const slugEdit = h("div", { class: "slug-edit", hidden: true }, slugInput,
            h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", text: "OK", onclick: () => { slugInput.value = slugify(slugInput.value); slugTouched = true; slugEdit.hidden = true; updateSlug(slugInput.value); markDirty(); } }));
        const slugLine = h("div", { class: "slug-line" }, "Endereço: /blog/post.html?p=", slugCode, slugMsg,
            readOnly ? null : h("button", { type: "button", class: "link-btn", text: "editar", onclick: () => { slugEdit.hidden = !slugEdit.hidden; if (!slugEdit.hidden) slugInput.focus(); } }));

        const body = h("textarea", { id: "post-body", "aria-label": "Texto da publicação", spellcheck: "true", value: post.content, disabled: readOnly,
            placeholder: "Comece a escrever aqui.\n\nPara um novo parágrafo, deixe uma linha em branco.\nPara formatar, selecione um trecho e use a barra acima." });
        const preview = h("div", { class: "prose" });
        const words = h("span");
        const compose = h("div", { class: "card compose", "data-mode": "write" });
        let main = null;

        const excerpt = h("textarea", { rows: "3", maxlength: "300", value: post.excerpt, disabled: readOnly, id: "f-excerpt" });
        const catSelect = h("select", { id: "f-category", disabled: readOnly },
            h("option", { value: "", text: "Sem categoria" }),
            categories.map((c) => h("option", { value: c.id, text: c.name, selected: post.category && post.category.id === c.id })));
        const tags = h("input", { type: "text", id: "f-tags", value: post.tags.join(", "), placeholder: "ex.: puericultura, vacinas", disabled: readOnly });
        const coverAlt = h("input", { type: "text", id: "f-cover-alt", maxlength: "200", required: true, value: post.coverAlt, placeholder: "Descreva a imagem para quem não enxerga", disabled: readOnly });
        const seoTitle = h("input", { type: "text", id: "f-seo-title", maxlength: "70", value: post.seoTitle, disabled: readOnly });
        const seoDesc = h("textarea", { rows: "3", id: "f-seo-desc", maxlength: "170", value: post.seoDescription, disabled: readOnly });
        const featured = h("input", { type: "checkbox", checked: post.featured, disabled: readOnly || !can("posts.publish") });
        const publishedAt = h("input", { type: "datetime-local", id: "f-published-at", value: toLocalInput(post.publishedAt), disabled: readOnly || !can("posts.publish") });
        const reviewNote = h("textarea", { rows: "3", id: "f-review-note", maxlength: "500", value: post.reviewNote || "", disabled: readOnly || !can("posts.publish") });

        const counter = (input, max) => {
            const el = h("span", { class: "counter" });
            const update = () => { el.textContent = `${input.value.length}/${max}`; el.classList.toggle("is-over", input.value.length > max); };
            input.addEventListener("input", update);
            update();
            return el;
        };

        // ----- Cabeçalho fixo -----
        const saveState = h("span", { class: "save-state", "aria-live": "polite" });
        const headActions = h("div", { class: "editor-head-actions" });
        const head = h("div", { class: "editor-head" },
            h("div", { class: "editor-head-left" }, h("a", { href: "#/posts", class: "back-link", text: "← Publicações" }), saveState),
            headActions);

        // ----- Barra de formatação -----
        // Cada botão mostra ícone e nome; a dica traz o atalho de teclado.
        const tool = (iconName, label, title, action) => h("button", { type: "button", class: "tool", title, "aria-label": title, onclick: action, disabled: readOnly },
            svgIcon(iconName), h("span", { class: "tool-label", text: label }));
        const sep = () => h("span", { class: "tool-sep", "aria-hidden": "true" });
        const MODE_KEY = "painel.editorMode";
        const wideEnough = () => window.matchMedia("(min-width: 1100px)").matches;
        const modeBtns = {};
        const modeSwitch = h("div", { class: "mode-switch", role: "group", "aria-label": "Modo de exibição" },
            [["write", "Escrever"], ["split", "Lado a lado"], ["preview", "Ver como fica"]].map(([mode, label]) => {
                modeBtns[mode] = h("button", { type: "button", class: "mode-btn mode-" + mode, "aria-pressed": "false", text: label, onclick: () => setMode(mode, true) });
                return modeBtns[mode];
            }));
        const setMode = (mode, remember) => {
            if (mode === "split" && !wideEnough()) mode = "write";
            compose.dataset.mode = mode;
            main && main.classList.toggle("is-split", mode === "split");
            Object.entries(modeBtns).forEach(([m, b]) => b.setAttribute("aria-pressed", String(m === mode)));
            $$(".tool", compose).forEach((b) => { b.disabled = readOnly || mode === "preview"; });
            if (remember) { try { localStorage.setItem(MODE_KEY, mode); } catch (e) { /* ignora */ } }
            renderPreview();
        };
        const helpBtn = h("button", { type: "button", class: "tool tool-help", title: "Como formatar o texto", "aria-label": "Como formatar o texto", onclick: () => showFormatHelp() },
            svgIcon("help"), h("span", { class: "tool-label", text: "Como formatar" }));
        const bar = h("div", { class: "compose-bar", role: "toolbar", "aria-label": "Formatação" },
            h("div", { class: "compose-tools" },
                tool("heading", "Subtítulo", "Subtítulo de seção", () => linePrefix("## ")),
                sep(),
                tool("bold", "Negrito", "Negrito (Ctrl+B)", () => wrap("**", "**", "texto em negrito")),
                tool("italic", "Itálico", "Itálico (Ctrl+I)", () => wrap("*", "*", "texto em itálico")),
                sep(),
                tool("list", "Lista", "Lista com marcadores", () => linePrefix("- ")),
                tool("olist", "Numerada", "Lista numerada", () => linePrefix("1. ")),
                sep(),
                tool("link", "Link", "Link (Ctrl+K)", insertLink),
                tool("image", "Imagem", "Imagem no meio do texto", insertImage),
                tool("callout", "Aviso", "Caixa de aviso em destaque", () => insertBlock("> [!importante]\n> Escreva aqui o aviso em destaque.")),
                sep(),
                helpBtn),
            modeSwitch);
        compose.append(bar,
            h("div", { class: "compose-body" },
                h("div", { class: "compose-write" }, body),
                h("div", { class: "compose-preview", "aria-label": "Como vai aparecer no blog" }, h("p", { class: "compose-preview-label", text: "Como vai aparecer no blog" }), preview)),
            h("div", { class: "compose-foot" }, words, h("span", { text: "Ctrl+S salva · uma cópia fica guardada neste navegador" })));

        // Rolagem do texto acompanha a pré-visualização no modo lado a lado.
        body.addEventListener("scroll", () => {
            if (compose.dataset.mode !== "split") return;
            const pane = $(".compose-preview", compose);
            const ratio = body.scrollTop / Math.max(1, body.scrollHeight - body.clientHeight);
            pane.scrollTop = ratio * (pane.scrollHeight - pane.clientHeight);
        });
        window.matchMedia("(min-width: 1100px)").addEventListener("change", () => {
            if (!document.body.contains(compose)) return;
            let saved = null; try { saved = localStorage.getItem(MODE_KEY); } catch (e) { /* ignora */ }
            setMode(saved || (wideEnough() ? "split" : "write"));
        });

        function showFormatHelp() {
            const row = (typed, result) => h("tr", null, h("td", null, h("code", { text: typed })), h("td", null, result));
            openModal({
                title: "Como formatar o texto",
                body: h("div", { class: "format-help" },
                    h("p", { class: "hint", text: "Você pode usar os botões da barra ou digitar os símbolos. Os dois dão o mesmo resultado." }),
                    h("table", { class: "format-table" },
                        h("thead", null, h("tr", null, h("th", { text: "Você digita" }), h("th", { text: "Aparece no blog" }))),
                        h("tbody", null,
                            row("## Sinais de alerta", h("strong", { class: "fh-heading", text: "Sinais de alerta" })),
                            row("**importante**", h("strong", { text: "importante" })),
                            row("*observação*", h("em", { text: "observação" })),
                            row("- febre\n- tosse", h("ul", null, h("li", { text: "febre" }), h("li", { text: "tosse" }))),
                            row("1. primeiro\n2. segundo", h("ol", null, h("li", { text: "primeiro" }), h("li", { text: "segundo" }))),
                            row("[agende aqui](https://...)", h("a", { href: "#", text: "agende aqui", onclick: (e) => e.preventDefault() })),
                            row("> [!importante]\n> texto do aviso", h("span", { class: "fh-callout", text: "Caixa de aviso em destaque" })))),
                    h("p", { class: "hint", text: "Para um novo parágrafo, deixe uma linha em branco entre eles. Atalhos: Ctrl+B negrito, Ctrl+I itálico, Ctrl+K link, Ctrl+S salvar." })),
            });
        }

        // ----- Edição do texto -----
        function replaceSelection(text, selectStart, selectEnd) {
            const start = body.selectionStart;
            const end = body.selectionEnd;
            body.focus();
            body.setRangeText(text, start, end, "end");
            if (selectStart !== undefined) body.setSelectionRange(start + selectStart, start + selectEnd);
            body.dispatchEvent(new Event("input"));
        }
        function wrap(before, after, placeholder) {
            const sel = body.value.slice(body.selectionStart, body.selectionEnd) || placeholder;
            replaceSelection(before + sel + after, before.length, before.length + sel.length);
        }
        function linePrefix(prefix) {
            const v = body.value;
            const start = v.lastIndexOf("\n", body.selectionStart - 1) + 1;
            const endIdx = v.indexOf("\n", body.selectionEnd);
            const end = endIdx === -1 ? v.length : endIdx;
            const lines = v.slice(start, end).split("\n").map((l, i) => {
                const clean = l.replace(/^(#{1,4}\s|[-*+]\s|\d+[.)]\s|>\s?)/, "");
                return (prefix === "1. " ? `${i + 1}. ` : prefix) + clean;
            });
            body.focus();
            body.setRangeText(lines.join("\n"), start, end, "end");
            body.dispatchEvent(new Event("input"));
        }
        function insertBlock(block) {
            const v = body.value;
            const pos = body.selectionStart;
            const before = v.slice(0, pos);
            const pre = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
            replaceSelection(pre + block + "\n\n");
        }
        async function insertLink() {
            const selected = body.value.slice(body.selectionStart, body.selectionEnd);
            const text = h("input", { type: "text", value: selected, id: "l-text" });
            const url = h("input", { type: "url", placeholder: "https://", id: "l-url", required: true });
            const ok = await openModal({
                title: "Inserir link",
                body: h("div", null,
                    h("div", { class: "field" }, h("label", { for: "l-text", text: "Texto do link" }), text),
                    h("div", { class: "field" }, h("label", { for: "l-url", text: "Endereço" }), url,
                        h("p", { class: "hint", text: "Comece com https://. Para outra página do site, use /blog/ ou /#valores, por exemplo." }))),
                actions: [{ label: "Cancelar", value: false }, {
                    label: "Inserir", class: "pbtn-primary", handler: () => {
                        if (!md.safeHref(url.value)) throw new Error("Endereço inválido. Use https://, /página do site, mailto: ou tel:.");
                        return true;
                    },
                }],
                onOpen: () => (selected ? url : text).focus(),
            });
            if (ok) replaceSelection(`[${text.value.trim() || url.value}](${url.value.trim()})`);
        }
        async function insertImage() {
            const media = await pickMedia();
            if (!media) return;
            const alt = (media.alt || "").replace(/[\[\]]/g, "");
            insertBlock(`![${alt || "Descreva a imagem"}](${media.url})`);
        }

        body.addEventListener("keydown", (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") { e.preventDefault(); wrap("**", "**", "texto em negrito"); }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "i") { e.preventDefault(); wrap("*", "*", "texto em itálico"); }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); insertLink(); }
            // Enter numa lista continua a lista
            if (e.key === "Enter" && !e.shiftKey) {
                const v = body.value;
                const lineStart = v.lastIndexOf("\n", body.selectionStart - 1) + 1;
                const line = v.slice(lineStart, body.selectionStart);
                const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
                if (m) {
                    e.preventDefault();
                    if (!m[3]) { body.setRangeText("", lineStart, body.selectionStart, "end"); body.dispatchEvent(new Event("input")); return; }
                    const next = /\d/.test(m[2]) ? (parseInt(m[2], 10) + 1) + m[2].slice(-1) : m[2];
                    replaceSelection("\n" + m[1] + next + " ");
                }
            }
        });

        const renderPreview = () => {
            if (compose.dataset.mode === "write") return;
            preview.innerHTML = md.render(body.value);
        };
        const updateWords = () => {
            const n = body.value.trim() ? body.value.trim().split(/\s+/).length : 0;
            words.textContent = `${n} palavra${n === 1 ? "" : "s"} · ${Math.max(1, Math.round(n / 200))} min de leitura`;
        };

        // ----- Endereço -----
        const checkSlug = debounce(async (slug) => {
            if (slug.length < 3) { slugMsg.textContent = ""; return; }
            try {
                const res = await call("painel-post-slug-check", { slug, id: post.id });
                slugMsg.textContent = res.available ? "" : " já está em uso";
                slugMsg.className = res.available ? "" : "is-taken";
            } catch (e) { /* ignora */ }
        }, 500);
        function updateSlug(value) {
            const slug = slugify(value);
            slugCode.textContent = slug || "…";
            slugInput.value = slug;
            if (slug !== post.slug) checkSlug(slug);
            else slugMsg.textContent = "";
        }

        // ----- Capa -----
        // Mostra a capa no mesmo recorte do blog (16:9) e avisa se a imagem
        // for pequena ou de outro formato.
        const coverBox = h("div", { class: "cover-box" });
        async function chooseCover() {
            const m = await pickMedia({ purpose: "cover" });
            if (m) { cover = m; if (!coverAlt.value && m.alt) coverAlt.value = m.alt; renderCover(); markDirty(); }
        }
        function coverWarning(m) {
            if (!m || !m.width || !m.height) return null;
            if (m.width < 1200) return `Imagem pequena (${m.width} × ${m.height} px): pode ficar borrada. O ideal é 1600 × 900 px.`;
            const ratio = m.width / m.height;
            if (ratio < 1.5 || ratio > 2.1) return `Formato ${m.width > m.height ? "pouco alongado" : "vertical"} (${m.width} × ${m.height} px): o blog corta as bordas, como você vê acima. O ideal é horizontal, 16:9.`;
            return null;
        }
        function renderCover() {
            if (!cover) {
                coverBox.replaceChildren(h("button", { type: "button", class: "cover-empty", disabled: readOnly, onclick: chooseCover },
                    h("strong", null, svgIcon("image"), "Adicionar imagem de capa ", h("span", { class: "cover-optional", text: "(opcional)" })),
                    h("span", { text: "Horizontal, ideal 1600 × 900 px (16:9). Aparece na lista do blog e quando o link é compartilhado." })));
                return;
            }
            const warn = coverWarning(cover);
            coverBox.replaceChildren(
                h("div", { class: "cover-frame" },
                    h("img", { class: "cover-preview", src: cover.url, alt: "" }),
                    readOnly ? null : h("div", { class: "cover-actions" },
                        h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", text: "Trocar", onclick: chooseCover }),
                        h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", text: "Remover", onclick: () => { cover = null; renderCover(); markDirty(); } }))),
                warn ? h("p", { class: "cover-warn", text: warn }) : null,
                h("div", { class: "field cover-alt" }, h("div", { class: "field-row" }, h("label", { for: "f-cover-alt", text: "Descrição da imagem (para quem não enxerga)" }), counter(coverAlt, 200)), coverAlt));
        }

        // ----- Publicação (no cabeçalho) -----
        const statusBadge = h("span");
        const moreMenu = h("details", { class: "more-menu" });
        // Fecha o menu ao clicar fora ou apertar Esc.
        const closeMenu = (e) => {
            if (!document.body.contains(moreMenu)) { document.removeEventListener("click", closeMenu); document.removeEventListener("keydown", closeMenu); return; }
            if (e.type === "keydown" ? e.key === "Escape" : !moreMenu.contains(e.target)) moreMenu.open = false;
        };
        document.addEventListener("click", closeMenu);
        document.addEventListener("keydown", closeMenu);
        const isFuture = () => publishedAt.value && new Date(publishedAt.value) > new Date();
        function menuItem(label, onclick, danger) {
            return h("button", { type: "button", class: "more-item" + (danger ? " is-danger" : ""), text: label, onclick: (e) => { moreMenu.open = false; onclick(e); } });
        }
        async function deletePost(e) {
            if (!(await confirmDialog("Excluir de vez?", `“${post.title}” e todas as versões anteriores serão apagadas. Isso não pode ser desfeito. Para só tirar do blog, use Arquivar.`, "Excluir", true))) return;
            try {
                await call("painel-post-delete", { id: post.id });
                dirty = false; state.leaveGuard = null; localStorage.removeItem(backupKey);
                toast("Publicação excluída.");
                location.hash = "#/posts";
            } catch (err) { toast(err.message, "error"); }
        }
        function renderPublish() {
            statusBadge.replaceChildren(badge(post));
            const canPublish = can("posts.publish");
            const isLive = post.status === "published";
            const buttons = [];
            const items = [];
            if (readOnly) {
                buttons.push(h("span", { class: "hint", text: "Já publicada. Só uma editora ou administradora pode alterar." }));
            } else if (canPublish) {
                if (isLive) {
                    buttons.push(h("button", { type: "button", class: "pbtn pbtn-ped", text: "Salvar alterações", onclick: (e) => save(e.currentTarget, {}) }));
                    items.push(menuItem("Tirar do ar (voltar a rascunho)", async () => {
                        if (await confirmDialog("Tirar do ar?", "A publicação deixa de aparecer no blog e volta a ser rascunho.", "Tirar do ar")) save(null, { status: "draft" });
                    }));
                } else {
                    buttons.push(h("button", { type: "button", class: "pbtn pbtn-ghost", text: "Salvar rascunho", onclick: (e) => save(e.currentTarget, { status: post.status === "archived" ? "draft" : undefined }) }));
                    buttons.push(h("button", { type: "button", class: "pbtn pbtn-ped", "data-publish": "", text: isFuture() ? "Agendar" : "Publicar", onclick: (e) => {
                        save(e.currentTarget, { status: "published" }, isFuture() ? "Publicação agendada." : "Publicado! Já está no blog.");
                    } }));
                }
                if (post.id && post.status !== "archived") {
                    items.push(menuItem("Arquivar", async () => {
                        if (await confirmDialog("Arquivar publicação?", "Ela sai do blog e fica guardada na aba Arquivadas.", "Arquivar")) save(null, { status: "archived" });
                    }));
                }
            } else {
                buttons.push(h("button", { type: "button", class: "pbtn pbtn-ghost", text: post.status === "review" ? "Voltar a rascunho" : "Salvar rascunho", onclick: (e) => save(e.currentTarget, { status: "draft" }) }));
                buttons.push(h("button", { type: "button", class: "pbtn pbtn-ped", text: post.status === "review" ? "Salvar" : "Enviar para revisão",
                    onclick: (e) => save(e.currentTarget, { status: "review" }, "Enviado para revisão.") }));
            }
            if (isLive && post.effectiveStatus !== "scheduled") {
                items.unshift(h("a", { class: "more-item", href: postPublicUrl(post.slug), target: "_blank", rel: "noopener", text: "Abrir no blog ↗" }));
            }
            if (post.id) {
                items.push(menuItem("Versões anteriores", () => showRevisions().catch((err) => toast(err.message, "error"))));
                if (can("posts.delete") || (post.status === "draft" && !readOnly)) items.push(menuItem("Excluir publicação", deletePost, true));
            }
            moreMenu.replaceChildren(h("summary", { class: "pbtn pbtn-quiet", "aria-label": "Mais ações", text: "⋯" }), h("div", { class: "more-list" }, items));
            moreMenu.hidden = !items.length;
            headActions.replaceChildren(statusBadge, ...buttons, moreMenu);
            scheduleNote.textContent = post.effectiveStatus === "scheduled" ? "Vai ao ar em " + fmtDateTime(post.publishedAt) + "." : "";
        }
        const scheduleNote = h("p", { class: "hint schedule-note" });
        publishedAt.addEventListener("input", () => {
            const b = $("[data-publish]", headActions);
            if (b) b.textContent = isFuture() ? "Agendar" : "Publicar";
        });

        // ----- Salvar -----
        function payload() {
            return {
                id: post.id || undefined,
                expectedUpdatedAt: post.updatedAt || undefined,
                title: title.value,
                slug: slugInput.value || slugify(title.value),
                content: body.value,
                excerpt: excerpt.value,
                categoryId: catSelect.value,
                tags: tags.value,
                coverId: cover ? cover.id : "",
                coverAlt: coverAlt.value,
                seoTitle: seoTitle.value,
                seoDescription: seoDesc.value,
                featured: can("posts.publish") ? featured.checked : undefined,
                publishedAt: can("posts.publish") ? fromLocalInput(publishedAt.value) : undefined,
                reviewNote: can("posts.publish") ? reviewNote.value : undefined,
            };
        }
        let saving = false;
        async function save(button, extra, message) {
            if (saving || readOnly) return;
            if (!title.value.trim()) { toast("Dê um título à publicação.", "error"); title.focus(); return; }
            saving = true;
            busy(button, true);
            try {
                const data = Object.assign(payload(), extra || {});
                if (data.status === undefined) delete data.status;
                const res = await call("painel-post-save", data);
                const wasNew = !post.id;
                post = res.item;
                cover = post.cover;
                slugTouched = true;
                dirty = false;
                localStorage.removeItem(backupKey);
                if (wasNew) localStorage.removeItem(BACKUP_PREFIX + "novo");
                saveState.textContent = "Salvo às " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
                saveState.classList.remove("is-dirty");
                publishedAt.value = toLocalInput(post.publishedAt);
                updateSlug(post.slug);
                renderPublish();
                toast(message || "Salvo.");
                if (wasNew) {
                    state.leaveGuard = null;
                    lastHash = "#/posts/" + post.id;
                    history.replaceState(null, "", lastHash);
                    state.leaveGuard = leaveGuard;
                }
            } catch (err) {
                toast(err.message, "error");
            } finally {
                saving = false;
                busy(button, false);
            }
        }

        // ----- Alterações não salvas e cópia local -----
        const backup = debounce(() => {
            if (!dirty) return;
            try {
                localStorage.setItem(backupKey, JSON.stringify({ title: title.value, content: body.value, excerpt: excerpt.value, savedAt: new Date().toISOString() }));
            } catch (e) { /* armazenamento cheio */ }
        }, 800);
        function markDirty() {
            if (readOnly) return;
            dirty = true;
            saveState.textContent = "Alterações não salvas";
            saveState.classList.add("is-dirty");
            backup();
        }
        const leaveGuard = () => dirty
            ? confirmDialog("Sair sem salvar?", "Há alterações que ainda não foram salvas. Uma cópia fica guardada neste navegador e é oferecida quando você abrir a publicação de novo.", "Sair sem salvar", true)
            : Promise.resolve(true);
        state.leaveGuard = leaveGuard;
        window.onbeforeunload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };

        [title, body, excerpt, tags, coverAlt, seoTitle, seoDesc, reviewNote, publishedAt].forEach((el) => el.addEventListener("input", markDirty));
        [catSelect, featured].forEach((el) => el.addEventListener("change", markDirty));
        title.addEventListener("input", () => {
            title.style.height = "auto";
            title.style.height = (title.scrollHeight + 2) + "px"; // + borda
            if (!slugTouched) updateSlug(title.value);
        });
        title.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); body.focus(); } });
        body.addEventListener("input", debounce(() => { renderPreview(); updateWords(); }, 150));
        const onKey = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                if (!document.body.contains(compose)) { document.removeEventListener("keydown", onKey); return; }
                e.preventDefault();
                save(null, {});
            }
        };
        document.addEventListener("keydown", onKey);

        // Cópia local mais nova que a versão do servidor?
        let restoreBanner = null;
        try {
            const saved = JSON.parse(localStorage.getItem(backupKey) || "null");
            const newer = saved && (!post.updatedAt || new Date(saved.savedAt) > new Date(post.updatedAt));
            if (newer && !readOnly && (saved.content !== post.content || saved.title !== post.title)) {
                restoreBanner = h("div", { class: "restore-banner" },
                    h("span", { text: `Há uma cópia não salva deste texto, de ${fmtDateTime(saved.savedAt)}, guardada neste navegador.` }),
                    h("span", { class: "page-actions" },
                        h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", text: "Descartar", onclick: () => { localStorage.removeItem(backupKey); restoreBanner.remove(); } }),
                        h("button", { type: "button", class: "pbtn pbtn-primary pbtn-sm", text: "Recuperar cópia", onclick: () => {
                            title.value = saved.title; body.value = saved.content; excerpt.value = saved.excerpt || excerpt.value;
                            title.dispatchEvent(new Event("input")); body.dispatchEvent(new Event("input"));
                            markDirty(); restoreBanner.remove();
                        } })));
            }
        } catch (e) { /* cópia corrompida */ }

        // ----- Versões -----
        async function showRevisions() {
            const { items } = await call("painel-post-revisions", { id: post.id });
            const list = items.length
                ? h("div", { class: "rev-list" }, items.map((r) => h("div", { class: "rev-item" },
                    h("div", null, h("strong", { text: fmtDateTime(r.createdAt) }), h("small", { text: `${r.savedByName} · ${r.content.trim().split(/\s+/).length} palavras` })),
                    readOnly ? null : h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", text: "Restaurar", onclick: async () => {
                        if (!(await confirmDialog("Restaurar esta versão?", "O título e o texto voltam a esta versão no editor. Nada muda no blog até você salvar.", "Restaurar"))) return;
                        title.value = r.title; body.value = r.content; excerpt.value = r.excerpt;
                        title.dispatchEvent(new Event("input")); body.dispatchEvent(new Event("input")); markDirty();
                        toast("Versão restaurada no editor. Salve para manter.");
                    } }))))
                : h("p", { text: "Ainda não há versões salvas." });
            openModal({ title: "Versões anteriores", body: h("div", null, h("p", { class: "hint", text: "As 30 versões mais recentes do texto, guardadas a cada vez que você salva." }), h("br"), list) });
        }

        // ----- Montagem -----
        renderCover();
        renderPublish();
        updateWords();
        saveState.textContent = post.updatedAt ? "Salvo em " + fmtDateTime(post.updatedAt) : "Ainda não salvo";

        const field = (id, label, input, hint, extra) => h("div", { class: "field" },
            h("div", { class: "field-row" }, h("label", { for: id, text: label }), extra || null), input,
            hint ? h("p", { class: "hint", text: hint }) : null);
        const options = h("details", { class: "card card-pad editor-options" },
            h("summary", null, h("strong", { text: "Mais opções" }), h("span", { class: "hint", text: "Resumo, etiquetas, agendamento, endereço e Google" })),
            h("div", { class: "options-grid" },
                field("f-excerpt", "Resumo", excerpt, "Aparece na lista do blog. Vazio, usamos o começo do texto.", counter(excerpt, 300)),
                h("div", null,
                    field("f-tags", "Etiquetas", tags, "Separe por vírgula. Até 10."),
                    can("posts.publish") && !readOnly ? field("f-published-at", post.status === "published" ? "Data de publicação" : "Agendar publicação", publishedAt,
                        post.status === "published" ? "Data mostrada no post." : "Deixe vazio para publicar na hora.") : null,
                    can("posts.publish") ? h("label", { class: "check field" }, featured, h("span", { text: "Destacar no topo do blog" })) : null),
                h("div", null,
                    h("p", { class: "label", text: "Endereço" }), slugLine, slugEdit),
                h("div", null,
                    field("f-seo-title", "Título para o Google", seoTitle, "Vazio, usamos o título.", counter(seoTitle, 70)),
                    field("f-seo-desc", "Descrição para o Google", seoDesc, "Vazio, usamos o resumo.", counter(seoDesc, 170))),
                can("posts.publish") ? field("f-review-note", "Nota de revisão", reviewNote, "Recado para quem escreveu. Não sai no blog.") : null));

        // Título e categoria na mesma linha, como campos de verdade.
        const titleRow = h("div", { class: "editor-titlebar" },
            h("div", { class: "field-box field-title" },
                h("div", { class: "field-row" }, h("label", { for: "f-title", text: "Título" }), counter(title, 140)),
                title),
            h("div", { class: "field-box field-cat" },
                h("div", { class: "field-row" }, h("label", { for: "f-category", text: "Categoria" }),
                    can("categories.manage") ? h("a", { class: "field-link", href: "#/categorias", text: "Gerenciar" }) : null),
                catSelect));

        main = h("div", { class: "editor" },
            restoreBanner,
            post.reviewNote ? h("div", { class: "review-note" }, h("strong", { text: "Nota de revisão: " }), post.reviewNote) : null,
            scheduleNote,
            coverBox, titleRow, compose, options);

        outlet.replaceChildren(head, main);
        let savedMode = null;
        try { savedMode = localStorage.getItem(MODE_KEY); } catch (e) { /* ignora */ }
        setMode(savedMode || (wideEnough() ? "split" : "write"));
        title.dispatchEvent(new Event("input"));
        dirty = false;
        saveState.classList.remove("is-dirty");
        saveState.textContent = post.updatedAt ? "Salvo em " + fmtDateTime(post.updatedAt) : "Ainda não salvo";
        if (!post.id) title.focus();
    }

    /* ================= Imagens ================= */

    // Reduz para no máximo 1600 px e converte para WebP (ou JPEG). Redesenhar
    // no canvas também remove metadados da foto, como a localização do GPS.
    async function prepareImage(file) {
        if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic)$/i.test(file.name)) {
            throw new Error("Envie uma foto em JPG, PNG ou WebP.");
        }
        if (file.size > 25 * 1024 * 1024) throw new Error("A foto passa de 25 MB. Escolha uma menor.");
        let bitmap;
        try {
            bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        } catch (e) {
            throw new Error("Não foi possível abrir esta imagem. Tente salvar como JPG e envie de novo.");
        }
        const MAX = 1600;
        const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
        const w = Math.round(bitmap.width * scale);
        const hgt = Math.round(bitmap.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = hgt;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, w, hgt);
        ctx.drawImage(bitmap, 0, 0, w, hgt);
        const toBlob = (type, q) => new Promise((res) => canvas.toBlob(res, type, q));
        let blob = await toBlob("image/webp", 0.84);
        if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg", 0.85);
        for (let q = 0.75; blob.size > 2.8 * 1024 * 1024 && q > 0.4; q -= 0.1) blob = await toBlob("image/jpeg", q);
        const data = await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(String(r.result).split(",")[1]);
            r.onerror = () => rej(new Error("Falha ao ler a imagem."));
            r.readAsDataURL(blob);
        });
        return { data, width: w, height: hgt };
    }

    async function uploadFiles(files, onDone) {
        for (const file of files) {
            try {
                const prepared = await prepareImage(file);
                const alt = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 120);
                const { item } = await call("painel-media-upload", Object.assign(prepared, { alt: /^(img|dsc|image|photo|whatsapp)/i.test(alt) ? "" : alt }));
                onDone(item);
            } catch (err) {
                toast(`${file.name}: ${err.message}`, "error");
            }
        }
    }

    // Tamanhos recomendados, mostrados onde se envia imagem.
    const IMAGE_GUIDE = {
        cover: "Capa: foto horizontal de 1600 × 900 px (formato 16:9). Mínimo 1200 × 675 px.",
        inline: "Imagem no texto: até 1600 px de largura. Pode ser horizontal ou vertical.",
        general: "Capa: 1600 × 900 px (horizontal, 16:9). Imagem no texto: até 1600 px de largura.",
    };
    const dims = (m) => (m.width && m.height ? `${m.width} × ${m.height} px` : "");

    function dropzone(onFiles, label, guide) {
        const input = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/heic", multiple: true, hidden: true });
        const status = h("span", { class: "dropzone-status", "aria-live": "polite" });
        const zone = h("label", { class: "dropzone" }, input,
            h("strong", { text: label || "Enviar imagens" }),
            h("span", { text: "Arraste aqui ou clique para escolher (JPG, PNG ou WebP)." }),
            h("span", { class: "dropzone-guide", text: guide || IMAGE_GUIDE.general }),
            h("span", { class: "hint", text: "Fotos maiores são reduzidas automaticamente, e os dados de localização são removidos." }),
            status);
        const run = async (files) => {
            if (!files.length) return;
            zone.classList.add("is-busy");
            status.textContent = files.length > 1 ? `Enviando ${files.length} imagens…` : "Enviando…";
            try { await onFiles(files); } finally { zone.classList.remove("is-busy"); status.textContent = ""; }
        };
        input.addEventListener("change", () => { const f = [...input.files]; input.value = ""; run(f); });
        ["dragenter", "dragover"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("is-over"); }));
        ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("is-over"); }));
        zone.addEventListener("drop", (e) => run([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"))));
        return zone;
    }

    // Escolher uma imagem da biblioteca (ou enviar uma nova).
    // options.purpose: "cover" (capa) ou "inline" (imagem no texto).
    async function pickMedia(options) {
        if (!can("media.upload")) { toast("Seu perfil não pode usar imagens.", "error"); return null; }
        const purpose = (options && options.purpose) || "inline";
        let resolveFn;
        const grid = h("div", { class: "media-grid" }, h("div", { class: "loading-row" }, h("span", { class: "spinner" })));
        let closePicker = () => {};
        const pick = (item) => { resolveFn(item); closePicker(); };
        const tile = (m) => h("button", { type: "button", class: "media-pick", onclick: () => pick(m) },
            h("img", { src: m.url, alt: "", loading: "lazy" }), h("span", { text: m.alt || "Sem descrição" }), h("small", { text: dims(m) }));
        const zone = dropzone(async (files) => {
            await uploadFiles(files, (item) => {
                if (purpose === "cover" && item.width && item.width < 1200) toast(`Imagem pequena (${dims(item)}): pode ficar borrada na capa.`, "error");
                if (files.length === 1) pick(item); else grid.prepend(tile(item));
            });
        }, purpose === "cover" ? "Enviar imagem de capa" : "Enviar nova imagem", IMAGE_GUIDE[purpose]);
        const promise = new Promise((res) => { resolveFn = res; });
        openModal({ title: purpose === "cover" ? "Imagem de capa" : "Escolher imagem", wide: true, body: h("div", null, zone, h("p", { class: "label picker-label", text: "Ou escolha uma já enviada" }), grid), onOpen: (d, close) => { closePicker = () => close(true); } })
            .then(() => resolveFn(null));
        call("painel-media-list", { page: 1 }).then(({ items }) => {
            grid.replaceChildren(...(items.length ? items.map(tile) : [h("p", { class: "hint", text: "Nenhuma imagem ainda. Envie a primeira acima." })]));
        }).catch((e) => grid.replaceChildren(h("p", { class: "form-error", text: e.message })));
        return promise;
    }

    async function pageMedia() {
        const outlet = $("[data-outlet]");
        let page = 1;
        const grid = h("div", { class: "media-grid" });
        const more = h("div", { class: "pager" });

        const tile = (m) => {
            const alt = h("input", { type: "text", value: m.alt, maxlength: "200", placeholder: "Descreva a imagem", "aria-label": "Descrição da imagem" });
            const markEmpty = () => alt.classList.toggle("is-empty", !alt.value.trim());
            markEmpty();
            alt.addEventListener("input", markEmpty);
            alt.addEventListener("change", async () => {
                try { await call("painel-media-update", { id: m.id, alt: alt.value }); m.alt = alt.value; toast("Descrição salva."); } catch (e) { toast(e.message, "error"); }
            });
            const dimsText = m.width && m.height ? `${m.width}×${m.height}` : "";
            const copyBtn = h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", text: "Copiar para o texto", onclick: async () => {
                try {
                    await navigator.clipboard.writeText(`![${alt.value || "Descreva a imagem"}](${m.url})`);
                    copyBtn.textContent = "Copiado";
                    setTimeout(() => { copyBtn.textContent = "Copiar para o texto"; }, 2000);
                } catch (err) { toast("Não foi possível copiar.", "error"); }
            } });
            const el = h("div", { class: "card media-item" },
                h("a", { class: "media-item-thumb", href: m.url, target: "_blank", rel: "noopener", "aria-label": "Abrir imagem em tamanho real" },
                    h("img", { src: m.url, alt: "", loading: "lazy" }),
                    dimsText ? h("span", { class: "media-item-dims", text: dimsText }) : null),
                h("div", { class: "media-item-body" },
                    alt,
                    h("span", { class: "media-item-meta", text: [fmtSize(m.size), fmtDate(m.createdAt)].filter(Boolean).join(" · ") }),
                    h("div", { class: "media-item-actions" },
                        copyBtn,
                        can("media.delete") ? h("button", { type: "button", class: "pbtn pbtn-danger pbtn-sm", text: "Excluir", onclick: async () => {
                            if (!(await confirmDialog("Excluir imagem?", "Ela some da biblioteca e de qualquer texto que a use. Isso não pode ser desfeito.", "Excluir", true))) return;
                            try { await call("painel-media-delete", { id: m.id }); el.remove(); toast("Imagem excluída."); } catch (e) { toast(e.message, "error"); }
                        } }) : null)));
            return el;
        };

        async function load() {
            const data = await call("painel-media-list", { page });
            if (page === 1) grid.replaceChildren();
            data.items.forEach((m) => grid.appendChild(tile(m)));
            if (!data.total) grid.replaceChildren(h("p", { class: "hint", text: "Nenhuma imagem ainda." }));
            more.replaceChildren(page * data.pageSize < data.total
                ? h("button", { type: "button", class: "pbtn pbtn-ghost", text: "Carregar mais", onclick: () => { page++; load(); } })
                : null);
        }

        outlet.replaceChildren(
            pageHead("Imagens", "Biblioteca de imagens do blog. Descreva cada imagem: isso ajuda quem usa leitor de tela e o Google."),
            dropzone((files) => uploadFiles(files, (item) => { const empty = $("p.hint", grid); if (empty) empty.remove(); grid.prepend(tile(item)); toast("Imagem enviada."); })),
            grid, more);
        await load();
    }

    /* ================= Categorias ================= */

    async function pageCategories() {
        const outlet = $("[data-outlet]");
        const tbody = h("tbody");
        const form = h("form", { class: "card card-pad", novalidate: true });
        let editing = null;

        const name = h("input", { type: "text", id: "c-name", maxlength: "50", required: true });
        const desc = h("input", { type: "text", id: "c-desc", maxlength: "200" });
        const order = h("input", { type: "number", id: "c-order", min: "0", max: "999", value: "0" });
        const formTitle = h("p", { class: "card-title" });
        const submit = h("button", { type: "submit", class: "pbtn pbtn-primary" });
        const cancel = h("button", { type: "button", class: "pbtn pbtn-quiet", text: "Cancelar", onclick: () => resetForm() });

        function resetForm(cat) {
            editing = cat || null;
            name.value = cat ? cat.name : "";
            desc.value = cat ? cat.description : "";
            order.value = cat ? cat.order : "0";
            formTitle.textContent = cat ? "Editar categoria" : "Nova categoria";
            submit.textContent = cat ? "Salvar" : "Criar categoria";
            cancel.hidden = !cat;
            if (cat) name.focus();
        }

        form.append(formTitle,
            h("div", { class: "field" }, h("label", { for: "c-name", text: "Nome" }), name),
            h("div", { class: "field" }, h("label", { for: "c-desc", text: "Descrição (opcional)" }), desc),
            h("div", { class: "field" }, h("label", { for: "c-order", text: "Ordem" }), order, h("p", { class: "hint", text: "Menor número aparece primeiro no blog." })),
            h("div", { class: "page-actions", style: null }, submit, cancel));
        form.addEventListener("submit", async (e) => {
            e.preventDefault();
            busy(submit, true);
            try {
                await call("painel-category-save", { id: editing && editing.id, name: name.value, description: desc.value, order: order.value });
                toast(editing ? "Categoria salva." : "Categoria criada.");
                resetForm();
                await load();
            } catch (err) { toast(err.message, "error"); } finally { busy(submit, false); }
        });

        async function load() {
            const items = await getCategories(true);
            tbody.replaceChildren(...(items.length ? items.map((c) => h("tr", null,
                h("td", null, h("strong", { text: c.name }), c.description ? h("small", { text: c.description }) : null),
                h("td", { text: `${c.postCount} publicaç${c.postCount === 1 ? "ão" : "ões"}` }),
                h("td", null, h("div", { class: "actions" },
                    h("a", { class: "pbtn pbtn-quiet pbtn-sm", href: `/blog/?categoria=${encodeURIComponent(c.slug)}`, target: "_blank", rel: "noopener", text: "Ver" }),
                    h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", text: "Editar", onclick: () => resetForm(c) }),
                    h("button", { type: "button", class: "pbtn pbtn-danger pbtn-sm", text: "Excluir", onclick: async () => {
                        if (!(await confirmDialog("Excluir categoria?", `“${c.name}” será excluída.`, "Excluir", true))) return;
                        try { await call("painel-category-delete", { id: c.id }); toast("Categoria excluída."); await load(); } catch (err) { toast(err.message, "error"); }
                    } }))),
            )) : [h("tr", null, h("td", { colspan: "3", class: "hint", text: "Nenhuma categoria ainda. Crie a primeira ao lado." }))]));
        }

        resetForm();
        outlet.replaceChildren(
            pageHead("Categorias", "Organizam o blog por assunto. Cada publicação pode ter uma categoria."),
            h("div", { class: "grid-2" },
                h("div", { class: "card table-wrap" }, h("table", { class: "table" },
                    h("thead", null, h("tr", null, h("th", { text: "Categoria" }), h("th", { text: "Uso" }), h("th"))), tbody)),
                form));
        await load();
    }

    /* ================= Equipe ================= */

    async function pageTeam() {
        const outlet = $("[data-outlet]");
        const [{ items: roles }] = await Promise.all([call("painel-team-roles")]);
        const tbody = h("tbody");
        const roleOptions = (selected) => roles.map((r) => h("option", { value: r.key, text: r.label, selected: r.key === selected }));

        async function load() {
            const { items } = await call("painel-team-list");
            tbody.replaceChildren(...items.map((m) => {
                const isMe = m.id === state.session.profileId;
                const roleSelect = h("select", { "aria-label": "Perfil de " + m.displayName, disabled: isMe }, roleOptions(m.role));
                roleSelect.addEventListener("change", async () => {
                    try { await call("painel-team-update", { id: m.id, role: roleSelect.value }); toast("Perfil alterado."); } catch (e) { toast(e.message, "error"); roleSelect.value = m.role; }
                });
                return h("tr", null,
                    h("td", null, h("strong", { text: m.displayName + (isMe ? " (você)" : "") }), h("small", { text: m.email })),
                    h("td", null, roleSelect),
                    h("td", null,
                        h("span", { class: "badge " + (m.isActive ? "badge-published" : "badge-archived"), text: m.isActive ? "Ativo" : "Bloqueado" }),
                        m.mustChangePassword && m.isActive ? h("small", { text: "Ainda não criou a senha" }) : null),
                    h("td", null, isMe ? null : h("div", { class: "actions" },
                        h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", text: "Nova senha provisória", onclick: async () => {
                            if (!(await confirmDialog("Gerar senha provisória?", `A senha atual de ${m.displayName} deixa de funcionar e as sessões abertas são encerradas.`, "Gerar"))) return;
                            try {
                                const res = await call("painel-team-reset-password", { id: m.id });
                                await showSecret("Senha provisória", `Envie esta senha para ${m.displayName} por um canal seguro (de preferência pessoalmente ou por ligação).`, res.temporaryPassword, "Ela só aparece agora. No primeiro acesso, o painel pede uma senha nova.");
                                load();
                            } catch (e) { toast(e.message, "error"); }
                        } }),
                        h("button", { type: "button", class: "pbtn pbtn-sm " + (m.isActive ? "pbtn-danger" : "pbtn-ghost"), text: m.isActive ? "Bloquear" : "Reativar", onclick: async () => {
                            if (m.isActive && !(await confirmDialog("Bloquear acesso?", `${m.displayName} sai do painel na hora e não consegue mais entrar. As publicações continuam no blog.`, "Bloquear", true))) return;
                            try { await call("painel-team-update", { id: m.id, isActive: !m.isActive }); toast(m.isActive ? "Acesso bloqueado." : "Acesso reativado."); load(); } catch (e) { toast(e.message, "error"); }
                        } }))));
            }));
        }

        const email = h("input", { type: "email", id: "t-email", maxlength: "254", required: true, spellcheck: "false" });
        const name = h("input", { type: "text", id: "t-name", maxlength: "80", required: true });
        const role = h("select", { id: "t-role" }, roleOptions("AUTHOR"));
        const roleHint = h("p", { class: "hint" });
        const updateHint = () => { const r = roles.find((x) => x.key === role.value); roleHint.textContent = r ? r.description : ""; };
        role.addEventListener("change", updateHint);
        updateHint();
        const submit = h("button", { type: "submit", class: "pbtn pbtn-primary", text: "Criar acesso" });
        const form = h("form", { class: "card card-pad", novalidate: true },
            h("p", { class: "card-title", text: "Novo acesso" }),
            h("div", { class: "field" }, h("label", { for: "t-name", text: "Nome" }), name),
            h("div", { class: "field" }, h("label", { for: "t-email", text: "E-mail" }), email),
            h("div", { class: "field" }, h("label", { for: "t-role", text: "Perfil" }), role, roleHint),
            h("br"), submit);
        form.addEventListener("submit", async (e) => {
            e.preventDefault();
            busy(submit, true);
            try {
                const res = await call("painel-team-create", { email: email.value, displayName: name.value, role: role.value });
                form.reset(); updateHint();
                await showSecret("Acesso criado", `Envie para ${res.item.displayName} o endereço ${location.origin}/painel/, o e-mail ${res.item.email} e esta senha provisória, por um canal seguro.`, res.temporaryPassword, "Ela só aparece agora. No primeiro acesso, o painel pede uma senha nova.");
                load();
            } catch (err) { toast(err.message, "error"); } finally { busy(submit, false); }
        });

        outlet.replaceChildren(
            pageHead("Equipe", "Quem pode entrar no painel e o que cada pessoa pode fazer."),
            h("div", { class: "grid-2" },
                h("div", { class: "stack" },
                    h("div", { class: "card table-wrap" }, h("table", { class: "table" },
                        h("thead", null, h("tr", null, h("th", { text: "Pessoa" }), h("th", { text: "Perfil" }), h("th", { text: "Situação" }), h("th"))), tbody)),
                    h("div", { class: "card card-pad" }, h("p", { class: "card-title", text: "Perfis de acesso" }),
                        h("div", { class: "stack" }, roles.map((r) => h("p", null, h("strong", { text: r.label + ": " }), r.description))))),
                form));
        await load();
    }

    /* ================= Histórico ================= */

    async function pageAudit() {
        const outlet = $("[data-outlet]");
        let page = 1;
        const tbody = h("tbody");
        const pager = h("div", { class: "pager" });
        async function load() {
            const data = await call("painel-audit-list", { page });
            tbody.replaceChildren(...data.items.map((i) => h("tr", null,
                h("td", { text: fmtDateTime(i.createdAt) }),
                h("td", { text: i.who || "—" }),
                h("td", { text: i.info }))));
            const pages = Math.ceil(data.total / data.pageSize);
            pager.replaceChildren(...(pages > 1 ? [
                h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", disabled: page <= 1, text: "← Mais recentes", onclick: () => { page--; load(); } }),
                h("span", { class: "hint", text: `Página ${page} de ${pages}` }),
                h("button", { type: "button", class: "pbtn pbtn-ghost pbtn-sm", disabled: page >= pages, text: "Mais antigas →", onclick: () => { page++; load(); } }),
            ] : []));
        }
        outlet.replaceChildren(
            pageHead("Histórico", "Registro de entradas no painel e de tudo que foi criado, alterado ou excluído."),
            h("div", { class: "card table-wrap" }, h("table", { class: "table" },
                h("thead", null, h("tr", null, h("th", { text: "Quando" }), h("th", { text: "Quem" }), h("th", { text: "O quê" }))), tbody)),
            pager);
        await load();
    }

    /* ================= Minha conta ================= */

    async function pageAccount() {
        const outlet = $("[data-outlet]");
        const s = state.session;
        const name = h("input", { type: "text", id: "a-name", maxlength: "80", required: true, value: s.displayName });
        const bio = h("textarea", { id: "a-bio", rows: "3", maxlength: "280" });
        const profileSubmit = h("button", { type: "submit", class: "pbtn pbtn-primary", text: "Salvar perfil" });
        const profileForm = h("form", { class: "card card-pad", novalidate: true },
            h("p", { class: "card-title", text: "Perfil" }),
            h("div", { class: "field" }, h("label", { for: "a-name", text: "Nome exibido nas publicações" }), name),
            h("div", { class: "field" }, h("label", { for: "a-bio", text: "Apresentação curta" }), bio,
                h("p", { class: "hint", text: "Aparece no fim de cada publicação. Ex.: Pediatra e geneticista em São Luís." })),
            h("br"), profileSubmit);
        profileForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            busy(profileSubmit, true);
            try {
                const session = await call("painel-auth-profile", { displayName: name.value, bio: bio.value });
                saveSession(Object.assign({}, state.session, session));
                $("[data-me-name]").textContent = session.displayName;
                $("[data-me-initials]").textContent = initials(session.displayName);
                toast("Perfil salvo. Vale para as próximas publicações.");
            } catch (err) { toast(err.message, "error"); } finally { busy(profileSubmit, false); }
        });

        const current = h("input", { type: "password", id: "p-current", required: true, autocomplete: "current-password", maxlength: "128" });
        const next = h("input", { type: "password", id: "p-new", required: true, autocomplete: "new-password", maxlength: "128" });
        const confirmPw = h("input", { type: "password", id: "p-confirm", required: true, autocomplete: "new-password", maxlength: "128" });
        const pwSubmit = h("button", { type: "submit", class: "pbtn pbtn-primary", text: "Trocar senha" });
        const pwForm = h("form", { class: "card card-pad", novalidate: true },
            h("p", { class: "card-title", text: "Senha" }),
            h("div", { class: "field" }, h("label", { for: "p-current", text: "Senha atual" }), current),
            h("div", { class: "field" }, h("label", { for: "p-new", text: "Nova senha" }), next, h("p", { class: "hint", text: "Pelo menos 8 caracteres, com letras e números." })),
            h("div", { class: "field" }, h("label", { for: "p-confirm", text: "Repita a nova senha" }), confirmPw),
            h("p", { class: "hint", text: "Ao trocar, as sessões abertas em outros aparelhos são encerradas." }),
            h("br"), pwSubmit);
        pwForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            if (next.value !== confirmPw.value) { toast("As duas senhas novas não são iguais.", "error"); return; }
            busy(pwSubmit, true);
            try {
                const session = await call("painel-auth-change-password", { currentPassword: current.value, newPassword: next.value });
                saveSession(session);
                pwForm.reset();
                toast("Senha trocada.");
            } catch (err) { toast(err.message, "error"); } finally { busy(pwSubmit, false); }
        });

        outlet.replaceChildren(
            pageHead("Minha conta", `${s.email} · ${s.roleLabel}`),
            h("div", { class: "grid-2" }, profileForm, pwForm));
    }

    /* ================= Início ================= */

    document.addEventListener("DOMContentLoaded", async () => {
        bindAuthForms();
        $("[data-toggle-side]").addEventListener("click", () => {
            const side = $("[data-side]");
            const open = !side.classList.contains("is-open");
            side.classList.toggle("is-open", open);
            $("[data-toggle-side]").setAttribute("aria-expanded", String(open));
        });
        window.addEventListener("hashchange", route);

        if (!api.isConfigured()) {
            showView("login");
            setFormError("login", "O painel ainda não foi conectado ao servidor (assets/js/config.js).");
            $("[data-form='login'] button[type=submit]").disabled = true;
            return;
        }

        const stored = loadSession();
        if (!stored || !stored.sessionToken) { showView("login"); return; }
        try {
            const session = await api.call("painel-auth-me", {}, { sessionToken: stored.sessionToken });
            saveSession(session);
            enter();
        } catch (err) {
            saveSession(null);
            showView("login");
            if (err.code !== "session") setFormError("login", err.message);
        }
    });
})();
