// Ajudantes de conteúdo: endereço amigável (slug), tempo de leitura e resumo.

// "Síndrome de Down: o que saber" -> "sindrome-de-down-o-que-saber"
function slugify(text) {
  return (text || '')
    .toString()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

function assertSlug(value) {
  const slug = slugify(value);
  if (slug.length < 3) {
    throw new Error('O endereço do post precisa ter pelo menos 3 letras ou números.');
  }
  return slug;
}

// Texto puro a partir do Markdown (para contar palavras e gerar resumo).
function plainText(markdown) {
  return (markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[>#\-*+\d.\s]+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Leitura média de 200 palavras por minuto, no mínimo 1 minuto.
function readingMinutes(markdown) {
  const words = plainText(markdown).split(' ').filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

// Resumo automático: usa só parágrafos de texto corrido (ignora títulos,
// listas, citações e imagens), até o limite de caracteres.
function autoExcerpt(markdown, max) {
  const paragraphs = (markdown || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block && !/^(#{1,4}\s|[-*+]\s|\d+[.)]\s|>|!\[|-{3,}|\*{3,})/.test(block))
    .map(plainText)
    .filter(Boolean);
  const text = (paragraphs.length ? paragraphs.join(' ') : plainText(markdown));
  const limit = max || 220;
  if (text.length <= limit) {
    return text;
  }
  const cut = text.slice(0, limit);
  return cut.slice(0, cut.lastIndexOf(' ') > 80 ? cut.lastIndexOf(' ') : limit).replace(/[,;:.\s]+$/, '') + '…';
}

module.exports = {
  slugify,
  assertSlug,
  plainText,
  readingMinutes,
  autoExcerpt,
};
