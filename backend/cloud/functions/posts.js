const response = require('../utilities/response');
const validators = require('../utilities/validators');
const authUtils = require('../utilities/auth');
const auditUtils = require('../utilities/audit');
const content = require('../utilities/content');
const schema = require('../utilities/schema');
const { PERMISSIONS } = require('../utilities/permissions');
const { Post, Category, Media, STATUSES, STATUS_LABELS, mapPostAdmin } = require('../utilities/mappers');

const PostRevision = Parse.Object.extend('PostRevision');
const MAX_REVISIONS = 30;

// Status que cada perfil pode escolher. Quem não publica só alterna entre
// rascunho e "enviar para revisão".
function allowedStatuses(context) {
  return authUtils.can(context, PERMISSIONS.POSTS_PUBLISH) ? STATUSES : ['draft', 'review'];
}

function isOwner(context, post) {
  const author = post.get('authorProfile');
  return Boolean(author && author.id === context.profile.id);
}

function assertCanRead(context, post) {
  if (!authUtils.can(context, PERMISSIONS.POSTS_READ_ANY) && !isOwner(context, post)) {
    throw new Error('Post não encontrado.');
  }
}

// Editar: quem tem "editar qualquer post" sempre; os outros só os próprios
// posts que ainda não foram publicados nem arquivados.
function assertCanEdit(context, post) {
  if (authUtils.can(context, PERMISSIONS.POSTS_WRITE_ANY)) {
    return;
  }
  if (!isOwner(context, post) || !authUtils.can(context, PERMISSIONS.POSTS_WRITE_OWN)) {
    throw new Error('Você não pode editar este post.');
  }
  if (['published', 'archived'].indexOf(post.get('status')) !== -1) {
    throw new Error('Este post já foi publicado. Peça a uma editora para alterá-lo.');
  }
}

async function loadPost(id) {
  return new Parse.Query(Post)
    .include(['category', 'cover', 'authorProfile'])
    .get(validators.assertObjectId(id, 'id'), { useMasterKey: true });
}

// O endereço precisa ser único, inclusive entre endereços antigos de outros
// posts (que continuam redirecionando para o post certo).
async function assertSlugFree(slug, post) {
  const current = await new Parse.Query(Post).equalTo('slug', slug).first({ useMasterKey: true });
  const old = await new Parse.Query(Post).equalTo('oldSlugs', slug).first({ useMasterKey: true });
  [current, old].forEach((found) => {
    if (found && (!post || found.id !== post.id)) {
      throw new Error('Já existe um post com o endereço "' + slug + '". Escolha outro.');
    }
  });
}

async function saveRevision(post, context) {
  const revision = new PostRevision();
  revision.set('post', post);
  revision.set('title', post.get('title'));
  revision.set('excerpt', post.get('excerpt'));
  revision.set('content', post.get('content'));
  revision.set('savedByName', authUtils.actorName(context));
  revision.setACL(new Parse.ACL());
  await revision.save(null, { useMasterKey: true });

  const extra = await new Parse.Query(PostRevision)
    .equalTo('post', post)
    .descending('createdAt')
    .skip(MAX_REVISIONS)
    .limit(100)
    .find({ useMasterKey: true });
  if (extra.length) {
    await Parse.Object.destroyAll(extra, { useMasterKey: true });
  }
}

// Regras de publicação conferidas sempre que o post fica "publicado".
function assertPublishable(post) {
  if (!post.get('title')) {
    throw new Error('Dê um título ao post antes de publicar.');
  }
  if (content.plainText(post.get('content')).length < 80) {
    throw new Error('O texto está curto demais para publicar (mínimo de 80 caracteres).');
  }
  if (post.get('cover') && !post.get('coverAlt')) {
    throw new Error('Descreva a imagem de capa (texto alternativo) antes de publicar.');
  }
}

function applyStatus(post, context, status, publishedAt) {
  const allowed = allowedStatuses(context);
  const next = validators.assertEnum(status, STATUSES, 'status');
  if (allowed.indexOf(next) === -1) {
    throw new Error('Seu perfil não pode marcar o post como "' + STATUS_LABELS[next] + '".');
  }
  post.set('status', next);
  if (next === 'published') {
    // Sem data: publica agora. Com data futura: fica agendado.
    post.set('publishedAt', publishedAt || post.get('publishedAt') || new Date());
    assertPublishable(post);
  } else if (publishedAt !== undefined && authUtils.can(context, PERMISSIONS.POSTS_PUBLISH)) {
    post.set('publishedAt', publishedAt);
  }
}

response.defineCloudFunction('painel-post-list', async (req) => {
  const context = await authUtils.requireMember(req);
  const params = req.params || {};
  const page = validators.assertPage(params.page);
  const size = validators.assertPageSize(params.pageSize, 20, 50);

  const query = new Parse.Query(Post).include(['category', 'cover']).descending('updatedAt');
  if (!authUtils.can(context, PERMISSIONS.POSTS_READ_ANY)) {
    query.equalTo('authorProfile', context.profile);
  }
  if (params.status === 'scheduled') {
    query.equalTo('status', 'published').greaterThan('publishedAt', new Date());
  } else if (params.status) {
    query.equalTo('status', validators.assertEnum(params.status, STATUSES, 'status'));
  }
  if (params.categoryId) {
    const category = new Category();
    category.id = validators.assertObjectId(params.categoryId, 'categoria');
    query.equalTo('category', category);
  }
  const q = validators.assertText(params.q, 'a busca', { max: 80 });
  if (q) {
    query.matches('title', validators.escapeRegex(q), 'i');
  }
  query.select(['title', 'slug', 'excerpt', 'status', 'publishedAt', 'category', 'cover', 'coverAlt', 'tags', 'featured',
    'authorName', 'authorProfile', 'updatedByName', 'readingMinutes', 'reviewNote']);

  const [total, posts] = await Promise.all([
    query.count({ useMasterKey: true }),
    query.skip((page - 1) * size).limit(size).find({ useMasterKey: true }),
  ]);

  // Contagem por status para as abas do painel.
  const base = () => {
    const c = new Parse.Query(Post);
    if (!authUtils.can(context, PERMISSIONS.POSTS_READ_ANY)) c.equalTo('authorProfile', context.profile);
    return c;
  };
  const [draft, review, published, archived, scheduled] = await Promise.all([
    base().equalTo('status', 'draft').count({ useMasterKey: true }),
    base().equalTo('status', 'review').count({ useMasterKey: true }),
    base().equalTo('status', 'published').count({ useMasterKey: true }),
    base().equalTo('status', 'archived').count({ useMasterKey: true }),
    base().equalTo('status', 'published').greaterThan('publishedAt', new Date()).count({ useMasterKey: true }),
  ]);

  return {
    items: posts.map((post) => {
      const item = mapPostAdmin(post);
      delete item.content;
      item.canEdit = (() => { try { assertCanEdit(context, post); return true; } catch (e) { return false; } })();
      return item;
    }),
    total,
    page,
    pageSize: size,
    counts: { all: draft + review + published + archived, draft, review, published, archived, scheduled },
  };
});

response.defineCloudFunction('painel-post-get', async (req) => {
  const context = await authUtils.requireMember(req);
  const post = await loadPost(req.params && req.params.id);
  assertCanRead(context, post);
  const item = mapPostAdmin(post);
  item.canEdit = (() => { try { assertCanEdit(context, post); return true; } catch (e) { return false; } })();
  item.allowedStatuses = allowedStatuses(context);
  return { item };
});

// Cria ou atualiza. Campos ausentes não mudam (o painel pode salvar só parte).
response.defineCloudFunction('painel-post-save', async (req, traceId) => {
  const context = await authUtils.requirePermission(req, PERMISSIONS.POSTS_WRITE_OWN);
  await schema.ensureLocked();
  const params = req.params || {};
  const isNew = !params.id;

  let post;
  if (isNew) {
    post = new Post();
    post.setACL(new Parse.ACL());
    post.set('status', 'draft');
    post.set('authorProfile', context.profile);
    post.set('authorName', authUtils.actorName(context));
    post.set('createdBy', context.user);
  } else {
    post = await loadPost(params.id);
    assertCanRead(context, post);
    assertCanEdit(context, post);
    // Outra pessoa salvou depois que este painel abriu o post.
    if (params.expectedUpdatedAt && post.updatedAt && post.updatedAt.toISOString() !== params.expectedUpdatedAt) {
      throw new Error('Este post foi alterado por ' + (post.get('updatedByName') || 'outra pessoa') +
        ' enquanto você editava. Copie o seu texto, recarregue o post e aplique as mudanças de novo.');
    }
  }
  const before = { title: post.get('title'), content: post.get('content'), excerpt: post.get('excerpt') };

  if (params.title !== undefined || isNew) {
    post.set('title', validators.assertText(params.title, 'o título', { required: true, min: 3, max: 140 }));
  }
  if (params.content !== undefined) {
    const text = validators.assertLongText(params.content, 'o texto', { max: 100000 });
    post.set('content', text);
    post.set('readingMinutes', content.readingMinutes(text));
  }
  if (params.excerpt !== undefined) {
    post.set('excerpt', validators.assertText(params.excerpt, 'o resumo', { max: 300 }));
  }
  if (!post.get('excerpt') && post.get('content')) {
    post.set('excerpt', content.autoExcerpt(post.get('content')));
  }

  if (params.slug !== undefined || isNew) {
    const slug = content.assertSlug(params.slug || post.get('title'));
    if (slug !== post.get('slug')) {
      await assertSlugFree(slug, isNew ? null : post);
      // Post já publicado mantém o endereço antigo funcionando.
      if (post.get('slug') && post.get('status') === 'published') {
        post.addUnique('oldSlugs', post.get('slug'));
      }
      post.set('slug', slug);
    }
  }

  if (params.categoryId !== undefined) {
    if (params.categoryId) {
      const category = await new Parse.Query(Category).get(validators.assertObjectId(params.categoryId, 'categoria'), { useMasterKey: true });
      post.set('category', category);
    } else {
      post.unset('category');
    }
  }
  if (params.coverId !== undefined) {
    if (params.coverId) {
      const cover = await new Parse.Query(Media).get(validators.assertObjectId(params.coverId, 'capa'), { useMasterKey: true });
      post.set('cover', cover);
    } else {
      post.unset('cover');
    }
  }
  if (params.coverAlt !== undefined) {
    post.set('coverAlt', validators.assertText(params.coverAlt, 'a descrição da capa', { max: 200 }));
  }
  if (params.tags !== undefined) {
    post.set('tags', validators.assertTags(params.tags));
  }
  if (params.seoTitle !== undefined) {
    post.set('seoTitle', validators.assertText(params.seoTitle, 'o título para o Google', { max: 70 }));
  }
  if (params.seoDescription !== undefined) {
    post.set('seoDescription', validators.assertText(params.seoDescription, 'a descrição para o Google', { max: 170 }));
  }
  if (params.featured !== undefined && authUtils.can(context, PERMISSIONS.POSTS_PUBLISH)) {
    post.set('featured', params.featured === true);
  }
  if (params.reviewNote !== undefined && authUtils.can(context, PERMISSIONS.POSTS_PUBLISH)) {
    post.set('reviewNote', validators.assertText(params.reviewNote, 'a nota de revisão', { max: 500 }));
  }

  const publishedAt = params.publishedAt !== undefined ? validators.parseDateTime(params.publishedAt, 'a data de publicação') : undefined;
  if (params.status !== undefined) {
    applyStatus(post, context, params.status, publishedAt);
  } else if (post.get('status') === 'published') {
    if (publishedAt !== undefined && authUtils.can(context, PERMISSIONS.POSTS_PUBLISH)) {
      post.set('publishedAt', publishedAt || post.get('publishedAt'));
    }
    assertPublishable(post);
  }

  post.set('updatedByName', authUtils.actorName(context));
  await post.save(null, { useMasterKey: true });

  const changed = before.title !== post.get('title') || before.content !== post.get('content') || before.excerpt !== post.get('excerpt');
  if (changed && post.get('content')) {
    await saveRevision(post, context);
  }

  await auditUtils.setAudit(context.user, isNew ? 'post_create' : 'post_update',
    (isNew ? 'Post criado: ' : 'Post salvo: ') + post.get('title'), traceId, {
      entryId: post.id,
      status: post.get('status'),
    });

  const fresh = await loadPost(post.id);
  const item = mapPostAdmin(fresh);
  item.canEdit = (() => { try { assertCanEdit(context, fresh); return true; } catch (e) { return false; } })();
  item.allowedStatuses = allowedStatuses(context);
  return { item };
});

// Ação rápida da lista: publicar, despublicar, arquivar, enviar para revisão.
response.defineCloudFunction('painel-post-status', async (req, traceId) => {
  const context = await authUtils.requireMember(req);
  const params = req.params || {};
  const post = await loadPost(params.id);
  assertCanRead(context, post);
  const publishing = ['published', 'archived'].indexOf(params.status) !== -1 || post.get('status') === 'published';
  if (publishing && !authUtils.can(context, PERMISSIONS.POSTS_PUBLISH)) {
    throw new Error('Seu perfil não pode publicar nem retirar posts do ar.');
  }
  assertCanEdit(context, post);
  const publishedAt = params.publishedAt !== undefined ? validators.parseDateTime(params.publishedAt, 'a data de publicação') : undefined;
  applyStatus(post, context, params.status, publishedAt);
  post.set('updatedByName', authUtils.actorName(context));
  await post.save(null, { useMasterKey: true });

  await auditUtils.setAudit(context.user, 'post_status', STATUS_LABELS[post.get('status')] + ': ' + post.get('title'), traceId, {
    entryId: post.id,
    status: post.get('status'),
  });
  return { item: mapPostAdmin(await loadPost(post.id)) };
});

// Excluir de vez. Editoras excluem qualquer post; autoras, só os próprios rascunhos.
response.defineCloudFunction('painel-post-delete', async (req, traceId) => {
  const context = await authUtils.requireMember(req);
  const post = await loadPost(req.params && req.params.id);
  assertCanRead(context, post);
  const canDeleteAny = authUtils.can(context, PERMISSIONS.POSTS_DELETE);
  const ownDraft = isOwner(context, post) && post.get('status') === 'draft';
  if (!canDeleteAny && !ownDraft) {
    throw new Error('Seu perfil não pode excluir este post.');
  }
  const revisions = await new Parse.Query(PostRevision).equalTo('post', post).limit(1000).find({ useMasterKey: true });
  if (revisions.length) {
    await Parse.Object.destroyAll(revisions, { useMasterKey: true });
  }
  await post.destroy({ useMasterKey: true });
  await auditUtils.setAudit(context.user, 'post_delete', 'Post excluído: ' + post.get('title'), traceId, { entryId: post.id });
  return { deleted: true };
});

// Histórico de versões do texto (as 30 mais recentes).
response.defineCloudFunction('painel-post-revisions', async (req) => {
  const context = await authUtils.requireMember(req);
  const post = await loadPost(req.params && req.params.id);
  assertCanRead(context, post);
  const revisions = await new Parse.Query(PostRevision)
    .equalTo('post', post)
    .descending('createdAt')
    .limit(MAX_REVISIONS)
    .find({ useMasterKey: true });
  return {
    items: revisions.map((r) => ({
      id: r.id,
      title: r.get('title') || '',
      excerpt: r.get('excerpt') || '',
      content: r.get('content') || '',
      savedByName: r.get('savedByName') || '',
      createdAt: r.createdAt.toISOString(),
    })),
  };
});

// Endereços livres para o painel avisar antes de salvar.
response.defineCloudFunction('painel-post-slug-check', async (req) => {
  await authUtils.requireMember(req);
  const params = req.params || {};
  const slug = content.slugify(params.slug || params.title || '');
  if (slug.length < 3) {
    return { slug, available: false };
  }
  let post = null;
  if (params.id) {
    post = new Post();
    post.id = validators.assertObjectId(params.id, 'id');
  }
  try {
    await assertSlugFree(slug, post);
    return { slug, available: true };
  } catch (error) {
    return { slug, available: false };
  }
});
