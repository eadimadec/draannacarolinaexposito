// Roteiro de testes do backend. Rode com: cd backend/test && npm install && npm test
const BASE = 'http://localhost:1338/parse';
const H = { 'X-Parse-Application-Id': 'test-app', 'X-Parse-Javascript-Key': 'test-js', 'Content-Type': 'application/json' };
const M = { 'X-Parse-Application-Id': 'test-app', 'X-Parse-Master-Key': 'test-master', 'Content-Type': 'application/json' };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const LONG_TEXT = 'A puericultura acompanha o crescimento e o desenvolvimento da criança. '.repeat(6);

let fails = 0;
const check = (label, cond, extra) => {
  console.log((cond ? 'OK   ' : 'FAIL ') + label + (cond || !extra ? '' : ' -> ' + JSON.stringify(extra)));
  if (!cond) fails++;
};

async function fn(name, params, token) {
  const h = Object.assign({}, H);
  if (token) h['X-Parse-Session-Token'] = token;
  const r = await fetch(BASE + '/functions/' + name, { method: 'POST', headers: h, body: JSON.stringify(params || {}) });
  const j = await r.json();
  return j.result || { success: false, error: j.error };
}

async function job(name, params) {
  const r = await fetch(BASE + '/jobs/' + name, { method: 'POST', headers: M, body: JSON.stringify(params || {}) });
  const id = r.headers.get('x-parse-job-status-id');
  for (let i = 0; i < 50; i++) {
    await new Promise((res) => setTimeout(res, 200));
    const s = await (await fetch(BASE + '/classes/_JobStatus/' + id, { headers: M })).json();
    if (s.status === 'succeeded' || s.status === 'failed') return s;
  }
  return { status: 'timeout' };
}

(async () => {
  // ---------- Configuração ----------
  let s = await job('blog-setup');
  check('job blog-setup', s.status === 'succeeded', s);
  s = await job('blog-create-admin', { email: 'Dra@Exemplo.com.br', password: 'provisoria-123', displayName: 'Dra. Anna Carolina' });
  check('job cria a administradora', s.status === 'succeeded' && !/provisoria-123/.test(s.message), s);
  s = await job('blog-create-admin', { email: 'faltou@exemplo.com' });
  check('create-admin diz o que faltou', s.status === 'failed' && /password, displayName/.test(s.message), s);

  // ---------- Acesso direto bloqueado ----------
  for (const cls of ['Post', 'PostRevision', 'Category', 'Media', 'UserProfile', 'AuditLog', 'LoginAttempt', '_Role']) {
    const r = await fetch(BASE + '/classes/' + cls, { headers: H });
    check('GET /classes/' + cls + ' bloqueado', r.status !== 200, await r.text());
  }
  let res;
  let r = await fetch(BASE + '/users', { method: 'POST', headers: H, body: JSON.stringify({ username: 'x@x.com', password: 'senha-123456' }) });
  check('cadastro público em /users bloqueado', r.status !== 201, await r.text());
  r = await fetch(BASE + '/installations', { method: 'POST', headers: H, body: JSON.stringify({ deviceType: 'web', installationId: 'abc-123' }) });
  check('criar instalação pela API bloqueado', r.status !== 201, await r.text());
  // Login direto pela API do Parse (fora do painel) não abre o painel
  r = await fetch(BASE + '/login', { method: 'POST', headers: H, body: JSON.stringify({ username: 'dra@exemplo.com.br', password: 'provisoria-123' }) });
  const direct = await r.json();
  res = await fn('painel-auth-me', {}, direct.sessionToken);
  check('sessão criada fora do painel é recusada', !res.success && /expirada/.test(res.error), res);
  r = await fetch(BASE + '/classes/Post', { method: 'POST', headers: H, body: JSON.stringify({ title: 'invasão', status: 'published' }) });
  check('criar Post direto pela API bloqueado', r.status !== 201, await r.text());
  r = await fetch(BASE + '/files/teste.html', { method: 'POST', headers: Object.assign({}, H, { 'Content-Type': 'text/html' }), body: '<script>alert(1)</script>' });
  check('envio direto de arquivo recusado', r.status !== 201, await r.text());

  // ---------- Login ----------
  res = await fn('painel-auth-signin', { email: 'dra@exemplo.com.br', password: 'errada-000' });
  check('senha errada recusada', !res.success && /incorretos/.test(res.error), res);
  res = await fn('painel-auth-signin', { email: 'naoexiste@exemplo.com.br', password: 'errada-000' });
  check('e-mail inexistente dá a mesma mensagem', !res.success && /incorretos/.test(res.error), res);
  res = await fn('painel-auth-signin', { email: 'DRA@exemplo.com.br', password: 'provisoria-123' });
  check('login da administradora', res.success && res.response.role === 'ADMIN' && res.response.mustChangePassword === true, res);
  let admin = res.response.sessionToken;

  // Senha provisória: só troca de senha
  res = await fn('painel-post-list', {}, admin);
  check('senha provisória bloqueia o painel', !res.success && /provisória/.test(res.error), res);
  res = await fn('painel-auth-me', {}, admin);
  check('auth-me funciona com senha provisória', res.success && res.response.permissions.includes('team.manage'), res);
  res = await fn('painel-auth-change-password', { currentPassword: 'provisoria-123', newPassword: 'curta1' }, admin);
  check('senha fraca recusada', !res.success && /8 caracteres/.test(res.error), res);
  res = await fn('painel-auth-change-password', { currentPassword: 'provisoria-123', newPassword: 'somenteletrasaqui' }, admin);
  check('senha sem número recusada', !res.success && /letras e números/.test(res.error), res);
  res = await fn('painel-auth-change-password', { currentPassword: 'provisoria-123', newPassword: 'Pediatria-genetica-2026' }, admin);
  check('troca de senha', res.success && res.response.mustChangePassword === false, res);
  const oldToken = admin;
  admin = res.response.sessionToken;
  res = await fn('painel-auth-me', {}, oldToken);
  check('sessão antiga derrubada após trocar senha', !res.success, res);

  // Sessão limitada a 7 dias
  const sessions = await (await fetch(BASE + '/classes/_Session', { headers: M })).json();
  const mine = sessions.results.find((x) => x.sessionToken === admin);
  const days = mine && mine.painelExpiresAt ? (new Date(mine.painelExpiresAt.iso) - Date.now()) / 864e5 : 0;
  check('sessão expira em até 7 dias', days > 6 && days <= 7.01, mine);

  // Sessão vencida é recusada e apagada
  const tmp = await fn('painel-auth-signin', { email: 'dra@exemplo.com.br', password: 'Pediatria-genetica-2026' });
  const tmpSession = (await (await fetch(BASE + '/classes/_Session?where=' + encodeURIComponent(JSON.stringify({ sessionToken: tmp.response.sessionToken })), { headers: M })).json()).results[0];
  await fetch(BASE + '/classes/_Session/' + tmpSession.objectId, { method: 'PUT', headers: M, body: JSON.stringify({ painelExpiresAt: { __type: 'Date', iso: new Date(Date.now() - 1000).toISOString() } }) });
  res = await fn('painel-auth-me', {}, tmp.response.sessionToken);
  check('sessão vencida do painel é recusada', !res.success && /expirada/.test(res.error), res);

  // ---------- Categorias ----------
  res = await fn('painel-category-save', { name: 'Genética' }, admin);
  check('cria categoria', res.success && res.response.item.slug === 'genetica', res);
  const catGen = res.response.item.id;
  res = await fn('painel-category-save', { name: 'Genética' }, admin);
  check('categoria com endereço repetido recusada', !res.success, res);
  res = await fn('painel-category-save', { name: 'Pediatria', description: 'Saúde da criança' }, admin);
  const catPed = res.response.item.id;

  // ---------- Imagens ----------
  res = await fn('painel-media-upload', { data: Buffer.from('<svg onload=alert(1)>').toString('base64'), alt: 'x' }, admin);
  check('upload de não-imagem recusado', !res.success && /JPG, PNG ou WebP/.test(res.error), res);
  res = await fn('painel-media-upload', { data: Buffer.alloc(3.5 * 1024 * 1024, 1).toString('base64') }, admin);
  check('upload acima de 3 MB recusado', !res.success && /3 MB/.test(res.error), res);
  res = await fn('painel-media-upload', { data: 'data:image/png;base64,' + PNG, alt: 'Consultório', width: 1, height: 1 }, admin);
  check('upload de PNG aceito', res.success && /\.png$/.test(res.response.item.url), res);
  const coverId = res.response.item.id;

  // ---------- Posts ----------
  res = await fn('painel-post-save', { title: 'Síndrome de Down: primeira consulta', content: LONG_TEXT, categoryId: catPed, tags: 'Down, Puericultura, down' }, admin);
  check('cria rascunho', res.success && res.response.item.status === 'draft' && res.response.item.slug === 'sindrome-de-down-primeira-consulta', res);
  check('etiquetas sem repetição', res.success && res.response.item.tags.join() === 'down,puericultura', res);
  check('resumo automático', res.success && res.response.item.excerpt.length > 20, res);
  const post1 = res.response.item;

  res = await fn('blog-post-list', {});
  check('rascunho não aparece no blog', res.success && res.response.total === 0, res);
  res = await fn('blog-post-get', { slug: post1.slug });
  check('rascunho não abre pelo endereço', !res.success, res);

  res = await fn('painel-post-save', { id: post1.id, coverId, status: 'published' }, admin);
  check('capa sem descrição impede publicar', !res.success && /capa/.test(res.error), res);
  res = await fn('painel-post-save', { id: post1.id, coverId, coverAlt: 'Médica examinando bebê', status: 'published', expectedUpdatedAt: '2000-01-01T00:00:00.000Z' }, admin);
  check('conflito de edição detectado', !res.success && /enquanto você editava/.test(res.error), res);
  res = await fn('painel-post-save', { id: post1.id, coverId, coverAlt: 'Médica examinando bebê', status: 'published', expectedUpdatedAt: post1.updatedAt }, admin);
  check('publica', res.success && res.response.item.effectiveStatus === 'published', res);

  res = await fn('blog-post-list', {});
  check('publicado aparece no blog', res.success && res.response.total === 1 && res.response.items[0].cover.url, res);
  check('lista pública não vaza campos internos', res.success && !('status' in res.response.items[0]) && !('reviewNote' in res.response.items[0]) && !('id' in res.response.items[0]), res.response && res.response.items[0]);
  res = await fn('blog-post-get', { slug: post1.slug });
  check('post abre pelo endereço', res.success && res.response.item.content.length > 80 && res.response.item.author.name === 'Dra. Anna Carolina', res);

  // Troca de endereço mantém o antigo
  res = await fn('painel-post-save', { id: post1.id, slug: 'down-primeira-consulta' }, admin);
  check('troca o endereço', res.success && res.response.item.slug === 'down-primeira-consulta', res);
  res = await fn('blog-post-get', { slug: 'sindrome-de-down-primeira-consulta' });
  check('endereço antigo redireciona', res.success && res.response.redirectTo === 'down-primeira-consulta', res);
  res = await fn('painel-post-save', { title: 'Outro post', slug: 'sindrome-de-down-primeira-consulta' }, admin);
  check('endereço antigo não pode ser reutilizado', !res.success && /endereço/.test(res.error), res);

  // Agendado
  const future = new Date(Date.now() + 3 * 864e5).toISOString();
  res = await fn('painel-post-save', { title: 'Oncogenética: quando investigar', content: LONG_TEXT, categoryId: catGen, status: 'published', publishedAt: future }, admin);
  check('agenda publicação', res.success && res.response.item.effectiveStatus === 'scheduled', res);
  res = await fn('blog-post-list', {});
  check('agendado não aparece antes da hora', res.success && res.response.total === 1, res);

  // Busca, categoria e etiqueta
  res = await fn('blog-post-list', { q: 'down' });
  check('busca por título', res.success && res.response.total === 1, res);
  res = await fn('blog-post-list', { q: '.*' });
  check('busca com caracteres especiais é tratada como texto', res.success && res.response.total === 0, res);
  res = await fn('blog-post-list', { category: 'pediatria' });
  check('filtro por categoria', res.success && res.response.total === 1 && res.response.category.name === 'Pediatria', res);
  res = await fn('blog-post-list', { tag: 'puericultura' });
  check('filtro por etiqueta', res.success && res.response.total === 1, res);
  res = await fn('blog-category-list', {});
  check('categorias públicas só com posts publicados', res.success && res.response.items.length === 1 && res.response.items[0].slug === 'pediatria', res);

  // Revisões
  res = await fn('painel-post-save', { id: post1.id, content: LONG_TEXT + ' Texto revisado.' }, admin);
  res = await fn('painel-post-revisions', { id: post1.id }, admin);
  check('histórico de versões', res.success && res.response.items.length >= 2, res);

  // Categoria em uso não pode ser excluída
  res = await fn('painel-category-delete', { id: catPed }, admin);
  check('categoria em uso não é excluída', !res.success && /Mova os posts/.test(res.error), res);
  res = await fn('painel-media-delete', { id: coverId }, admin);
  check('imagem usada como capa não é excluída', !res.success && /capa/.test(res.error), res);

  // ---------- Equipe e perfis ----------
  res = await fn('painel-team-create', { email: 'autora@exemplo.com.br', displayName: 'Autora', role: 'AUTHOR' }, admin);
  check('cria acesso de autora com senha provisória', res.success && res.response.temporaryPassword.length >= 16, res);
  const authorTemp = res.response.temporaryPassword;
  const authorProfileId = res.response.item.id;
  res = await fn('painel-auth-signin', { email: 'autora@exemplo.com.br', password: authorTemp });
  let author = res.response.sessionToken;
  res = await fn('painel-auth-change-password', { currentPassword: authorTemp, newPassword: 'Autora-segura-2026' }, author);
  check('senha que contém o e-mail é recusada', !res.success && /e-mail/.test(res.error), res);
  res = await fn('painel-auth-change-password', { currentPassword: authorTemp, newPassword: 'Escrita-segura-2026' }, author);
  check('autora troca a senha provisória', res.success, res);
  author = res.response.sessionToken;

  res = await fn('painel-team-list', {}, author);
  check('autora não vê a equipe', !res.success && /permissão/.test(res.error), res);
  res = await fn('painel-audit-list', {}, author);
  check('autora não vê o histórico', !res.success, res);
  res = await fn('painel-category-save', { name: 'Invasão' }, author);
  check('autora não cria categoria', !res.success, res);
  res = await fn('painel-post-list', {}, author);
  check('autora vê só os próprios posts', res.success && res.response.total === 0, res);
  res = await fn('painel-post-get', { id: post1.id }, author);
  check('autora não abre post de outra pessoa', !res.success, res);
  res = await fn('painel-post-save', { id: post1.id, title: 'Alterado' }, author);
  check('autora não edita post de outra pessoa', !res.success, res);

  res = await fn('painel-post-save', { title: 'Texto da autora', content: LONG_TEXT, status: 'published' }, author);
  check('autora não publica', !res.success && /não pode marcar/.test(res.error), res);
  res = await fn('painel-post-save', { title: 'Texto da autora', content: LONG_TEXT }, author);
  check('autora cria rascunho', res.success && res.response.item.status === 'draft', res);
  const authorPost = res.response.item;
  res = await fn('painel-post-status', { id: authorPost.id, status: 'review' }, author);
  check('autora envia para revisão', res.success && res.response.item.status === 'review', res);
  res = await fn('painel-post-status', { id: authorPost.id, status: 'published' }, author);
  check('autora não publica pela ação rápida', !res.success, res);
  res = await fn('painel-post-status', { id: authorPost.id, status: 'published' }, admin);
  check('administradora publica o post da autora', res.success && res.response.item.status === 'published', res);
  res = await fn('painel-post-save', { id: authorPost.id, title: 'Mudança depois de publicado' }, author);
  check('autora não edita post já publicado', !res.success && /já foi publicado/.test(res.error), res);
  res = await fn('painel-post-delete', { id: authorPost.id }, author);
  check('autora não exclui post publicado', !res.success, res);

  // Bloqueio derruba a sessão
  res = await fn('painel-team-update', { id: authorProfileId, isActive: false }, admin);
  check('bloqueia acesso', res.success && res.response.item.isActive === false, res);
  res = await fn('painel-auth-me', {}, author);
  check('sessão da pessoa bloqueada cai na hora', !res.success, res);
  res = await fn('painel-auth-signin', { email: 'autora@exemplo.com.br', password: 'Escrita-segura-2026' });
  check('pessoa bloqueada não entra', !res.success && /bloqueado/.test(res.error), res);

  // Administradora não se rebaixa nem se bloqueia
  const me = await fn('painel-auth-me', {}, admin);
  res = await fn('painel-team-update', { id: me.response.profileId, role: 'AUTHOR' }, admin);
  check('administradora não remove o próprio acesso', !res.success, res);

  // Histórico
  res = await fn('painel-audit-list', {}, admin);
  check('histórico registra as ações', res.success && res.response.items.some((i) => i.action === 'post_create' && i.who === 'Dra. Anna Carolina'), res);

  // ---------- Limite de tentativas ----------
  for (let i = 0; i < 5; i++) {
    await fn('painel-auth-signin', { email: 'alvo@exemplo.com.br', password: 'tentativa-' + i });
  }
  res = await fn('painel-auth-signin', { email: 'alvo@exemplo.com.br', password: 'tentativa-x' });
  check('bloqueio após 5 senhas erradas', !res.success && /Muitas tentativas/.test(res.error), res);

  // ---------- Sal do login e carga inicial ----------
  r = await fetch(BASE + '/config', { headers: H });
  check('sal do login não aparece no config público', !JSON.stringify(await r.json()).includes('loginHashSalt'));
  r = await fetch(BASE + '/config', { headers: M });
  check('blog-setup criou o sal do login', /"loginHashSalt":"[0-9a-f]{64}"/.test(JSON.stringify(await r.json())));
  s = await job('blog-seed');
  check('blog-seed cria categorias e rascunhos', s.status === 'succeeded' && /Rascunhos novos: 3/.test(s.message), s);
  s = await job('blog-seed');
  check('blog-seed de novo não duplica', s.status === 'succeeded' && /Categorias novas: 0\. Rascunhos novos: 0/.test(s.message), s);
  res = await fn('painel-post-list', { status: 'draft' }, admin);
  check('rascunhos da carga aparecem no painel', res.success && res.response.items.some((i) => i.title === 'Como funciona a teleconsulta' && i.reviewNote), res);
  res = await fn('blog-post-get', { slug: 'como-funciona-a-teleconsulta' });
  check('rascunho da carga não é público', !res.success, res);

  // ---------- Classes criadas por fora e erros internos ----------
  // Como a B4aVehicle de exemplo da Back4App: classe que já existe, com acesso público.
  r = await fetch(BASE + '/classes/ClasseIntrusa', { method: 'POST', headers: M, body: JSON.stringify({ x: 1 }) });
  r = await fetch(BASE + '/classes/ClasseIntrusa', { headers: H });
  check('(controle) classe nova nasce aberta', r.status === 200, await r.text());
  s = await job('blog-setup');
  check('blog-setup fecha classe criada por fora', s.status === 'succeeded' && /ClasseIntrusa/.test(s.message), s);
  r = await fetch(BASE + '/classes/ClasseIntrusa', { headers: H });
  check('classe criada por fora fica bloqueada', r.status !== 200, await r.text());
  res = await fn('painel-post-get', { id: 'zzzzzzzzzz' }, admin);
  check('erro interno não vaza mensagem do Parse', !res.success && !/Object not found/i.test(res.error) && /não encontrado/.test(res.error), res);

  // ---------- Sem login ----------
  for (const name of ['painel-post-list', 'painel-post-save', 'painel-media-upload', 'painel-team-create', 'painel-category-save']) {
    res = await fn(name, { title: 'x' });
    check(name + ' sem login é negado', !res.success, res);
  }

  // Sair
  res = await fn('painel-auth-signout', {}, admin);
  check('sair', res.success, res);
  res = await fn('painel-auth-me', {}, admin);
  check('sessão encerrada ao sair', !res.success, res);

  console.log(fails ? '\n' + fails + ' FALHA(S)' : '\nTODOS OS TESTES PASSARAM');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
