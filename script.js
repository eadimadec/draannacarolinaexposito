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
        const hero = document.querySelector(".hero");
        const finalCta = document.querySelector("#agendar");

        const stepsWrap = document.querySelector(".steps-wrap");
        const stepsFill = document.querySelector(".steps-line span");
        const stepItems = document.querySelectorAll(".steps li");
        const updateSteps = () => {
            if (!stepsWrap || !stepItems.length) return;
            const r = stepsWrap.getBoundingClientRect();
            const vh = window.innerHeight;
            const t = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (vh * 0.5)));
            const fill = reduceMotion ? 1 : t;
            stepsFill?.style.setProperty("--fill", fill.toFixed(3));
            stepItems.forEach((li, i) => {
                const threshold = stepItems.length > 1 ? i / (stepItems.length - 1) : 0;
                li.classList.toggle("lit", fill > 0 && fill >= threshold - 0.02);
            });
        };

        let ticking = false;
        const onScroll = () => {
            const y = window.scrollY;
            header?.classList.toggle("scrolled", y > 10);
            const pastHero = hero ? y > hero.offsetTop + hero.offsetHeight * 0.6 : y > 400;
            const atFinal = finalCta ? finalCta.getBoundingClientRect().top < window.innerHeight * 0.75 : false;
            const show = pastHero && !atFinal;
            floating?.classList.toggle("show", show);
            mobileBar?.classList.toggle("show", show);
            updateSteps();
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

        /* ---------- Revelação ao rolar ---------- */
        // itens irmãos entram em sequência curta
        const groups = new Map();
        document.querySelectorAll("[data-reveal]").forEach(el => {
            const parent = el.parentElement;
            const i = groups.get(parent) || 0;
            el.style.setProperty("--d", `${Math.min(i, 5) * 90}ms`);
            groups.set(parent, i + 1);
        });

        const revealables = document.querySelectorAll("[data-reveal]");
        if ("IntersectionObserver" in window && !reduceMotion) {
            const io = new IntersectionObserver((entries, obs) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add("in");
                        obs.unobserve(entry.target);
                    }
                });
            }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
            revealables.forEach(el => io.observe(el));
        } else {
            revealables.forEach(el => el.classList.add("in"));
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

        /* ---------- Dupla hélice (canvas) ---------- */
        const helices = [];
        const genCanvas = document.querySelector('canvas[data-helix="gen"]');
        if (genCanvas) {
            const g = new Helix(genCanvas, {});
            helices.push(g);
            const art = genCanvas.parentElement;
            art.addEventListener("pointermove", (e) => {
                const r = genCanvas.getBoundingClientRect();
                g.setPointer({ x: e.clientX - r.left, y: e.clientY - r.top });
            });
            art.addEventListener("pointerleave", () => g.setPointer(null));
        }
        // rolar a página dá um leve impulso na rotação
        let lastY = window.scrollY;
        window.addEventListener("scroll", () => {
            const dy = Math.abs(window.scrollY - lastY);
            lastY = window.scrollY;
            helices.forEach(h => { h.boost = Math.min(5, h.boost + dy / 40); });
        }, { passive: true });

        /* ---------- Curva de crescimento ---------- */
        const growth = document.querySelector("svg.growth");
        if (growth) buildGrowthChart(growth);

        onScroll();
    });

    /* ==========================================================
       Dupla hélice: dois fios em projeção 3D simples. Cada par de
       bases é uma linha dividida nas duas cores. O ponteiro "abre"
       a hélice no ponto onde passa, separando os pares.
       ========================================================== */
    function hexToRgba(hex, a) {
        const n = parseInt(hex.slice(1), 16);
        return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
    }

    class Helix {
        constructor(canvas, opts) {
            this.c = canvas;
            this.ctx = canvas.getContext("2d");
            this.o = Object.assign({
                amp: .27, period: 300, step: 17, speed: .3, tilt: -.16, offset: Math.PI * .78, unzip: 1.3,
                strands: ["#7A4470", "#2F6F62"],
                bases: { A: "#B97FAB", T: "#E5C3DC", C: "#4C9583", G: "#A8D2C4" },
            }, opts);
            this.t = 0;
            this.intro = reduceMotion ? 1 : 0;
            this.boost = 0;
            this.pointer = null;
            this.pPos = null;
            this.pAmt = 0;
            this.running = false;
            // sequência fixa de pares de bases (A–T, T–A, C–G, G–C)
            const pairs = [["A", "T"], ["T", "A"], ["C", "G"], ["G", "C"]];
            let seed = 7;
            this.seq = Array.from({ length: 400 }, () => {
                seed = (seed * 9301 + 49297) % 233280;
                return pairs[Math.floor((seed / 233280) * 4)];
            });
            // partículas ao fundo
            this.motes = Array.from({ length: 16 }, (_, i) => ({
                x: (i * 0.618) % 1, y: ((i * 0.377) + .1) % 1,
                r: 1.2 + (i % 4) * .7, v: .006 + (i % 5) * .003, a: .12 + (i % 3) * .07,
            }));
            this.resize();
            if ("ResizeObserver" in window) new ResizeObserver(() => this.resize()).observe(canvas);
            if ("IntersectionObserver" in window) {
                new IntersectionObserver(([entry]) => {
                    entry.isIntersecting ? this.start() : this.stop();
                }).observe(canvas);
            } else {
                this.start();
            }
        }
        resize() {
            const r = this.c.getBoundingClientRect();
            if (!r.width || !r.height) return;
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            this.w = r.width;
            this.h = r.height;
            this.c.width = Math.round(r.width * dpr);
            this.c.height = Math.round(r.height * dpr);
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            this.dpr = dpr;
            this.draw();
        }
        // posição do ponteiro em coordenadas do canvas; convertida para o eixo inclinado
        setPointer(p) {
            if (!p) { this.pointer = null; return; }
            const dx = p.x - this.w / 2, dy = p.y - this.h / 2;
            const c = Math.cos(-this.o.tilt), s = Math.sin(-this.o.tilt);
            this.pointer = dx * c - dy * s;
        }
        start() {
            if (reduceMotion) { this.draw(); return; }
            if (this.running) return;
            this.running = true;
            this.last = performance.now();
            const loop = (now) => {
                if (!this.running) return;
                const dt = Math.min(.05, (now - this.last) / 1000);
                this.last = now;
                this.update(dt);
                this.draw();
                this.raf = requestAnimationFrame(loop);
            };
            this.raf = requestAnimationFrame(loop);
        }
        stop() {
            this.running = false;
            cancelAnimationFrame(this.raf);
        }
        update(dt) {
            this.t += dt * this.o.speed * (1 + this.boost);
            this.boost *= Math.pow(.06, dt);
            if (this.intro < 1) this.intro = Math.min(1, this.intro + dt / 2);
            const target = this.pointer == null ? 0 : 1;
            this.pAmt += (target - this.pAmt) * Math.min(1, dt * 4);
            if (this.pointer != null) {
                this.pPos = this.pPos == null ? this.pointer : this.pPos + (this.pointer - this.pPos) * Math.min(1, dt * 8);
            }
            this.motes.forEach(m => { m.x -= m.v * dt; if (m.x < -.05) m.x += 1.1; });
        }
        draw() {
            const { ctx, o } = this;
            if (!this.w) return;
            const W = this.w, H = this.h;
            ctx.clearRect(0, 0, W, H);

            // partículas
            this.motes.forEach(m => {
                ctx.beginPath();
                ctx.arc(m.x * W, m.y * H + Math.sin(this.t * 2 + m.x * 9) * 6, m.r, 0, Math.PI * 2);
                ctx.fillStyle = hexToRgba(o.strands[0], m.a);
                ctx.fill();
            });

            ctx.save();
            ctx.translate(W / 2, H / 2);
            ctx.rotate(o.tilt);
            const L = Math.hypot(W, H) + 120;
            const A = H * o.amp;
            const k = (Math.PI * 2) / o.period;
            const ease = 1 - Math.pow(1 - this.intro, 3);
            const phase0 = this.t * Math.PI * 2 * .25;
            const shift = (this.t * 14) % o.step; // fluxo lento ao longo do eixo

            const pts = [];
            let idx = 0;
            for (let s0 = -L / 2 - o.step; s0 <= L / 2 + o.step; s0 += o.step, idx++) {
                const s = s0 - shift;
                const u = (s + L / 2) / L;
                const reveal = Math.min(1, Math.max(0, ease * 1.6 - u * .6));
                let open = 0;
                if (this.pAmt > .001 && this.pPos != null) {
                    const d = (s - this.pPos) / (o.period * .3);
                    open = Math.exp(-d * d) * this.pAmt * o.unzip;
                }
                const a = A * reveal * (1 + open * .5);
                const ph = s * k + phase0;
                const ph2 = ph + o.offset;
                pts.push({
                    x: s,
                    y1: a * Math.sin(ph), z1: Math.cos(ph),
                    y2: a * Math.sin(ph2), z2: Math.cos(ph2),
                    open, reveal, pair: this.seq[(idx + Math.floor(this.t * 14 / o.step)) % this.seq.length],
                });
            }

            // itens desenháveis, ordenados por profundidade
            const items = [];
            for (let i = 0; i < pts.length - 1; i++) {
                const p = pts[i], q = pts[i + 1];
                items.push({ kind: "seg", z: (p.z1 + q.z1) / 2, x1: p.x, y1: p.y1, x2: q.x, y2: q.y1, c: 0, r: p.reveal });
                items.push({ kind: "seg", z: (p.z2 + q.z2) / 2, x1: p.x, y1: p.y2, x2: q.x, y2: q.y2, c: 1, r: p.reveal });
            }
            pts.forEach(p => items.push({ kind: "rung", z: (p.z1 + p.z2) / 2 - .05, p }));
            items.sort((m, n) => m.z - n.z);

            ctx.lineCap = "round";
            items.forEach(it => {
                const depth = (it.z + 1) / 2; // 0 = fundo, 1 = frente
                if (it.kind === "seg") {
                    if (it.r <= 0) return;
                    ctx.beginPath();
                    ctx.moveTo(it.x1, it.y1);
                    ctx.lineTo(it.x2, it.y2);
                    ctx.lineWidth = 2 + depth * 5.5;
                    ctx.strokeStyle = hexToRgba(o.strands[it.c], (.22 + .78 * depth) * it.r);
                    ctx.stroke();
                } else {
                    const p = it.p;
                    if (p.reveal <= .05) return;
                    const span = p.y2 - p.y1;
                    if (Math.abs(span) < 4) return;
                    const mid = p.y1 + span / 2;
                    const gap = 2.5 + p.open * Math.abs(span) * .38;
                    const dir = Math.sign(span);
                    const alpha = (.28 + .62 * depth) * p.reveal;
                    ctx.lineWidth = 3 + depth * 2.5;
                    [[p.y1, mid - dir * gap, p.pair[0]], [p.y2, mid + dir * gap, p.pair[1]]].forEach(([from, to, base]) => {
                        if (Math.sign(to - from) !== Math.sign(mid - from)) return;
                        ctx.beginPath();
                        ctx.moveTo(p.x, from);
                        ctx.lineTo(p.x, to);
                        ctx.strokeStyle = hexToRgba(o.bases[base], alpha);
                        ctx.stroke();
                    });
                }
            });
            ctx.restore();
        }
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

        const lens = paths.map(p => p.getTotalLength());
        const finalState = () => {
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

        let raf = null, started = false, visible = false, t0 = 0;
        const DRAW = 1400, TRAVEL = 5200, HOLD = 1600;
        const ease = (x) => 1 - Math.pow(1 - x, 3);
        const tick = (now) => {
            if (!visible) { raf = null; return; }
            const t = now - t0;
            // 1) as curvas se desenham em sequência
            paths.forEach((p, i) => {
                const local = Math.min(1, Math.max(0, (t - i * 120) / DRAW));
                p.style.strokeDashoffset = lens[i] * (1 - ease(local));
            });
            // 2) o ponto percorre a mediana em loop
            const travelT = t - DRAW - 300;
            if (travelT > 0) {
                const cycle = travelT % (TRAVEL + HOLD);
                const prog = Math.min(1, cycle / TRAVEL);
                const pt = mid.getPointAtLength(lens[2] * ease(prog));
                kid.setAttribute("cx", pt.x); kid.setAttribute("cy", pt.y);
                halo.setAttribute("cx", pt.x); halo.setAttribute("cy", pt.y);
                kid.setAttribute("opacity", 1);
                halo.setAttribute("r", 12 + Math.sin(now / 260) * 3);
                halo.setAttribute("opacity", .18);
                const ageNow = ease(prog);
                visits.forEach((v, i) => v.setAttribute("opacity", ageNow >= visitAges[i] - .005 ? 1 : 0));
            }
            raf = requestAnimationFrame(tick);
        };
        new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            if (visible) {
                if (!started) { started = true; t0 = performance.now(); }
                if (!raf) raf = requestAnimationFrame(tick);
            }
        }, { threshold: .3 }).observe(svg);
    }
})();
