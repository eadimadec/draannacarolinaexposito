// Blog público: listagem (/blog/), leitura do post (/blog/post.html?p=...)
// e o bloco "Do blog" da página inicial. Todo texto vindo do servidor entra
// na página por textContent; só o corpo do post passa pelo conversor de
// Markdown, que escapa qualquer HTML.
(() => {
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
    const SITE = "https://draannacarolinaexposito.com.br";

    const fmtDate = (iso) => new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Fortaleza" });
    const postUrl = (slug) => `/blog/post.html?p=${encodeURIComponent(slug)}`;

    // Cria elementos sem innerHTML: h("p", { class: "x" }, "texto", filho...)
    function h(tag, attrs, ...children) {
        const el = document.createElement(tag);
        Object.entries(attrs || {}).forEach(([k, v]) => {
            if (v === null || v === undefined || v === false) return;
            if (k === "class") el.className = v;
            else if (k === "text") el.textContent = v;
            else el.setAttribute(k, v === true ? "" : v);
        });
        children.flat().forEach((c) => {
            if (c === null || c === undefined || c === false) return;
            el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
        });
        return el;
    }

    // Ilustração neutra para post sem capa (cromossomo estilizado).
    function placeholderArt() {
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 120 40");
        svg.setAttribute("aria-hidden", "true");
        [[4, 44, "#0B7A68"], [52, 16, "#0D3438"], [72, 44, "#5B3F8E"]].forEach(([x, w, fill]) => {
            const r = document.createElementNS(ns, "rect");
            r.setAttribute("x", x); r.setAttribute("y", 12); r.setAttribute("width", w); r.setAttribute("height", 16);
            r.setAttribute("rx", 8); r.setAttribute("fill", fill);
            svg.appendChild(r);
        });
        return svg;
    }

    function card(post, options) {
        const featured = options && options.featured;
        const media = post.cover && post.cover.url
            ? h("div", { class: "post-card-media" }, h("img", {
                src: post.cover.url, alt: post.coverAlt || "", loading: featured ? "eager" : "lazy", decoding: "async",
                width: post.cover.width, height: post.cover.height,
            }))
            : h("div", { class: "post-card-media is-empty" }, placeholderArt());
        const meta = [fmtDate(post.publishedAt), `${post.readingMinutes} min de leitura`].join(" · ");
        return h("article", { class: "post-card" + (featured ? " is-featured" : "") },
            media,
            h("div", { class: "post-card-body" },
                post.category ? h("p", { class: "post-card-cat", text: post.category.name }) : null,
                h(featured ? "h2" : "h3", { class: "post-card-title no-split" }, h("a", { href: postUrl(post.slug), text: post.title })),
                post.excerpt ? h("p", { class: "post-card-excerpt", text: post.excerpt }) : null,
                h("p", { class: "post-card-meta", text: meta }),
            ),
        );
    }

    function setMeta(selector, attr, value) {
        let el = document.head.querySelector(selector);
        if (!el) {
            const m = /^meta\[(name|property)="([^"]+)"\]$/.exec(selector);
            if (!m) return;
            el = h("meta", { [m[1]]: m[2] });
            document.head.appendChild(el);
        }
        el.setAttribute(attr, value);
    }

    function notConfigured(target) {
        target.replaceChildren(h("div", { class: "blog-empty" },
            h("h2", { class: "no-split", text: "Em breve" }),
            h("p", { text: "As primeiras publicações estão sendo preparadas." }),
            h("a", { class: "btn btn-primary", href: "/", text: "Voltar ao início" }),
        ));
    }

    /* ---------------- Listagem ---------------- */
    async function initList() {
        const grid = document.querySelector("[data-grid]");
        const status = document.querySelector("[data-status]");
        const pager = document.querySelector("[data-pager]");
        const cats = document.querySelector("[data-cats]");
        const form = document.querySelector("[data-search]");
        const params = new URLSearchParams(location.search);
        const state = {
            q: (params.get("busca") || "").slice(0, 80),
            category: params.get("categoria") || "",
            tag: params.get("tag") || "",
            page: Math.max(1, parseInt(params.get("pagina"), 10) || 1),
        };
        if (form) form.querySelector("input").value = state.q;

        const linkFor = (changes) => {
            const next = Object.assign({}, state, changes);
            const p = new URLSearchParams();
            if (next.q) p.set("busca", next.q);
            if (next.category) p.set("categoria", next.category);
            if (next.tag) p.set("tag", next.tag);
            if (next.page > 1) p.set("pagina", next.page);
            const qs = p.toString();
            return "/blog/" + (qs ? "?" + qs : "");
        };

        if (!api.isConfigured()) {
            grid.removeAttribute("aria-busy");
            notConfigured(grid);
            return;
        }

        // Categorias (não bloqueia a lista)
        api.call("blog-category-list").then(({ items }) => {
            if (!items.length) return;
            const all = h("a", { class: "blog-cat", href: linkFor({ category: "", page: 1 }) }, "Todas");
            if (!state.category) all.setAttribute("aria-current", "page");
            cats.replaceChildren(all, ...items.map((c) => {
                const a = h("a", { class: "blog-cat", href: linkFor({ category: c.slug, page: 1 }) }, c.name, " ", h("small", { text: String(c.postCount) }));
                if (c.slug === state.category) a.setAttribute("aria-current", "page");
                return a;
            }));
            cats.hidden = false;
        }).catch(() => {});

        try {
            const data = await api.call("blog-post-list", { page: state.page, pageSize: 9, q: state.q, category: state.category, tag: state.tag });
            grid.removeAttribute("aria-busy");

            const filters = [];
            if (state.q) filters.push(`“${state.q}”`);
            if (data.category) filters.push(data.category.name);
            if (state.tag) filters.push(`#${state.tag}`);
            if (filters.length) {
                status.replaceChildren(
                    `${data.total} ${data.total === 1 ? "publicação" : "publicações"} para ${filters.join(", ")}. `,
                    h("a", { href: "/blog/", text: "Limpar filtros" }),
                );
                document.title = `${filters.join(", ")} | Blog | Dra. Anna Carolina Expósito`;
            }

            if (!data.items.length) {
                grid.replaceChildren(h("div", { class: "blog-empty" },
                    h("h2", { class: "no-split", text: filters.length ? "Nada encontrado" : "Em breve" }),
                    h("p", { text: filters.length ? "Tente outra palavra ou veja todas as publicações." : "As primeiras publicações estão sendo preparadas." }),
                    filters.length ? h("a", { class: "btn btn-primary", href: "/blog/", text: "Ver todas" }) : null,
                ));
                return;
            }

            // Na primeira página sem filtros, só o post marcado como destaque no
            // painel abre a lista em tamanho grande. Sem marcação, todos os
            // cartões têm o mesmo formato.
            const firstPage = state.page === 1 && !filters.length;
            const items = data.items.slice();
            const idx = firstPage ? items.findIndex((p) => p.featured) : -1;
            if (idx > 0) items.unshift(items.splice(idx, 1)[0]);
            grid.replaceChildren(...items.map((p, i) => card(p, { featured: idx >= 0 && i === 0 })));

            const pages = Math.ceil(data.total / data.pageSize);
            if (pages > 1) {
                const items = [];
                if (state.page > 1) items.push(h("a", { href: linkFor({ page: state.page - 1 }), "aria-label": "Página anterior", text: "←" }));
                for (let n = 1; n <= pages; n++) {
                    if (pages > 7 && Math.abs(n - state.page) > 2 && n !== 1 && n !== pages) {
                        if (items[items.length - 1] && items[items.length - 1].textContent !== "…") items.push(h("span", { "aria-hidden": "true", text: "…" }));
                        continue;
                    }
                    items.push(n === state.page
                        ? h("span", { "aria-current": "page", text: String(n) })
                        : h("a", { href: linkFor({ page: n }), "aria-label": `Página ${n}`, text: String(n) }));
                }
                if (state.page < pages) items.push(h("a", { href: linkFor({ page: state.page + 1 }), "aria-label": "Próxima página", text: "→" }));
                pager.replaceChildren(...items);
                pager.hidden = false;
            }
        } catch (err) {
            grid.removeAttribute("aria-busy");
            grid.replaceChildren(h("div", { class: "blog-empty" },
                h("h2", { class: "no-split", text: "Não foi possível carregar" }),
                h("p", { text: err.message }),
                h("a", { class: "btn btn-primary", href: location.href, text: "Tentar de novo" }),
            ));
        }
    }

    /* ---------------- Post ---------------- */
    async function initPost() {
        const article = document.querySelector("[data-post]");
        const slug = new URLSearchParams(location.search).get("p") || "";
        const showNotFound = () => {
            article.hidden = true;
            document.querySelector("[data-notfound]").hidden = false;
            document.title = "Publicação não encontrada | Dra. Anna Carolina Expósito";
            setMeta('meta[name="robots"]', "content", "noindex");
        };
        if (!slug || !api.isConfigured()) { showNotFound(); return; }

        let data;
        try {
            data = await api.call("blog-post-get", { slug });
        } catch (err) {
            if (err.code === "rule") { showNotFound(); return; }
            const title = article.querySelector("[data-title]");
            title.textContent = "Não foi possível carregar";
            article.querySelector("[data-lead]").textContent = err.message;
            article.removeAttribute("aria-busy");
            return;
        }

        const post = data.item;
        // Endereço antigo: troca a URL pela atual sem recarregar.
        if (data.redirectTo) history.replaceState(null, "", postUrl(data.redirectTo));
        const url = SITE + postUrl(post.slug);

        // Cabeçalho
        article.querySelector("[data-title]").textContent = post.title;
        article.querySelector("[data-lead]").textContent = post.excerpt;
        const meta = article.querySelector("[data-meta]");
        meta.replaceChildren(
            h("span", null, "Por ", h("strong", { text: post.author.name || "Dra. Anna Carolina Expósito" })),
            h("time", { datetime: post.publishedAt, text: fmtDate(post.publishedAt) }),
            h("span", { text: `${post.readingMinutes} min de leitura` }),
        );
        if (post.category) {
            const cat = article.querySelector("[data-crumb-cat]");
            cat.textContent = post.category.name;
            cat.href = `/blog/?categoria=${encodeURIComponent(post.category.slug)}`;
            cat.hidden = false;
            article.querySelector("[data-crumb-sep]").hidden = false;
        }

        // Capa
        if (post.cover && post.cover.url) {
            const fig = article.querySelector("[data-cover]");
            fig.replaceChildren(h("img", { src: post.cover.url, alt: post.coverAlt || "", width: post.cover.width, height: post.cover.height, fetchpriority: "high", decoding: "async" }));
            fig.hidden = false;
        }

        // Texto (Markdown seguro) e sumário
        const contentEl = article.querySelector("[data-content]");
        contentEl.innerHTML = md.render(post.content);
        // Se o texto começa repetindo o título, não mostra de novo.
        const norm = (t) => (t || "").replace(/\s+/g, " ").trim().toLowerCase();
        const first = contentEl.firstElementChild;
        if (first && norm(first.textContent) === norm(post.title)) first.remove();
        // O resumo só aparece quando acrescenta algo: se ele é só o começo
        // do texto (ou repete o título), fica escondido.
        const lead = article.querySelector("[data-lead]");
        const leadText = norm(post.excerpt).replace(/(…|\.\.\.)$/, "").trim();
        const bodyText = norm(contentEl.textContent);
        if (!leadText || leadText.startsWith(norm(post.title)) || bodyText.includes(leadText.slice(0, 80))) lead.hidden = true;
        const toc = md.outline(post.content).filter((t) => t.level <= 3);
        if (toc.length >= 3) {
            const list = article.querySelector("[data-toc]");
            list.replaceChildren(...toc.map((t) => h("li", null, h("a", { href: "#" + t.id, class: t.level === 3 ? "is-sub" : null, text: t.text }))));
            article.querySelector("[data-aside]").hidden = false;
            watchToc(list);
        }

        // Etiquetas
        if (post.tags.length) {
            const tags = article.querySelector("[data-tags]");
            tags.replaceChildren(...post.tags.map((t) => h("a", { href: `/blog/?tag=${encodeURIComponent(t)}`, text: "#" + t })));
            tags.hidden = false;
        }

        // Compartilhar
        const share = article.querySelector("[data-share]");
        share.querySelector("[data-share-wa]").href = `https://wa.me/?text=${encodeURIComponent(post.title + " " + url)}`;
        const copy = share.querySelector("[data-share-copy]");
        copy.addEventListener("click", async () => {
            try {
                if (navigator.share && matchMedia("(pointer: coarse)").matches) {
                    await navigator.share({ title: post.title, url });
                    return;
                }
                await navigator.clipboard.writeText(url);
                copy.textContent = "Link copiado";
                copy.classList.add("is-done");
                setTimeout(() => { copy.textContent = "Copiar link"; copy.classList.remove("is-done"); }, 2400);
            } catch (e) { /* cancelado */ }
        });
        share.hidden = false;

        // Autoria
        if (post.author.name) {
            article.querySelector("[data-author-name]").textContent = post.author.name;
            article.querySelector("[data-author-bio]").textContent = post.author.bio || "Pediatra e geneticista em São Luís.";
            article.querySelector("[data-author]").hidden = false;
        }
        article.removeAttribute("aria-busy");

        // Relacionados
        if (data.related.length) {
            document.querySelector("[data-related-grid]").replaceChildren(...data.related.map((p) => card(p)));
            document.querySelector("[data-related]").hidden = false;
        }

        // SEO: título, descrição, canonical, Open Graph e dados estruturados
        const title = (post.seoTitle || post.title) + " | Dra. Anna Carolina Expósito";
        const desc = post.seoDescription || post.excerpt;
        document.title = title;
        setMeta('meta[name="description"]', "content", desc);
        setMeta('meta[property="og:title"]', "content", post.seoTitle || post.title);
        setMeta('meta[property="og:description"]', "content", desc);
        setMeta('meta[property="og:url"]', "content", url);
        if (post.cover && post.cover.url) setMeta('meta[property="og:image"]', "content", post.cover.url);
        setMeta('meta[property="article:published_time"]', "content", post.publishedAt);
        document.querySelector('link[rel="canonical"]').href = url;
        const ld = document.createElement("script");
        ld.type = "application/ld+json";
        ld.textContent = JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BlogPosting",
            headline: post.title,
            description: desc,
            datePublished: post.publishedAt,
            dateModified: post.updatedAt,
            mainEntityOfPage: url,
            image: post.cover && post.cover.url ? [post.cover.url] : undefined,
            author: { "@type": "Person", name: post.author.name || "Dra. Anna Carolina Expósito Nunes" },
            publisher: { "@type": "Person", name: "Dra. Anna Carolina Expósito Nunes", url: SITE },
            keywords: post.tags.join(", ") || undefined,
        });
        document.head.appendChild(ld);
    }

    // Destaca no sumário a seção que está sendo lida.
    function watchToc(list) {
        if (!("IntersectionObserver" in window)) return;
        const links = [...list.querySelectorAll("a")];
        const targets = links.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean);
        const io = new IntersectionObserver((entries) => {
            entries.forEach((e) => {
                if (!e.isIntersecting) return;
                links.forEach((a) => a.classList.toggle("is-active", a.hash === "#" + e.target.id));
            });
        }, { rootMargin: "-20% 0px -70% 0px" });
        targets.forEach((t) => io.observe(t));
    }

    /* ---------------- Página inicial ---------------- */
    async function initHome(section) {
        if (!api.isConfigured()) return;
        try {
            const data = await api.call("blog-post-list", { pageSize: 3 });
            if (!data.items.length) return;
            section.querySelector("[data-home-grid]").replaceChildren(...data.items.map((p) => card(p)));
            section.hidden = false;
        } catch (e) { /* sem blog, a seção continua oculta */ }
    }

    document.addEventListener("DOMContentLoaded", () => {
        const page = document.body.dataset.page;
        if (page === "list") initList();
        if (page === "post") initPost();
        const home = document.querySelector("[data-home-blog]");
        if (home) initHome(home);
    });
})();
