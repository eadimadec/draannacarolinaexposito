// Conversor de Markdown próprio e seguro, usado no blog e na pré-visualização
// do painel. Todo texto é escapado: HTML digitado no post aparece como texto,
// nunca como código. Links só abrem endereços http(s), mailto, tel ou do
// próprio site; imagens só de endereços https.
//
// Suporta: ## e ### títulos, parágrafos, **negrito**, *itálico*, [link](url),
// ![descrição](url "legenda"), listas (- e 1.), > citação, --- divisória,
// > [!nota] destaque e quebras de linha simples dentro do parágrafo.
(() => {
    const escapeHtml = (text) => String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    function safeHref(raw) {
        const url = String(raw || "").trim();
        if (/^https?:\/\/[^\s]+$/i.test(url)) return url;
        if (/^mailto:[^\s@]+@[^\s@]+$/i.test(url)) return url;
        if (/^tel:\+?[\d\s()-]{6,}$/i.test(url)) return url;
        if (/^\/(?!\/)[^\s]*$/.test(url) || /^#[\w-]+$/.test(url)) return url;
        return null;
    }

    function safeImage(raw) {
        const url = String(raw || "").trim();
        if (/^https:\/\/[^\s"]+$/i.test(url)) return url;
        if (/^\/(?!\/)[^\s"]*$/.test(url)) return url;
        return null;
    }

    // Formatação dentro de uma linha. Recebe texto cru e devolve HTML seguro.
    function inline(text) {
        const tokens = [];
        const keep = (html) => `\u0000${tokens.push(html) - 1}\u0000`;

        let out = String(text)
            // imagem: ![alt](url "legenda")
            .replace(/!\[([^\]]*)\]\(\s*([^\s)]+)(?:\s+"([^"]*)")?\s*\)/g, (m, alt, url, title) => {
                const src = safeImage(url);
                if (!src) return keep(escapeHtml(m));
                const caption = title ? `<figcaption>${escapeHtml(title)}</figcaption>` : "";
                return keep(`<figure class="md-figure"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async">${caption}</figure>`);
            })
            // link: [texto](url)
            .replace(/\[([^\]]+)\]\(\s*([^\s)]+)\s*\)/g, (m, label, url) => {
                const href = safeHref(url);
                if (!href) return keep(escapeHtml(label));
                const external = /^https?:/i.test(href) && !/^https?:\/\/(www\.)?draannacarolinaexposito\.com\.br/i.test(href);
                const attrs = external ? ' target="_blank" rel="noopener noreferrer nofollow"' : "";
                return keep(`<a href="${escapeHtml(href)}"${attrs}>${inlineText(label)}</a>`);
            });

        out = inlineText(out);
        return out.replace(/\u0000(\d+)\u0000/g, (m, i) => tokens[Number(i)]);
    }

    // Negrito e itálico sobre texto já protegido.
    function inlineText(text) {
        return escapeHtml(text)
            .replace(/\u0000/g, "\u0000")
            .replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>")
            .replace(/__([^_\n]+?)__/g, "<strong>$1</strong>")
            .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>")
            .replace(/(^|[^\w_])_([^_\n]+?)_(?![\w_])/g, "$1<em>$2</em>");
    }

    const CALLOUTS = { nota: "Nota", importante: "Importante", atencao: "Atenção", dica: "Dica" };

    function render(markdown) {
        const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
        const html = [];
        let i = 0;
        let headingCount = 0;

        const isBlank = (l) => /^\s*$/.test(l);
        const isSpecial = (l) => /^(#{2,4})\s|^>\s?|^\s*[-*+]\s+|^\s*\d+[.)]\s+|^\s*(-{3,}|\*{3,})\s*$/.test(l);

        while (i < lines.length) {
            const line = lines[i];

            if (isBlank(line)) { i++; continue; }

            // Divisória
            if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { html.push("<hr>"); i++; continue; }

            // Títulos (## vira h2; # também vira h2, pois o h1 é o título do post)
            const h = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
            if (h) {
                const level = Math.min(4, Math.max(2, h[1].length === 1 ? 2 : h[1].length));
                headingCount++;
                const id = "secao-" + headingCount;
                html.push(`<h${level} id="${id}">${inline(h[2])}</h${level}>`);
                i++;
                continue;
            }

            // Citação ou destaque
            if (/^>\s?/.test(line)) {
                const block = [];
                while (i < lines.length && /^>\s?/.test(lines[i])) {
                    block.push(lines[i].replace(/^>\s?/, ""));
                    i++;
                }
                const kind = /^\[!(nota|importante|atencao|atenção|dica)\]\s*$/i.exec(block[0] || "");
                if (kind) {
                    const key = kind[1].toLowerCase().replace("ç", "c").replace("ã", "a");
                    const body = render(block.slice(1).join("\n"));
                    html.push(`<aside class="md-callout md-callout-${key}"><p class="md-callout-title">${CALLOUTS[key]}</p>${body}</aside>`);
                } else {
                    html.push(`<blockquote>${render(block.join("\n"))}</blockquote>`);
                }
                continue;
            }

            // Listas
            const ul = /^\s*[-*+]\s+/;
            const ol = /^\s*\d+[.)]\s+/;
            if (ul.test(line) || ol.test(line)) {
                const ordered = ol.test(line);
                const pattern = ordered ? ol : ul;
                const items = [];
                while (i < lines.length && pattern.test(lines[i])) {
                    let item = lines[i].replace(pattern, "");
                    i++;
                    // linhas seguintes recuadas continuam o mesmo item
                    while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !ul.test(lines[i]) && !ol.test(lines[i])) {
                        item += " " + lines[i].trim();
                        i++;
                    }
                    items.push(`<li>${inline(item)}</li>`);
                }
                const tag = ordered ? "ol" : "ul";
                html.push(`<${tag}>${items.join("")}</${tag}>`);
                continue;
            }

            // Imagem sozinha na linha vira figura (fora de <p>)
            if (/^\s*!\[[^\]]*\]\([^)]+\)\s*$/.test(line)) {
                html.push(inline(line.trim()));
                i++;
                continue;
            }

            // Parágrafo: junta linhas até a próxima em branco ou bloco especial
            const para = [];
            while (i < lines.length && !isBlank(lines[i]) && (para.length === 0 || !isSpecial(lines[i]))) {
                para.push(lines[i]);
                i++;
            }
            html.push(`<p>${para.map(inline).join("<br>")}</p>`);
        }
        return html.join("\n");
    }

    // Títulos do texto, para o sumário do post.
    function outline(markdown) {
        const out = [];
        let n = 0;
        String(markdown || "").split(/\r?\n/).forEach((line) => {
            const h = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
            if (!h) return;
            n++;
            const level = h[1].length <= 2 ? 2 : h[1].length;
            const text = h[2].replace(/[*_`]/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
            out.push({ id: "secao-" + n, level, text });
        });
        return out;
    }

    window.Markdown = { render, outline, escapeHtml, safeHref, safeImage };
})();
