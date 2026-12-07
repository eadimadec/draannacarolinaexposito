// Página 404: o link "voltar ao início" aponta para a raiz certa (domínio
// próprio ou página de projeto do GitHub).
(() => {
    const isGitHubProjectPage = location.hostname.endsWith(".github.io");
    const firstPathSegment = location.pathname.split("/").filter(Boolean)[0];
    const homeUrl = isGitHubProjectPage && firstPathSegment
        ? `${location.origin}/${firstPathSegment}/`
        : `${location.origin}/`;

    document.querySelectorAll(".js-home-link").forEach((link) => {
        link.href = homeUrl;
    });
})();
