// Página 404: os links para o site apontam para a raiz certa (domínio
// próprio ou página de projeto do GitHub), mantendo âncora ou caminho.
(() => {
    const isGitHubProjectPage = location.hostname.endsWith(".github.io");
    const firstPathSegment = location.pathname.split("/").filter(Boolean)[0];
    const homeUrl = isGitHubProjectPage && firstPathSegment
        ? `${location.origin}/${firstPathSegment}/`
        : `${location.origin}/`;

    document.querySelectorAll(".js-home-link").forEach((link) => {
        link.href = homeUrl + (link.dataset.path || "") + (link.dataset.hash || "");
    });
})();
