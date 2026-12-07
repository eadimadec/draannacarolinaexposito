// Converte os objetos do Parse no formato enviado ao navegador. Só os campos
// listados aqui saem do servidor: nada de ids internos de usuário, e-mails ou
// rascunhos no blog público.

const Post = Parse.Object.extend('Post');
const Category = Parse.Object.extend('Category');
const Media = Parse.Object.extend('Media');

const STATUSES = ['draft', 'review', 'published', 'archived'];
const STATUS_LABELS = {
  draft: 'Rascunho',
  review: 'Em revisão',
  published: 'Publicado',
  archived: 'Arquivado',
};

function iso(date) {
  return date instanceof Date ? date.toISOString() : null;
}

function fileUrl(media) {
  if (!media) return '';
  const file = media.get('file');
  return (file && file.url()) || media.get('url') || '';
}

function mapCategory(category, extra) {
  if (!category) return null;
  return Object.assign({
    id: category.id,
    name: category.get('name') || '',
    slug: category.get('slug') || '',
    description: category.get('description') || '',
    order: category.get('order') || 0,
  }, extra || {});
}

function mapMedia(media) {
  if (!media) return null;
  return {
    id: media.id,
    url: fileUrl(media),
    alt: media.get('alt') || '',
    width: media.get('width') || null,
    height: media.get('height') || null,
    size: media.get('size') || 0,
    contentType: media.get('contentType') || '',
    uploadedByName: media.get('uploadedByName') || '',
    createdAt: iso(media.createdAt),
  };
}

// Estado efetivo: publicado com data futura aparece como "Agendado".
function effectiveStatus(post) {
  const status = post.get('status') || 'draft';
  const at = post.get('publishedAt');
  if (status === 'published' && at && at.getTime() > Date.now()) {
    return 'scheduled';
  }
  return status;
}

function mapPostAdmin(post) {
  const status = effectiveStatus(post);
  const cover = post.get('cover');
  const author = post.get('authorProfile');
  return {
    id: post.id,
    title: post.get('title') || '',
    slug: post.get('slug') || '',
    excerpt: post.get('excerpt') || '',
    content: post.get('content') || '',
    status: post.get('status') || 'draft',
    effectiveStatus: status,
    statusLabel: status === 'scheduled' ? 'Agendado' : STATUS_LABELS[status] || status,
    publishedAt: iso(post.get('publishedAt')),
    category: mapCategory(post.get('category')),
    tags: post.get('tags') || [],
    cover: cover ? mapMedia(cover) : null,
    coverAlt: post.get('coverAlt') || '',
    featured: post.get('featured') === true,
    seoTitle: post.get('seoTitle') || '',
    seoDescription: post.get('seoDescription') || '',
    readingMinutes: post.get('readingMinutes') || 1,
    authorProfileId: author ? author.id : '',
    authorName: post.get('authorName') || '',
    updatedByName: post.get('updatedByName') || '',
    reviewNote: post.get('reviewNote') || '',
    createdAt: iso(post.createdAt),
    updatedAt: iso(post.updatedAt),
  };
}

// Versão pública: sem campos internos (nota de revisão, quem editou, status).
function mapPostPublic(post, options) {
  const withContent = options && options.withContent;
  const cover = post.get('cover');
  const author = post.get('authorProfile');
  const out = {
    title: post.get('title') || '',
    slug: post.get('slug') || '',
    excerpt: post.get('excerpt') || '',
    publishedAt: iso(post.get('publishedAt')),
    updatedAt: iso(post.updatedAt),
    category: post.get('category') ? mapCategory(post.get('category')) : null,
    tags: post.get('tags') || [],
    cover: cover ? { url: fileUrl(cover), width: cover.get('width') || null, height: cover.get('height') || null } : null,
    coverAlt: post.get('coverAlt') || '',
    featured: post.get('featured') === true,
    readingMinutes: post.get('readingMinutes') || 1,
    author: {
      name: post.get('authorName') || '',
      bio: author ? author.get('bio') || '' : '',
    },
  };
  if (withContent) {
    out.content = post.get('content') || '';
    out.seoTitle = post.get('seoTitle') || '';
    out.seoDescription = post.get('seoDescription') || '';
  }
  return out;
}

module.exports = {
  Post,
  Category,
  Media,
  STATUSES,
  STATUS_LABELS,
  mapCategory,
  mapMedia,
  mapPostAdmin,
  mapPostPublic,
  effectiveStatus,
};
