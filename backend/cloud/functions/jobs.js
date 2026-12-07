const schema = require('../utilities/schema');
const loginThrottle = require('../utilities/login_throttle');
const { createMember } = require('./team');
const authUtils = require('../utilities/auth');
const content = require('../utilities/content');
const { Category, Post } = require('../utilities/mappers');
const seed = require('../seed/conteudo-inicial');

// Rode uma vez pelo painel da Back4App (Cloud Code > Jobs) depois de publicar
// o código, e de novo sempre que surgir uma classe nova.
Parse.Cloud.job('blog-setup', async (request) => {
  const classes = await schema.lockAllClasses(request.message);
  const salt = await loginThrottle.ensureSalt();
  return 'Classes criadas e protegidas: ' + classes.join(', ') + '. Sal do login: ' + salt + '.';
});

// O painel da Back4App pode entregar os parâmetros do job como texto JSON
// (ou dentro de um campo "params"); aceitamos os dois jeitos.
function jobParams(request) {
  let params = request.params || {};
  if (typeof params === 'string') {
    try {
      params = JSON.parse(params);
    } catch (error) {
      throw new Error('Parâmetros inválidos. Use JSON, ex.: {"email": "...", "password": "...", "displayName": "..."}');
    }
  }
  if (params && typeof params.params === 'string') {
    return jobParams({ params: params.params });
  }
  if (params && params.params && typeof params.params === 'object') {
    return params.params;
  }
  return params || {};
}

// Cria a primeira administradora. Parâmetros (JSON):
// { "email": "...", "password": "senha-provisória", "displayName": "Dra. Anna Carolina" }
// A senha vale só para o primeiro login: o painel pede uma nova em seguida.
// O retorno do job não repete a senha, para ela não ficar nos logs.
Parse.Cloud.job('blog-create-admin', async (request) => {
  const params = jobParams(request);
  const missing = ['email', 'password', 'displayName'].filter((name) => !params[name]);
  if (missing.length) {
    throw new Error('Faltou ' + missing.join(', ') + ' nos parâmetros.');
  }
  const profile = await createMember({
    email: params.email,
    password: params.password,
    displayName: params.displayName,
    role: 'ADMIN',
  });
  return 'Administradora criada: ' + profile.get('displayName');
});

// Limpeza diária: apaga tentativas de login antigas. Agende em
// Cloud Code > Jobs > Schedule a job (uma vez por dia basta).
Parse.Cloud.job('blog-daily', async () => {
  const removed = await loginThrottle.purgeOld();
  // Fecha de novo tudo, inclusive classes criadas por fora desde ontem.
  const locked = await schema.lockAllClasses();
  return 'Tentativas de login antigas removidas: ' + removed + '. Classes conferidas: ' + locked.length + '.';
});

// Carga inicial: categorias e alguns rascunhos (ver seed/conteudo-inicial.js).
// Precisa de uma administradora já criada; os rascunhos ficam no nome dela.
// Pode rodar de novo: nada é duplicado nem sobrescrito.
Parse.Cloud.job('blog-seed', async () => {
  await schema.ensureLocked();
  const admin = await new Parse.Query(authUtils.UserProfile)
    .equalTo('role', 'ADMIN')
    .equalTo('isActive', true)
    .include('user')
    .ascending('createdAt')
    .first({ useMasterKey: true });
  if (!admin) {
    throw new Error('Crie a administradora antes (job blog-create-admin).');
  }

  const bySlug = {};
  let newCategories = 0;
  for (const item of seed.categories) {
    const slug = content.slugify(item.name);
    let category = await new Parse.Query(Category).equalTo('slug', slug).first({ useMasterKey: true });
    if (!category) {
      category = new Category();
      category.setACL(new Parse.ACL());
      category.set({ name: item.name, slug, description: item.description, order: item.order });
      await category.save(null, { useMasterKey: true });
      newCategories += 1;
    }
    bySlug[slug] = category;
  }

  let newPosts = 0;
  for (const item of seed.posts) {
    const slug = content.slugify(item.title);
    const exists = await new Parse.Query(Post).equalTo('slug', slug).first({ useMasterKey: true });
    if (exists) continue;
    const post = new Post();
    post.setACL(new Parse.ACL());
    post.set({
      title: item.title,
      slug,
      content: item.content,
      excerpt: content.autoExcerpt(item.content),
      readingMinutes: content.readingMinutes(item.content),
      tags: item.tags,
      status: 'draft',
      reviewNote: seed.REVIEW_NOTE,
      authorProfile: admin,
      authorName: admin.get('displayName'),
      createdBy: admin.get('user'),
      updatedByName: admin.get('displayName'),
    });
    if (bySlug[item.category]) post.set('category', bySlug[item.category]);
    await post.save(null, { useMasterKey: true });
    newPosts += 1;
  }
  return 'Categorias novas: ' + newCategories + '. Rascunhos novos: ' + newPosts + '.';
});
