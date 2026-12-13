(() => {
    const WA_NUMBER = "559884753762";
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const waUrl = (msg) => `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(msg)}`;

    // Métricas: cada botão de WhatsApp informa de onde veio o clique
    const track = (cta) => {
        if (typeof window.gtag === "function") {
            window.gtag("event", "whatsapp_click", { cta_location: cta || "desconhecido" });
        }
    };

    document.addEventListener("DOMContentLoaded", () => {
        /* ---------- Links de WhatsApp com mensagem por contexto ---------- */
        document.querySelectorAll(".js-wa").forEach(link => {
            if (link.dataset.msg) link.href = waUrl(link.dataset.msg);
            link.addEventListener("click", () => track(link.dataset.cta));
        });
        document.querySelectorAll('a[href*="wa.me/"]:not(.js-wa)').forEach(link => {
            link.addEventListener("click", () => track("outro"));
        });

        /* ---------- Cabeçalho e botões fixos ---------- */
        const header = document.querySelector(".header");
        const floating = document.querySelector(".floating-whatsapp");
        const mobileBar = document.querySelector(".mobile-bar");
        // Botão do WhatsApp (e a barra fixa no celular) sempre visíveis.
        floating?.classList.add("show");
        mobileBar?.classList.add("show");

        const progress = document.createElement("span");
        progress.className = "scroll-progress";
        progress.setAttribute("aria-hidden", "true");
        header?.appendChild(progress);
        let lastY = window.scrollY;

        let ticking = false;
        const onScroll = () => {
            const y = window.scrollY;
            header?.classList.toggle("scrolled", y > 10);
            const max = document.documentElement.scrollHeight - window.innerHeight;
            progress.style.setProperty("--p", max > 0 ? (y / max).toFixed(4) : 0);
            const menuOpen = document.querySelector(".nav.open");
            if (!menuOpen && Math.abs(y - lastY) > 6) {
                header?.classList.toggle("tucked", y > lastY && y > 480);
                lastY = y;
            }
            ticking = false;
        };
        window.addEventListener("scroll", () => {
            if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
        }, { passive: true });
        window.addEventListener("resize", onScroll, { passive: true });

        /* ---------- Menu mobile ---------- */
        const toggle = document.querySelector(".menu-toggle");
        const nav = document.querySelector(".nav");
        if (toggle && nav) {
            const setOpen = (open) => {
                nav.classList.toggle("open", open);
                toggle.setAttribute("aria-expanded", String(open));
                toggle.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
            };
            toggle.addEventListener("click", () => setOpen(!nav.classList.contains("open")));
            nav.querySelectorAll("a").forEach(a => a.addEventListener("click", () => setOpen(false)));
            document.addEventListener("keydown", (e) => {
                if (e.key === "Escape" && nav.classList.contains("open")) {
                    setOpen(false);
                    toggle.focus();
                }
            });
        }

        /* ---------- Seção atual destacada no menu ---------- */
        const navLinks = [...document.querySelectorAll('.nav a[href^="#"]')];
        const sections = navLinks.map(a => document.querySelector(a.getAttribute("href"))).filter(Boolean);
        if ("IntersectionObserver" in window && sections.length) {
            const spy = new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        navLinks.forEach(a => a.classList.toggle("active", a.getAttribute("href") === `#${entry.target.id}`));
                    }
                });
            }, { rootMargin: "-45% 0px -50% 0px" });
            sections.forEach(s => spy.observe(s));
        }

        /* ---------- Dúvidas: abre e fecha com animação ---------- */
        document.querySelectorAll(".faq-list details").forEach(det => {
            const summary = det.querySelector("summary");
            const body = det.querySelector(".faq-body");
            if (!summary || !body || reduceMotion || !body.animate) return;
            summary.addEventListener("click", (e) => {
                e.preventDefault();
                if (det.dataset.busy) return;
                det.dataset.busy = "1";
                if (det.open) {
                    const h = body.offsetHeight;
                    body.animate([{ height: `${h}px`, opacity: 1 }, { height: "0px", opacity: 0 }], { duration: 280, easing: "cubic-bezier(.2,.7,.2,1)" })
                        .onfinish = () => { det.open = false; delete det.dataset.busy; };
                } else {
                    det.open = true;
                    const h = body.offsetHeight;
                    body.animate([{ height: "0px", opacity: 0 }, { height: `${h}px`, opacity: 1 }], { duration: 360, easing: "cubic-bezier(.16,1,.3,1)" })
                        .onfinish = () => { delete det.dataset.busy; };
                }
            });
        });

        /* ---------- Galeria: botões, arrastar e barra de posição ---------- */
        const gTrack = document.querySelector(".gallery-track");
        const gButtons = document.querySelectorAll(".gallery-btn");
        const gBar = document.querySelector(".gallery-bar span");
        if (gTrack) {
            const updateGallery = () => {
                const max = gTrack.scrollWidth - gTrack.clientWidth;
                const ratio = gTrack.clientWidth / gTrack.scrollWidth;
                const pos = max > 0 ? gTrack.scrollLeft / max : 0;
                // Sem nada para rolar, a galeria vira uma fileira simples de fotos
                gTrack.parentElement.classList.toggle("is-static", max <= 2);
                if (gBar) {
                    gBar.style.setProperty("--w", `${(ratio * 100).toFixed(1)}%`);
                    gBar.style.setProperty("--x", `${(pos * (1 / ratio - 1) * 100).toFixed(1)}%`);
                }
                gButtons.forEach(btn => {
                    const dir = Number(btn.dataset.dir);
                    btn.disabled = dir < 0 ? gTrack.scrollLeft <= 2 : gTrack.scrollLeft >= max - 2;
                });
            };
            gButtons.forEach(btn => btn.addEventListener("click", () => {
                gTrack.scrollBy({ left: gTrack.clientWidth * 0.75 * Number(btn.dataset.dir), behavior: reduceMotion ? "auto" : "smooth" });
            }));
            gTrack.addEventListener("keydown", (e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                    e.preventDefault();
                    gTrack.scrollBy({ left: (e.key === "ArrowRight" ? 1 : -1) * 320, behavior: reduceMotion ? "auto" : "smooth" });
                }
            });

            let down = false, startX = 0, startLeft = 0;
            gTrack.addEventListener("pointerdown", (e) => {
                if (e.pointerType !== "mouse") return;
                down = true;
                startX = e.clientX;
                startLeft = gTrack.scrollLeft;
            });
            window.addEventListener("pointermove", (e) => {
                if (!down) return;
                const dx = e.clientX - startX;
                if (Math.abs(dx) > 4) gTrack.classList.add("dragging");
                gTrack.scrollLeft = startLeft - dx;
            });
            window.addEventListener("pointerup", () => {
                if (!down) return;
                down = false;
                gTrack.classList.remove("dragging");
            });

            gTrack.addEventListener("scroll", updateGallery, { passive: true });
            window.addEventListener("resize", updateGallery, { passive: true });
            window.addEventListener("load", updateGallery);
            updateGallery();
        }

        /* ---------- Artes das especialidades ---------- */
        const growth = document.querySelector("svg.growth");
        if (growth) buildGrowthChart(growth);
        const karyo = document.querySelector("svg.karyo");
        if (karyo) buildKaryotype(karyo);

        initMotion();
        onScroll();
    });

    /* ==========================================================
       Movimento da página. Cada efeito tem um motivo:
       títulos entram palavra por palavra, blocos sobem com
       atraso curto entre irmãos, a linha do tempo se preenche
       conforme a leitura, e no desktop botões e cartões reagem
       ao cursor. Nada disso roda com movimento reduzido.
       ========================================================== */
    function initMotion() {
        const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
        const wide = window.matchMedia("(min-width: 961px)");
        const hasIO = "IntersectionObserver" in window;

        // títulos divididos em palavras
        const splitWords = (h) => {
            const text = h.textContent.trim().replace(/\s+/g, " ");
            h.setAttribute("aria-label", text);
            // Título em linhas (<span class="hl">): anima as palavras dentro
            // de cada linha, mantendo a linha (e a cor dela).
            const lines = [...h.children].filter((c) => c.classList.contains("hl"));
            if (lines.length) {
                let n = 0;
                lines.forEach((line) => {
                    const words = line.textContent.trim().split(/\s+/);
                    line.textContent = "";
                    line.setAttribute("aria-hidden", "true");
                    words.forEach((w, k) => {
                        if (k) line.appendChild(document.createTextNode(" "));
                        const outer = document.createElement("span");
                        outer.className = "w";
                        const inner = document.createElement("span");
                        inner.style.setProperty("--i", n++);
                        inner.textContent = w;
                        outer.appendChild(inner);
                        line.appendChild(outer);
                    });
                });
                h.classList.add("split");
                return;
            }
            h.textContent = "";
            text.split(" ").forEach((w, i) => {
                if (i) h.appendChild(document.createTextNode(" "));
                const outer = document.createElement("span");
                outer.className = "w";
                outer.setAttribute("aria-hidden", "true");
                const inner = document.createElement("span");
                inner.style.setProperty("--i", i);
                inner.textContent = w;
                outer.appendChild(inner);
                h.appendChild(outer);
            });
            h.classList.add("split");
        };
        const heroTitle = document.querySelector(".hero-title");
        const headings = [...document.querySelectorAll("main h2:not(.no-split)")];
        if (!reduceMotion) {
            if (heroTitle) {
                splitWords(heroTitle);
                requestAnimationFrame(() => requestAnimationFrame(() => heroTitle.classList.add("is-in")));
            }
            headings.forEach(splitWords);
        }

        // blocos que sobem ao entrar na tela
        const RISE = [
            ".section-head p", ".section-head .btn",
            ".spec", ".gfocus-lead", ".gfocus-list", ".gfocus-actions", ".gfocus-note", ".gq", ".about-lead", ".about-text > p", ".about-actions",
            ".steps li", ".steps-cta", ".place", ".gallery",
            ".price-card", ".timeline h3", ".timeline-list li",
            ".faq-side p", ".faq-side .btn", ".faq-list",
            ".cta p", ".cta-choice"
        ].join(",");
        const risers = [...document.querySelectorAll(RISE)];
        const counts = new Map();
        risers.forEach(el => {
            el.classList.add("rise");
            const n = counts.get(el.parentElement) || 0;
            el.style.setProperty("--d", `${Math.min(n, 6) * 80}ms`);
            counts.set(el.parentElement, n + 1);
        });
        const banner = document.querySelector(".about-banner");
        banner?.classList.add("wipe");

        const watched = [...risers, ...headings, ...(banner ? [banner] : [])];
        if (reduceMotion || !hasIO) {
            watched.forEach(el => el.classList.add("is-in"));
        } else {
            const io = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;
                    const el = entry.target;
                    el.classList.add("is-in");
                    io.unobserve(el);
                    // depois de entrar, o atraso não pode atrasar o hover
                    setTimeout(() => el.style.removeProperty("--d"), 1600);
                });
            }, { threshold: .15, rootMargin: "0px 0px -8% 0px" });
            watched.forEach(el => io.observe(el));
        }

        // linha do tempo: trilho que se preenche com a leitura
        const lists = [...document.querySelectorAll(".timeline-list")];
        const updateRails = () => {
            const mark = window.innerHeight * .62;
            lists.forEach(list => {
                const r = list.getBoundingClientRect();
                const p = Math.min(1, Math.max(0, (mark - r.top) / r.height));
                list.style.setProperty("--rail", reduceMotion ? 1 : p.toFixed(4));
                list.querySelectorAll("li").forEach(li => {
                    const lr = li.getBoundingClientRect();
                    li.classList.toggle("passed", reduceMotion || lr.top + 22 < mark);
                });
            });
        };

        // galeria: leve paralaxe das fotos dentro da moldura
        const track = document.querySelector(".gallery-track");
        const updateGallery = () => {
            if (!track || reduceMotion) return;
            const tr = track.getBoundingClientRect();
            const mid = tr.left + tr.width / 2;
            track.querySelectorAll("figure").forEach(f => {
                const r = f.getBoundingClientRect();
                const off = (r.left + r.width / 2 - mid) / tr.width;
                f.style.setProperty("--shift", `${(off * -28).toFixed(1)}px`);
            });
        };
        track?.addEventListener("scroll", () => requestAnimationFrame(updateGallery), { passive: true });

        // herói: a foto desce mais devagar que a página
        const heroArt = document.querySelector(".hero-art");
        const updateHero = () => {
            if (!heroArt || reduceMotion) return;
            if (!wide.matches) { heroArt.style.removeProperty("--sy"); return; }
            const y = Math.min(window.scrollY, 900);
            heroArt.style.setProperty("--sy", `${(y * .12).toFixed(1)}px`);
        };

        let ticking = false;
        const onScroll = () => { updateRails(); updateHero(); ticking = false; };
        window.addEventListener("scroll", () => {
            if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
        }, { passive: true });
        window.addEventListener("resize", () => { updateRails(); updateGallery(); }, { passive: true });
        onScroll();
        window.addEventListener("load", updateGallery);
        updateGallery();

        if (reduceMotion || !fine) return;

        // herói: foto e heredograma respondem ao cursor em camadas
        const hero = document.querySelector(".hero");
        if (hero && heroArt) {
            hero.addEventListener("pointermove", (e) => {
                const r = hero.getBoundingClientRect();
                heroArt.style.setProperty("--mx", ((e.clientX - r.left) / r.width - .5).toFixed(3));
                heroArt.style.setProperty("--my", ((e.clientY - r.top) / r.height - .5).toFixed(3));
            });
            hero.addEventListener("pointerleave", () => {
                heroArt.style.setProperty("--mx", 0);
                heroArt.style.setProperty("--my", 0);
            });
        }

        // botões principais puxam levemente na direção do cursor
        document.querySelectorAll(".btn:not(.btn-sm), .nav-cta, .floating-whatsapp").forEach(btn => {
            btn.addEventListener("pointermove", (e) => {
                const r = btn.getBoundingClientRect();
                const x = (e.clientX - r.left - r.width / 2) / r.width;
                const y = (e.clientY - r.top - r.height / 2) / r.height;
                btn.style.translate = `${(x * 8).toFixed(1)}px ${(y * 6).toFixed(1)}px`;
            });
            btn.addEventListener("pointerleave", () => { btn.style.translate = ""; });
        });

        // cartões com luz que segue o cursor
        document.querySelectorAll(".spec, .place, .cta-choice, .price-card").forEach(card => {
            card.classList.add("lit");
            card.addEventListener("pointermove", (e) => {
                const r = card.getBoundingClientRect();
                card.style.setProperty("--lx", `${e.clientX - r.left}px`);
                card.style.setProperty("--ly", `${e.clientY - r.top}px`);
            });
        });
    }

    /* ==========================================================
       Cariótipo: pares de cromossomos alinhados pelo centrômero,
       com bandas claras e escuras. Uma banda fica destacada.
       Os cromossomos se erguem quando a arte entra na tela.
       ========================================================== */
    function buildKaryotype(svg) {
        const NS = "http://www.w3.org/2000/svg";
        const el = (tag, attrs, parent) => {
            const n = document.createElementNS(NS, tag);
            Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
            (parent || svg).appendChild(n);
            return n;
        };
        const CY = 168, W = 14, GAP = 4, PAIR = 50, X0 = 30;
        const lens = [204, 192, 170, 158, 148, 138, 128, 116, 102, 90, 80, 70];
        const cents = [.48, .4, .45, .3, .29, .36, .38, .34, .33, .4, .3, .42];
        let seed = 11;
        const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };

        el("line", { x1: 12, y1: CY, x2: 628, y2: CY, class: "axis" });

        lens.forEach((len, i) => {
            const p = len * cents[i], q = len - p;
            // bandas iguais nos dois homólogos do par
            const bands = [];
            [[-p + 8, -6], [6, q - 8]].forEach(([from, to]) => {
                let y = from;
                while (y < to - 6) {
                    const h = 4 + rnd() * 9;
                    const skip = 4 + rnd() * 12;
                    if (y + h < to) bands.push({ y, h, dark: rnd() > .55 });
                    y += h + skip;
                }
            });
            [0, 1].forEach(k => {
                const x = X0 + i * PAIR + k * (W + GAP);
                const g = el("g", { class: "chr" });
                g.style.setProperty("--i", i * 2 + k);
                g.style.transformOrigin = `${x + W / 2}px ${CY}px`;
                el("rect", { x, y: CY - p, width: W, height: p - 1.5, rx: W / 2, class: "arm" }, g);
                el("rect", { x, y: CY + 1.5, width: W, height: q - 1.5, rx: W / 2, class: "arm" }, g);
                bands.forEach((b, j) => {
                    const hl = i === 4 && k === 1 && j === Math.floor(bands.length * .7);
                    el("rect", { x: x + 1, y: CY + b.y, width: W - 2, height: b.h, class: `band${b.dark ? " dark" : ""}${hl ? " hl" : ""}` }, g);
                    if (hl) el("circle", { cx: x + W / 2, cy: CY + b.y + b.h / 2, r: 13, class: "mark" });
                });
            });
            const n = el("text", { x: X0 + i * PAIR + W + GAP / 2, y: 340, "text-anchor": "middle", class: "num" });
            n.textContent = String(i + 1);
        });

        // destaca o par de homólogos sob o cursor
        const pairs = [...svg.querySelectorAll(".chr")];
        const nums = [...svg.querySelectorAll(".num")];
        svg.addEventListener("pointermove", (e) => {
            const m = svg.getScreenCTM();
            if (!m) return;
            const x = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()).x;
            const i = Math.floor((x - X0 + GAP) / PAIR);
            const on = i >= 0 && i < lens.length ? i : -1;
            svg.classList.toggle("focus", on >= 0);
            pairs.forEach((g, k) => g.classList.toggle("on", Math.floor(k / 2) === on));
            nums.forEach((n, k) => n.classList.toggle("on", k === on));
        });
        svg.addEventListener("pointerleave", () => {
            svg.classList.remove("focus");
            pairs.forEach(g => g.classList.remove("on"));
            nums.forEach(n => n.classList.remove("on"));
        });

        if (reduceMotion || !("IntersectionObserver" in window)) { svg.classList.add("in"); return; }
        const io = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) { svg.classList.add("in"); io.disconnect(); }
        }, { threshold: .35 });
        io.observe(svg);
    }

    /* ==========================================================
       Curva de crescimento: percentis que se desenham e um ponto
       que percorre a mediana, marcando as consultas de rotina.
       ========================================================== */
    function buildGrowthChart(svg) {
        const NS = "http://www.w3.org/2000/svg";
        const el = (tag, attrs, parent) => {
            const n = document.createElementNS(NS, tag);
            Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
            (parent || svg).appendChild(n);
            return n;
        };
        const X0 = 56, X1 = 592, Y0 = 318, H = 250;
        const f = (x) => .62 * (1 - Math.exp(-3.1 * x)) + .38 * x;
        const toXY = (x, gain) => [X0 + x * (X1 - X0), Y0 - 14 - f(x) * gain * H * .78];

        const grid = el("g", { class: "grid" });
        for (let yr = 0; yr <= 5; yr++) {
            const x = X0 + (yr / 5) * (X1 - X0);
            el("line", { x1: x, y1: 40, x2: x, y2: Y0 }, grid);
            const label = el("text", { x, y: Y0 + 22, "text-anchor": "middle", class: "axis-label" });
            label.textContent = yr === 0 ? "0" : yr === 5 ? "5 anos" : String(yr);
        }
        for (let i = 0; i <= 4; i++) {
            const y = Y0 - i * 62;
            el("line", { x1: X0, y1: y, x2: X1, y2: y }, grid);
        }

        const pcts = [[.74, "3"], [.86, "15"], [1, "50"], [1.14, "85"], [1.27, "97"]];
        const paths = pcts.map(([gain, name]) => {
            let d = "";
            for (let i = 0; i <= 60; i++) {
                const [x, y] = toXY(i / 60, gain);
                d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
            }
            const p = el("path", { d, class: name === "50" ? "pct pct-mid" : "pct" });
            const [lx, ly] = toXY(1, gain);
            const t = el("text", { x: lx + 16, y: ly + 4, class: "pct-label" });
            t.textContent = name;
            return p;
        });
        const mid = paths[2];

        // consultas de puericultura ao longo da mediana
        const visitAges = [0, .1, .2, .4, .6, .8, 1];
        const visits = visitAges.map(age => {
            const [x, y] = toXY(age, 1);
            return el("circle", { cx: x, cy: y, r: 5, class: "visit", opacity: 0 });
        });
        const halo = el("circle", { r: 14, class: "kid-halo", opacity: 0 });
        const kid = el("circle", { r: 6.5, class: "kid", opacity: 0 });

        // leitura interativa: o ponto acompanha o cursor pela mediana
        const guide = el("line", { x1: 0, y1: 40, x2: 0, y2: Y0, class: "guide" });
        const tip = el("g", { class: "tip" });
        const tipBg = el("rect", { x: -46, y: -40, width: 92, height: 26, rx: 13 }, tip);
        const tipText = el("text", { x: 0, y: -22, "text-anchor": "middle" }, tip);
        svg.appendChild(halo); svg.appendChild(kid);
        let ready = false, target = 1, current = 1, raf = 0;
        const ageLabel = (a) => {
            const months = Math.round(a * 60);
            const y = Math.floor(months / 12), m = months % 12;
            if (y === 0) return m <= 1 ? "recém-nascido" : `${m} meses`;
            const ys = `${y} ano${y > 1 ? "s" : ""}`;
            return m ? `${ys} e ${m} m` : ys;
        };
        const place = (a) => {
            const [x, y] = toXY(a, 1);
            kid.setAttribute("cx", x); kid.setAttribute("cy", y);
            halo.setAttribute("cx", x); halo.setAttribute("cy", y);
            guide.setAttribute("x1", x); guide.setAttribute("x2", x);
            const k = Math.min(2, Math.max(1, 560 / (svg.clientWidth || 640)));
            const half = 46 * k;
            tip.setAttribute("transform", `translate(${Math.min(X1 - half + 30, Math.max(X0 + half - 30, x))} ${y}) scale(${k.toFixed(2)})`);
            tipText.textContent = ageLabel(a);
            visits.forEach((v, i) => v.classList.toggle("passed", a >= visitAges[i] - .005));
        };
        const follow = () => {
            current += (target - current) * .18;
            if (Math.abs(target - current) < .001) current = target;
            place(current);
            raf = current === target ? 0 : requestAnimationFrame(follow);
        };
        const toLocalX = (e) => {
            const m = svg.getScreenCTM();
            return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()).x : 0;
        };
        svg.addEventListener("pointermove", (e) => {
            if (!ready) return;
            target = Math.min(1, Math.max(0, (toLocalX(e) - X0) / (X1 - X0)));
            svg.classList.add("reading");
            if (!raf) raf = requestAnimationFrame(follow);
        });
        svg.addEventListener("pointerleave", () => {
            if (!ready) return;
            target = 1;
            svg.classList.remove("reading");
            if (!raf) raf = requestAnimationFrame(follow);
        });

        const lens = paths.map(p => p.getTotalLength());
        const finalState = () => {
            ready = true;
            paths.forEach(p => { p.style.strokeDasharray = "none"; });
            visits.forEach(v => v.setAttribute("opacity", 1));
            const pt = mid.getPointAtLength(lens[2]);
            [kid, halo].forEach(c => { c.setAttribute("cx", pt.x); c.setAttribute("cy", pt.y); c.setAttribute("opacity", 1); });
            halo.setAttribute("opacity", .18);
        };
        if (reduceMotion || !("IntersectionObserver" in window)) { finalState(); return; }

        paths.forEach((p, i) => {
            p.style.strokeDasharray = lens[i];
            p.style.strokeDashoffset = lens[i];
        });

        let t0 = 0;
        const DRAW = 1400, TRAVEL = 3600;
        const ease = (x) => 1 - Math.pow(1 - x, 3);
        const tick = (now) => {
            const t = now - t0;
            // 1) as curvas se desenham em sequência
            paths.forEach((p, i) => {
                const local = Math.min(1, Math.max(0, (t - i * 120) / DRAW));
                p.style.strokeDashoffset = lens[i] * (1 - ease(local));
            });
            // 2) o ponto percorre a mediana uma vez e para na última consulta
            const travelT = t - DRAW - 200;
            if (travelT > 0) {
                const prog = Math.min(1, travelT / TRAVEL);
                const ageNow = ease(prog);
                const pt = mid.getPointAtLength(lens[2] * ageNow);
                kid.setAttribute("cx", pt.x); kid.setAttribute("cy", pt.y);
                halo.setAttribute("cx", pt.x); halo.setAttribute("cy", pt.y);
                kid.setAttribute("opacity", 1);
                halo.setAttribute("opacity", .18);
                visits.forEach((v, i) => v.setAttribute("opacity", ageNow >= visitAges[i] - .005 ? 1 : 0));
                if (prog >= 1) { finalState(); return; }
            }
            requestAnimationFrame(tick);
        };
        const io = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                io.disconnect();
                t0 = performance.now();
                requestAnimationFrame(tick);
            }
        }, { threshold: .35 });
        io.observe(svg);
    }
})();
