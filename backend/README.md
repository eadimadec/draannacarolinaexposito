# Backend do blog (Back4App / Parse Server)

O site continua estático no GitHub Pages. O blog e o painel buscam os dados
na Back4App por meio de **Cloud Functions**. Nenhuma classe pode ser lida ou
gravada direto pelo navegador: todas ficam fechadas (CLP sem acesso), e só o
Cloud Code mexe nelas, usando a master key do lado do servidor.

```
site (GitHub Pages)            Back4App
/blog/   ── blog-* ──────────▶  Cloud Code (cloud/)  ──▶  classes fechadas
/painel/ ── painel-* + sessão ▶     │
                                     └─ jobs: blog-setup, blog-create-admin, blog-daily
```

## Pastas

| Caminho | O que é |
|---|---|
| `cloud/main.js` | Ponto de entrada do Cloud Code |
| `cloud/functions/` | Funções públicas (`public.js`), do painel (`auth`, `posts`, `categories`, `media`, `team`, `audit`), jobs e bloqueio de upload direto (`files.js`) |
| `cloud/utilities/` | Resposta padrão, validação, permissões, sessão, limite de tentativas de login, auditoria, mapeadores |
| `cloud/seed/` | Conteúdo inicial (categorias e rascunhos) |
| `scripts/setup-producao.js` | Configura a produção de ponta a ponta |
| `test/` | Testes ponta a ponta e ambiente local (Parse Server + MongoDB em memória) |

## Perfis de acesso

| Permissão | Administradora | Editora | Autora |
|---|:-:|:-:|:-:|
| Escrever os próprios posts | ✓ | ✓ | ✓ (só rascunho e revisão) |
| Editar posts de outras pessoas | ✓ | ✓ | |
| Publicar, agendar, arquivar | ✓ | ✓ | |
| Excluir posts | ✓ | ✓ | só os próprios rascunhos |
| Categorias | ✓ | ✓ | |
| Enviar imagens | ✓ | ✓ | ✓ |
| Excluir imagens | ✓ | ✓ | |
| Equipe (convidar, bloquear, trocar perfil) | ✓ | | |
| Histórico de ações | ✓ | | |

Para criar um perfil novo ou mudar o que cada um pode, edite
`cloud/utilities/permissions.js`. O painel esconde os menus de acordo com a
lista de permissões que o servidor devolve; quem decide é sempre o servidor.

## Funções

Todas respondem `{ success, response, error, traceId }`.

**Públicas (blog):** `blog-post-list`, `blog-post-get`, `blog-category-list`.

**Painel (exigem sessão):**
- `painel-auth-signin`, `-me`, `-signout`, `-change-password`, `-forgot-password`, `-profile`
- `painel-post-list`, `-get`, `-save`, `-status`, `-delete`, `-revisions`, `-slug-check`
- `painel-category-list`, `-save`, `-delete`
- `painel-media-upload`, `-list`, `-update`, `-delete`
- `painel-team-roles`, `-list`, `-create`, `-update`, `-reset-password`
- `painel-audit-list`

**Jobs (só com master key):** `blog-setup`, `blog-create-admin`, `blog-seed`, `blog-daily`.

## Segurança, em resumo

- Classes fechadas, inclusive `_User`, `_Role` e `_Installation`; upload direto de arquivo bloqueado.
- Sessão do painel com validade de 7 dias. Sessões criadas fora do painel (pelo `/login` direto) são recusadas.
- Limite de tentativas: 5 erros por e-mail ou 20 por IP a cada 15 minutos.
- Senha provisória obrigatória na criação de conta: o primeiro acesso exige trocar.
- Trocar a senha encerra as outras sessões; bloquear alguém encerra todas as sessões dessa pessoa.
- Imagens conferidas pelo conteúdo do arquivo (JPEG, PNG, WebP), até 3 MB, com nome aleatório.
- Markdown renderizado sem HTML, com lista fechada de links permitidos.
- CSP no blog e no painel; o painel não é indexado e não abre dentro de iframe.
- Histórico de ações (quem fez o quê) e as 30 últimas versões de cada post.

## Testes

```bash
cd backend/test
npm install
npm test        # 91 verificações ponta a ponta
npm run dev     # site + blog + painel em http://localhost:8080 (login em dev-credentials.json)
```

## Publicar e configurar

No `.env.contas` da raiz (fora do git):

```
B4A_ACCOUNT_KEY=...   # conta dona do app (usada pela CLI b4a)
B4A_APP_ID=...        # App Settings > Security & Keys
B4A_MASTER_KEY=...    # idem; nunca vai para o site
B4A_JS_KEY=...        # idem; pública, vai para assets/js/config.js
```

Depois:

```bash
node backend/scripts/setup-producao.js --preparar
cd backend && b4a deploy && cd ..
node backend/scripts/setup-producao.js "email@da.medica" "Dra. Anna Carolina Expósito"
```

O script fecha as classes, cria o sal do limite de login (no Parse Config, só
com master key), cria a administradora com senha provisória (gravada no
`.env.contas`), faz a carga inicial (`cloud/seed/conteudo-inicial.js`: 4
categorias e 3 rascunhos), agenda o `blog-daily` e confere se as classes estão
fechadas. Pode rodar de novo: nada é duplicado.

Só o painel da Back4App permite estas duas configurações:

1. **Server Settings > Custom Parse Options:**
   ```json
   {
     "accountLockout": { "duration": 15, "threshold": 8, "unlockOnPasswordReset": true },
     "allowClientClassCreation": false,
     "enableAnonymousUsers": false
   }
   ```
2. **Server Settings > Verification emails:** ativar o e-mail de redefinição de senha.
