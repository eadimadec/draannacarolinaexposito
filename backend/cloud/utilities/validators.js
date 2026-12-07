// Validações e normalizações compartilhadas pelas cloud functions.
// Toda entrada vinda do navegador passa por aqui antes de ser gravada.

// Remove caracteres de controle (menos quebra de linha e tab) e espaços nas pontas.
function sanitizeString(value, fallback) {
  const text = value === undefined || value === null
    ? ''
    : value.toString().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (text) {
    return text;
  }
  return fallback !== undefined ? fallback : '';
}

// Texto de uma linha só, com limite de tamanho.
function assertText(value, label, options) {
  const opts = options || {};
  const text = sanitizeString(value).replace(/\s+/g, ' ');
  if (opts.required && !text) {
    throw new Error('Informe ' + label + '.');
  }
  if (opts.min && text && text.length < opts.min) {
    throw new Error(capitalize(label) + ' precisa ter pelo menos ' + opts.min + ' caracteres.');
  }
  if (opts.max && text.length > opts.max) {
    throw new Error(capitalize(label) + ' pode ter no máximo ' + opts.max + ' caracteres.');
  }
  return text;
}

// Texto longo (com quebras de linha), com limite de tamanho.
function assertLongText(value, label, options) {
  const opts = options || {};
  const text = sanitizeString(value).replace(/\r\n?/g, '\n');
  if (opts.required && !text) {
    throw new Error('Informe ' + label + '.');
  }
  if (opts.max && text.length > opts.max) {
    throw new Error(capitalize(label) + ' pode ter no máximo ' + opts.max.toLocaleString('pt-BR') + ' caracteres.');
  }
  return text;
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function requireFields(params, fields) {
  if (!params) {
    throw new Error('Parâmetros obrigatórios ausentes.');
  }
  fields.forEach((field) => {
    if (params[field] === null || params[field] === undefined || params[field] === '') {
      throw new Error(field + ' é obrigatório.');
    }
  });
}

function assertValidEmail(value, label) {
  const email = sanitizeString(value).toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Informe um ' + (label || 'e-mail') + ' válido.');
  }
  return email;
}

// Senha: pelo menos 10 caracteres, com letra e número, e sem ser um caractere repetido.
function assertPasswordStrength(value) {
  const password = value === undefined || value === null ? '' : value.toString();
  if (password.length < 10) {
    throw new Error('A senha deve ter pelo menos 10 caracteres.');
  }
  if (password.length > 128) {
    throw new Error('A senha pode ter no máximo 128 caracteres.');
  }
  if (!/[A-Za-zÀ-ÿ]/.test(password) || !/\d/.test(password)) {
    throw new Error('A senha precisa ter letras e números.');
  }
  if (/^(.)\1+$/.test(password)) {
    throw new Error('Escolha uma senha menos previsível.');
  }
  return password;
}

function assertObjectId(value, label) {
  const objectId = sanitizeString(value);
  if (!/^[A-Za-z0-9]{6,32}$/.test(objectId)) {
    throw new Error((label || 'id') + ' inválido.');
  }
  return objectId;
}

function assertEnum(value, allowed, label) {
  const normalized = sanitizeString(value).toLowerCase();
  const match = allowed.find((item) => item.toLowerCase() === normalized);
  if (!match) {
    throw new Error('Valor inválido para ' + label + '.');
  }
  return match;
}

// Data e hora ISO vinda do painel. Vazio devolve null.
function parseDateTime(value, label) {
  const text = sanitizeString(value);
  if (!text) {
    return null;
  }
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Data inválida para ' + label + '.');
  }
  const year = date.getUTCFullYear();
  if (year < 2000 || year > 2100) {
    throw new Error('Data fora do intervalo permitido para ' + label + '.');
  }
  return date;
}

function assertPage(value) {
  const page = Number.parseInt(value, 10);
  return Number.isFinite(page) && page > 0 && page < 10000 ? page : 1;
}

function assertPageSize(value, fallback, max) {
  const size = Number.parseInt(value, 10);
  if (!Number.isFinite(size) || size < 1) {
    return fallback;
  }
  return Math.min(size, max);
}

// Lista de etiquetas: sem repetição, cada uma curta, no máximo 10.
function assertTags(value) {
  const list = Array.isArray(value) ? value : sanitizeString(value).split(',');
  const seen = new Set();
  const tags = [];
  list.forEach((raw) => {
    const tag = sanitizeString(raw).replace(/\s+/g, ' ').toLowerCase();
    if (!tag || seen.has(tag)) {
      return;
    }
    if (tag.length > 30) {
      throw new Error('Cada etiqueta pode ter no máximo 30 caracteres.');
    }
    seen.add(tag);
    tags.push(tag);
  });
  if (tags.length > 10) {
    throw new Error('Use no máximo 10 etiquetas.');
  }
  return tags;
}

// Escapa um texto para uso seguro dentro de uma expressão regular (busca).
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  sanitizeString,
  assertText,
  assertLongText,
  requireFields,
  assertValidEmail,
  assertPasswordStrength,
  assertObjectId,
  assertEnum,
  parseDateTime,
  assertPage,
  assertPageSize,
  assertTags,
  escapeRegex,
};
