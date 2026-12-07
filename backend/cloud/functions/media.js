const crypto = require('crypto');
const response = require('../utilities/response');
const validators = require('../utilities/validators');
const authUtils = require('../utilities/auth');
const auditUtils = require('../utilities/audit');
const schema = require('../utilities/schema');
const { PERMISSIONS } = require('../utilities/permissions');
const { Media, Post, mapMedia } = require('../utilities/mappers');

const MAX_BYTES = 3 * 1024 * 1024;

// Formatos aceitos, conferidos pelos primeiros bytes do arquivo (não pelo
// nome nem pelo tipo informado, que o navegador pode mentir).
const FORMATS = {
  'image/jpeg': { ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  'image/webp': { ext: 'webp', test: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
};

function detectFormat(buffer) {
  return Object.keys(FORMATS).find((type) => buffer.length > 12 && FORMATS[type].test(buffer)) || null;
}

function dimension(value) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 && n < 20000 ? n : null;
}

// Recebe a imagem em base64 (o painel já reduz para no máximo 1600 px e
// remove os metadados, como localização de GPS, ao redesenhar no canvas).
response.defineCloudFunction('painel-media-upload', async (req, traceId) => {
  const context = await authUtils.requirePermission(req, PERMISSIONS.MEDIA_UPLOAD);
  await schema.ensureLocked();
  const params = req.params || {};
  const base64 = validators.sanitizeString(params.data).replace(/^data:[^;]+;base64,/, '');
  if (!base64 || !/^[A-Za-z0-9+/]+=*$/.test(base64)) {
    throw new Error('Arquivo de imagem inválido.');
  }
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length > MAX_BYTES) {
    throw new Error('A imagem pode ter no máximo 3 MB.');
  }
  const contentType = detectFormat(buffer);
  if (!contentType) {
    throw new Error('Envie uma imagem JPG, PNG ou WebP.');
  }

  const name = 'blog-' + crypto.randomBytes(8).toString('hex') + '.' + FORMATS[contentType].ext;
  const file = new Parse.File(name, { base64: buffer.toString('base64') }, contentType);
  await file.save({ useMasterKey: true });

  const media = new Media();
  media.set('file', file);
  media.set('url', file.url());
  media.set('contentType', contentType);
  media.set('size', buffer.length);
  media.set('width', dimension(params.width));
  media.set('height', dimension(params.height));
  media.set('alt', validators.assertText(params.alt, 'a descrição da imagem', { max: 200 }));
  media.set('uploadedBy', context.user);
  media.set('uploadedByName', authUtils.actorName(context));
  media.setACL(new Parse.ACL());
  await media.save(null, { useMasterKey: true });

  await auditUtils.setAudit(context.user, 'media_upload', 'Imagem enviada', traceId, { entryId: media.id, size: buffer.length });
  return { item: mapMedia(media) };
});

response.defineCloudFunction('painel-media-list', async (req) => {
  await authUtils.requirePermission(req, PERMISSIONS.MEDIA_UPLOAD);
  const page = validators.assertPage(req.params && req.params.page);
  const size = 36;
  const query = new Parse.Query(Media).descending('createdAt');
  const [total, items] = await Promise.all([
    query.count({ useMasterKey: true }),
    query.skip((page - 1) * size).limit(size).find({ useMasterKey: true }),
  ]);
  return { items: items.map(mapMedia), total, page, pageSize: size };
});

response.defineCloudFunction('painel-media-update', async (req, traceId) => {
  const context = await authUtils.requirePermission(req, PERMISSIONS.MEDIA_UPLOAD);
  const params = req.params || {};
  const media = await new Parse.Query(Media).get(validators.assertObjectId(params.id, 'id'), { useMasterKey: true });
  media.set('alt', validators.assertText(params.alt, 'a descrição da imagem', { max: 200 }));
  await media.save(null, { useMasterKey: true });
  await auditUtils.setAudit(context.user, 'media_update', 'Descrição de imagem alterada', traceId, { entryId: media.id });
  return { item: mapMedia(media) };
});

// Exclui da biblioteca. Bloqueia se a imagem é capa de algum post.
response.defineCloudFunction('painel-media-delete', async (req, traceId) => {
  const context = await authUtils.requirePermission(req, PERMISSIONS.MEDIA_DELETE);
  const media = await new Parse.Query(Media).get(validators.assertObjectId(req.params && req.params.id, 'id'), { useMasterKey: true });
  const asCover = await new Parse.Query(Post).equalTo('cover', media).count({ useMasterKey: true });
  if (asCover > 0) {
    throw new Error('Esta imagem é capa de ' + asCover + ' post(s). Troque a capa antes de excluir.');
  }
  const file = media.get('file');
  await media.destroy({ useMasterKey: true });
  if (file) {
    try {
      await file.destroy({ useMasterKey: true });
    } catch (error) {
      console.error('painel-media-delete: arquivo não removido: ' + (error && error.message));
    }
  }
  await auditUtils.setAudit(context.user, 'media_delete', 'Imagem excluída', traceId, { entryId: media.id });
  return { deleted: true };
});
