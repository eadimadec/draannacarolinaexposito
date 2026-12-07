// Funções públicas do blog (sem login). Só devolvem posts publicados cuja
// data de publicação já chegou, no formato reduzido de mapPostPublic.
const response = require('../utilities/response');
const validators = require('../utilities/validators');
const content = require('../utilities/content');
const { Post, Category, mapPostPublic, mapCategory } = require('../utilities/mappers');

function publishedQuery() {
  return new Parse.Query(Post)
    .equalTo('status', 'published')
    .lessThanOrEqualTo('publishedAt', new Date());
}

const LIST_FIELDS = ['title', 'slug', 'excerpt', 'publishedAt', 'category', 'tags', 'cover', 'coverAlt',
  'featured', 'readingMinutes', 'authorName', 'authorProfile'];

response.defineCloudFunction('blog-post-list', async (req) => {
  const params = req.params || {};
  const page = validators.assertPage(params.page);
  const size = validators.assertPageSize(params.pageSize, 9, 24);
  const query = publishedQuery().include(['category', 'cover']).descending('publishedAt').select(LIST_FIELDS);

  let category = null;
  if (params.category) {
    category = await new Parse.Query(Category).equalTo('slug', content.slugify(params.category)).first({ useMasterKey: true });
    if (!category) {
      return { items: [], total: 0, page, pageSize: size, category: null };
    }
    query.equalTo('category', category);
  }
  if (params.tag) {
    query.equalTo('tags', validators.assertText(params.tag, 'a etiqueta', { max: 30 }).toLowerCase());
  }
  const q = validators.assertText(params.q, 'a busca', { max: 80 });
  if (q) {
    const pattern = validators.escapeRegex(q);
    const byTitle = publishedQuery().matches('title', pattern, 'i');
    const byExcerpt = publishedQuery().matches('excerpt', pattern, 'i');
    const byTag = publishedQuery().equalTo('tags', q.toLowerCase());
    const combined = Parse.Query.or(byTitle, byExcerpt, byTag).include(['category', 'cover']).descending('publishedAt').select(LIST_FIELDS);
    if (category) combined.equalTo('category', category);
    const [total, posts] = await Promise.all([
      combined.count({ useMasterKey: true }),
      combined.skip((page - 1) * size).limit(size).find({ useMasterKey: true }),
    ]);
    return { items: posts.map((p) => mapPostPublic(p)), total, page, pageSize: size, category: mapCategory(category) };
  }

  const [total, posts] = await Promise.all([
    query.count({ useMasterKey: true }),
    query.skip((page - 1) * size).limit(size).find({ useMasterKey: true }),
  ]);
  return { items: posts.map((p) => mapPostPublic(p)), total, page, pageSize: size, category: mapCategory(category) };
});

// Um post pelo endereço. Endereço antigo devolve o post e o endereço atual,
// para a página trocar a URL.
response.defineCloudFunction('blog-post-get', async (req) => {
  const slug = content.slugify(req.params && req.params.slug);
  if (slug.length < 3) {
    throw new Error('Publicação não encontrada.');
  }
  let post = await publishedQuery().equalTo('slug', slug).include(['category', 'cover', 'authorProfile']).first({ useMasterKey: true });
  if (!post) {
    post = await publishedQuery().equalTo('oldSlugs', slug).include(['category', 'cover', 'authorProfile']).first({ useMasterKey: true });
  }
  if (!post) {
    throw new Error('Publicação não encontrada.');
  }

  // Relacionados: mesma categoria primeiro, completando com os mais recentes.
  const related = [];
  if (post.get('category')) {
    const sameCategory = await publishedQuery().equalTo('category', post.get('category')).notEqualTo('objectId', post.id)
      .include(['category', 'cover']).descending('publishedAt').select(LIST_FIELDS).limit(3).find({ useMasterKey: true });
    related.push(...sameCategory);
  }
  if (related.length < 3) {
    const recent = await publishedQuery().notContainedIn('objectId', [post.id].concat(related.map((r) => r.id)))
      .include(['category', 'cover']).descending('publishedAt').select(LIST_FIELDS).limit(3 - related.length).find({ useMasterKey: true });
    related.push(...recent);
  }

  return {
    item: mapPostPublic(post, { withContent: true }),
    redirectTo: post.get('slug') !== slug ? post.get('slug') : null,
    related: related.map((p) => mapPostPublic(p)),
  };
});

// Categorias que têm ao menos um post publicado.
response.defineCloudFunction('blog-category-list', async () => {
  const categories = await new Parse.Query(Category).ascending('order').addAscending('name').limit(100).find({ useMasterKey: true });
  const withCount = await Promise.all(categories.map(async (category) => {
    const count = await publishedQuery().equalTo('category', category).count({ useMasterKey: true });
    return mapCategory(category, { postCount: count });
  }));
  return { items: withCount.filter((c) => c.postCount > 0) };
});
