const response = require('../utilities/response');
const validators = require('../utilities/validators');
const authUtils = require('../utilities/auth');
const auditUtils = require('../utilities/audit');
const content = require('../utilities/content');
const schema = require('../utilities/schema');
const { PERMISSIONS } = require('../utilities/permissions');
const { Category, Post, mapCategory } = require('../utilities/mappers');

// Lista para o painel: todas as categorias, com a contagem de posts.
response.defineCloudFunction('painel-category-list', async (req) => {
  await authUtils.requireMember(req);
  const categories = await new Parse.Query(Category).ascending('order').addAscending('name').limit(200).find({ useMasterKey: true });
  const items = await Promise.all(categories.map(async (category) => {
    const count = await new Parse.Query(Post).equalTo('category', category).count({ useMasterKey: true });
    return mapCategory(category, { postCount: count });
  }));
  return { items };
});

response.defineCloudFunction('painel-category-save', async (req, traceId) => {
  const context = await authUtils.requirePermission(req, PERMISSIONS.CATEGORIES_MANAGE);
  await schema.ensureLocked();
  const params = req.params || {};
  const name = validators.assertText(params.name, 'o nome da categoria', { required: true, min: 2, max: 50 });
  const slug = content.assertSlug(params.slug || name);
  const description = validators.assertText(params.description, 'a descrição', { max: 200 });
  const order = Number.isFinite(Number(params.order)) ? Math.max(0, Math.min(999, Math.round(Number(params.order)))) : 0;

  let category;
  if (params.id) {
    category = await new Parse.Query(Category).get(validators.assertObjectId(params.id, 'id'), { useMasterKey: true });
  } else {
    category = new Category();
    category.setACL(new Parse.ACL());
  }

  const clash = await new Parse.Query(Category).equalTo('slug', slug).first({ useMasterKey: true });
  if (clash && clash.id !== category.id) {
    throw new Error('Já existe uma categoria com este endereço.');
  }

  category.set('name', name);
  category.set('slug', slug);
  category.set('description', description);
  category.set('order', order);
  await category.save(null, { useMasterKey: true });

  await auditUtils.setAudit(context.user, params.id ? 'category_update' : 'category_create', 'Categoria salva: ' + name, traceId, {
    entryId: category.id,
  });
  return { item: mapCategory(category) };
});

response.defineCloudFunction('painel-category-delete', async (req, traceId) => {
  const context = await authUtils.requirePermission(req, PERMISSIONS.CATEGORIES_MANAGE);
  const id = validators.assertObjectId(req.params && req.params.id, 'id');
  const category = await new Parse.Query(Category).get(id, { useMasterKey: true });
  const used = await new Parse.Query(Post).equalTo('category', category).count({ useMasterKey: true });
  if (used > 0) {
    throw new Error('Esta categoria tem ' + used + ' post(s). Mova os posts para outra categoria antes de excluir.');
  }
  await category.destroy({ useMasterKey: true });
  await auditUtils.setAudit(context.user, 'category_delete', 'Categoria excluída: ' + category.get('name'), traceId, { entryId: id });
  return { deleted: true };
});
