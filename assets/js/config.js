// Conexão do site com o backend na Back4App.
// Estas duas chaves são públicas por natureza (ficam no navegador de quem
// visita). A segurança não depende delas: todas as classes estão fechadas e
// só as cloud functions acessam os dados, conferindo login e permissões.
// NUNCA coloque aqui a Master Key nem a REST API Key.
window.SITE_BACKEND = {
    serverURL: "https://parseapi.back4app.com",
    appId: "Nba5YQcn2h1jI0thVF7kjYwLugB0LX5Te2KBrxLg",          // Back4App > App Settings > Security & Keys > Application ID
    javascriptKey: "qhfUA4TK8a0Yit1WQitlMrYLLpOZtm1NePrvIWOq",  // Back4App > App Settings > Security & Keys > JavaScript Key
};
